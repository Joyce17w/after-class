// The tutor's side of a student's page.
// GET ?student=    the student's link (if any) and what they've been doing
// POST ?student=   make a link, or replace it with a new one (the old one stops working)
// DELETE ?student= turn the link off
const crypto = require("crypto");
const { db, send, guard, studentOwner } = require("./_lib");
const duo = require("./_duo");

module.exports = async (req, res) => {
  if (!guard(req, res)) return;
  const id = String((req.query && req.query.student) || "");
  if (!id || id.length > 200) return send(res, 400, { error: "bad_id" });
  try {
    const pool = await db();
    if (req.method === "POST") {
      const token = crypto.randomBytes(24).toString("base64url");
      await pool.query("insert into student_links (student_id, token) values ($1, $2) on conflict (student_id) do update set token = excluded.token, created_at = now()", [id, token]);
      return send(res, 200, { token });
    }
    if (req.method === "DELETE") {
      await pool.query("delete from student_links where student_id = $1", [id]);
      return send(res, 200, { token: null });
    }
    if (req.method !== "GET") return send(res, 405, { error: "method" });
    const link = await pool.query("select token from student_links where student_id = $1", [id]);
    // Bring a connected Duolingo profile up to date if it was last checked a while ago.
    try { const d = await duo.read(pool, id); if (d && Date.now() - (d.at || 0) > 3 * 3600e3) await duo.sync(pool, id, ""); } catch (e) {}
    const own = await pool.query("select id, data, updated_at from docs where owner = $1", [studentOwner(id)]);
    const mine = {};
    own.rows.forEach((r) => { mine[r.id] = r.data; });
    return send(res, 200, { token: link.rows[0] ? link.rows[0].token : null, own: mine });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
