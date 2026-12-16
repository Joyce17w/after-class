// What the AI costs, per tutor and in all, by month, and the first tutor told when the month's total passes a step.
// Rows (owner "usage"): "<YYYY-MM>|<tutor>" {cents, calls} for each tutor, "<YYYY-MM>|all" for everyone,
// "<YYYY-MM>|told" {steps: [...]} for the alerts already sent.
//
// Each AI answer is paid for before it starts: reserve() sets aside the most it could cost, in one statement that also
// checks the tutor's monthly allowance, so answers asked for at the same moment can't all pass it together. When the
// answer ends, settle() puts in what it really cost. An answer cut off part-way is charged what is known of it (the
// input, which Anthropic reports first) and its output reckoned from the text that was streamed. Only an answer whose
// function was stopped before it could settle stays charged the whole amount set aside.
// enter() caps how many AI answers a tutor (other than the first) has running at once (two drafts, four for their
// students); rows owner "aicall".
//
// Prices are US dollars per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing; set
// AI_PRICES (JSON: {"model": [input, output]}) to change them without a release. Writing to the prompt cache costs
// 1.25 times the input price and reading from it 0.05 times, as on that page.
const crypto = require("crypto");
const { notify } = require("./_push");

const PRICES = Object.assign({ "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] },
  (() => { try { return JSON.parse(process.env.AI_PRICES || "{}"); } catch (e) { return {}; } })());
const STEPS = String(process.env.AI_ALERT_USD || "20,50,100,200,500").split(",").map(Number).filter((n) => n > 0).sort((a, b) => a - b);
// What one new account may spend on AI a month, in dollars, before drafting pauses until the next month.
const TUTOR_MONTH = Number(process.env.AI_TUTOR_MONTH_USD) > 0 ? Number(process.env.AI_TUTOR_MONTH_USD) : 10;

const month = () => new Date().toISOString().slice(0, 7);
const centsOf = (model, u) => {
  const p = PRICES[model] || PRICES["claude-opus-5-5"], o = +u.output_tokens || 0;
  const i = (+u.input_tokens || 0) + 1.25 * (+u.cache_creation_input_tokens || 0) + 0.05 * (+u.cache_read_input_tokens || 0);
  return (i * p[0] + o * p[1]) / 1e4;                       // dollars per million tokens -> cents
};
const add = (pool, id, cents) => pool.query(
  `insert into docs (owner, id, data) values ('usage', $1, jsonb_build_object('cents', $2::numeric, 'calls', 1))
   on conflict (owner, id) do update set updated_at = now(), data = jsonb_build_object('cents', coalesce((docs.data->>'cents')::numeric, 0) + $2::numeric, 'calls', coalesce((docs.data->>'calls')::int, 0) + 1)
   returning (data->>'cents')::numeric as cents`, [id, cents]).then((r) => Number(r.rows[0].cents));

// Records one AI answer for this tutor. Never throws: a failed count must not lose a sheet.
async function record(pool, tutor, model, usage) {
  try {
    if (!usage || pool.demo) return;
    const cents = centsOf(model, usage), m = month();
    await add(pool, m + "|" + (tutor || "tutor"), cents);
    await alert(pool, m, await add(pool, m + "|all", cents));
  } catch (e) {}
}

// The most an answer can cost: its input (guessed from the characters sent, generously: Chinese runs about a token a
// character, and a picture about 1,600 tokens) and every output token it is allowed.
function estimate(model, messages, maxOut) {
  let chars = 0;
  const count = (c) => { if (typeof c === "string") chars += c.length; else if (Array.isArray(c)) c.forEach((p) => { if (!p || typeof p !== "object") return;
    if (p.type === "image" || p.type === "document") chars += 3200; else chars += String(p.text || "").length; }); };
  (Array.isArray(messages) ? messages : [messages]).forEach((m) => count(m && typeof m === "object" ? m.content : m));
  const input = Math.min(1e6, Math.ceil(chars / 2) + 200);
  return { input: centsOf(model, { input_tokens: input }), output: centsOf(model, { output_tokens: maxOut }) };
}

// Sets aside what an answer may cost, before it starts. Null when that would take a tutor (other than the first) past
// their monthly allowance. The check and the setting aside are one statement, so answers asked for together each see
// the others' share. The hold says which month it was taken from, so it is settled there.
async function reserve(pool, tutor, est) {
  tutor = tutor || "tutor";
  const hold = { tutor, m: month(), input: est.input, output: est.output, held: est.input + est.output, done: false };
  if (pool.demo) return Object.assign(hold, { demo: true });
  const cap = tutor === "tutor" ? null : TUTOR_MONTH * 100;
  const r = await pool.query(
    `insert into docs (owner, id, data) select 'usage', $1, jsonb_build_object('cents', $2::numeric, 'calls', 0) where $3::numeric is null or $2::numeric <= $3::numeric
     on conflict (owner, id) do update set updated_at = now(), data = docs.data || jsonb_build_object('cents', coalesce((docs.data->>'cents')::numeric, 0) + $2::numeric)
       where $3::numeric is null or coalesce((docs.data->>'cents')::numeric, 0) + $2::numeric <= $3::numeric
     returning 1`, [hold.m + "|" + tutor, hold.held, cap]);
  return r.rowCount ? hold : null;
}

// How many output tokens some streamed text took, reckoned so as never to be less: every character that isn't plain
// ASCII (a Chinese character, a pinyin vowel with its tone mark) as a token of its own, and the rest a token for
// every three characters. (Chinese runs at about a token a character; English at about four characters a token.)
function outTokens(text) {
  let other = 0, plain = 0;
  for (const ch of String(text || "")) { if (ch.codePointAt(0) > 127) other++; else plain++; }
  return other + Math.ceil(plain / 3);
}

// Puts in what an answer really cost, in place of what was set aside. `usage`: the answer's token counts; with
// `partial` (cut off part-way) only its input counts are known (or none: then the estimate stands), and its output is
// `out` tokens, reckoned by the caller from what was streamed (outTokens), or what Anthropic had counted of it so far
// if that is more.
// With no usage at all the whole hold stays charged, except when Anthropic refused the request outright (`refused`):
// then nothing was used and the hold is given back. Once per hold; never throws.
async function settle(pool, hold, model, usage, how) {
  try {
    if (!hold || hold.done || hold.demo) return; hold.done = true;
    how = how || {};
    const cents = how.refused ? 0 : how.partial ? (usage ? centsOf(model, Object.assign({}, usage, { output_tokens: 0 })) : hold.input) + centsOf(model, { output_tokens: Math.max(Number(how.out) || 0, Number(usage && usage.output_tokens) || 0) }) : !usage ? hold.held : centsOf(model, usage);
    await pool.query(
      `update docs set updated_at = now(), data = data || jsonb_build_object('cents', greatest(coalesce((data->>'cents')::numeric, 0) + $2::numeric, 0),
         'calls', coalesce((data->>'calls')::int, 0) + $3::int) where owner = 'usage' and id = $1`, [hold.m + "|" + hold.tutor, cents - hold.held, how.refused ? 0 : 1]);
    if (!how.refused) await alert(pool, hold.m, await add(pool, hold.m + "|all", cents));
  } catch (e) {}
}

// At most `limit` AI answers at a time of one `kind` for a tutor with their own account (the first tutor's are not
// limited): two drafts ("draft"), four for their students ("student": tidying a list, "build the sentence"). Null: wait.
// A slot left behind by a function that was stopped mid-way stops counting after 15 minutes.
async function enter(pool, tutor, kind, limit) {
  const none = { leave: async () => {} };
  if (!tutor || tutor === "tutor" || pool.demo) return none;
  const id = tutor + "|" + kind + "|" + crypto.randomBytes(6).toString("hex"), client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", ["kewai-ai|" + tutor + "|" + kind]);
    await client.query("delete from docs where owner = 'aicall' and split_part(id, '|', 1) = $1 and updated_at < now() - interval '15 minutes'", [tutor]);
    const { rows } = await client.query("select count(*)::int as n from docs where owner = 'aicall' and split_part(id, '|', 1) = $1 and split_part(id, '|', 2) = $2", [tutor, kind]);
    if (rows[0].n >= limit) { await client.query("rollback"); return null; }
    await client.query("insert into docs (owner, id, data) values ('aicall', $1, '{}')", [id]);
    await client.query("commit");
  } catch (e) { try { await client.query("rollback"); } catch (e2) {} throw e; } finally { client.release(); }
  let left = false;
  return { leave: async () => { if (left) return; left = true; await pool.query("delete from docs where owner = 'aicall' and id = $1", [id]).catch(() => {}); } };
}

