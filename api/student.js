// A student's side.
// POST {token} or {code}   open it with the link, or the sign-in code, the tutor gave them
// GET                      their name, the sheets the tutor has shared, and their own things
// PUT ?doc= {data}         save one of their own things: cards, progress, duo or notes
// DELETE                   sign this browser out
// The tutor can open any student's side with ?as=<student id>: the same view, plus the sheets not yet shared,
// and PUT ?doc=share {id, shared} to put a sheet on, or take it off, the student's side.
// A student never receives the tutor's class notes, plans, or notes about them.
const { seedDemo, demoCode } = require("./_demo");
const { notify } = require("./_push");
const { demoView, spaceOk, isDemo, setSpace, demoOn, feedKey, db, send, who, acting, live, setStudent, studentOwner, ownRequest, stampOk, ipOf, attempt } = require("./_lib");
const { SHAPE, LIMIT, KNOWN, mergeProgress, missedOf } = require("./_shape");
const talk = require("./_talk");
// A reply is not held up by an email that follows it (on the host, the request is kept alive until it has gone).
let waitUntil = (p) => p; try { waitUntil = require("@vercel/functions").waitUntil || waitUntil; } catch (e) {}

module.exports = async (req, res) => {
  if (req.query && req.query.route === "order") return require("./_order")(req, res);      // /api/order arrives here (vercel.json): the plan allows twelve functions
  if (req.query && req.query.route === "say") return require("./_say")(req, res);          // /api/say: Chinese read aloud by a neural voice
  if (req.query && req.query.route === "talk") return require("./_talk")(req, res);        // /api/talk: messages with a student or whoever pays
  if (req.query && req.query.route === "trial") return require("./_trial")(req, res);      // /api/trial: a tutor's public page and the requests it brings
  if (req.query && req.query.route === "ai") return require("./_ai")(req, res);            // a student's sheets for their own AI assistant: /api/ai, /mcp, /oauth/*
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  try {
    if (req.method === "POST") {
      // A link or code is looked for among the real students first, then in the demo space.
      const real = await db(req, "real"), demo = demoOn() ? await db(req, "demo") : null;
      const enter = (space, row) => { setSpace(req, res, space); setStudent(req, res, row.student_id, row.token); return send(res, 200, { ok: true, slug: row.slug || "" }); };
      const token = String((req.body && req.body.token) || "");
      const code = String((req.body && req.body.code) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (token) {
        if (token.length < 20 || token.length > 100) return send(res, 401, { error: "bad_link" });
        const q = "select student_id, slug, token from student_links where token = $1";
        const a = (await real.query(q, [token])).rows[0]; if (a) return enter("", a);
        const b = demo && (await demo.query(q, [token])).rows[0]; if (b) return enter("demo", b);
        return send(res, 401, { error: "bad_link" });
      }
      // A typed code is short, so wrong tries are counted.
      const r = await attempt(real, "student", ipOf(req), 12, async (client) => {
        if (code.length !== 8) return null;
        const q = "select student_id, slug, token from student_links where code = $1";
        const found = await client.query(q, [code]);
        if (found.rows[0]) return { space: "", row: found.rows[0] };
        if (!demo) return null;
        const dv = demoView(client);
        if (code === demoCode()) await seedDemo(dv);
        let d = await dv.query(q, [code]);
        // The demo student's code is written in the App Store review notes, so it must always work: if a visitor replaced
        // or switched off that student's link, the demo is put back to its starting state here and now.
        if (!d.rows[0] && code === demoCode()) { await seedDemo(dv, true); d = await dv.query(q, [code]); }
        return d.rows[0] ? { space: "demo", row: d.rows[0] } : null;
      });
      if (r.blocked) return send(res, 429, { error: "too_many" });
      if (!r.got) return send(res, 401, { error: "bad_code" });
      return enter(r.got.space, r.got.row);
    }
    if (req.method === "DELETE") { setStudent(req, res, null); if (!who(req)) setSpace(req, res, ""); return send(res, 200, { ok: true }); }
    const pool = await db(req);
    const me = acting(req);
    if (!spaceOk(req)) return send(res, 401, { error: "signed_out" });
    if (!me || (me.admin && !(await live(pool, req)))) return send(res, 401, { error: "signed_out" });
    const id = me.id;
    // The student must still exist and, for the student, their side must still be switched on.
    const on = await pool.query("select slug, token, owner from student_links where student_id = $1", [id]);
    // Whose student this is: a tutor may open only their own students; a student's link says which tutor they belong to.
    const tutor = me.admin ? me.owner : on.rows[0] ? on.rows[0].owner : null;
    if (!tutor || (me.admin && on.rows[0] && on.rows[0].owner !== tutor)) return send(res, me.admin ? 404 : 401, { error: "link_off" });
    // Someone else's address on a shared phone: ask for the code instead of showing the wrong student's page.
    const want = String((req.query && req.query.slug) || "");
    if (want && !me.admin && on.rows[0] && on.rows[0].slug !== want) return send(res, 401, { error: "other_student" });
    const st = await pool.query("select data from docs where owner = $2 and id = $1 and data->>'kind' = 'student'", [id, tutor]);
    if (!st.rows[0]) return send(res, me.admin ? 404 : 401, { error: "link_off" });
    // The student's side must be switched on, and their browser must have come in through the link that is current now.
    if (!me.admin && (!on.rows[0] || !stampOk(req, on.rows[0].token))) { setStudent(req, res, null); return send(res, 401, { error: "link_off" }); }
    const owner = studentOwner(id);

    if (req.method === "GET") {
      const s = st.rows[0].data;
      const set = await pool.query("select data from docs where owner = $1 and id = 'settings'", [tutor]);
      const t = (set.rows[0] && set.rows[0].data) || {};
      const ls = await pool.query(
        "select id, data from docs where owner = $2 and data->>'kind' = 'lesson' and data->>'studentId' = $1 and coalesce(data->>'prep', '') <> 'true' and coalesce(data->>'example', '') <> 'true'", [id, tutor]);
      const own = await pool.query("select id, data, (extract(epoch from updated_at) * 1000)::bigint as ver from docs where owner = $1 and id = any($2)", [owner, KNOWN]);
      const mine = Object.create(null), ver = Object.create(null);
      own.rows.forEach((r) => { mine[r.id] = r.data; ver[r.id] = Number(r.ver); });
      const sheet = (r) => ({ id: r.id, date: r.data.date || "", extra: r.data.extra === true, practice: r.data.practice === true, newWords: r.data.newWords === true, review: r.data.review || {}, missed: missedOf(r.data.missed) });
      const byDate = (a, b) => (a.date < b.date ? 1 : -1);
      const out = {
        student: { name: s.name || "", script: s.script || "simplified", pinyin: s.pinyin || "all", level: s.levelUnset ? "" : String(s.level || "").slice(0, 20) },
        tutor: { brand: t.brand || "", signoff: t.signoff || "", accent: t.accent || "ink", name: String(t.tutorName || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60) },
        sheets: ls.rows.filter((r) => r.data.shared === true).map(sheet).sort(byDate),
        classes: (() => { const okT = (t) => /^\d{2}:\d{2}$/.test(t || ""), okD = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""), list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && okT(x.time)).slice(0, 40);
          const one = (x) => ({ time: x.time, mins: Math.min(600, Math.max(5, +x.mins || 60)), where: x.where === "person" ? "person" : "online", place: String(x.place || (x.where === "person" ? s.usual : "") || "").slice(0, 300) });
          return { tz: typeof t.tz === "string" ? t.tz.slice(0, 60) : "", slots: list(s.slots).filter((x) => +x.day >= 0 && +x.day <= 6).map((x) => Object.assign(one(x), { day: +x.day, since: okD(x.since) ? x.since : "", every: +x.every === 2 || +x.every === 4 ? +x.every : 1, until: okD(x.until) ? x.until : "" })),
            extras: list(s.extras).filter((x) => okD(x.date)).map((x) => Object.assign(one(x), { date: x.date })), skips: (Array.isArray(s.skips) ? s.skips : []).filter(okD).slice(-80),
            // a weekly class that meets somewhere else on one day
            spots: Object.fromEntries(Object.entries(s.spots && typeof s.spots === "object" ? s.spots : {}).filter(([k, v]) => okD(k) && typeof v === "string" && v.trim()).sort().slice(-60).map(([k, v]) => [k, v.slice(0, 300)])) }; })(),
        own: mine,
        ver,                                                   // when each record last changed, so a stale copy is never saved over a newer one
        slug: (on.rows[0] && on.rows[0].slug) || "",
        cal: on.rows[0] ? feedKey(on.rows[0].token) : "", id,   // their calendar address: api/calendar?u=<id>&sk=<cal>
        demo: isDemo(req) || undefined,
        talk: await talk.items(pool, id),                      // messages with the tutor (api/_talk.js); "me" is the tutor, "them" this student
        replies: Object.fromEntries(Object.entries(s.replies && typeof s.replies === "object" && !Array.isArray(s.replies) ? s.replies : {}).slice(-80)
          .filter(([k, v]) => /^[A-Za-z0-9-]{1,40}$/.test(k) && v && typeof v === "object").map(([k, v]) => [String(k).slice(0, 40), { text: String(v.text || "").slice(0, 1000), seen: v.seen === true, at: Number(v.at) || 0 }])),
      };
      // When the student last opened their page, for the tutor (api/invite.js). Kept at most once in ten minutes, and never
      // when it is the tutor looking. It is not one of the student's own records, so their page can neither read nor change it.
      if (!me.admin) waitUntil(pool.query(
        "insert into docs (owner, id, data) values ($1, 'seen', jsonb_build_object('at', (extract(epoch from now()) * 1000)::bigint)) on conflict (owner, id) do update set data = excluded.data, updated_at = now() where docs.updated_at < now() - interval '10 minutes'",
        [owner]).catch(() => {}));
      if (me.admin) { out.admin = true; out.live = !!on.rows[0]; out.hidden = ls.rows.filter((r) => r.data.shared !== true && r.data.review).map(sheet).sort(byDate); }
      return send(res, 200, out);
    }
    if (req.method === "PUT") {
      const doc = String((req.query && req.query.doc) || "");
      const data = req.body && req.body.data;
      // A message to the tutor from the student's own page. The tutor looking at the page can't send one as the student.
      if (doc === "talk") {
        if (me.admin) return send(res, 403, { error: "tutor" });
        const text = talk.clean(req.body && req.body.text, talk.MAX); if (!text) return send(res, 400, { error: "empty" });
        const set = await pool.query("select data from docs where owner = $1 and id = 'settings'", [tutor]);
        const got = await talk.fromThem(pool, id, st.rows[0].data, (set.rows[0] && set.rows[0].data) || {}, text, tutor);
        return got.error ? send(res, 429, { error: got.error }) : send(res, 200, { ok: true, item: got.item });
      }
      if (doc === "share" && me.admin) {
        const r = await pool.query("update docs set data = jsonb_set(data, '{shared}', $3::jsonb), updated_at = now() where owner = $4 and id = $1 and data->>'kind' = 'lesson' and data->>'studentId' = $2",
          [String((data && data.id) || ""), id, data && data.shared ? "true" : "false", tutor]);
        if (r.rowCount && data && data.shared) { await notify(pool, "s:" + id, "New from your tutor", "Your review sheet is ready."); waitUntil(talk.sheetReady(pool, tutor, id, false)); }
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
      if (doc === "notes" && !me.admin) { const had = new Set((((cur.rows[0] || {}).data || {}).items || []).map((x) => x && x.id)), fresh = (shaped.items || []).filter((x) => x && !had.has(x.id));
        if (fresh.length) await notify(pool, tutor, String(st.rows[0].data.name || "A student").slice(0, 40), fresh[0].kind === "q" ? "Sent you a question." : "Sent you their answer."); }
      return send(res, 200, { ok: true, ver: Number(w.rows[0].ver) });
    }
    return send(res, 405, { error: "method" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
