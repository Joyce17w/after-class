// Tutor accounts: anyone can make one with an email and a password. (The first tutor signs in with TUTOR_PASSWORD
// as before and has no row here; their id is "tutor".) Accounts exist only in the real space, never in the demo.
//
// POST /api/account {action: "signup", email, password, name}   make an account and sign this browser in
// POST /api/account {action: "signin", email, password}          sign in
// POST /api/account {action: "password", password, next}        change the password; every other device is signed out
// POST /api/account {action: "delete", password}                 delete the account and everything in it, for good
// POST /api/account {action: "forgot", email}                     email a link to choose a new password (same answer either way)
// POST /api/account {action: "reset", token, next}               choose a new password with that link; every device is signed out
// POST /api/account {action: "verify", token}                    confirm the email address with the link sent at sign-up (works once)
// POST /api/account {action: "verify-send"}                      send that link again (signed in, a few an hour)
// GET  /api/account                                              who is signed in: {email, name, verified}
// GET  /api/account?export=1                                     everything the account holds, as one JSON file
//
// Until a tutor has confirmed their email address they can use kewai, but kewai sends no email for them to students or
// parents (messages, payment requests) and their AI is off, so a made-up account can't be used to send email or run up
// AI costs. The first tutor needs no confirming.
//
// Kept about a tutor: their email, the name they give, a salted scrypt hash of their password, and when they confirmed
// the email. Deleting the account removes that row and everything kept under the account's id: its students and all of
// theirs (records, pages and links, messages, notifications, AI access), its sheets and settings, kept drafts, its
// AI-cost rows and AI counters. What stays: the month's AI-cost total for all tutors together (a number, with nobody's
// name), "build the sentence" answers (kept by sentence, shared by every student, with nothing about who asked), and
// counts of sign-in tries, which hold an address or a fingerprint of an email and are gone within a day.
const crypto = require("crypto");
const { db, send, who, live, setCookie, ownRequest, isDemo, setSpace, ipOf, attempt, limited, okTutorId, nextRound, round, spaceOk, same } = require("./_lib");
let waitUntil = (p) => p; try { waitUntil = require("@vercel/functions").waitUntil || waitUntil; } catch (e) {}

