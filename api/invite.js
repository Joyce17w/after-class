// The tutor's side of a student's page.
// GET ?student=    the student's link (if any) and what they've been doing
// POST ?student=   make a link, or replace it with a new one (the old one stops working)
// DELETE ?student= turn the link off
const crypto = require("crypto");
const { db, send, guard, live, studentOwner, newCode, okSlug, giveSlug } = require("./_lib");
const { KNOWN } = require("./_shape");
const duo = require("./_duo");

module.exports = async (req, res) => {
  if (!guard(req, res)) return;
  const id = String((req.query && req.query.student) || "");
  if (!id || id.length > 200) return send(res, 400, { error: "bad_id" });
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    if (id === "_all") {      // every student's notes to the tutor, for the tutor's Today page
      if (req.method !== "GET") return send(res, 405, { error: "method" });
      const all = await pool.query("select owner, data from docs where id = 'notes' and owner like 's:%'");
      const notes = Object.create(null);
      all.rows.forEach((r) => { notes[r.owner.slice(2)] = (r.data && Array.isArray(r.data.items) ? r.data.items : []).filter((n) => n && typeof n === "object").slice(0, 20); });
      return send(res, 200, { notes });
    }
    if (req.method === "POST") {
      const token = crypto.randomBytes(24).toString("base64url");
      // A new link replaces the old one; the sign-in code is replaced with it.
      const code = newCode();
      await pool.query("insert into student_links (student_id, token, code) values ($1, $2, $3) on conflict (student_id) do update set token = excluded.token, code = excluded.code, created_at = now()", [id, token, code]);
      const cur = await pool.query("select slug from student_links where student_id = $1", [id]);
      return send(res, 200, { token, code, slug: (cur.rows[0] && cur.rows[0].slug) || await giveSlug(pool, id) });
    }
    if (req.method === "PUT") {      // change the student's short address
      const slug = String((req.body && req.body.slug) || "").trim().toLowerCase();
      if (!okSlug(slug)) return send(res, 400, { error: "bad_slug" });
      const taken = await pool.query("select 1 from student_links where slug = $1 and student_id <> $2", [slug, id]);
      if (taken.rows[0]) return send(res, 409, { error: "taken" });
      const r = await pool.query("update student_links set slug = $2 where student_id = $1", [id, slug]);
      return r.rowCount ? send(res, 200, { slug }) : send(res, 404, { error: "no_link" });
    }
    if (req.method === "DELETE") {
      await pool.query("delete from student_links where student_id = $1", [id]);
      return send(res, 200, { token: null, code: null });
    }
    if (req.method !== "GET") return send(res, 405, { error: "method" });
    const link = await pool.query("select token, code, slug from student_links where student_id = $1", [id]);
    if (link.rows[0] && !link.rows[0].slug) link.rows[0].slug = await giveSlug(pool, id);
    if (link.rows[0] && !link.rows[0].code) {      // links made before codes existed
      link.rows[0].code = newCode();
      await pool.query("update student_links set code = $2 where student_id = $1", [id, link.rows[0].code]);
    }
    // Bring a connected Duolingo profile up to date if it was last checked a while ago.
    try { const d = await duo.read(pool, id); if (d && Date.now() - (d.at || 0) > 3 * 3600e3) await duo.sync(pool, id, ""); } catch (e) {}
    const own = await pool.query("select id, data from docs where owner = $1 and id = any($2)", [studentOwner(id), KNOWN]);
    const mine = Object.create(null);
    own.rows.forEach((r) => { mine[r.id] = r.data; });
    return send(res, 200, { token: link.rows[0] ? link.rows[0].token : null, code: link.rows[0] ? link.rows[0].code : null, slug: link.rows[0] ? link.rows[0].slug : null, own: mine });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
