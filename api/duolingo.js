// A student's Duolingo connection.
// POST {username}   connect a public Duolingo profile by its username
// POST {}           check the connected profile again
// DELETE            disconnect
const { db, send, acting, ownRequest, stampOk } = require("./_lib");
const duo = require("./_duo");

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  const me = acting(req);
  if (!me) return send(res, 401, { error: "signed_out" });
  const id = me.id;
  try {
    const pool = await db();
    const on = await pool.query("select token from student_links where student_id = $1", [id]);
    if (!me.admin && (!on.rows[0] || !stampOk(req, on.rows[0].token))) return send(res, 401, { error: "link_off" });
    if (req.method === "DELETE") { await duo.drop(pool, id); return send(res, 200, { duo: null }); }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    const typed = req.body && req.body.username;
    let user = "";
    if (typed !== undefined && typed !== "") { user = duo.clean(typed); if (!user) return send(res, 400, { error: "bad_name" }); }
    const out = await duo.sync(pool, id, user);
    if (out.error) return send(res, { not_found: 404, not_connected: 400, slow_down: 429 }[out.error] || 502, { error: out.error });
    return send(res, 200, out);
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