// Tells the first tutor once when the month's total passes a step.
async function alert(pool, m, all) {
  try {
    const passed = STEPS.filter((s) => all >= s * 100);
    if (!passed.length) return;
    const top = passed[passed.length - 1];
    // Claimed in one statement, so two answers at once send one alert.
    const claim = await pool.query(
      `insert into docs (owner, id, data) values ('usage', $1, jsonb_build_object('steps', jsonb_build_array($2::numeric)))
       on conflict (owner, id) do update set data = jsonb_build_object('steps', coalesce(docs.data->'steps', '[]'::jsonb) || jsonb_build_array($2::numeric))
       where not (coalesce(docs.data->'steps', '[]'::jsonb) @> jsonb_build_array($2::numeric)) returning 1`, [m + "|told", top]);
    if (!claim.rowCount) return;
    const who = await pool.query("select count(*)::int as n from docs where owner = 'usage' and id like $1 and id not in ($2, $3)", [m + "|%", m + "|all", m + "|told"]);
    const said = "kewai's AI has cost about $" + (all / 100).toFixed(2) + " so far this month, across " + who.rows[0].n + " tutor" + (who.rows[0].n === 1 ? "" : "s") + ".";
    await notify(pool, "tutor", "AI cost passed $" + top, said).catch(() => {});
    const talk = require("./_talk"), st = (await pool.query("select data->>'replyTo' as to from docs where owner = 'tutor' and id = 'settings'")).rows[0];
    const to = String((st && st.to) || "").trim();
    if (to && talk.mailOn()) await talk.email(to, "kewai", "", "kewai's AI cost passed $" + top + " this month", said + "\n\nSee who is using it in kewai: Settings, Account and backup.",
      talk.wrap('<p style="margin:0 0 16px">' + said + "</p><p style=\"margin:0\">See who is using it in kewai: Settings, Account and backup.</p>"), "usage-" + m + "-" + top);
  } catch (e) {}
}