const EMAIL = /^[^\s@<>"',;:\\]{1,64}@[^\s@<>"',;:\\]{1,190}\.[A-Za-z]{2,24}$/;
const MIN = 10, MAX = 200;                                   // password length
const N = 1 << 15, KEY = 32;
const scrypt = (pw, salt, n) => new Promise((ok, no) => crypto.scrypt(String(pw).normalize("NFKC"), salt, KEY, { N: n, r: 8, p: 1, maxmem: 128 * n * 8 * 2 }, (e, k) => (e ? no(e) : ok(k))));
async function hash(pw) { const salt = crypto.randomBytes(16); return ["s1", N, salt.toString("base64url"), (await scrypt(pw, salt, N)).toString("base64url")].join("$"); }
async function check(pw, stored) {
  const [v, n, salt, want] = String(stored || "").split("$");
  if (v !== "s1" || !salt || !want) { await scrypt(pw, "kewai-no-such-account", N); return false; }       // same time either way
  const got = await scrypt(pw, Buffer.from(salt, "base64url"), Number(n) || N), w = Buffer.from(want, "base64url");
  return got.length === w.length && crypto.timingSafeEqual(got, w);
}
const cleanEmail = (v) => String(v || "").trim().toLowerCase().slice(0, 254);
const cleanName = (v) => String(v || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
const newId = () => "t_" + Array.from(crypto.randomBytes(16), (b) => "abcdefghijklmnopqrstuvwxyz234567"[b & 31]).join("");
// A reset link: the account id, when it stops working, and a signature that also covers the current password hash, so
// it works once (the new password changes the hash) and only for an hour.
const resetSig = (id, exp, pass) => crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update("reset:" + id + ":" + exp + ":" + pass).digest("base64url").slice(0, 32);
const resetToken = (id, pass) => { const exp = Date.now() + 3600e3; return id + "." + exp + "." + resetSig(id, exp, pass); };
const pwBad = (pw) => (typeof pw !== "string" || pw.length < MIN ? "short" : pw.length > MAX ? "long" : "");
// A link to confirm the email address: like the reset link, signed, and covering the email it was sent to. It works
// once (it only sets the time it was confirmed, when there is none) and for three days.
const verifySig = (id, exp, email) => crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update("verify:" + id + ":" + exp + ":" + email).digest("base64url").slice(0, 32);
const verifyToken = (id, email) => { const exp = Date.now() + 3 * 864e5; return id + "." + exp + "." + verifySig(id, exp, email); };
const base = () => String(process.env.PUBLIC_URL || "https://kewai.app").replace(/\/+$/, "");
// Emails the link, in the background: the answer doesn't wait on the email service.
function sendVerify(t) {
  const talk = require("./_talk"); if (!talk.mailOn()) return false;
  const url = base() + "/#verify=" + verifyToken(t.id, t.email);
  waitUntil(talk.email(t.email, "kewai", "", "Confirm your email for kewai", "Welcome to kewai. Open this link to confirm this is your email address:\n\n" + url + "\n\nUntil you do, kewai won't send email to your students or use AI drafting for you. If you didn't make a kewai account, ignore this email.",
    talk.wrap('<p style="margin:0 0 16px">Welcome to kewai. Confirm this is your email address:</p>' + talk.button(url, "Confirm my email"),
      "Until you do, kewai won't send email to your students or use AI drafting for you. If you didn't make a kewai account, ignore this email."), "verify-" + crypto.randomBytes(6).toString("hex")).catch(() => false));
  return true;
}
// Wrong passwords are counted per account too, as a fingerprint of the email (whether or not it has an account).
const emailKey = (email) => "e:" + crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update("signin:" + email).digest("base64url").slice(0, 24);
const PER_ACCOUNT = 20;                                       // wrong passwords for one email per 15 minutes, from anywhere
const PUBLIC = ["signup", "signin", "forgot", "reset", "verify"];

// Everything a tutor's students keep under their own id, as SQL over the tutor's student ids ($1: array of ids).
const STUDENT_ROWS = [
  "delete from student_links where student_id = any($1)",
  "delete from docs where owner = any(select 's:' || x from unnest($1::text[]) x)",
  "delete from docs where owner = 'talk' and id = any($1)",
  "delete from docs where owner = 'talklog' and split_part(id, '|', 1) = any($1)",
  "delete from push_tokens where who = any(select 's:' || x from unnest($1::text[]) x)",
  "delete from ai_grants where student_id = any($1)",
];

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  // A browser that was in the demo space can still sign in, make an account or use a link: that takes it out of the
  // demo (as signing in with the kewai password does). Everything else is for a signed-in account, never the demo.
  const open = req.method === "POST" && req.body && typeof req.body === "object" && PUBLIC.indexOf(String(req.body.action || "")) >= 0;
  if (!open && (isDemo(req) || !spaceOk(req))) return send(res, 400, { error: "demo" });
  const leaveDemo = () => { if (isDemo(req)) setSpace(req, res, ""); };
  if (!process.env.SESSION_SECRET) return send(res, 503, { error: "not_set_up" });
  try {
    const pool = await db(req, "real");
    const me = who(req), signed = me && (await live(pool, req));
    if (req.method === "GET") {
      if (!signed) return send(res, 401, { error: "signed_out" });
      if (me === "tutor") return send(res, 200, { first: true, verified: true, email: pool.demo ? null : ((await pool.query("select email from tutors where id = 'tutor'")).rows[0] || {}).email || null, usage: pool.demo ? null : await require("./_usage").summary(pool).catch(() => null) });
      const t = (await pool.query("select email, name, verified_at from tutors where id = $1", [me])).rows[0];
      if (!t) return send(res, 401, { error: "signed_out" });
      if (req.query && req.query.export) {
        const mine = (await pool.query("select id, data from docs where owner = $1", [me])).rows;
        const sids = mine.filter((r) => r.data && r.data.kind === "student").map((r) => r.id);
        const theirs = (await pool.query("select owner, id, data from docs where owner = any(select 's:' || x from unnest($1::text[]) x) or (owner = 'talk' and id = any($1))", [sids])).rows;
        res.setHeader("Content-Disposition", 'attachment; filename="kewai-export.json"');
        return send(res, 200, { exported: new Date().toISOString(), account: { email: t.email, name: t.name }, records: mine,
          students: theirs.map((r) => ({ student: r.owner === "talk" ? r.id : r.owner.slice(2), kind: r.owner === "talk" ? "messages" : r.id, data: r.owner === "talk" ? { items: (r.data && r.data.items) || [] } : r.data })) });
      }
      return send(res, 200, { email: t.email, name: t.name, verified: !!t.verified_at });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    const b = req.body && typeof req.body === "object" ? req.body : {}, action = String(b.action || "");

    if (action === "signup") {
      const email = cleanEmail(b.email), name = cleanName(b.name), bad = pwBad(b.password);
      if (!EMAIL.test(email)) return send(res, 400, { error: "bad_email" });
      if (bad) return send(res, 400, { error: "password_" + bad });
      // A handful of new accounts per address an hour, so nobody can fill the database from one place. Counted and
      // written in one locked step, so sign-ups sent all at once can't all pass the count.
      if (!(await limited(pool, "signup", ipOf(req), 5, 60))) return send(res, 429, { error: "too_many" });
      const id = newId(), pass = await hash(b.password);
      const r = await pool.query("insert into tutors (id, email, pass, name) values ($1, $2, $3, $4) on conflict (email) do nothing returning id", [id, email, pass, name]);
      if (!r.rows[0]) return send(res, 409, { error: "taken" });
      if (name) await pool.query("insert into docs (owner, id, data) values ($1, 'settings', $2) on conflict (owner, id) do nothing", [id, JSON.stringify({ id: "settings", kind: "settings", tutorName: name })]);
      await limited(pool, "verify", id, 5, 60);                  // the first confirmation email counts among the few an hour
      sendVerify({ id, email });
      leaveDemo(); setCookie(req, res, id, 0);
      return send(res, 200, { signedIn: true, me: id, unverified: true });
    }

    if (action === "forgot") {
      const email = cleanEmail(b.email), talk = require("./_talk");
      // Counted per address like a wrong sign-in, and the answer is the same whether or not the email has an account.
      const r = await attempt(pool, "reset", ipOf(req), 5, async () => null);
      if (r.blocked) return send(res, 429, { error: "too_many" });
      const t = EMAIL.test(email) ? (await pool.query("select id, pass, name from tutors where email = $1", [email])).rows[0] : null;
      // The email goes in the background, so the answer takes as long whether or not there is an account.
      if (t && talk.mailOn()) {
        const url = base() + "/#reset=" + resetToken(t.id, t.pass);
        waitUntil(talk.email(email, "kewai", "", "Choose a new kewai password", "Someone asked to choose a new password for your kewai account. If it was you, open this link within an hour:\n\n" + url + "\n\nIf it wasn't you, ignore this email: nothing changes.",
          talk.wrap('<p style="margin:0 0 16px">Someone asked to choose a new password for your kewai account. If it was you, this link works for an hour:</p>' + talk.button(url, "Choose a new password"),
            "If it wasn't you, ignore this email: nothing changes."), "reset-" + crypto.randomBytes(6).toString("hex")).catch(() => false));
      }
      return send(res, 200, { ok: true, mail: talk.mailOn() });
    }
    if (action === "reset") {
      const [id, exp, sig] = String(b.token || "").split("."), bad = pwBad(b.next);
      if (!(id === "tutor" || okTutorId(id || "")) || !(Number(exp) > Date.now()) || !sig) return send(res, 400, { error: "link_old" });
      if (bad) return send(res, 400, { error: "password_" + bad });
      const t = (await pool.query("select pass from tutors where id = $1", [id])).rows[0];
      const want = t ? resetSig(id, exp, t.pass) : "";
      if (!t || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return send(res, 400, { error: "link_old" });
      // Only while the password is still the one the link was made for, in one statement: the link works once, also
      // when it is used several times at the same moment. It came by email, so the address is confirmed too.
      const done = await pool.query("update tutors set pass = $2, verified_at = coalesce(verified_at, now()) where id = $1 and pass = $3", [id, await hash(b.next), t.pass]);
      if (!done.rowCount) return send(res, 400, { error: "link_old" });
      leaveDemo();
      setCookie(req, res, id, await nextRound(pool, id));           // every device signs out; this one is signed in with the new password
      return send(res, 200, { signedIn: true, me: id });
    }
    if (action === "verify") {
      const [id, exp, sig] = String(b.token || "").split(".");
      if (!okTutorId(id || "") || !(Number(exp) > Date.now()) || !sig) return send(res, 400, { error: "link_old" });
      const t = (await pool.query("select email from tutors where id = $1", [id])).rows[0];
      const want = t ? verifySig(id, exp, t.email) : "";
      if (!t || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return send(res, 400, { error: "link_old" });
      const done = await pool.query("update tutors set verified_at = now() where id = $1 and email = $2 and verified_at is null", [id, t.email]);
      if (!done.rowCount) return send(res, 400, { error: "link_old" });
      return send(res, 200, { verified: true });
    }

    if (action === "signin") {
      const email = cleanEmail(b.email), pw = String(b.password || "");
      // Wrong tries are counted with the first tutor's sign-in, per address, and per account (by the email, whether or
      // not there is an account for it, so the answer is the same either way), so many addresses can't guess at one.
      const r = await attempt(pool, "tutor", ipOf(req), 8, async (client) => {
        const t = EMAIL.test(email) && pw.length <= MAX ? (await client.query("select id, pass, round, verified_at from tutors where email = $1", [email])).rows[0] : null;
        const ok = await check(pw, t && t.pass);
        return ok && t ? t : null;
      }, [["acct", emailKey(email), PER_ACCOUNT]]);
      if (r.blocked) return send(res, 429, { error: "too_many" });
      if (!r.got) return send(res, 401, { error: "wrong" });
      leaveDemo();
      // The first tutor can also sign in with an email: they are still "tutor", with the server password's cookie.
      setCookie(req, res, r.got.id, r.got.id === "tutor" ? await round(pool, true) : r.got.round);
      return send(res, 200, Object.assign({ signedIn: true, me: r.got.id }, r.got.id !== "tutor" && !r.got.verified_at ? { unverified: true } : {}));
    }

    // The rest need the account itself, signed in, and its password again.
    if (!signed) return send(res, 401, { error: "signed_out" });
    // The first tutor adds (or changes, or removes) an email sign-in, confirming with the server password.
    if (me === "tutor" && (action === "add-email" || action === "remove-email") && !pool.demo) {
      const pass = process.env.TUTOR_PASSWORD || "";
      const ok = await attempt(pool, "tutor", ipOf(req), 8, async () => (pass && same(String(b.password || ""), pass) ? true : null));
      if (ok.blocked) return send(res, 429, { error: "too_many" });
      if (!ok.got) return send(res, 401, { error: "wrong" });
      // Either way every other device is signed out (as with a new password); this one stays signed in.
      if (action === "remove-email") { await pool.query("delete from tutors where id = 'tutor'"); setCookie(req, res, "tutor", await nextRound(pool, "tutor")); return send(res, 200, { ok: true }); }
      const email = cleanEmail(b.email), bad = pwBad(b.next);
      if (!EMAIL.test(email)) return send(res, 400, { error: "bad_email" });
      if (bad) return send(res, 400, { error: "password_" + bad });
      try {
        await pool.query("insert into tutors (id, email, pass, name) values ('tutor', $1, $2, '') on conflict (id) do update set email = $1, pass = $2", [email, await hash(b.next)]);
      } catch (e) { if (e.code === "23505") return send(res, 409, { error: "taken" }); throw e; }
      setCookie(req, res, "tutor", await nextRound(pool, "tutor"));
      return send(res, 200, { ok: true, email });
    }
    if (!okTutorId(me)) return send(res, 400, { error: "first_tutor" });      // the first tutor's password is set on the server
    if (action === "verify-send") {                                           // the confirmation link again: no password needed
      const t = (await pool.query("select id, email, verified_at from tutors where id = $1", [me])).rows[0];
      if (!t) return send(res, 401, { error: "signed_out" });
      if (t.verified_at) return send(res, 200, { ok: true, already: true });
      if (!(await limited(pool, "verify", me, 5, 60))) return send(res, 429, { error: "too_many" });
      return send(res, 200, { ok: true, sent: sendVerify(t), to: t.email });
    }
    const t = (await pool.query("select pass from tutors where id = $1", [me])).rows[0];
    if (!t) return send(res, 401, { error: "signed_out" });
    const again = await attempt(pool, "tutor", ipOf(req), 8, async () => ((await check(String(b.password || ""), t.pass)) ? true : null));
    if (again.blocked) return send(res, 429, { error: "too_many" });
    if (!again.got) return send(res, 401, { error: "wrong" });

    if (action === "password") {
      const bad = pwBad(b.next); if (bad) return send(res, 400, { error: "password_" + bad });
      await pool.query("update tutors set pass = $2 where id = $1", [me, await hash(b.next)]);
      setCookie(req, res, me, await nextRound(pool, me));            // every other device signs out; this one stays in
      return send(res, 200, { ok: true });
    }
    if (action === "delete") {
      const c = await pool.connect();
      try {
        await c.query("begin");
        // The account's students: those it has a record for, and those it made a link for (a record may since have been
        // changed or deleted, while the student's own things, messages and notifications are still kept under their id).
        const sids = (await c.query("select id from docs where owner = $1 and data->>'kind' = 'student' union select student_id from student_links where owner = $1", [me])).rows.map((r) => r.id);
        for (const q of STUDENT_ROWS) await c.query(q, [sids]);
        await c.query("delete from docs where owner = $1 or owner = $3 or (owner = 'sys' and id = $2)", [me, "calendar:" + me, "log:" + me]);
        // links the account made, whatever has become of the student's record since
        await c.query("delete from student_links where owner = $1", [me]);
        // kept drafts, AI answers running, the AI cost of each month, and the daily AI counters
        await c.query("delete from docs where (owner in ('job', 'aicall') and split_part(id, '|', 1) = $1) or (owner = 'usage' and split_part(id, '|', 2) = $1) or (owner = 'sys' and id = any($2))",
          [me, ["drafts:", "tidy:", "order:"].map((k) => k + me)]);
        // their public page's address, and the note of when they were last told of a request from it
        await c.query("delete from docs where (owner = 'tpage' and data->>'owner' = $1) or (owner = 'talklog' and id = $2)", [me, me + "|lead"]);
        await c.query("delete from login_fails where kind = 'verify' and ip = $1", [me]);
        await c.query("delete from push_tokens where who = $1", [me]);
        await c.query("delete from tutors where id = $1", [me]);
        await c.query("commit");
      } catch (e) { try { await c.query("rollback"); } catch (e2) {} throw e; } finally { c.release(); }
      setCookie(req, res, null);
      return send(res, 200, { deleted: true });
    }
    return send(res, 400, { error: "bad_action" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
module.exports.check = check;
module.exports.hash = hash;
