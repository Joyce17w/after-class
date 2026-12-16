// Drafting. The Anthropic key lives here on the server, never in the browser.
// Answers as lines of JSON: {"d": "more text"} ... then {"done": true, "truncated": bool} or {"error": code}.
//
// A phone that goes to the background drops the connection. So the browser names each draft (job), and if it goes
// away the draft is finished anyway and kept for it: GET ?job= collects it (once), DELETE ?job= says it is not wanted.
// A job is kept under the tutor's id with it ("<tutor>|<job>"), so no other tutor can collect or drop it.
//
// What it costs: each tutor (other than the first) has a daily number of drafts, there is a cap for all of them together
// that never touches the first tutor's own, an AI cost allowance a month (see _usage.js, paid for before the draft
// starts), and two drafts at a time. A tutor who has not confirmed their email address yet can't draft.
const { db, send, guard, live, isDemo, verified } = require("./_lib");
const usage = require("./_usage");
const mod = require("@anthropic-ai/sdk");
const Anthropic = mod.default || mod;
let waitUntil = () => {}; try { waitUntil = require("@vercel/functions").waitUntil || waitUntil; } catch (e) {}
const JOB = /^[a-z0-9]{16,40}$/;

const MODEL = "claude-opus-5-5", MAX_OUT = 64000;
const EFFORT = ["low", "medium", "high"];
const FIRST_DAY = 400, DEMO_DAY = 40, TUTOR_DAY = 100, OTHERS_DAY = 4000;      // drafts a day: the first tutor, the demo, each other tutor, all other tutors together

function code(e, aborted) {
  const msg = String((e && e.message) || "");
  if (aborted || e instanceof Anthropic.APIUserAbortError) return "cancelled";
  if (e instanceof Anthropic.AuthenticationError) return "bad_key";
  if (e instanceof Anthropic.PermissionDeniedError) return "key_denied";
  if (e instanceof Anthropic.RateLimitError) return "rate_limited";
  if (e instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(msg)) return "no_credit";
    if (/too long|too large/i.test(msg)) return "prompt_too_large";
    if (/image/i.test(msg)) return "image_rejected";
    return "bad_request";
  }
  if (e instanceof Anthropic.APIConnectionError) return "offline";
  return "failed";
}