// Whether this tutor may start another AI answer this month. The first tutor has no monthly cap.
async function allowed(pool, tutor) {
  if (!tutor || tutor === "tutor" || pool.demo) return true;
  const r = await pool.query("select (data->>'cents')::numeric as cents from docs where owner = 'usage' and id = $1", [month() + "|" + tutor]);
  return !r.rows[0] || Number(r.rows[0].cents) < TUTOR_MONTH * 100;
}

// This month and last, for the first tutor's Settings: the total, and each tutor's share (by email, or "You").
async function summary(pool) {
  const now = month(), d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); const last = d.toISOString().slice(0, 7);
  const rows = (await pool.query("select id, data from docs where owner = 'usage' and (id like $1 or id like $2)", [now + "|%", last + "|%"])).rows;
  const emails = Object.fromEntries((await pool.query("select id, email from tutors")).rows.map((r) => [r.id, r.email]));
  const one = (m) => { const mine = rows.filter((r) => r.id.startsWith(m + "|") && !/\|(all|told)$/.test(r.id));
    return { month: m, dollars: Math.round(Number(((rows.find((r) => r.id === m + "|all") || {}).data || {}).cents || 0)) / 100,
      tutors: mine.map((r) => { const t = r.id.slice(m.length + 1); return { who: t === "tutor" ? "You" : emails[t] || "A deleted account", dollars: Math.round(Number(r.data.cents || 0)) / 100, calls: Number(r.data.calls || 0) }; }).sort((a, b) => b.dollars - a.dollars) }; };
  return { now: one(now), last: one(last), steps: STEPS, perTutor: TUTOR_MONTH };
}

module.exports = { record, allowed, summary, centsOf, PRICES, estimate, reserve, settle, enter, outTokens, TUTOR_MONTH };
