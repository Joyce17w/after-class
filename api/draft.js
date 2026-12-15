// Drafting. The Anthropic key lives here on the server, never in the browser.
// Answers as lines of JSON: {"d": "more text"} ... then {"done": true, "truncated": bool} or {"error": code}.
//
// A phone that goes to the background drops the connection. So the browser names each draft (job), and if it goes
// away the draft is finished anyway and kept for it: GET ?job= collects it (once), DELETE ?job= says it is not wanted.
const { db, send, guard, live, isDemo } = require("./_lib");
const mod = require("@anthropic-ai/sdk");
const Anthropic = mod.default || mod;
let waitUntil = () => {}; try { waitUntil = require("@vercel/functions").waitUntil || waitUntil; } catch (e) {}
const JOB = /^[a-z0-9]{16,40}$/;

const MODEL = "claude-opus-5-5";
const EFFORT = ["low", "medium", "high"];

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
    const id = String((req.query && req.query.job) || ""); if (!JOB.test(id)) return send(res, 400, { error: "bad_request" });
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
  if (!(await require("./_usage").allowed(pool, me).catch(() => true))) return send(res, 429, { error: "month_limit" });
  // A daily allowance, counted on the server in one statement so requests sent together cannot slip past it.
  // Small in the demo space, which anyone with the demo password can reach; generous for the tutor.
  try {
    const today = new Date().toISOString().slice(0, 10);
    const n = (await pool.query(
      `insert into docs (owner, id, data) values ('sys', 'drafts', jsonb_build_object('day', $1::text, 'n', 1))
       on conflict (owner, id) do update set updated_at = now(), data = jsonb_build_object('day', $1::text, 'n',
         case when docs.data->>'day' = $1::text then coalesce((docs.data->>'n')::int, 0) + 1 else 1 end)
       returning (data->>'n')::int as n`, [today])).rows[0].n;
    if (n > (isDemo(req) ? 40 : 400)) return send(res, 429, { error: "daily_limit" });
  } catch (e) { return send(res, 500, { error: "failed" }); }

  const keep = (data) => pool.query("insert into docs (owner, id, data) values ('job', $1, $2) on conflict (owner, id) do update set data = $2, updated_at = now()", [job, JSON.stringify(data)]);
  if (job) { try { await pool.query("delete from docs where owner = 'job' and updated_at < now() - interval '1 day'"); await keep({ pending: true }); } catch (e) { return send(res, 500, { error: "failed" }); } }
  let aborted = false, started = false, gone = false, text = "", stream = null, watch = null;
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
    watch = setInterval(() => { pool.query("select 1 from docs where owner = 'job' and id = $1", [job]).then((r) => { if (!r.rowCount) stop(); }, () => {}); }, 3000);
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
        const msg = await stream.finalMessage();
        await require("./_usage").record(pool, me, MODEL, msg.usage);
        end = msg.stop_reason === "refusal" ? { error: "refused" } : { done: true, truncated: msg.stop_reason === "max_tokens" };
      }
    } catch (e) { end = aborted ? null : { error: code(e, aborted) }; }
    clearInterval(watch);
    if (end) line(end);
    if (job) { try { if (gone && end && !aborted) await keep(end.error ? end : { text, truncated: !!end.truncated }); else await pool.query("delete from docs where owner = 'job' and id = $1", [job]); } catch (e) {} }
  })();
  waitUntil(work); await work;
  if (!gone) res.end();
};
