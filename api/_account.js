// Tutor accounts: anyone can make one with an email and a password. (The first tutor signs in with TUTOR_PASSWORD
// as before and has no row here; their id is "tutor".) Accounts exist only in the real space, never in the demo.
//
// POST /api/account {action: "signup", email, password, name}   make an account and sign this browser in
// POST /api/account {action: "signin", email, password}          sign in
// POST /api/account {action: "password", password, next}        change the password; every other device is signed out
// POST /api/account {action: "delete", password}                 delete the account and everything in it, for good
// POST /api/account {action: "forgot", email}                     email a link to choose a new password (same answer either way)
// POST /api/account {action: "reset", token, next}               choose a new password with that link; every device is signed out
// GET  /api/account                                              who is signed in: {email, name}
// GET  /api/account?export=1                                     everything the account holds, as one JSON file
//
// Kept about a tutor: their email, the name they give, and a salted scrypt hash of their password. Nothing else.
const crypto = require("crypto");
const { db, send, who, live, setCookie, ownRequest, isDemo, ipOf, attempt, okTutorId, nextRound, round, spaceOk, same } = require("./_lib");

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
  if (isDemo(req) || !spaceOk(req)) return send(res, 400, { error: "demo" });
  if (!process.env.SESSION_SECRET) return send(res, 503, { error: "not_set_up" });
  try {
    const pool = await db(req, "real");
    const me = who(req), signed = me && (await live(pool, req));
    if (req.method === "GET") {
      if (!signed) return send(res, 401, { error: "signed_out" });
      if (me === "tutor") return send(res, 200, { first: true, email: pool.demo ? null : ((await pool.query("select email from tutors where id = 'tutor'")).rows[0] || {}).email || null, usage: pool.demo ? null : await require("./_usage").summary(pool).catch(() => null) });
      const t = (await pool.query("select email, name from tutors where id = $1", [me])).rows[0];
      if (!t) return send(res, 401, { error: "signed_out" });
      if (req.query && req.query.export) {
        const mine = (await pool.query("select id, data from docs where owner = $1", [me])).rows;
        const sids = mine.filter((r) => r.data && r.data.kind === "student").map((r) => r.id);
        const theirs = (await pool.query("select owner, id, data from docs where owner = any(select 's:' || x from unnest($1::text[]) x) or (owner = 'talk' and id = any($1))", [sids])).rows;
        res.setHeader("Content-Disposition", 'attachment; filename="kewai-export.json"');
        return send(res, 200, { exported: new Date().toISOString(), account: { email: t.email, name: t.name }, records: mine,
          students: theirs.map((r) => ({ student: r.owner === "talk" ? r.id : r.owner.slice(2), kind: r.owner === "talk" ? "messages" : r.id, data: r.owner === "talk" ? { items: (r.data && r.data.items) || [] } : r.data })) });
      }
      return send(res, 200, { email: t.email, name: t.name });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    const b = req.body && typeof req.body === "object" ? req.body : {}, action = String(b.action || "");

    if (action === "signup") {
      const email = cleanEmail(b.email), name = cleanName(b.name), bad = pwBad(b.password);
      if (!EMAIL.test(email)) return send(res, 400, { error: "bad_email" });
      if (bad) return send(res, 400, { error: "password_" + bad });
      // A handful of new accounts per address an hour, so nobody can fill the database from one place.
      const ip = ipOf(req), recent = (await pool.query("select count(*)::int as n from login_fails where kind = 'signup' and ip = $1 and at > now() - interval '1 hour'", [ip])).rows[0].n;
      if (recent >= 5) return send(res, 429, { error: "too_many" });
      await pool.query("insert into login_fails (kind, ip) values ('signup', $1)", [ip]);
      const id = newId(), pass = await hash(b.password);
      const r = await pool.query("insert into tutors (id, email, pass, name) values ($1, $2, $3, $4) on conflict (email) do nothing returning id", [id, email, pass, name]);
      if (!r.rows[0]) return send(res, 409, { error: "taken" });
      if (name) await pool.query("insert into docs (owner, id, data) values ($1, 'settings', $2) on conflict (owner, id) do nothing", [id, JSON.stringify({ id: "settings", kind: "settings", tutorName: name })]);
      setCookie(req, res, id, 0);
      return send(res, 200, { signedIn: true });
    }

    if (action === "forgot") {
      const email = cleanEmail(b.email), talk = require("./_talk");
      // Counted per address like a wrong sign-in, and the answer is the same whether or not the email has an account.
      const r = await attempt(pool, "reset", ipOf(req), 5, async () => null);
      if (r.blocked) return send(res, 429, { error: "too_many" });
      const t = EMAIL.test(email) ? (await pool.query("select id, pass, name from tutors where email = $1", [email])).rows[0] : null;
      if (t && talk.mailOn()) {
        const url = String(process.env.PUBLIC_URL || "https://kewai.app").replace(/\/+$/, "") + "/#reset=" + resetToken(t.id, t.pass);
        await talk.email(email, "kewai", "", "Choose a new kewai password", "Someone asked to choose a new password for your kewai account. If it was you, open this link within an hour:\n\n" + url + "\n\nIf it wasn't you, ignore this email: nothing changes.",
          talk.wrap('<p style="margin:0 0 16px">Someone asked to choose a new password for your kewai account. If it was you, this link works for an hour:</p>' + talk.button(url, "Choose a new password"),
            "If it wasn't you, ignore this email: nothing changes."), "reset-" + crypto.randomBytes(6).toString("hex"));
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
      await pool.query("update tutors set pass = $2 where id = $1", [id, await hash(b.next)]);
      setCookie(req, res, id, await nextRound(pool, id));           // every device signs out; this one is signed in with the new password
      return send(res, 200, { signedIn: true });
    }

    if (action === "signin") {
      const email = cleanEmail(b.email), pw = String(b.password || "");
      // Wrong tries are counted with the first tutor's sign-in, per address.
      const r = await attempt(pool, "tutor", ipOf(req), 8, async (client) => {
        const t = EMAIL.test(email) && pw.length <= MAX ? (await client.query("select id, pass, round from tutors where email = $1", [email])).rows[0] : null;
        const ok = await check(pw, t && t.pass);
        return ok && t ? t : null;
      });
      if (r.blocked) return send(res, 429, { error: "too_many" });
      if (!r.got) return send(res, 401, { error: "wrong" });
      // The first tutor can also sign in with an email: they are still "tutor", with the server password's cookie.
      setCookie(req, res, r.got.id, r.got.id === "tutor" ? await round(pool, true) : r.got.round);
      return send(res, 200, { signedIn: true });
    }

    // The rest need the account itself, signed in, and its password again.
    if (!signed) return send(res, 401, { error: "signed_out" });
    // The first tutor adds (or changes, or removes) an email sign-in, confirming with the server password.
    if (me === "tutor" && (action === "add-email" || action === "remove-email") && !pool.demo) {
      const pass = process.env.TUTOR_PASSWORD || "";
      const ok = await attempt(pool, "tutor", ipOf(req), 8, async () => (pass && same(String(b.password || ""), pass) ? true : null));
      if (ok.blocked) return send(res, 429, { error: "too_many" });
      if (!ok.got) return send(res, 401, { error: "wrong" });
      if (action === "remove-email") { await pool.query("delete from tutors where id = 'tutor'"); return send(res, 200, { ok: true }); }
      const email = cleanEmail(b.email), bad = pwBad(b.next);
      if (!EMAIL.test(email)) return send(res, 400, { error: "bad_email" });
      if (bad) return send(res, 400, { error: "password_" + bad });
      try {
        await pool.query("insert into tutors (id, email, pass, name) values ('tutor', $1, $2, '') on conflict (id) do update set email = $1, pass = $2", [email, await hash(b.next)]);
      } catch (e) { if (e.code === "23505") return send(res, 409, { error: "taken" }); throw e; }
      return send(res, 200, { ok: true, email });
    }
    if (!okTutorId(me)) return send(res, 400, { error: "first_tutor" });      // the first tutor's password is set on the server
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
        const sids = (await c.query("select id from docs where owner = $1 and data->>'kind' = 'student'", [me])).rows.map((r) => r.id);
        for (const q of STUDENT_ROWS) await c.query(q, [sids]);
        await c.query("delete from docs where owner = $1 or owner = $3 or (owner = 'sys' and id = $2)", [me, "calendar:" + me, "log:" + me]);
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
