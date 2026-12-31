// The tutor's side of a student's page.
// GET ?student=    the student's link (if any) and what they've been doing
// POST ?student=   make a link, or replace it with a new one (the old one stops working)
// DELETE ?student= turn the link off
const crypto = require("crypto");
const { db, send, guard, live, studentOwner, newCode, okSlug, giveSlug, ownsStudent, studentIdTaken } = require("./_lib");
const { KNOWN } = require("./_shape");
const duo = require("./_duo");

module.exports = async (req, res) => {
  const me = guard(req, res); if (!me) return;
  const id = String((req.query && req.query.student) || "");
  if (!id || id.length > 200) return send(res, 400, { error: "bad_id" });
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    if (id === "_all") {      // every student's notes to the tutor, for the tutor's Today page
      if (req.method !== "GET") return send(res, 405, { error: "method" });
      // only this tutor's students
      const all = await pool.query("select n.owner, n.data from docs n where n.id = 'notes' and n.owner like 's:%' and exists (select 1 from docs s where s.owner = $1 and 's:' || s.id = n.owner and s.data->>'kind' = 'student')", [me]);
      const notes = Object.create(null);
      all.rows.forEach((r) => { notes[r.owner.slice(2)] = (r.data && Array.isArray(r.data.items) ? r.data.items : []).filter((n) => n && typeof n === "object").slice(0, 20); });
      // and, for the Students list: who has a page, when they last opened it, and the last day they practised
      const act = await pool.query(
        `select s.id, (select 1 from student_links k where k.student_id = s.id) as link,
                (select (d.data->>'at')::bigint from docs d where d.owner = 's:' || s.id and d.id = 'seen') as opened,
                (select max(k) from docs d, jsonb_object_keys(case when jsonb_typeof(d.data->'days') = 'object' then d.data->'days' else '{}'::jsonb end) k where d.owner = 's:' || s.id and d.id = 'progress') as practised
           from docs s where s.owner = $1 and s.data->>'kind' = 'student'`, [me]);
      const activity = Object.create(null);
      act.rows.forEach((r) => { activity[r.id] = { link: !!r.link, opened: Number(r.opened) || 0, practised: /^\d{4}-\d{2}-\d{2}$/.test(r.practised || "") ? r.practised : "" }; });
      return send(res, 200, { notes, activity });
    }
    // Everything below is about one student, who must be this tutor's.
    if (!(await ownsStudent(pool, me, id))) return send(res, 404, { error: "no_student" });
    if (await studentIdTaken(pool, me, id)) return send(res, 409, { error: "id_taken" });
    if (req.method === "POST") {
      const token = crypto.randomBytes(24).toString("base64url");
      // A new link replaces the old one; the sign-in code is replaced with it.
      const code = newCode();
      await pool.query("insert into student_links (student_id, token, code, owner) values ($1, $2, $3, $4) on conflict (student_id) do update set token = excluded.token, code = excluded.code, created_at = now() where student_links.owner = excluded.owner", [id, token, code, me]);
      const cur = await pool.query("select slug from student_links where student_id = $1", [id]);
      return send(res, 200, { token, code, slug: (cur.rows[0] && cur.rows[0].slug) || await giveSlug(pool, id, me) });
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
    if (link.rows[0] && !link.rows[0].slug) link.rows[0].slug = await giveSlug(pool, id, me);
    if (link.rows[0] && !link.rows[0].code) {      // links made before codes existed
      link.rows[0].code = newCode();
      await pool.query("update student_links set code = $2 where student_id = $1", [id, link.rows[0].code]);
    }
    // Bring a connected Duolingo profile up to date if it was last checked a while ago.
    try { const d = await duo.read(pool, id); if (d && Date.now() - (d.at || 0) > 3 * 3600e3) await duo.sync(pool, id, ""); } catch (e) {}
    const own = await pool.query("select id, data from docs where owner = $1 and id = any($2)", [studentOwner(id), KNOWN]);
    const mine = Object.create(null);
    own.rows.forEach((r) => { mine[r.id] = r.data; });
    const seen = await pool.query("select (data->>'at')::bigint as at from docs where owner = $1 and id = 'seen'", [studentOwner(id)]);
    return send(res, 200, { opened: (seen.rows[0] && Number(seen.rows[0].at)) || 0, token: link.rows[0] ? link.rows[0].token : null, code: link.rows[0] ? link.rows[0].code : null, slug: link.rows[0] ? link.rows[0].slug : null, own: mine });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
