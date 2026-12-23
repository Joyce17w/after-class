// A tutor's public page, where someone new can ask for a trial class. Reached as /api/trial, through api/student.js
// (see vercel.json). The page itself is t.html, at kewai.app/t/<address>.
//
// The tutor, signed in:
//   GET                          ->  { slug, can }      the page's address, and whether this account may have a page
//   POST { slug? }               ->  { slug }           takes an address: the one asked for, or one made from the tutor's name
// Anyone, from the page:
//   POST { to }                  ->  { tutor, title, intro, more }
//   POST { to, name, email, … }  ->  { ok }             kept among the tutor's own records, and the tutor is told
//
// What the page says, and whether it is open, are in the tutor's settings (pageOn, pageIntro, pageMore), so they save
// like everything else the tutor types. A request never makes kewai email the person who sent it: the address they typed
// is shown to the tutor and used for nothing else, so the form cannot be used to send kewai's email to a stranger.
const crypto = require("crypto");
const { db, send, guard, live, isDemo, ownRequest, ipOf, limited, verified, okSlug, slugOf } = require("./_lib");
const { notify } = require("./_push");
const talk = require("./_talk");

const OWNER = "tpage", WAITING = 60, A_DAY = 25, FROM_ONE_PLACE = 3, TOLD_GAP = 10 * 60000;
const WHO = { me: "For themselves", child: "For their child", other: "For someone else" };
const LEVEL = { new: "New to Chinese", some: "Knows a little", home: "Speaks it at home, wants to read and write", unsure: "Not sure of their level" };
const HOW = { online: "Online", person: "In person", either: "Online or in person" };
const pick = (v, set, d) => (typeof v === "string" && Object.prototype.hasOwnProperty.call(set, v) ? v : d);
const mine = async (pool, me) => ((await pool.query("select id from docs where owner = $1 and data->>'owner' = $2 order by updated_at desc limit 1", [OWNER, me])).rows[0] || {}).id || "";
// One address per tutor: taking a new one lets the old one go.
async function take(pool, me, slug) {
  const got = await pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do nothing returning 1", [OWNER, slug, JSON.stringify({ owner: me })]);
  if (!got.rowCount) return false;
  await pool.query("delete from docs where owner = $1 and data->>'owner' = $2 and id <> $3", [OWNER, me, slug]);
  return true;
}

