// What a student got wrong comes back. Nothing is marked by the tutor: a word or sentence answered wrong in the student's
// own practice leads their next session, then rests a day, three, a week as they get it right. Sentences are remembered
// the way words are. The tutor sees when each student last opened their page and last practised, and what they got wrong.
// Starts its own copy of the app on port 4190 (nine below KEWAI_TEST_PORT, if set), against the scratch database, with
// stand-ins for Apple's notifications and for the check of a sentence's word order.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 9), B = "http://localhost:" + SIDE, H = { Origin: B };
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(process.env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 500) : "")); } };
const env = Object.assign({}, process.env, { PORT: SIDE, MAIL_FAKE: "1", PUSH_FAKE: "1", PUBLIC_URL: B, ORDER_FAKE: "VERDICT: NO NOTE: The time word goes first here." }); delete env.VERCEL;
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env, stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1200, height: 900 } }), errs = [];
  const watch = (c) => c.on("page", (p) => { p.on("pageerror", (e) => errs.push(String(e.message))); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 200)); }); });
  watch(ctx);
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs;
  const doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const pushed = async (who) => (await (await ctx.request.get(B + "/api/talk?outbox=1")).json()).pushed.filter((p) => p.who === who);
  const student = (id, name) => put(id, { id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {} });
  const page = async (id) => (await (await ctx.request.post(B + "/api/invite?student=" + id, { data: {}, headers: H })).json());
  const invite = async (id) => (await (await ctx.request.get(B + "/api/invite?student=" + id)).json());
  const V = (h, p, m) => ({ hanzi: h, pinyin: p, meaning: m, note: "" }), L = (h, p, m) => ({ hanzi: h, pinyin: p, meaning: m });
  const REVIEW = { title: "Ordering drinks", note: "", homework: "", practice: [], builds: [],
    vocab: [V("咖啡", "kāfēi", "coffee"), V("杯", "bēi", "cup"), V("茶", "chá", "tea"), V("水", "shuǐ", "water"), V("要", "yào", "to want"), V("喝", "hē", "to drink")],
    sentences: [L("我要一杯咖啡。", "Wǒ yào yì bēi kāfēi.", "I would like a coffee."), L("你要喝水吗？", "Nǐ yào hē shuǐ ma?", "Do you want to drink water?"), L("好。", "Hǎo.", "OK.")],
    grammar: [{ pattern: "要 + a thing", explanation: "To ask for something.", examples: [L("我要一杯茶。", "Wǒ yào yì bēi chá.", "I would like a tea."), L("他要喝咖啡。", "Tā yào hē kāfēi.", "He wants to drink coffee.")] }] };
  const sheet = (id, sid, shared, more) => put(id, Object.assign({ id, kind: "lesson", studentId: sid, date: "2026-12-01", rawNotes: "secret notes", shared, review: REVIEW, check: [] }, more || {}));
  const asStudent = async (link, size) => { const c = await br.newContext({ viewport: size || { width: 390, height: 800 } }); watch(c);
    const r = await c.request.post(B + "/api/student", { data: { token: link.token }, headers: H }); if (r.status() !== 200) throw new Error("student sign-in " + r.status()); return c; };
  const me = async (c) => (await (await c.request.get(B + "/api/student")).json());
  // anything an earlier run that stopped half-way left behind
  psql("delete from docs where id like 'ms-%' or owner like 's:ms-%' or (owner in ('talk', 'talklog') and id like 'ms-%'); delete from student_links where student_id like 'ms-%'; delete from push_tokens where who like 's:ms-%'");
  const before = (await all()).map((d) => d.id), T = Date.now() - 3600e3;

  // ---------- what the server keeps, sends and says ----------
  await student("ms-dan", "Dan Missed"); const dan = await page("ms-dan");
  let inv = await invite("ms-dan"), act = (await (await ctx.request.get(B + "/api/invite?student=_all")).json()).activity || {};
  ok("a student who hasn't opened their page shows as never opened", inv.opened === 0 && act["ms-dan"] && act["ms-dan"].link === true && act["ms-dan"].opened === 0 && act["ms-dan"].practised === "", [inv.opened, act["ms-dan"]]);
  await sheet("ms-1", "ms-dan", true);
  const dc = await asStudent(dan);
  let j = await me(dc);
  await wait(400); inv = await invite("ms-dan"); act = (await (await ctx.request.get(B + "/api/invite?student=_all")).json()).activity;
  ok("opening their page is noted for the tutor", inv.opened > Date.now() - 60000 && act["ms-dan"].opened === inv.opened, [inv.opened, act["ms-dan"]]);
  ok("the student is not sent that record", !("seen" in j.own) && !("opened" in j));
  const sw = await dc.request.put(B + "/api/student?doc=seen", { data: { data: { at: 1 } }, headers: H });
  ok("and can't write it", sw.status() === 400, sw.status());
  await sheet("ms-1", "ms-dan", true, { missed: { "w:杯": T } });
  j = await me(dc);
  ok("nothing the tutor's side saves on a sheet marks things for the student", !("missed" in j.sheets[0]) && !(await pushed("s:ms-dan")).some((x) => /last class/i.test(x.title)), j.sheets[0]);
  // sentences are remembered like words
  const today = new Date().toISOString().slice(0, 10);
  const pw = await dc.request.put(B + "/api/student?doc=progress", { data: { data: { box: { "s:你要喝水吗？": { b: 2, due: 5, t: 7 }, "w:喝": { b: 1, due: 5, t: 7 }, "x:nope": { b: 1, due: 5, t: 7 } }, days: { [today]: 4 } } }, headers: H });
  j = await me(dc);
  ok("a sentence's progress is kept, like a word's", pw.status() === 200 && j.own.progress.box["s:你要喝水吗？"] && j.own.progress.box["s:你要喝水吗？"].b === 2 && j.own.progress.box["w:喝"].b === 1 && !j.own.progress.box["x:nope"], j.own.progress);
  act = (await (await ctx.request.get(B + "/api/invite?student=_all")).json()).activity;
  ok("the tutor's list knows the last day they practised", act["ms-dan"].practised === today, act["ms-dan"]);
  // the tutor looking at a student's side is not the student opening it
  await student("ms-eve", "Eve Missed"); await page("ms-eve"); await sheet("ms-e1", "ms-eve", true);
  const peek = await ctx.request.get(B + "/api/student?as=ms-eve"); await wait(400);
  ok("the tutor's look at a student's side doesn't count as the student opening it", peek.status() === 200 && (await invite("ms-eve")).opened === 0);
  await dc.close();

  // ---------- the student's page ----------
  await student("ms-gio", "Gio Missed"); const gio = await page("ms-gio");
  await sheet("ms-g1", "ms-gio", true);
  const gc = await asStudent(gio), gp = await gc.newPage();
  // as if they practised yesterday: 杯 and one sentence wrong, the other words right
  { const past = Date.now() - 20 * 3600e3, box0 = { "w:杯": { b: 0, due: past, t: past }, "s:我要一杯咖啡。": { b: 0, due: past, t: past } };
    ["咖啡", "茶", "水", "要", "喝"].forEach((w) => { box0["w:" + w] = { b: 1, due: past, t: past }; });
    await gc.request.put(B + "/api/student?doc=progress", { data: { data: { box: box0, days: {} } }, headers: H }); }
  const home = async () => { await gp.goto(B + "/" + gio.slug + "?n=" + Date.now() + "#" + gio.token); await gp.waitForSelector("#tabs:not([hidden])"); await gp.waitForTimeout(400); await gp.click('#tabs [data-id="today"]'); await gp.waitForTimeout(300); };
  const gtext = (sel) => gp.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, sel);
  await home();
  ok("Home counts the sentence with the words", /6 words, 1 sentence/.test(await gtext(".box.due .big")), await gtext(".box.due"));
  ok("and says how many they missed last time", /You missed 2 of these last time\. They come first\./.test(await gtext("#missed-last")), await gtext("#missed-last"));
  const box = async () => (await me(gc)).own.progress.box; let bx;
  // Walk today's session, answering everything right, and note the order things are asked in.
  const MEAN = Object.fromEntries(REVIEW.vocab.map((v) => [v.hanzi, v.meaning])), SENT = REVIEW.sentences.concat(REVIEW.grammar[0].examples), asked = [];
  await gp.click('.box.due [data-act="go"]'); await gp.waitForTimeout(400);
  const goal = await gtext(".row .mut.small");
  for (let step = 0; step < 30; step++) {
    if (/That's today's session/.test(await gtext("#app h1"))) break;
    if (await gp.$('[data-act="learned"]')) { asked.push("new:" + (await gtext(".fc .zh, .fc .h")).trim()); await gp.click('[data-act="learned"]'); await gp.waitForTimeout(250); continue; }
    if (await gp.$('[data-act="check-build"]')) {
      const m = (await gtext(".q .front-m")).trim(), sen = SENT.find((x) => x.meaning === m); asked.push("build:" + (sen ? sen.hanzi : m));
      const n = await gp.$$eval('.bank [data-act="chip"]', (x) => x.length);
      for (let i = 0; i < n; i++) await gp.click(`.bank [data-act="chip"][data-id="${i}"]`);
      await gp.click('[data-act="check-build"]'); await gp.waitForTimeout(300);
      if (asked.length === 2) ok("built in the sheet's order, it is right", /Right/.test(await gtext(".fb")), await gtext(".fb"));
      await gp.click("#next"); await gp.waitForTimeout(250); continue;
    }
    if (await gp.$(".opts")) {
      const zh = (await gp.evaluate(() => { const e = document.querySelector(".q .zh, .q .h, .q [lang=zh]"); return e ? e.textContent : ""; })).trim(), front = (await gtext(".q .front-m")).trim();
      const h = zh ? Object.keys(MEAN).find((k) => zh.includes(k)) : Object.keys(MEAN).find((k) => MEAN[k] === front); asked.push("ask:" + h);
      await gp.click(`.opt:has-text("${zh ? MEAN[h] : h}")`); await gp.waitForTimeout(2200); continue;
    }
    asked.push("?" + (await gtext("#app")).slice(0, 80)); break;
  }
  ok("today's session starts with the word they got wrong, then the sentence they got wrong", asked[0] === "ask:杯" && asked[1] === "build:我要一杯咖啡。", asked);
  const builds = asked.filter((x) => /^build:/.test(x));
  ok("the missed word is also met inside another sentence, and sentences stay few", /of 8 done/.test(goal) && builds.length === 2 && builds[1] === "build:我要一杯茶。", [goal, asked]);
  ok("the session ends", /That's today's session/.test(await gtext("#app h1")), asked);
  await gp.waitForTimeout(1200); bx = await box();
  ok("a right answer rests the word until tomorrow, and the sentence too; words already going well rest longer", bx["w:杯"].b === 1 && bx["w:杯"].due > Date.now() && bx["s:我要一杯咖啡。"].b === 1 && bx["s:我要一杯咖啡。"].due > Date.now() && bx["s:我要一杯茶。"].b === 1 && bx["w:茶"].b === 2, bx);
  await home();
  ok("and Home has nothing left for today", !(await gp.$("#missed-last")) && /All caught up|Done for today/.test(await gtext(".stack.home")), await gtext(".stack.home").then((t) => t.slice(0, 200)));
  // a sentence built wrong comes back
  await gp.click('#tabs [data-id="practice"]'); await gp.waitForTimeout(300);
  await gp.click('[data-act="begin"][data-id="build"]'); await gp.waitForTimeout(300);
  const wm = (await gtext(".q .front-m")).trim(), wkey = "s:" + (SENT.find((x) => x.meaning === wm) || {}).hanzi, wn = await gp.$$eval('.bank [data-act="chip"]', (x) => x.length);
  for (let i = wn - 1; i >= 0; i--) await gp.click(`.bank [data-act="chip"][data-id="${i}"]`);
  await gp.click('[data-act="check-build"]'); await gp.waitForTimeout(900);
  ok("a sentence built in an order that doesn't work is marked wrong", /Not quite|The time word goes first/.test(await gtext("#app")), (await gtext("#app")).slice(0, 300));
  await gp.click('[data-act="stop"]').catch(() => {}); await gp.waitForTimeout(1300); bx = await box();
  ok("and is due again at once, on the server too", bx[wkey] && bx[wkey].b === 0 && bx[wkey].due <= Date.now(), [wkey, bx[wkey]]);
  await home();
  ok("Home offers it again", /1 sentence/.test(await gtext(".stack.home")), await gtext(".stack.home").then((t) => t.slice(0, 200)));
  ok("and says it was missed", /You missed 1 of these last time\. It comes first\./.test(await gtext("#missed-last")), await gtext("#missed-last"));
  await gc.close();
  // ---------- the tutor's side ----------
  await student("ms-ana", "Ana Missed"); const ana = await page("ms-ana"); await sheet("ms-a1", "ms-ana", true); await student("ms-nol", "Nolink Missed");
  const p = await ctx.newPage(), text = (sel) => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, sel);
  await p.goto(B + "/?student=ms-ana"); await p.waitForTimeout(1300);
  await p.click('main [data-act="lesson"][data-id="ms-a1"]'); await p.waitForSelector("#pv", { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500);
  ok("the sheet page has nothing to mark", !(await p.$("#missed")) && !/missed in class/i.test(await text("main")));
  // the student's page and the Students list
  const ac = await asStudent(ana); await me(ac); await wait(400);
  await ac.request.put(B + "/api/student?doc=progress", { data: { data: { box: { "w:杯": { b: 3, due: Date.now() + 864e5, t: Date.now() }, "w:茶": { b: 0, due: 5, t: Date.now() - 5000 }, "s:我要一杯咖啡。": { b: 0, due: 5, t: Date.now() } }, days: { [today]: 2 } } }, headers: H });
  await p.goto(B + "/?z=1#students"); await p.waitForTimeout(1500);
  const rows = await p.$$eval(".people .trow", (r) => Object.fromEntries(r.map((x) => [x.querySelector("b").textContent.replace(/^./, "").trim(), (x.querySelector(".pr") || {}).textContent || ""])));
  ok("the Students list says who practised and when", /their practice/i.test(await text(".people .thead")) && rows["Ana Missed"] === "Practised today" && rows["Eve Missed"] === "Not opened yet" && rows["Nolink Missed"] === "" && rows["Dan Missed"] === "Practised today", rows);
  await p.click('[data-act="student"][data-id="ms-ana"]'); await p.waitForSelector("#portal"); await p.waitForTimeout(900);
  ok("a student's page says when they last opened theirs", /Last opened their page today/.test(await text("#portal")), await text("#portal").then((t) => t.slice(-400)));
  ok("and what they got wrong last time, newest first", /Got wrong last time in practice: 我要一杯咖啡。、茶\. These come first in their next session\./.test(await text("#shaky")), await text("#shaky"));
  ok("words practised still counts words only", /2 words practised, 1 known well/.test(await text("#portal")), await text("#portal").then((t) => t.slice(-400)));
  await ac.close();
  // on a phone the list still fits
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto(B + "/?w=1#students"); await p.waitForTimeout(1300);
  ok("on a phone the Students list still fits the screen", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll(".people .pr")].some((e) => e.textContent === "Practised today" && e.getBoundingClientRect().width > 0)));
  await p.close();

  for (const d of await all()) if (before.indexOf(d.id) < 0) await ctx.request.delete(B + "/api/docs?id=" + d.id, { data: {}, headers: H });
  ok("deleting a student removes the note of when they opened their page", psql("select count(*) from docs where owner like 's:ms-%'") === "0", psql("select owner, id from docs where owner like 's:ms-%'"));
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
