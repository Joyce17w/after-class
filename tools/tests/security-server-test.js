// What a tutor's AI costs, with a stand-in for Anthropic: each answer is paid for before it starts (so many at once can't
// pass the month's allowance together), settled to what it really cost, and charged when it is cut off part-way. Also,
// with a server of its own whose stand-in email is slow and whose notifications are recorded: "Forgot your password"
// answers as fast for an account as for no account, and a shared sheet tells only the tutor's own student.
// Starts its own copy of the app on port 4196 (three below KEWAI_TEST_PORT, if set), against the scratch database.
const { spawn, execSync } = require("child_process"), path = require("path"), http = require("http"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 3), B = "http://localhost:" + SIDE, H = { Origin: B, "Content-Type": "application/json" };
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };
const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -Atq -v ON_ERROR_STOP=1`, { input: q }).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = () => Math.random().toString(36).slice(2, 10);
const ipn = () => "10." + (1 + Math.floor(Math.random() * 250)) + "." + Math.floor(Math.random() * 250) + "." + Math.floor(Math.random() * 250);
const month = new Date().toISOString().slice(0, 7);

// ---- the stand-in for Anthropic. What it does is picked by a word in the request: HANG streams a little and then waits
// until the caller goes away (HANZI: 3000 Chinese characters first; COUNTED: Anthropic's count so far, 20000 output
// tokens, first); FAIL answers 400 at once; anything else streams a short answer and its token counts.
const open = new Set();
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
    let b = {}; try { b = JSON.parse(body); } catch (e) {}
    const said = JSON.stringify(b.messages || "");
    if (/FAIL/.test(said)) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "nope" } })); }
    const message = { id: "msg_" + rnd(), type: "message", role: "assistant", model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
    if (!b.stream) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(Object.assign(message, { content: [{ type: "text", text: "VERDICT: OK\nNOTE: Both work." }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 500 } })));
    }
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    const ev = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify(Object.assign({ type }, data)) + "\n\n");
    ev("message_start", { message }); ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Hello " } });
    if (/HANZI/.test(said)) ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "学".repeat(3000) } });
    if (/COUNTED/.test(said)) ev("message_delta", { delta: { stop_reason: null, stop_sequence: null }, usage: { output_tokens: 20000 } });
    if (/HANG/.test(said)) { open.add(res); const t = setInterval(() => { try { ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "more " } }); } catch (e) {} }, 300);
      res.on("close", () => { clearInterval(t); open.delete(res); }); return; }
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "there." } }); ev("content_block_stop", { index: 0 });
    ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 500 } }); ev("message_stop", {}); res.end();
  });
});

function client(ip) {
  const jar = {}, cookie = () => Object.entries(jar).map(([k, v]) => k + "=" + v).join("; ");
  const call = async (method, p, body) => {
    const r = await fetch(B + p, { method, headers: Object.assign({}, H, { "x-real-ip": ip || ipn(), Cookie: cookie() }), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((c) => { const [kv] = c.split(";"), i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; });
    let j = null, t = ""; try { t = await r.text(); j = JSON.parse(t); } catch (e) {}
    return { s: r.status, j: j || {}, t };
  };
  // A draft that is left running: resolves once the answer has started (or was refused), and can be cut off with stop().
  const draft = async (word, job) => {
    const ctl = new AbortController();
    try {
      const r = await fetch(B + "/api/draft", { method: "POST", signal: ctl.signal, headers: Object.assign({}, H, { Cookie: cookie() }), body: JSON.stringify(Object.assign({ messages: [{ role: "user", content: "please " + word }] }, job ? { job } : {})) });
      if (r.status !== 200) return { s: r.status, j: await r.json().catch(() => ({})), stop: () => {} };
      const rd = r.body.getReader(), dec = new TextDecoder(); let text = "";
      const first = await rd.read(); text += dec.decode(first.value || new Uint8Array());
      return { s: 200, first: text, stop: () => ctl.abort(), rest: async () => { for (;;) { const x = await rd.read(); if (x.done) return text; text += dec.decode(x.value); } } };
    } catch (e) { return { s: 0, j: {}, stop: () => {} }; }
  };
  return { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b || {}), put: (p, b) => call("PUT", p, b || {}), del: (p) => call("DELETE", p), draft, jar };
}
async function tutor(name, verified) {
  const c = client(ipn()), email = name.toLowerCase().replace(/\W+/g, "-") + "-" + rnd() + "@example.com", pw = "long enough password " + rnd();
  const r = await c.post("/api/account", { action: "signup", email, password: pw, name });
  if (r.s !== 200) throw new Error("signup " + r.s + " " + r.t);
  if (verified) psql("update tutors set verified_at = now() where email = " + lit(email));
  return Object.assign(c, { email, pw, id: psql("select id from tutors where email = " + lit(email)) });
}
const cents = (id) => { const v = psql("select coalesce((data->>'cents')::numeric, 0) from docs where owner = 'usage' and id = " + lit(month + "|" + id)); return v === "" ? 0 : Number(v); };
const student = (id, name) => ({ id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", slots: [], bill: { email: "p@example.com" } });

let srv;
(async () => {
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const env = Object.assign({}, process.env, { PORT: SIDE, ANTHROPIC_API_KEY: "sk-fake", ANTHROPIC_BASE_URL: "http://127.0.0.1:" + fake.address().port,
    MAIL_FAKE: "1", MAIL_FAKE_DELAY_MS: "1500", PUSH_FAKE: "1", AI_TUTOR_MONTH_USD: "10" });
  for (const k of ["DRAFT_FAKE", "TIDY_FAKE", "ORDER_FAKE", "VERCEL"]) delete env[k];
  srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(B + "/api/session"); break; } catch (e) { await sleep(200); } }

  const first = client(ipn());
  ok("the first tutor signs in", (await first.post("/api/session", { password: process.env.TUTOR_PASSWORD })).s === 200);

  // ---- 3a. many answers at once can't pass the month's allowance together
  const T1 = await tutor("Near the cap", true);
  psql(`insert into docs (owner, id, data) values ('usage', ${lit(month + "|" + T1.id)}, '{"cents": 850, "calls": 40}') on conflict (owner, id) do update set data = excluded.data`);
  let many = await Promise.all([1, 2, 3, 4, 5].map(() => T1.draft("HANG")));
  ok("$8.50 of $10 used: of five drafts at once, at most one starts", many.filter((x) => x.s === 200).length <= 1, many.map((x) => x.s));
  ok("the others are told the month's AI is used up", many.filter((x) => x.s !== 200).every((x) => x.s === 429 && /month_limit|busy/.test((x.j || {}).error)), many.map((x) => (x.j || {}).error));
  const daily = (id) => Number(psql("select coalesce((data->>'n')::int, 0) from docs where owner = 'sys' and id = " + lit("drafts:" + id)) || 0);
  ok("the refused ones don't use up the day's drafts", daily(T1.id) === many.filter((x) => x.s === 200).length, [daily(T1.id), many.map((x) => x.s)]);
  many.forEach((x) => x.stop()); await sleep(800);
  ok("what the cut-off draft cost is charged", cents(T1.id) > 850, cents(T1.id));

  // ---- 3b. settled to the real cost; cut off part-way, it is still paid for; refused at once, it costs nothing
  const T2 = await tutor("Settles", true);
  let d = await T2.draft("hello"); const text = d.rest ? await d.rest() : "";
  ok("a draft streams", d.s === 200 && /Hello there\./.test(text.replace(/"\}\n\{"d":"/g, "")), d.s + " " + text.slice(0, 120));
  await sleep(300);
  ok("and costs what its tokens cost: 1000 in, 500 out = 1.4 cents", Math.abs(cents(T2.id) - 1.4) < 0.001, cents(T2.id));
  ok("counted as one answer", psql("select data->>'calls' from docs where owner = 'usage' and id = " + lit(month + "|" + T2.id)) === "1");
  const T3 = await tutor("Cuts off", true);
  d = await T3.draft("HANG"); ok("a long draft starts", d.s === 200, d);
  await sleep(700); d.stop(); await sleep(1200);
  // Its input (1000 tokens = 0.4 cents) as reported, and its output reckoned from the few words streamed: well under a
  // cent, nowhere near the $1.28 its whole output allowance would have cost.
  ok("cut off part-way, it is charged its input and what was streamed, not its whole allowance", cents(T3.id) > 0.4 && cents(T3.id) < 1, cents(T3.id));
  ok("and counted as one answer", psql("select data->>'calls' from docs where owner = 'usage' and id = " + lit(month + "|" + T3.id)) === "1");
  // Chinese runs at a token or more a character: a cut-off answer of 3000 characters is charged at least 3000 tokens
  // of output (6 cents), not half that.
  const T3z = await tutor("Cuts off in Chinese", true);
  d = await T3z.draft("HANG HANZI"); await sleep(700); d.stop(); await sleep(1200);
  ok("cut off part-way in Chinese, charged at least a token for every character", cents(T3z.id) >= 0.4 + 3000 * 0.002, cents(T3z.id));
  // and when Anthropic has already said how much it wrote, at least that
  const T3c = await tutor("Cuts off counted", true);
  d = await T3c.draft("HANG COUNTED"); await sleep(700); d.stop(); await sleep(1200);
  ok("cut off after Anthropic counted 20000 tokens of output, charged at least those", cents(T3c.id) >= 0.4 + 20000 * 0.002, cents(T3c.id));
  const fc = cents("tutor"), fcut = await first.draft("HANG"); await sleep(700); fcut.stop(); await sleep(1200);
  ok("the same for the first tutor: a cancelled draft adds about a cent to their cost, not $1.28", cents("tutor") - fc > 0.4 && cents("tutor") - fc < 1, cents("tutor") - fc);
  const T4 = await tutor("Refused", true);
  d = await T4.draft("FAIL"); const failed = d.rest ? await d.rest() : JSON.stringify(d.j);
  await sleep(300);
  ok("refused by Anthropic, it costs nothing", /bad_request/.test(failed) && cents(T4.id) === 0, [failed, cents(T4.id)]);
  ok("nothing is left set aside: no cost held, no answer counted, no slot taken", cents(T4.id) === 0 && (psql("select coalesce(data->>'calls', '0') from docs where owner = 'usage' and id = " + lit(month + "|" + T4.id)) || "0") === "0"
    && psql("select count(*) from docs where owner = 'aicall' and split_part(id, '|', 1) = " + lit(T4.id)) === "0");

  // ---- 3c. two AI answers at a time per tutor
  const T5 = await tutor("Busy", true);
  many = await Promise.all([1, 2, 3].map(() => T5.draft("HANG")));
  ok("of three drafts at once, two start", many.filter((x) => x.s === 200).length === 2, many.map((x) => x.s));
  ok("the third is told to wait", many.some((x) => x.s === 429 && (x.j || {}).error === "busy"), many.map((x) => (x.j || {}).error));
  ok("and it doesn't use up one of the day's drafts", daily(T5.id) === 2, daily(T5.id));
  // turned away just as the day turns: what it counted on the day before isn't taken off the new day's count
  const lock = spawn("psql", [process.env.DATABASE_URL, "-Atqc", "select pg_advisory_lock(hashtext(" + lit("kewai-ai|" + T5.id + "|draft") + ")), pg_sleep(2)"], { stdio: "ignore" }), unlocked = new Promise((r) => lock.on("exit", r));
  await sleep(500);
  const late = T5.draft("HANG"); await sleep(700);
  psql("update docs set data = '{\"day\": \"2099-01-01\", \"n\": 7}' where owner = 'sys' and id = " + lit("drafts:" + T5.id));
  const lateR = await late; await unlocked; await sleep(200);
  ok("(it was turned away as busy)", lateR.s === 429 && (lateR.j || {}).error === "busy", lateR.s);
  ok("a draft turned away after midnight leaves the new day's count alone", psql("select data::text from docs where owner = 'sys' and id = " + lit("drafts:" + T5.id)) === '{"n": 7, "day": "2099-01-01"}', psql("select data::text from docs where owner = 'sys' and id = " + lit("drafts:" + T5.id)));
  many.forEach((x) => x.stop()); await sleep(1200);
  psql("delete from docs where owner = 'sys' and id = " + lit("drafts:" + T5.id));
  d = await T5.draft("hello"); if (d.rest) await d.rest();
  ok("once they end, the next one starts", d.s === 200, d.s);
  const fd = await Promise.all([1, 2, 3].map(() => first.draft("HANG")));
  ok("the first tutor has no such limit", fd.every((x) => x.s === 200), fd.map((x) => x.s));
  fd.forEach((x) => x.stop()); await sleep(800);

  // ---- 5. an unconfirmed tutor's AI is off, the students' too
  const U = await tutor("Unconfirmed", false), sU = "s-u-" + rnd();
  d = await U.draft("hello");
  ok("an unconfirmed tutor can't draft", d.s === 403 && d.j.error === "unverified", d.s + " " + JSON.stringify(d.j));
  await U.put("/api/docs?id=" + sU, { data: student(sU, "Ula") });
  const pupil = client(ipn()); await pupil.post("/api/student", { token: (await U.post("/api/invite?student=" + sU)).j.token });
  let r = await pupil.post("/api/tidy", { rows: [["学生", "", ""]] });
  ok("nor can their students' lists be tidied by AI", r.s === 403 && r.j.error === "unverified", r);
  psql("update tutors set verified_at = now() where id = " + lit(U.id));
  r = await pupil.post("/api/tidy", { rows: [["学生", "", ""]] });
  ok("once confirmed, they can", r.s === 200, r);
  ok("and the tidying is charged to the tutor at its real cost", Math.abs(cents(U.id) - 1.4) < 0.001, cents(U.id));

  // ---- 7. "Forgot your password" answers as quickly for an account as for no account (the email goes in the background)
  const F = await tutor("Forgetful", true);
  const time = async (email) => { const t = Date.now(); const x = await client(ipn()).post("/api/account", { action: "forgot", email }); return { ms: Date.now() - t, s: x.s }; };
  await time("warm-up-" + rnd() + "@example.com");
  const known = await time(F.email), unknown = await time("nobody-" + rnd() + "@example.com");
  ok("the same answer either way", known.s === 200 && unknown.s === 200);
  ok("and no slower for an account that exists (the email takes 1.5 s here)", known.ms < 1000 && unknown.ms < 1000, { known: known.ms, unknown: unknown.ms });
  await sleep(1700);
  ok("the email still goes", ((await first.get("/api/talk?outbox=1")).j.sent || []).some((m) => m.to === F.email && /#reset=/.test(m.text)));

  // ---- 9. a shared sheet tells only one's own student
  const A = await tutor("Tutor A", true), Bt = await tutor("Tutor B", true), sA = "s-a-" + rnd();
  await A.put("/api/docs?id=" + sA, { data: student(sA, "Amy") });
  const pushed = async () => ((await first.get("/api/talk?outbox=1")).j.pushed || []).filter((p) => p.who === "s:" + sA).length;
  const p0 = await pushed();
  r = await Bt.put("/api/docs?id=l-b-" + rnd(), { data: { kind: "lesson", studentId: sA, shared: true, review: { title: "Click this" } } });
  ok("another tutor's sheet naming A's student saves as their own", r.s === 200);
  ok("but A's student hears nothing of it", (await pushed()) === p0, await pushed());
  r = await A.put("/api/docs?id=l-a-" + rnd(), { data: { kind: "lesson", studentId: sA, shared: true, review: { title: "Hello" } } });
  ok("A's own shared sheet does tell them", (await pushed()) === p0 + 1, await pushed());

  console.log(pass + " passed, " + fail + " failed"); srv.kill(); fake.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); try { srv.kill(); } catch (x) {} process.exit(1); });
