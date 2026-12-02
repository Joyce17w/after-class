// GET: is this browser signed in?  POST {password}: sign in.  DELETE: sign out.
const { db, who, setCookie, whichStudent, send, same, ownRequest, isSetUp, ipOf, tooManyTries, countTry } = require("./_lib");

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  if (req.method === "GET") return send(res, 200, { app: "after-class", ready: isSetUp(), signedIn: !!who(req), student: !!whichStudent(req) });
  if (req.method === "DELETE") { setCookie(req, res, null); return send(res, 200, { signedIn: false }); }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!isSetUp()) return send(res, 503, { error: "not_set_up" });
  try {
    const pool = await db();
    const ip = ipOf(req);
    if (await tooManyTries(pool, "tutor", ip, 8, 60)) return send(res, 429, { error: "too_many" });
    const given = String((req.body && req.body.password) || "");
    if (!given || !same(given, process.env.TUTOR_PASSWORD)) {
      await countTry(pool, "tutor", ip);
      return send(res, 401, { error: "wrong" });
    }
    setCookie(req, res, "tutor");
    return send(res, 200, { signedIn: true });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
