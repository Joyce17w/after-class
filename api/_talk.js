// Messages between the tutor and the person they write to about a student (the student, or whoever pays), kept in kewai
// instead of the tutor's inbox. Reached as /api/talk, through api/student.js (see vercel.json).
//
// The tutor, signed in:
//   GET ?all=1                   ->  { threads: { <student>: { n, unread, last: { by, text, at } } } }
//   GET ?student=<id>            ->  { items, to, mail }   and counts everything in it as read
//   POST { student, text }       ->  { ok, item, mailed, why? }   kept, and emailed to the student's email with a "Write back" button
// The other person, with the key from that button (kewai.app/m#<key>); the key sits after a # so it never reaches a server log:
//   POST { key }                 ->  { tutor, name, items }
//   POST { key, text }           ->  { ok, item }   kept, and the tutor is told: a notification on their phone, and an email
//
// Nothing here can change who an email goes to: it is always the email saved for that student.
// One thread per student, the newest 300 messages. A key opens one thread only and can do nothing else.
const crypto = require("crypto");
const { db, send, guard, live, isDemo, ownRequest, ipOf, attempt, tutorOfStudent, verified, giveSlug } = require("./_lib");
const { notify } = require("./_push");

const OWNER = "talk", KEEP = 300, MAX = 4000, THEIRS_A_DAY = 40, MINE_A_DAY = 60, SHEET_GAP = 10 * 60000, SHEETS_A_DAY = 6;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const base = () => String(process.env.PUBLIC_URL || "https://kewai.app").replace(/\/+$/, "");
// Local testing only: MAIL_FAKE=1 pretends every email went, and is ignored on Vercel.
const fake = () => !process.env.VERCEL && process.env.MAIL_FAKE === "1";
const mailOn = () => fake() || !!(process.env.MAIL_KEY && EMAIL.test(String(process.env.MAIL_FROM || "")));
const sent = [];                                           // what the local stand-in would have emailed, for the tests

const clean = (v, n) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, n);
const line = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const h = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const okId = (id) => typeof id === "string" && id.length > 0 && id.length <= 200;
const day = () => new Date().toISOString().slice(0, 10);

async function thread(pool, sid) { const r = await pool.query("select data from docs where owner = $1 and id = $2", [OWNER, sid]); return r.rows[0] ? r.rows[0].data : null; }
// A student of this tutor, and this tutor's settings. Asking for another tutor's student finds nothing.
async function student(pool, sid, owner) { const r = await pool.query("select data from docs where owner = $2 and id = $1 and data->>'kind' = 'student'", [sid, owner]); return r.rows[0] ? r.rows[0].data : null; }
async function settings(pool, owner) { const r = await pool.query("select data from docs where owner = $1 and id = 'settings'", [owner]); return (r.rows[0] && r.rows[0].data) || {}; }
const emailOf = (s) => { const b = s && s.bill && typeof s.bill === "object" ? s.bill : {}; const e = String(b.email || "").trim(); return EMAIL.test(e) ? e : ""; };
const tutorName = (st) => line(st.tutorName, 60) || "Your tutor";
const hasPage = async (pool, sid) => !!(await pool.query("select 1 from student_links where student_id = $1", [sid])).rows[0];

// The thread's key, made the first time it is needed. Two requests at once end up with the same key.
async function keyFor(pool, sid) {
  const k = crypto.randomBytes(18).toString("base64url");
  await pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = case when docs.data ? 'key' then docs.data else docs.data || jsonb_build_object('key', $4::text) end",
    [OWNER, sid, JSON.stringify({ key: k, items: [] }), k]);
  return (await thread(pool, sid)).key;
}
// The address of the student's "Write back" page, for the emails and payment requests that go to them.
const linkFor = async (pool, sid) => base() + "/m#" + (await keyFor(pool, sid));

