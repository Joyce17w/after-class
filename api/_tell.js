// The iPhone app tells the server where to send this person's notifications.
// POST {token, side}   remember this phone for the signed-in tutor (side "tutor") or student (side "student")
// DELETE {token}       forget this phone (on sign-out, or when notifications are turned off)
const { db, send, ownRequest, who, live, currentStudent } = require("./_lib");

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  const token = String((req.body && req.body.token) || "").toLowerCase();
  if (!/^[0-9a-f]{64,200}$/.test(token)) return send(res, 400, { error: "bad_request" });
  try {
    const pool = await db(req);
    if (req.method === "DELETE") { await pool.query("delete from push_tokens where token = $1", [token]); return send(res, 200, { ok: true }); }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    let name = "";
    if (req.body.side === "tutor") { if (who(req) && (await live(pool, req))) name = who(req); }      // "tutor", or an account id
    else { const me = await currentStudent(pool, req); if (me && !me.admin) name = "s:" + me.id; }
    if (!name) return send(res, 401, { error: "signed_out" });
    await pool.query("insert into push_tokens (token, who) values ($1, $2) on conflict (token) do update set who = excluded.who, updated_at = now()", [token, name]);
    await pool.query("delete from push_tokens where who = $1 and token not in (select token from push_tokens where who = $1 order by updated_at desc limit 8)", [name]);
    return send(res, 200, { ok: true });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