module.exports = async (req, res) => {
  const me = guard(req, res); if (!me) return;
  if (req.method !== "POST" && req.method !== "GET" && req.method !== "DELETE") return send(res, 405, { error: "method" });
  let pool;
  try { pool = await db(req); if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" }); } catch (e) { return send(res, 500, { error: "failed" }); }
  if (req.method !== "POST") {
    const job = String((req.query && req.query.job) || ""); if (!JOB.test(job)) return send(res, 400, { error: "bad_request" });
    const id = me + "|" + job;
    try {
      if (req.method === "DELETE") { await pool.query("delete from docs where owner = 'job' and id = $1", [id]); return send(res, 200, { ok: true }); }
      const row = (await pool.query("select data, updated_at < now() - interval '6 minutes' as stale from docs where owner = 'job' and id = $1", [id])).rows[0];
      if (!row) return send(res, 404, { error: "gone" });
      if (row.data.pending) { if (!row.stale) return send(res, 200, { pending: true }); row.data = { error: "failed" }; }
      await pool.query("delete from docs where owner = 'job' and id = $1", [id]);
      return send(res, 200, row.data);
    } catch (e) { return send(res, 500, { error: "failed" }); }
  }
  const FAKE = process.env.DRAFT_FAKE || "";                    // local testing without a key: "seconds|the text to answer with"
  if (!FAKE && !process.env.ANTHROPIC_API_KEY) return send(res, 503, { error: "no_key" });
  const b = req.body || {}, job = typeof b.job === "string" && JOB.test(b.job) ? b.job : "";
  const ok = Array.isArray(b.messages) && b.messages.length && b.messages.every((m) =>
    m && (m.role === "user" || m.role === "assistant") && (typeof m.content === "string" || Array.isArray(m.content)));
  if (!ok) return send(res, 400, { error: "bad_request" });
  const first = me === "tutor" || !!pool.demo;
  let slot = null, hold = null;
  try {
    if (!(await verified(pool, me))) return send(res, 403, { error: "unverified" });
    // A daily allowance, counted on the server in one statement so requests sent together cannot slip past it.
    // Small in the demo space, which anyone with the demo password can reach; generous for the first tutor, whose count
    // is their own. Each other tutor has their own, and all of them together have a cap, which the first tutor's
    // drafting never counts against or waits on.
    const today = new Date().toISOString().slice(0, 10);
    const counted = [];
    const count = async (key, by) => { if (by > 0) counted.push(key); return (await pool.query(
      `insert into docs (owner, id, data) values ('sys', $2, jsonb_build_object('day', $1::text, 'n', $3::int))
       on conflict (owner, id) do update set updated_at = now(), data = jsonb_build_object('day', $1::text, 'n',
         greatest(case when docs.data->>'day' = $1::text then coalesce((docs.data->>'n')::int, 0) + $3::int else $3::int end, 0))
       returning (data->>'n')::int as n`, [today, key, by])).rows[0].n; };
    // A draft that doesn't start after all (too many at once, the month's allowance used) gives its count back: to the
    // day it was counted on only (past midnight, the new day's count is left as it is).
    const giveBack = async () => { for (const k of counted.splice(0)) await pool.query(
      `update docs set data = jsonb_set(data, '{n}', to_jsonb(greatest(coalesce((data->>'n')::int, 0) - 1, 0)))
       where owner = 'sys' and id = $1 and data->>'day' = $2::text`, [k, today]); };
    if (first) { if (await count("drafts", 1) > (isDemo(req) ? DEMO_DAY : FIRST_DAY)) return send(res, 429, { error: "daily_limit" }); }
    else if (await count("drafts:" + me, 1) > TUTOR_DAY || await count("drafts:others", 1) > OTHERS_DAY) return send(res, 429, { error: "daily_limit" });
    slot = await usage.enter(pool, me, "draft", 2);
    if (!slot) { await giveBack(); return send(res, 429, { error: "busy" }); }
    // Paid for before it starts: the most it can cost is set aside now, and settled to what it really cost at the end.
    if (!FAKE) { hold = await usage.reserve(pool, me, usage.estimate(MODEL, b.messages, MAX_OUT));
      if (!hold) { await slot.leave(); await giveBack(); return send(res, 429, { error: "month_limit" }); } }
  } catch (e) { if (slot) await slot.leave(); return send(res, 500, { error: "failed" }); }

  const jid = me + "|" + job;
  // The finished draft only replaces the job's own row: one that was dropped meanwhile (or went with its account) stays gone.
  const keep = (data) => pool.query("update docs set data = $2, updated_at = now() where owner = 'job' and id = $1", [jid, JSON.stringify(data)]);
  if (job) { try { await pool.query("delete from docs where owner = 'job' and updated_at < now() - interval '1 day'");
    await pool.query("insert into docs (owner, id, data) values ('job', $1, $2) on conflict (owner, id) do update set data = $2, updated_at = now()", [jid, JSON.stringify({ pending: true })]); }
    catch (e) { await usage.settle(pool, hold, MODEL, null, { refused: true }); await slot.leave(); return send(res, 500, { error: "failed" }); } }
  let aborted = false, started = false, gone = false, text = "", stream = null, watch = null, seen = null;
  const line = (o) => {
    if (gone) return;
    if (!started) { started = true; res.statusCode = 200; res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Accel-Buffering", "no"); }
    try { res.write(JSON.stringify(o) + "\n"); } catch (e) {}
  };
  const stop = () => { aborted = true; if (stream) stream.abort(); };
  res.on("close", () => {
    if (res.writableEnded) return; gone = true;
    if (!job) return stop();
    // the browser went away: carry on, but look now and then in case it said the draft is not wanted after all
    watch = setInterval(() => { pool.query("select 1 from docs where owner = 'job' and id = $1", [jid]).then((r) => { if (!r.rowCount) stop(); }, () => {}); }, 3000);
  });
  const work = (async () => {
    let end;
    try {
      if (FAKE) {
        const at = FAKE.indexOf("|"), secs = +FAKE.slice(0, at) || 1, out = FAKE.slice(at + 1), n = 20;
        for (let k = 0; k < n && !aborted; k++) { const d = out.slice(Math.floor(out.length * k / n), Math.floor(out.length * (k + 1) / n)); text += d; line({ d }); await new Promise((r) => setTimeout(r, secs * 1000 / n)); }
        end = aborted ? null : { done: true, truncated: false };
      } else {
        const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
        stream = client.beta.messages.stream({
          model: MODEL,
          max_tokens: 64000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: EFFORT.includes(b.effort) ? b.effort : "medium" },
          messages: b.messages.map((m) => ({ role: m.role, content: m.content })),
        });
        if (aborted) stream.abort();
        stream.on("text", (d) => { text += d; line({ d }); });
        stream.on("streamEvent", (ev, snap) => { if (snap && snap.usage) seen = snap.usage; });
        const msg = await stream.finalMessage();
        await usage.settle(pool, hold, MODEL, msg.usage);
        end = msg.stop_reason === "refusal" ? { error: "refused" } : { done: true, truncated: msg.stop_reason === "max_tokens" };
      }
    } catch (e) {
      end = aborted ? null : { error: code(e, aborted) };
      // Cut off or failed: charged what is known. Refused outright by Anthropic (an error answer before anything
      // streamed), nothing was used. Otherwise its input (reported when it starts, else the estimate) and its output
      // reckoned from what was streamed, never less than it can have been (usage.outTokens). Only a function stopped before
      // it gets here (the host ending it) leaves the whole amount set aside charged.
      const refused = !seen && !aborted && !!(e && typeof e.status === "number");
      await usage.settle(pool, hold, MODEL, seen, refused ? { refused: true } : { partial: true, out: usage.outTokens(text) });
    }
    await slot.leave();
    clearInterval(watch);
    if (end) line(end);
    if (job) { try { if (gone && end && !aborted) await keep(end.error ? end : { text, truncated: !!end.truncated }); else await pool.query("delete from docs where owner = 'job' and id = $1", [jid]); } catch (e) {} }
  })();
  waitUntil(work); await work;
  if (!gone) res.end();
};
