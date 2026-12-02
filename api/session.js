// GET: is this browser signed in?  POST {password}: sign in.  DELETE: sign out.
const { db, who, setCookie, whichStudent, send, same, ownRequest, isSetUp, ipOf, attempt } = require("./_lib");

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  if (req.method === "GET") return send(res, 200, { app: "after-class", ready: isSetUp(), signedIn: !!who(req), student: !!whichStudent(req) });
  if (req.method === "DELETE") { setCookie(req, res, null); return send(res, 200, { signedIn: false }); }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!isSetUp()) return send(res, 503, { error: "not_set_up" });
  try {
    const pool = await db();
    const given = String((req.body && req.body.password) || "");
    const r = await attempt(pool, "tutor", ipOf(req), 8, async () => (given && same(given, process.env.TUTOR_PASSWORD) ? true : null));
    if (r.blocked) return send(res, 429, { error: "too_many" });
    if (!r.got) return send(res, 401, { error: "wrong" });
    setCookie(req, res, "tutor");
    return send(res, 200, { signedIn: true });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