module.exports = async (req, res) => {
  const to = req.body && typeof req.body.to === "string" ? req.body.to : null;
  if (to !== null) return theirs(req, res, to);
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    // The demo is open to anyone who has its password, so it publishes nothing.
    if (isDemo(req) || pool.demo) return send(res, 200, { slug: "", can: false, why: "demo" });
    // A page is public and carries the tutor's own words, so an account has one only once its email is confirmed.
    const can = await verified(pool, me), had = await mine(pool, me);
    if (req.method === "GET") return send(res, 200, { slug: had, can });
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (!can) return send(res, 403, { error: "unverified" });
    const want = String((req.body && req.body.slug) || "").trim().toLowerCase();
    if (want) {
      if (!okSlug(want)) return send(res, 400, { error: "bad_slug" });
      if (want === had) return send(res, 200, { slug: had });
      return (await take(pool, me, want)) ? send(res, 200, { slug: want }) : send(res, 409, { error: "taken" });
    }
    if (had) return send(res, 200, { slug: had });
    let base = slugOf((await talk.settings(pool, me)).tutorName);
    if (base.length < 2 || !okSlug(base)) base = "teacher-" + crypto.randomBytes(2).toString("hex");
    for (let n = 1; n < 50; n++) { const slug = n === 1 ? base : base + "-" + n; if (await take(pool, me, slug)) return send(res, 200, { slug }); }
    return send(res, 500, { error: "failed" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};

// The page's side. An address that is closed, or was never taken, answers the same way: there is no page.
async function theirs(req, res, to) {
  if (!ownRequest(req) || req.method !== "POST") return send(res, 403, { error: "forbidden" });
  try {
    const pool = await db(req, "real"), slug = to.trim().toLowerCase(), b = req.body;
    const owner = okSlug(slug) ? ((await pool.query("select data->>'owner' as owner from docs where owner = $1 and id = $2", [OWNER, slug])).rows[0] || {}).owner : "";
    const st = owner ? await talk.settings(pool, owner) : null;
    if (!st || st.pageOn !== true || !(await verified(pool, owner))) return send(res, 404, { error: "no_page" });
    const tutor = talk.line(st.tutorName, 60);
    if (b.name === undefined) return send(res, 200, { tutor, title: talk.line(st.brand, 80) || (tutor ? "Mandarin with " + tutor : "Mandarin classes"), intro: talk.clean(st.pageIntro, 1200), more: talk.clean(st.pageMore, 600) });
    // A box no person sees or fills in. Whatever fills it is told it worked, and nothing is kept.
    if (typeof b.site === "string" && b.site.trim()) return send(res, 200, { ok: true });
    const name = talk.line(b.name, 60), email = String(b.email == null ? "" : b.email).trim().slice(0, 200);
    if (!name) return send(res, 400, { error: "name" });
    if (!talk.EMAIL.test(email)) return send(res, 400, { error: "email" });
    const who = pick(b.who, WHO, "me"), ask = { name, email, who, learner: who === "me" ? "" : talk.line(b.learner, 60), level: pick(b.level, LEVEL, "unsure"), how: pick(b.how, HOW, "either"), note: talk.clean(b.note, 800) };
    // Three from one place in an hour, and no more for one tutor than they could answer: a form anyone can reach
    // must not be able to fill a tutor's Home or their inbox.
    if (!(await limited(pool, "trial", ipOf(req), FROM_ONE_PLACE, 60))) return send(res, 429, { error: "too_many" });
    if (!(await limited(pool, "trial-to", owner, A_DAY, 1440))) return send(res, 429, { error: "full" });
    if ((await pool.query("select count(*)::int as n from docs where owner = $1 and data->>'kind' = 'lead'", [owner])).rows[0].n >= WAITING) return send(res, 429, { error: "full" });
    const id = "lead-" + crypto.randomBytes(8).toString("hex");
    await pool.query("insert into docs (owner, id, data) values ($1, $2, $3)", [owner, id, JSON.stringify(Object.assign({ id, kind: "lead", at: Date.now() }, ask))]);
    await notify(pool, owner, name, "Asked about classes with you.").catch(() => {});
    // An email too, at most one every ten minutes. It carries a stranger's words, so for a tutor with their own account
    // it goes only to the address they confirmed, never to whatever address Settings holds (as for a student's reply).
    let mail = String(st.replyTo || "").trim();
    if (owner !== "tutor") mail = ((await pool.query("select email from tutors where id = $1 and verified_at is not null", [owner])).rows[0] || {}).email || "";
    if (talk.EMAIL.test(mail) && talk.mailOn()) {
      const now = Date.now(), slot = await pool.query("insert into docs (owner, id, data) values ('talklog', $1, $2) on conflict (owner, id) do update set data = excluded.data where (docs.data->>'at')::bigint < $3 returning 1",
        [owner + "|lead", JSON.stringify({ at: now }), now - TOLD_GAP]);
      if (slot.rowCount) {
        const open = talk.base() + "/", facts = [WHO[ask.who] + (ask.learner ? ": " + ask.learner : ""), LEVEL[ask.level], HOW[ask.how], "Email: " + email];
        await talk.email(mail, "kewai", email, name + " asked about classes", name + " asked about classes with you.\n\n" + facts.join("\n") + (ask.note ? "\n\n" + ask.note : "") + "\n\nReply to this email to answer " + name + ", or open kewai: " + open,
          talk.wrap('<p style="margin:0 0 16px"><b>' + talk.h(name) + "</b> asked about classes with you.</p>" + '<p style="margin:0 0 16px">' + facts.map(talk.h).join("<br>") + "</p>"
            + (ask.note ? '<div style="border-left:3px solid #e2ded5;padding-left:12px;margin:0 0 16px">' + talk.para(ask.note) + "</div>" : "") + talk.button(open, "Open kewai"),
            "Replying to this email writes to " + email + ", the address they gave. kewai has not written to them."), id);
      }
    }
    return send(res, 200, { ok: true });
  } catch (e) { return send(res, 500, { error: "failed" }); }
}
