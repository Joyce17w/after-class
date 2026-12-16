// What the AI costs: each answer is priced from its tokens, added up per tutor and in all for the month, the first tutor
// is told once per step passed (a notification and an email), and a new tutor's AI pauses at their monthly allowance.
// Runs against the test database directly, with stand-in email.
process.env.MAIL_FAKE = "1"; delete process.env.VERCEL;
process.env.MAIL_KEY = process.env.MAIL_KEY || ""; process.env.AI_ALERT_USD = "1,5"; process.env.AI_TUTOR_MONTH_USD = "2";
const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const usage = require("../../api/_usage"), talk = require("../../api/_talk");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };

(async () => {
  const m = new Date().toISOString().slice(0, 7), T = "t_" + "usagetest".padEnd(26, "x");
  await pool.query("delete from docs where owner = 'usage'");
  const st = (await pool.query("select data from docs where owner = 'tutor' and id = 'settings'")).rows[0];
  const before = st ? st.data : null;
  await pool.query("insert into docs (owner, id, data) values ('tutor', 'settings', $1) on conflict (owner, id) do update set data = docs.data || $1", [JSON.stringify({ replyTo: "first-tutor@example.com" })]);

  ok("a million Opus input tokens cost $4", Math.abs(usage.centsOf("claude-opus-5-5", { input_tokens: 1e6 }) - 400) < 1e-9);
  ok("a million Opus output tokens cost $20", Math.abs(usage.centsOf("claude-opus-5-5", { output_tokens: 1e6 }) - 2000) < 1e-9);
  ok("reading the prompt cache costs 5% of input", Math.abs(usage.centsOf("claude-opus-5-5", { cache_read_input_tokens: 1e6 }) - 20) < 1e-9);
  ok("writing it costs 125%", Math.abs(usage.centsOf("claude-opus-5-5", { cache_creation_input_tokens: 1e6 }) - 500) < 1e-9);

  const mails = () => talk.sent.filter((x) => /AI cost passed/.test(x.subject || "")).length;
  const n0 = mails();
  await usage.record(pool, "tutor", "claude-opus-5-5", { input_tokens: 100000, output_tokens: 20000 });     // 40c + 40c = 80c
  ok("under the first step, nobody is told", mails() === n0);
  await usage.record(pool, T, "claude-opus-5-5", { input_tokens: 0, output_tokens: 20000 });                // +40c -> $1.20
  ok("passing $1 sends one email", mails() === n0 + 1, talk.sent.slice(-1));
  ok("the email says the total and how many tutors", /\$1\.20.*across 2 tutors/.test((talk.sent.filter((x) => /AI cost passed/.test(x.subject)).pop() || {}).text || ""));
  await Promise.all([1, 2, 3].map(() => usage.record(pool, T, "claude-opus-5-5", { output_tokens: 5000 })));  // +30c, at once
  ok("more answers past the same step send nothing more", mails() === n0 + 1);
  ok("the new tutor can still use AI under $2", await usage.allowed(pool, T));
  await usage.record(pool, T, "claude-opus-5-5", { output_tokens: 60000 });                                 // +$1.20 -> T at $1.90
  await usage.record(pool, T, "claude-opus-5-5", { output_tokens: 10000 });                                 // T at $2.10
  ok("past $2 a month their AI pauses", !(await usage.allowed(pool, T)));
  ok("the first tutor's never does", await usage.allowed(pool, "tutor"));
  const s = await usage.summary(pool);
  ok("the summary has this month's total", Math.abs(s.now.dollars - 2.9) < 0.011, s.now);
  ok("and each tutor's share, biggest first", s.now.tutors.length === 2 && s.now.tutors[0].dollars > s.now.tutors[1].dollars && s.now.tutors.some((t) => t.who === "You"), s.now.tutors);
  ok("a demo space counts nothing", await (async () => { await usage.record({ demo: true, query: () => { throw new Error("no"); } }, T, "x", { output_tokens: 1e6 }); return true; })());
  ok("a broken count never throws", await usage.record({ query: () => Promise.reject(new Error("down")) }, T, "x", { output_tokens: 1 }).then(() => true, () => false));

  // what streamed text took, never reckoned at less: a token a Chinese character or toned pinyin letter at least
  const ot = (s) => (usage.outTokens ? usage.outTokens(s) : Math.ceil(s.length / 2));
  ok("a token for each Chinese character at least", ot("学生们今天学了很多新词") >= 11, ot("学生们今天学了很多新词"));
  ok("and for each pinyin letter with a tone mark", ot("xuéshēng") >= 2 + Math.ceil(6 / 3) && ot("nǐ hǎo") >= 4, [ot("xuéshēng"), ot("nǐ hǎo")]);
  ok("English at a token for every three characters", ot("abcdefghi") === 3, ot("abcdefghi"));
  await usage.settle(pool, await usage.reserve(pool, "t_" + "countedtest".padEnd(26, "x"), usage.estimate("claude-opus-5-5", "x", 1000)), "claude-opus-5-5", { input_tokens: 0, output_tokens: 900 }, { partial: true, out: 10 });
  ok("cut off after Anthropic counted more than was reckoned: its count", Math.abs(Number((await pool.query("select (data->>'cents')::numeric as c from docs where owner = 'usage' and id = $1", [m + "|t_" + "countedtest".padEnd(26, "x")])).rows[0].c) - 1.8) < 1e-6);
  // set aside before an answer, settled after: cut off part-way, the output is what was streamed, not the whole allowance
  const R = "t_" + "reservetest".padEnd(26, "x"), held = async () => Number((await pool.query("select (data->>'cents')::numeric as c from docs where owner = 'usage' and id = $1", [m + "|" + R])).rows[0].c);
  let h = await usage.reserve(pool, R, usage.estimate("claude-opus-5-5", "x".repeat(2000), 64000));
  ok("an answer sets aside its input and its whole output allowance", h && Math.abs(await held() - (h.input + 128)) < 1e-6, h);
  ok("another that would pass the $2 a month is refused", (await usage.reserve(pool, R, usage.estimate("claude-opus-5-5", "x", 64000))) === null);
  await usage.settle(pool, h, "claude-opus-5-5", null, { partial: true, out: 100 });
  ok("cut off before Anthropic said anything: the estimated input and the 100 tokens streamed", Math.abs(await held() - (h.input + 0.2)) < 1e-6, await held());
  const b0 = await held(); h = await usage.reserve(pool, R, usage.estimate("claude-opus-5-5", "x".repeat(2000), 64000));
  await usage.settle(pool, h, "claude-opus-5-5", { input_tokens: 1000, output_tokens: 1 }, { partial: true, out: 0 });
  ok("cut off after it started: the input Anthropic reported, nothing streamed, and the one output token it had counted", Math.abs(await held() - b0 - 0.402) < 1e-6, await held() - b0);
  const b1 = await held(); h = await usage.reserve(pool, R, usage.estimate("claude-opus-5-5", "x".repeat(2000), 64000));
  ok("never settled (its function was stopped): the whole amount stays", Math.abs(await held() - b1 - h.held) < 1e-6);
  await pool.query("delete from docs where owner = 'usage'");
  if (before) await pool.query("update docs set data = $1 where owner = 'tutor' and id = 'settings'", [JSON.stringify(before)]);
  else await pool.query("delete from docs where owner = 'tutor' and id = 'settings'");
  console.log(pass + " passed, " + fail + " failed"); await pool.end(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