// Adds one message, in one statement, so two at once never lose either. Returns the message.
async function add(pool, sid, by, text) {
  const item = { id: crypto.randomBytes(6).toString("hex"), by, text, at: Date.now() };
  await keyFor(pool, sid);
  await pool.query("update docs set data = jsonb_set(data, '{items}', (select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from (select x, o from jsonb_array_elements(coalesce(data->'items', '[]'::jsonb) || jsonb_build_array($3::jsonb)) with ordinality as t(x, o) order by o desc limit $4) k)), updated_at = now() where owner = $1 and id = $2",
    [OWNER, sid, JSON.stringify(item), KEEP]);
  return item;
}
// A count per thread and day, so a stolen key or a stuck button can't flood anyone.
async function counted(pool, sid, who, limit) {
  const r = await pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = case when docs.data->>'d' = $4 then jsonb_build_object('d', $4::text, 'n', (docs.data->>'n')::int + 1) else excluded.data end, updated_at = now() returning (data->>'n')::int as n",
    ["talklog", sid + "|" + who, JSON.stringify({ d: day(), n: 1 }), day()]);
  return r.rows[0].n <= limit;
}

async function email(to, from, replyTo, subject, text, html, idem) {
  if (fake()) { sent.push({ to, from, replyTo, subject, text, html }); if (sent.length > 50) sent.shift();
    const slow = Number(process.env.MAIL_FAKE_DELAY_MS) || 0; if (slow) await new Promise((r) => setTimeout(r, slow));      // tests: a slow email service
    return true; }
  try {
    const r = await fetch("https://api.coss.com/v1/emails", { method: "POST", signal: AbortSignal.timeout(9000),
      headers: { Authorization: "Bearer " + process.env.MAIL_KEY, "Content-Type": "application/json", "Idempotency-Key": "kewai-talk-" + idem },
      body: JSON.stringify(Object.assign({ from: from.replace(/[,;:@\\<>"]/g, " ") + " <" + process.env.MAIL_FROM + ">", to: [to], subject, text, html }, EMAIL.test(replyTo) ? { reply_to: replyTo } : {})) });
    return r.ok;
  } catch (e) { return false; }
}
const wrap = (inner, foot) => '<div style="font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1b19;max-width:520px">' + inner
  + (foot ? '<p style="margin:24px 0 0;font-size:13px;color:#77746c">' + h(foot) + "</p>" : "") + "</div>";
const button = (url, word) => '<p style="margin:0 0 16px"><a href="' + h(url) + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">' + h(word) + "</a></p>";
const para = (t) => t.split(/\n[ \t]*\n+/).map((p) => '<p style="margin:0 0 16px">' + h(p).replace(/\n/g, "<br>") + "</p>").join("");
const view = (items) => (Array.isArray(items) ? items : []).filter((x) => x && typeof x === "object").map((x) => ({ id: String(x.id || ""), by: x.by === "me" ? "me" : "them", text: String(x.text || ""), at: Number(x.at) || 0 }));

module.exports = async (req, res) => {
  const key = req.body && typeof req.body.key === "string" ? req.body.key : null;
  if (key !== null) return theirs(req, res, key);
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    const real = !isDemo(req) && !pool.demo;
    if (req.method === "GET") {
      if (req.query && req.query.outbox && fake()) return send(res, 200, { sent, pushed: require("./_push").pushed });      // local tests only: what would have been emailed (and notified)
      if (req.query && req.query.all) {
        // only this tutor's students' threads
        const r = await pool.query("select t.id, t.data from docs t where t.owner = $1 and exists (select 1 from docs s where s.owner = $2 and s.id = t.id and s.data->>'kind' = 'student')", [OWNER, me]), out = {};
        r.rows.forEach(({ id, data }) => { const items = view(data && data.items); if (!items.length) return; const seen = Number(data.read) || 0;
          out[id] = { n: items.length, unread: items.filter((x) => x.by === "them" && x.at > seen).length, last: items[items.length - 1] }; });
        return send(res, 200, { threads: out });
      }
      const sid = String((req.query && req.query.student) || ""); if (!okId(sid)) return send(res, 400, { error: "bad_id" });
      const s = await student(pool, sid, me); if (!s) return send(res, 404, { error: "no_student" });
      const t = await thread(pool, sid);
      if (t) await pool.query("update docs set data = jsonb_set(data, '{read}', to_jsonb($3::bigint)) where owner = $1 and id = $2", [OWNER, sid, Date.now()]);
      return send(res, 200, { items: view(t && t.items), to: emailOf(s), mail: mailOn() && real, page: await hasPage(pool, sid) });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    const sid = String((req.body && req.body.student) || ""), text = clean(req.body && req.body.text, MAX);
    if (!okId(sid)) return send(res, 400, { error: "bad_id" });
    if (!text) return send(res, 400, { error: "empty" });
    const s = await student(pool, sid, me); if (!s) return send(res, 404, { error: "no_student" });
    if (!(await counted(pool, sid, "me", MINE_A_DAY))) return send(res, 429, { error: "too_many" });
    const to = emailOf(s), page = await hasPage(pool, sid);
    // In the demo, and with no email set up, the message is kept but goes nowhere by email: the answer says so.
    // A student with their own page sees it there either way, and their phone is told if they have the app.
    const item = await add(pool, sid, "me", text);
    if (page) await notify(pool, "s:" + sid, "Message from your tutor", "Open kewai to read it.").catch(() => {});
    if (!real) return send(res, 200, { ok: true, item, mailed: false, page, why: "demo" });
    if (!to) return send(res, 200, { ok: true, item, mailed: false, page, why: "no_email" });
    if (!mailOn()) return send(res, 200, { ok: true, item, mailed: false, why: "no_mail" });
    // A tutor with a new account emails nobody until they have confirmed their own email address.
    if (!(await verified(pool, me))) return send(res, 200, { ok: true, item, mailed: false, page, why: "unverified" });
    const st = await settings(pool, me), who = tutorName(st), url = await linkFor(pool, sid), first = line(s.name, 60).split(" ")[0];
    const foot = "Sent by " + who + " with kewai. Press Write back to answer: your reply goes straight to " + who + ".";
    const ok = await email(to, who + " via kewai", String(st.replyTo || "").trim(), "Message from " + who, text + "\n\nWrite back: " + url + "\n\n--\n" + foot,
      wrap(para(text) + button(url, "Write back to " + who), foot), item.id);
    return send(res, 200, ok ? { ok: true, item, mailed: true, to, page } : { ok: true, item, mailed: false, page, why: "not_sent" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};

// The other person's side: the key is the only thing that lets them in, so wrong keys are counted per address.
async function theirs(req, res, key) {
  if (!ownRequest(req) || req.method !== "POST") return send(res, 403, { error: "forbidden" });
  try {
    const pool = await db(req, "real");
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(key)) return send(res, 404, { error: "bad_key" });
    const r = await attempt(pool, "talk", ipOf(req), 20, async (client) => {
      const f = await client.query("select id, data from docs where owner = $1 and data->>'key' = $2", [OWNER, key]);
      return f.rows[0] || null;
    });
    if (r.blocked) return send(res, 429, { error: "too_many" });
    if (!r.got) return send(res, 404, { error: "bad_key" });
    const sid = r.got.id, owner = await tutorOfStudent(pool, sid), s = owner && await student(pool, sid, owner);
    if (!s) return send(res, 404, { error: "bad_key" });                    // the student was deleted: their thread stays shut
    const st = await settings(pool, owner), who = tutorName(st);
    const text = clean(req.body.text, MAX);
    if (!text) return send(res, 200, { tutor: who, name: line(s.name, 60).split(" ")[0], items: view(r.got.data.items) });
    const got = await fromThem(pool, sid, s, st, text, owner);
    if (got.error) return send(res, 429, { error: got.error });
    const item = got.item;
    return send(res, 200, { ok: true, item });
  } catch (e) { return send(res, 500, { error: "failed" }); }
}

// A message from the student, or whoever pays, into the thread: from the Write back page or from the student's own page.
// The tutor is told: a notification on their phone, and an email at most every ten minutes per thread.
async function fromThem(pool, sid, s, st, text, owner) {
  if (!(await counted(pool, sid, "them", THEIRS_A_DAY))) return { error: "too_many" };
  const item = await add(pool, sid, "them", text);
  const name = line(s.name, 60) || "A student";
  // The notification says only who wrote; what they wrote is in kewai.
  await notify(pool, owner || "tutor", name, "Wrote back to you in kewai.").catch(() => {});
  // An email to the tutor too, so nothing waits unseen: at most one every ten minutes per thread. It carries what the
  // student wrote, so for a tutor with their own account it goes only to the address they confirmed, never to whatever
  // address Settings holds (that would let anyone send kewai's emails, with their own words, to anyone).
  let reply = String(st.replyTo || "").trim();
  if (owner && owner !== "tutor") reply = ((await pool.query("select email from tutors where id = $1 and verified_at is not null", [owner])).rows[0] || {}).email || "";
  if (EMAIL.test(reply) && mailOn()) {
    const last = await pool.query("insert into docs (owner, id, data) values ('talklog', $1, $2) on conflict (owner, id) do update set data = excluded.data where (docs.data->>'at')::bigint < $3 returning 1",
      [sid + "|told", JSON.stringify({ at: Date.now() }), Date.now() - 10 * 60000]);
    if (last.rowCount) {
      const open = base() + "/#talk-" + encodeURIComponent(sid);
      await email(reply, "kewai", "", name + " wrote back", name + " wrote:\n\n" + text + "\n\nAnswer in kewai: " + open,
        wrap('<p style="margin:0 0 16px"><b>' + h(name) + "</b> wrote:</p>" + '<div style="border-left:3px solid #e2ded5;padding-left:12px;margin:0 0 16px">' + para(text) + "</div>" + button(open, "Answer in kewai"),
          "Answer in kewai and your reply reaches " + name + ". Replying to this email won't."), item.id + "-t");
    }
  }
  return { item };
}

// A sheet was put on a student's side: one short email to the email saved for them, saying only that something is waiting.
// It never carries what the sheet says, and never the private link: the button opens their address, where a device that
// has been in before goes straight through and any other asks for their code.
// Not sent when the tutor has switched it off for this student, when the student has no page to open or no email, in the
// demo, or within ten minutes of the last one (five sheets shared together are one email, not five). Never throws.
async function sheetReady(pool, me, sid, extra) {
  try {
    if (pool.demo || !mailOn()) return false;
    const s = await student(pool, sid, me); if (!s || s.sheetMail === false) return false;
    const to = emailOf(s); if (!to) return false;
    const link = (await pool.query("select slug from student_links where student_id = $1 and owner = $2", [sid, me])).rows[0]; if (!link) return false;
    if (!(await verified(pool, me))) return false;
    // Whoever gets here first in ten minutes sends; the rest find the time already taken.
    const now = Date.now(), won = await pool.query("insert into docs (owner, id, data) values ('talklog', $1, $2) on conflict (owner, id) do update set data = excluded.data, updated_at = now() where coalesce((docs.data->>'at')::bigint, 0) < $3 returning 1",
      [sid + "|sheetmail", JSON.stringify({ at: now }), now - SHEET_GAP]);
    if (!won.rowCount || !(await counted(pool, sid, "sheet", SHEETS_A_DAY))) return false;
    const st = await settings(pool, me), who = tutorName(st), first = line(s.name, 60).split(" ")[0], whose = first ? first + "'s" : "your", reply = String(st.replyTo || "").trim();
    const url = base() + "/" + (link.slug || await giveSlug(pool, sid, me));
    const text = who + (extra ? " put something new on " : " put a new review sheet on ") + whose + " kewai page.";
    const code = "If it asks for a code, it is the one " + who + " gave you.";
    const foot = "Sent by " + who + " with kewai, because something was shared with " + (first || "you") + ". " + (EMAIL.test(reply) ? "Reply to this email to reach " + who + ", or to ask for these to stop." : "To stop these emails, ask " + who + ".");
    return await email(to, who + " via kewai", reply, "New from " + who + (first ? " for " + first : ""), text + "\n\nOpen it: " + url + "\n\n" + code + "\n\n--\n" + foot,
      wrap(para(text) + button(url, "Open " + whose + " page") + para(code), foot), "sheet-" + sid + "-" + now);
  } catch (e) { return false; }
}
module.exports.sheetReady = sheetReady;
module.exports.linkFor = linkFor;
module.exports.fromThem = fromThem;
module.exports.items = async (pool, sid) => view((await thread(pool, sid) || {}).items);
module.exports.MAX = MAX;
module.exports.clean = clean;
module.exports.sent = sent;
module.exports.email = email;
module.exports.mailOn = mailOn;
module.exports.wrap = wrap;
module.exports.button = button;
module.exports.para = para;
module.exports.h = h;
module.exports.line = line;
module.exports.base = base;
module.exports.EMAIL = EMAIL;
module.exports.settings = settings;
module.exports.tutorName = tutorName;
