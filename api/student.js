// A student's page.
// POST {token}        open the page with the link the tutor gave them
// GET                 their name, the sheets the tutor has shared, and their own things
// PUT ?doc= {data}    save one of their own things: cards, progress or duo
// A student never receives the tutor's class notes, plans, or notes about them.
const { db, send, whichStudent, setStudent, studentOwner, ownRequest } = require("./_lib");

const LIMIT = { cards: 300e3, progress: 400e3, duo: 2500e3 };

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  try {
    const pool = await db();
    if (req.method === "POST") {
      const token = String((req.body && req.body.token) || "");
      if (token.length < 20 || token.length > 100) return send(res, 401, { error: "bad_link" });
      const { rows } = await pool.query("select student_id from student_links where token = $1", [token]);
      if (!rows[0]) return send(res, 401, { error: "bad_link" });
      setStudent(req, res, rows[0].student_id);
      return send(res, 200, { ok: true });
    }
    const id = whichStudent(req);
    if (!id) return send(res, 401, { error: "signed_out" });
    // The link must still be switched on, and the student must still exist.
    const on = await pool.query("select 1 from student_links where student_id = $1", [id]);
    const st = await pool.query("select data from docs where owner = 'tutor' and id = $1 and data->>'kind' = 'student'", [id]);
    if (!on.rows[0] || !st.rows[0]) { setStudent(req, res, null); return send(res, 401, { error: "link_off" }); }
    const owner = studentOwner(id);

    if (req.method === "GET") {
      const s = st.rows[0].data;
      const set = await pool.query("select data from docs where owner = 'tutor' and id = 'settings'");
      const t = (set.rows[0] && set.rows[0].data) || {};
      const ls = await pool.query(
        "select id, data from docs where owner = 'tutor' and data->>'kind' = 'lesson' and data->>'studentId' = $1 and data->>'shared' = 'true' and coalesce(data->>'prep', '') <> 'true'", [id]);
      const own = await pool.query("select id, data from docs where owner = $1", [owner]);
      const mine = {};
      own.rows.forEach((r) => { mine[r.id] = r.data; });
      return send(res, 200, {
        student: { name: s.name || "", script: s.script || "simplified", pinyin: s.pinyin || "all" },
        tutor: { brand: t.brand || "", signoff: t.signoff || "", accent: t.accent || "ink" },
        sheets: ls.rows.map((r) => ({ id: r.id, date: r.data.date || "", review: r.data.review || {} }))
          .sort((a, b) => (a.date < b.date ? 1 : -1)),
        own: mine,
      });
    }
    if (req.method === "PUT") {
      const doc = String((req.query && req.query.doc) || "");
      const data = req.body && req.body.data;
      if (!LIMIT[doc] || !data || typeof data !== "object" || Array.isArray(data)) return send(res, 400, { error: "bad_request" });
      const text = JSON.stringify(data);
      if (text.length > LIMIT[doc]) return send(res, 413, { error: "too_big" });
      await pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [owner, doc, text]);
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: "method" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
