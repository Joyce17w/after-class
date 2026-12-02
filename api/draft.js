// Drafting. The Anthropic key lives here on the server, never in the browser.
// Answers as lines of JSON: {"d": "more text"} ... then {"done": true, "truncated": bool} or {"error": code}.
const { db, send, guard, live } = require("./_lib");
const mod = require("@anthropic-ai/sdk");
const Anthropic = mod.default || mod;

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
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  try { if (!(await live(await db(req), req))) return send(res, 401, { error: "signed_out" }); } catch (e) { return send(res, 500, { error: "failed" }); }
  if (!process.env.ANTHROPIC_API_KEY) return send(res, 503, { error: "no_key" });
  const b = req.body || {};
  const ok = Array.isArray(b.messages) && b.messages.length && b.messages.every((m) =>
    m && (m.role === "user" || m.role === "assistant") && (typeof m.content === "string" || Array.isArray(m.content)));
  if (!ok) return send(res, 400, { error: "bad_request" });

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  let aborted = false, started = false;
  const line = (o) => {
    if (!started) { started = true; res.statusCode = 200; res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Accel-Buffering", "no"); }
    res.write(JSON.stringify(o) + "\n");
  };
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT.includes(b.effort) ? b.effort : "medium" },
      messages: b.messages.map((m) => ({ role: m.role, content: m.content })),
    });
    res.on("close", () => { if (!res.writableEnded) { aborted = true; stream.abort(); } });
    stream.on("text", (d) => line({ d }));
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") line({ error: "refused" });
    else line({ done: true, truncated: msg.stop_reason === "max_tokens" });
  } catch (e) {
    if (!aborted) line({ error: code(e, aborted) });
  }
  res.end();
};
