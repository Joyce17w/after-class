// The tutor's students, sheets and settings, one row each.
// GET: everything.  PUT ?id= {data}: save one.  DELETE ?id=: remove one.
const { db, send, guard, live } = require("./_lib");

module.exports = async (req, res) => {
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    if (req.method === "GET") {
      const { rows } = await pool.query("select id, data from docs where owner = $1", [me]);
      return send(res, 200, { docs: rows });
    }
    const id = String((req.query && req.query.id) || "");
    if (!id || id.length > 200) return send(res, 400, { error: "bad_id" });
    if (req.method === "PUT") {
      const data = req.body && req.body.data;
      if (!data || typeof data !== "object" || Array.isArray(data)) return send(res, 400, { error: "bad_data" });
      await pool.query(
        "insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()",
        [me, id, JSON.stringify(data)]);
      return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE") {
      const gone = await pool.query("delete from docs where owner = $1 and id = $2 returning data->>'kind' as kind", [me, id]);
      // Deleting a student also closes their side and removes everything they kept there.
      if (gone.rows[0] && gone.rows[0].kind === "student") {
        await pool.query("delete from student_links where student_id = $1", [id]);
        await pool.query("delete from docs where owner = $1", ["s:" + id]);
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: "method" });
  } catch (e) { return send(res, e.code === "not_set_up" ? 503 : 500, { error: e.code === "not_set_up" ? "not_set_up" : "failed" }); }
};
