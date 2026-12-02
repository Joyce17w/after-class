// A student's side.
// POST {token} or {code}   open it with the link, or the sign-in code, the tutor gave them
// GET                      their name, the sheets the tutor has shared, and their own things
// PUT ?doc= {data}         save one of their own things: cards, progress, duo or notes
// DELETE                   sign this browser out
// The tutor can open any student's side with ?as=<student id>: the same view, plus the sheets not yet shared,
// and PUT ?doc=share {id, shared} to put a sheet on, or take it off, the student's side.
// A student never receives the tutor's class notes, plans, or notes about them.
const { db, send, acting, live, setStudent, studentOwner, ownRequest, stampOk, ipOf, attempt } = require("./_lib");
const { SHAPE, LIMIT, KNOWN, mergeProgress } = require("./_shape");

module.exports = async (req, res) => {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  try {
    const pool = await db();
    if (req.method === "POST") {
      const token = String((req.body && req.body.token) || "");
      const code = String((req.body && req.body.code) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (token) {
        if (token.length < 20 || token.length > 100) return send(res, 401, { error: "bad_link" });
        const { rows } = await pool.query("select student_id, slug from student_links where token = $1", [token]);
        if (!rows[0]) return send(res, 401, { error: "bad_link" });
        setStudent(req, res, rows[0].student_id, token);
        return send(res, 200, { ok: true, slug: rows[0].slug || "" });
      }
      // A typed code is short, so wrong tries are counted.
      const r = await attempt(pool, "student", ipOf(req), 12, async (client) => {
        if (code.length !== 8) return null;
        const found = await client.query("select student_id, slug, token from student_links where code = $1", [code]);
        return found.rows[0] || null;
      });
      if (r.blocked) return send(res, 429, { error: "too_many" });
      if (!r.got) return send(res, 401, { error: "bad_code" });
      setStudent(req, res, r.got.student_id, r.got.token);
      return send(res, 200, { ok: true, slug: r.got.slug || "" });
    }
    if (req.method === "DELETE") { setStudent(req, res, null); return send(res, 200, { ok: true }); }
    const me = acting(req);
    if (!me || (me.admin && !(await live(pool, req)))) return send(res, 401, { error: "signed_out" });
    const id = me.id;
    // The student must still exist and, for the student, their side must still be switched on.
    const on = await pool.query("select slug, token from student_links where student_id = $1", [id]);
    // Someone else's address on a shared phone: ask for the code instead of showing the wrong student's page.
    const want = String((req.query && req.query.slug) || "");
    if (want && !me.admin && on.rows[0] && on.rows[0].slug !== want) return send(res, 401, { error: "other_student" });
    const st = await pool.query("select data from docs where owner = 'tutor' and id = $1 and data->>'kind' = 'student'", [id]);
    if (!st.rows[0]) return send(res, me.admin ? 404 : 401, { error: "link_off" });
    // The student's side must be switched on, and their browser must have come in through the link that is current now.
    if (!me.admin && (!on.rows[0] || !stampOk(req, on.rows[0].token))) { setStudent(req, res, null); return send(res, 401, { error: "link_off" }); }
    const owner = studentOwner(id);

    if (req.method === "GET") {
      const s = st.rows[0].data;
      const set = await pool.query("select data from docs where owner = 'tutor' and id = 'settings'");
      const t = (set.rows[0] && set.rows[0].data) || {};
      const ls = await pool.query(
        "select id, data from docs where owner = 'tutor' and data->>'kind' = 'lesson' and data->>'studentId' = $1 and coalesce(data->>'prep', '') <> 'true' and coalesce(data->>'example', '') <> 'true'", [id]);
      const own = await pool.query("select id, data, (extract(epoch from updated_at) * 1000)::bigint as ver from docs where owner = $1 and id = any($2)", [owner, KNOWN]);
      const mine = Object.create(null), ver = Object.create(null);
      own.rows.forEach((r) => { mine[r.id] = r.data; ver[r.id] = Number(r.ver); });
      const sheet = (r) => ({ id: r.id, date: r.data.date || "", extra: r.data.extra === true, review: r.data.review || {} });
      const byDate = (a, b) => (a.date < b.date ? 1 : -1);
      const out = {
        student: { name: s.name || "", script: s.script || "simplified", pinyin: s.pinyin || "all" },
        tutor: { brand: t.brand || "", signoff: t.signoff || "", accent: t.accent || "ink" },
        sheets: ls.rows.filter((r) => r.data.shared === true).map(sheet).sort(byDate),
        classes: (() => { const okT = (t) => /^\d{2}:\d{2}$/.test(t || ""), okD = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""), list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && okT(x.time)).slice(0, 40);
          const one = (x) => ({ time: x.time, mins: Math.min(600, Math.max(5, +x.mins || 60)), where: x.where === "person" ? "person" : "online", place: String(x.place || (x.where === "person" ? s.usual : "") || "").slice(0, 300) });
          return { tz: typeof t.tz === "string" ? t.tz.slice(0, 60) : "", slots: list(s.slots).filter((x) => +x.day >= 0 && +x.day <= 6).map((x) => Object.assign(one(x), { day: +x.day, since: okD(x.since) ? x.since : "" })),
            extras: list(s.extras).filter((x) => okD(x.date)).map((x) => Object.assign(one(x), { date: x.date })), skips: (Array.isArray(s.skips) ? s.skips : []).filter(okD).slice(-80) }; })(),
        own: mine,
        ver,                                                   // when each record last changed, so a stale copy is never saved over a newer one
        slug: (on.rows[0] && on.rows[0].slug) || "",
        replies: Object.fromEntries(Object.entries(s.replies && typeof s.replies === "object" && !Array.isArray(s.replies) ? s.replies : {}).slice(-80)
          .filter(([k, v]) => /^[A-Za-z0-9-]{1,40}$/.test(k) && v && typeof v === "object").map(([k, v]) => [String(k).slice(0, 40), { text: String(v.text || "").slice(0, 1000), seen: v.seen === true, at: Number(v.at) || 0 }])),
      };
      if (me.admin) { out.admin = true; out.live = !!on.rows[0]; out.hidden = ls.rows.filter((r) => r.data.shared !== true && r.data.review).map(sheet).sort(byDate); }
      return send(res, 200, out);
    }
    if (req.method === "PUT") {
      const doc = String((req.query && req.query.doc) || "");
      const data = req.body && req.body.data;
      if (doc === "share" && me.admin) {
        const r = await pool.query("update docs set data = jsonb_set(data, '{shared}', $3::jsonb), updated_at = now() where owner = 'tutor' and id = $1 and data->>'kind' = 'lesson' and data->>'studentId' = $2",
          [String((data && data.id) || ""), id, data && data.shared ? "true" : "false"]);
        return send(res, r.rowCount ? 200 : 404, { ok: !!r.rowCount });
      }
      // Only the named records exist; "constructor" and the like are not record names.
      if (!Object.prototype.hasOwnProperty.call(LIMIT, doc) || !data || typeof data !== "object" || Array.isArray(data)) return send(res, 400, { error: "bad_request" });
      if (Buffer.byteLength(JSON.stringify(data)) > 4e6) return send(res, 413, { error: "too_big" });
      // The outline must be right before anything is saved, so a garbled request can't wipe a record.
      const lists = { cards: ["items"], notes: ["items"], duo: ["entries"] }[doc] || [];
      const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
      if (lists.some((k) => !Array.isArray(data[k])) || (doc === "progress" && (!isMap(data.box) || !isMap(data.days)))) return send(res, 400, { error: "bad_request" });
      let shaped = SHAPE[doc](data);                           // rebuilt into the expected shape; anything else is dropped
      const cur = await pool.query("select data, (extract(epoch from updated_at) * 1000)::bigint as ver from docs where owner = $1 and id = $2", [owner, doc]);
      const base = Number(req.body.base);
      if (doc === "progress" && cur.rows[0]) shaped = mergeProgress(cur.rows[0].data, shaped);
      else if (cur.rows[0] && Number.isFinite(base) && Number(cur.rows[0].ver) > base + 5) return send(res, 409, { error: "stale" });   // changed on another device since this copy was loaded
      const text = JSON.stringify(shaped);
      if (Buffer.byteLength(text) > LIMIT[doc]) return send(res, 413, { error: "too_big" });
      const w = await pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now() returning (extract(epoch from updated_at) * 1000)::bigint as ver", [owner, doc, text]);
      return send(res, 200, { ok: true, ver: Number(w.rows[0].ver) });
    }
    return send(res, 405, { error: "method" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
