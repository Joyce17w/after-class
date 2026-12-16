// GET: is this browser signed in?  POST {password}: sign in.  DELETE: sign out.
const { seedDemo } = require("./_demo");
const { isDemo, setSpace, demoOn, db, who, setCookie, whichStudent, send, same, ownRequest, isSetUp, ipOf, attempt, live, round, nextRound, verified } = require("./_lib");

module.exports = async (req, res) => {
  if (req.query && req.query.route === "push") return require("./_tell")(req, res);
  if (req.query && req.query.route === "account") return require("./_account")(req, res);      // /api/account: tutors with their own accounts      // /api/push arrives here (vercel.json): the plan allows twelve functions
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  if (req.method === "GET") {
    let signedIn = !!who(req), unverified;
    if (signedIn && isSetUp()) { try { const pool = await db(req); signedIn = await live(pool, req);       // signed out everywhere since this cookie was made?
      // a tutor with their own account who hasn't confirmed their email yet: the page says what that holds back
      if (signedIn && !(await verified(pool, who(req)))) unverified = true; } catch (e) {} }
    // `me`: which tutor this browser is signed in as. The page sends it back with every request (X-Tutor), so a page
    // left open while another account signs in on this browser can't save into that account.
    return send(res, 200, { app: "after-class", ready: isSetUp(), signedIn, me: signedIn ? who(req) : undefined, unverified, student: !!whichStudent(req), demo: isDemo(req) || undefined });
  }
  // (the space marker stays while a student is signed in to the same space on this browser, so their side is not signed out too)
  if (req.method === "DELETE") { setCookie(req, res, null); if (!whichStudent(req)) setSpace(req, res, ""); return send(res, 200, { signedIn: false }); }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!isSetUp()) return send(res, 503, { error: "not_set_up" });
  try {
    let pool = await db(req);
    if (req.body && req.body.everywhere === true) {        // "Sign out on every device": needs a live session, and ends them all
      if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
      if (!isDemo(req)) await nextRound(pool, who(req));            // the demo is shared by strangers: there it signs out this browser only
      setCookie(req, res, null); if (!whichStudent(req)) setSpace(req, res, "");
      return send(res, 200, { signedIn: false });
    }
    const given = String((req.body && req.body.password) || "");
    // Wrong tries are counted in one place whichever space the password is for. The demo password opens only the demo space.
    const r = await attempt(await db(req, "real"), "tutor", ipOf(req), 8, async () => (!given ? null : same(given, process.env.TUTOR_PASSWORD) ? "real" : demoOn() && same(given, process.env.DEMO_PASSWORD) ? "demo" : null));
    if (r.blocked) return send(res, 429, { error: "too_many" });
    if (!r.got) return send(res, 401, { error: "wrong" });
    setSpace(req, res, r.got);
    pool = await db(req);
    if (r.got === "demo") await seedDemo(pool);
    setCookie(req, res, "tutor", await round(pool, true));
    return send(res, 200, { signedIn: true, me: "tutor", demo: r.got === "demo" || undefined });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
