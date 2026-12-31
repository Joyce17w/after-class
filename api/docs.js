// The tutor's students, sheets and settings, one row each.
// GET: everything.  PUT ?id= {data}: save one.  DELETE ?id=: remove one.
const { db, send, guard, live, studentIdTaken, claimStudent, ownsStudent } = require("./_lib");
const { notify } = require("./_push");
const talk = require("./_talk");
const { missedOf } = require("./_shape");
// The save answers at once; the email goes out after it (on the host, the request is kept alive until it has).
let waitUntil = (p) => p; try { waitUntil = require("@vercel/functions").waitUntil || waitUntil; } catch (e) {}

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
      // A student's id is theirs across every tutor (their own records and messages are kept under it).
      // (In the demo there is only the one tutor; for real tutors the check and the save happen under a lock on the id.)
      if (data.kind === "student" && pool.demo && await studentIdTaken(pool, me, id)) return send(res, 409, { error: "id_taken" });
      // What the student should hear about: a sheet newly put on their side, or a new reply to something they wrote.
      const tells = (data.kind === "lesson" && data.shared === true && data.prep !== true && data.example !== true && data.studentId) || (data.kind === "student" && data.replies && typeof data.replies === "object");
      const was = tells ? ((await pool.query("select data from docs where owner = $1 and id = $2", [me, id])).rows[0] || {}).data || {} : null;
      const put = (q) => q.query(
        "insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()",
        [me, id, JSON.stringify(data)]);
      if (!pool.demo) { if (data.kind !== "student") await put(pool); else if (!(await claimStudent(pool, me, id, put))) return send(res, 409, { error: "id_taken" }); }
      else {
        // The demo space is open to anyone with the demo password, and shares the database: it holds small things, and not
        // many. The count and the save happen one request at a time, so a burst sent together cannot slip past the limit.
        if (Buffer.byteLength(JSON.stringify(data)) > 300e3) return send(res, 413, { error: "too_big" });
        const c = await pool.connect();
        try {
          await c.query("begin");
          await c.query("select pg_advisory_xact_lock(hashtext('kewai-demo-docs'))");
          const n = (await c.query("select count(*)::int as n, coalesce(bool_or(id = $2), false) as has from docs where owner = $1", [me, id])).rows[0];
          if (n.n >= 300 && !n.has) { await c.query("rollback"); return send(res, 413, { error: "too_many" }); }
          await put(c); await c.query("commit");
        } catch (e) { try { await c.query("rollback"); } catch (e2) {} throw e; } finally { c.release(); }
      }
      // Only this tutor's own student is told: a sheet can't be used to send a notification to someone else's.
      if (was && data.kind === "lesson" && was.shared !== true && await ownsStudent(pool, me, String(data.studentId))) {
        await notify(pool, "s:" + data.studentId, "New from your tutor", data.extra === true ? "Something new is waiting for you." : "Your review sheet is ready.");
        waitUntil(talk.sheetReady(pool, me, String(data.studentId), data.extra === true)); }
      // Things missed in class, marked on a sheet the student already has: told once, when the first is marked. (A sheet sent
      // with them already marked is announced as a new sheet, above.) Like every notification, it says nothing of what they are.
      else if (was && data.kind === "lesson" && !Object.keys(missedOf(was.missed)).length && Object.keys(missedOf(data.missed)).length && await ownsStudent(pool, me, String(data.studentId)))
        await notify(pool, "s:" + data.studentId, "From your last class", "A few things to go over. About 3 minutes.");
      if (was && data.kind === "student") { const old = (was.replies && typeof was.replies === "object" && was.replies) || {};
        if (Object.keys(data.replies).some((k) => data.replies[k] && data.replies[k].text && data.replies[k].text !== (old[k] && old[k].text))) await notify(pool, "s:" + id, "Your tutor replied", "Open kewai to read it."); }
      return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE") {
      const gone = await pool.query("delete from docs where owner = $1 and id = $2 returning data->>'kind' as kind", [me, id]);
      // Deleting a student also closes their side and removes everything they kept there.
      if (gone.rows[0] && gone.rows[0].kind === "student") {
        await pool.query("delete from student_links where student_id = $1", [id]);
        await pool.query("delete from docs where owner = $1", ["s:" + id]);
        await pool.query("delete from push_tokens where who = $1", ["s:" + id]);
        // and their messages, which also retires the Write back link
        await pool.query("delete from docs where (owner = 'talk' and id = $1) or (owner = 'talklog' and (id = $2 or id = $3 or id = $4))", [id, id + "|me", id + "|them", id + "|told"]);
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: "method" });
  } catch (e) { return send(res, e.code === "not_set_up" ? 503 : 500, { error: e.code === "not_set_up" ? "not_set_up" : "failed" }); }
};
