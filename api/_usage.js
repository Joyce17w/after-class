// What the AI costs, per tutor and in all, by month, and the first tutor told when the month's total passes a step.
// Rows (owner "usage"): "<YYYY-MM>|<tutor>" {cents, calls} for each tutor, "<YYYY-MM>|all" for everyone,
// "<YYYY-MM>|told" {steps: [...]} for the alerts already sent.
//
// Prices are US dollars per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing; set
// AI_PRICES (JSON: {"model": [input, output]}) to change them without a release. Writing to the prompt cache costs
// 1.25 times the input price and reading from it 0.05 times, as on that page.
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
    const all = await add(pool, m + "|all", cents);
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

module.exports = { record, allowed, summary, centsOf, PRICES };
