// What a student missed in class. On a sheet the tutor taps the words, sentences and patterns that didn't stick. On the
// student's page those go to the front of practice and come back a day later, then three, then a week; sentences are
// remembered the way words are. The student is told once, without a word of what was marked. The tutor sees when each
// student last opened their page and last practised.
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
  ok("a sheet with nothing marked sends no marks", j.sheets.length === 1 && JSON.stringify(j.sheets[0].missed) === "{}", j.sheets[0] && j.sheets[0].missed);
  await wait(400); inv = await invite("ms-dan"); act = (await (await ctx.request.get(B + "/api/invite?student=_all")).json()).activity;
  ok("opening their page is noted for the tutor", inv.opened > Date.now() - 60000 && act["ms-dan"].opened === inv.opened, [inv.opened, act["ms-dan"]]);
  ok("the student is not sent that record", !("seen" in j.own) && !("opened" in j));
  const sw = await dc.request.put(B + "/api/student?doc=seen", { data: { data: { at: 1 } }, headers: H });
  ok("and can't write it", sw.status() === 400, sw.status());
  const n0 = (await pushed("s:ms-dan")).length;
  await sheet("ms-1", "ms-dan", true, { missed: { "w:杯": T, "s:我要一杯咖啡。": T, "junk": T, "w:": T, "w:茶": "soon", ["s:" + "长".repeat(200)]: T } });
  let ps = await pushed("s:ms-dan");
  ok("marking what was missed tells the student once", ps.length === n0 + 1 && ps[ps.length - 1].title === "From your last class", ps.slice(-2));
  ok("without saying what it was", !/杯|咖啡|coffee|cup/.test(JSON.stringify(ps[ps.length - 1])));
  j = await me(dc);
  ok("their page gets the marks, and only well-formed ones", JSON.stringify(Object.keys(j.sheets[0].missed).sort()) === JSON.stringify(["s:我要一杯咖啡。", "w:杯"]) && j.sheets[0].missed["w:杯"] === T, j.sheets[0].missed);
  await sheet("ms-1", "ms-dan", true, { missed: { "w:杯": T, "s:我要一杯咖啡。": T, "w:茶": T + 5 } });
  ok("marking more on the same sheet doesn't tell them again", (await pushed("s:ms-dan")).length === n0 + 1);
  await sheet("ms-2", "ms-dan", false, { missed: { "w:水": T } });
  ok("marks on a sheet they don't have yet tell them nothing", (await pushed("s:ms-dan")).length === n0 + 1 && (await me(dc)).sheets.length === 1);
  await sheet("ms-2", "ms-dan", true, { missed: { "w:水": T } });
  ps = await pushed("s:ms-dan");
  ok("sending that sheet is announced as a new sheet, once", ps.length === n0 + 2 && ps[ps.length - 1].body === "Your review sheet is ready.", ps.slice(-2));
  // sentences are remembered like words
  const today = new Date().toISOString().slice(0, 10);
  const pw = await dc.request.put(B + "/api/student?doc=progress", { data: { data: { box: { "s:你要喝水吗？": { b: 2, due: 5, t: 7 }, "w:喝": { b: 1, due: 5, t: 7 }, "x:nope": { b: 1, due: 5, t: 7 } }, days: { [today]: 4 } } }, headers: H });
  j = await me(dc);
  ok("a sentence's progress is kept, like a word's", pw.status() === 200 && j.own.progress.box["s:你要喝水吗？"] && j.own.progress.box["s:你要喝水吗？"].b === 2 && j.own.progress.box["w:喝"].b === 1 && !j.own.progress.box["x:nope"], j.own.progress);
  act = (await (await ctx.request.get(B + "/api/invite?student=_all")).json()).activity;
  ok("the tutor's list knows the last day they practised", act["ms-dan"].practised === today, act["ms-dan"]);
  // the tutor looking at a student's side is not the student opening it
  await student("ms-eve", "Eve Missed"); await page("ms-eve"); await sheet("ms-e1", "ms-eve", true, { missed: { "w:杯": T } });
  const peek = await ctx.request.get(B + "/api/student?as=ms-eve"); await wait(400);
  ok("the tutor's look at a student's side doesn't count as the student opening it", peek.status() === 200 && (await invite("ms-eve")).opened === 0);
  await dc.close();

  // ---------- the student's page ----------
  await student("ms-gio", "Gio Missed"); const gio = await page("ms-gio");
  await sheet("ms-g1", "ms-gio", true, { missed: { "w:杯": T, "s:我要一杯咖啡。": T } });
  const gc = await asStudent(gio), gp = await gc.newPage();
  const home = async () => { await gp.goto(B + "/" + gio.slug + "?n=" + Date.now() + "#" + gio.token); await gp.waitForSelector("#tabs:not([hidden])"); await gp.waitForTimeout(400); await gp.click('#tabs [data-id="today"]'); await gp.waitForTimeout(300); };
  const gtext = (sel) => gp.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, sel);
  await home();
  ok("Home counts the sentence with the words", /6 words, 1 sentence/.test(await gtext(".box.due .big")), await gtext(".box.due"));
  ok("and says how many were marked in class, with no list of them", /marked 2 of these in class to go over again/.test(await gtext("#from-class")) && !/杯/.test(await gtext("#from-class")), await gtext("#from-class"));
  await gp.waitForTimeout(1200);
  const box = async () => (await me(gc)).own.progress.box;
  let bx = await box();
  ok("the marked word and sentence are due now, and saved so it is the same on their other devices", bx["w:杯"] && bx["w:杯"].b === 0 && bx["w:杯"].due <= Date.now() && bx["s:我要一杯咖啡。"] && bx["s:我要一杯咖啡。"].b === 0, bx);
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
  ok("today's session starts with the word missed in class, asked as a question, then the missed sentence", asked[0] === "ask:杯" && asked[1] === "build:我要一杯咖啡。", asked);
  const builds = asked.filter((x) => /^build:/.test(x));
  ok("the missed word is also met inside another sentence, and sentences stay few", /of 8 done/.test(goal) && builds.length === 2 && builds[1] === "build:我要一杯茶。", [goal, asked]);
  ok("the session ends", /That's today's session/.test(await gtext("#app h1")), asked);
  await gp.waitForTimeout(1200); bx = await box();
  ok("a right answer rests the word until tomorrow, and the sentence too", bx["w:杯"].b === 1 && bx["w:杯"].due > Date.now() && bx["s:我要一杯咖啡。"].b === 1 && bx["s:我要一杯咖啡。"].due > Date.now() && bx["s:我要一杯茶。"].b === 1, bx);
  await home(); await gp.waitForTimeout(1200); bx = await box();
  ok("coming back, the marks are not applied a second time", bx["w:杯"].b === 1 && bx["s:我要一杯咖啡。"].b === 1, bx);
  ok("and Home has nothing left for today", !(await gp.$("#from-class")) && /All caught up|Done for today/.test(await gtext(".stack.home")), await gtext(".stack.home").then((t) => t.slice(0, 200)));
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
  // the tutor marks the same word again after the next class: it starts over
  const kept = wkey === "s:我要一杯咖啡。" ? "s:我要一杯茶。" : "s:我要一杯咖啡。";      // one they built right today
  await sheet("ms-g1", "ms-gio", true, { missed: { "w:杯": Date.now(), [kept]: T } });
  await home(); await gp.waitForTimeout(1200); bx = await box();
  ok("a word marked again starts over; a mark older than their last answer changes nothing", bx["w:杯"].b === 0 && bx[kept].b === 1, bx);
  await gc.close();
  // the tutor looking at a student's side sees the marks at work, and saves nothing
  { const p = await ctx.newPage(); await p.goto(B + "/s?as=ms-eve"); await p.waitForSelector("#tabs:not([hidden])"); await p.waitForTimeout(1500);
    ok("the tutor's view of their side shows the same", /marked 1 of these in class/.test(await p.evaluate(() => (document.querySelector("#from-class") || {}).innerText || "")));
    ok("and leaves the student's record alone", (psql("select count(*) from docs where owner = 's:ms-eve' and id = 'progress'") === "0"));
    await p.close(); }

  // ---------- the tutor's side ----------
  await student("ms-ana", "Ana Missed"); const ana = await page("ms-ana"); await sheet("ms-a1", "ms-ana", true); await student("ms-nol", "Nolink Missed");
  const p = await ctx.newPage(), text = (sel) => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, sel);
  await p.goto(B + "/?student=ms-ana"); await p.waitForTimeout(1300);
  await p.click('main [data-act="lesson"][data-id="ms-a1"]'); await p.waitForSelector("#pv", { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500);
  const chips = await p.$$eval("#missed .pick", (b) => b.map((x) => x.textContent.trim()));
  ok("the sheet offers its words, sentences and patterns to mark", /What Ana Missed missed in class/.test(await text("#missed h2")) && chips.slice(0, 6).join() === "咖啡,杯,茶,水,要,喝" && chips.includes("我要一杯咖啡。") && chips.includes("要 + a thing"), chips);
  ok("a sentence too short to rebuild is not offered", !chips.includes("好。"));
  ok("the list is the tutor's alone", /Ana Missed never sees this list/.test(await text("#missed")));
  const n1 = (await pushed("s:ms-ana")).length;
  await p.click('#missed .pick:has-text("杯")'); await p.waitForTimeout(1300);
  ok("tapping a word marks it and says where it went", (await p.getAttribute('#missed .pick:has-text("杯")', "aria-pressed")) === "true" && /1 marked\. In Ana Missed's practice now\./.test(await text("#missed-n")), await text("#missed"));
  let a1 = await doc("ms-a1");
  ok("the mark is saved on the sheet with the time", a1.missed && Object.keys(a1.missed).join() === "w:杯" && a1.missed["w:杯"] > Date.now() - 60000, a1.missed);
  ok("and the student is told", (await pushed("s:ms-ana")).length === n1 + 1);
  await p.click('#missed .pick:has-text("要 + a thing")'); await p.waitForTimeout(1300);
  a1 = await doc("ms-a1");
  ok("marking a pattern marks its example sentences", Object.keys(a1.missed).sort().join() === "s:他要喝咖啡。,s:我要一杯茶。,w:杯" && /2 marked/.test(await text("#missed-n")), a1.missed);
  ok("without telling the student a second time", (await pushed("s:ms-ana")).length === n1 + 1);
  await p.click('#missed .pick:has-text("要 + a thing")'); await p.waitForTimeout(1300);
  a1 = await doc("ms-a1");
  ok("tapping again unmarks it", Object.keys(a1.missed).join() === "w:杯" && (await p.getAttribute('#missed .pick:has-text("要 + a thing")', "aria-pressed")) === "false", a1.missed);
  // the student's page and the Students list
  const ac = await asStudent(ana); await me(ac); await wait(400);
  await ac.request.put(B + "/api/student?doc=progress", { data: { data: { box: { "w:杯": { b: 3, due: Date.now() + 864e5, t: Date.now() } }, days: { [today]: 2 } } }, headers: H });
  await sheet("ms-a1", "ms-ana", true, { missed: { "w:杯": T, "s:我要一杯咖啡。": T } });
  await p.goto(B + "/?z=1#students"); await p.waitForTimeout(1500);
  const rows = await p.$$eval(".people .trow", (r) => Object.fromEntries(r.map((x) => [x.querySelector("b").textContent.replace(/^./, "").trim(), (x.querySelector(".pr") || {}).textContent || ""])));
  ok("the Students list says who practised and when", /their practice/i.test(await text(".people .thead")) && rows["Ana Missed"] === "Practised today" && rows["Eve Missed"] === "Not opened yet" && rows["Nolink Missed"] === "" && rows["Dan Missed"] === "Practised today", rows);
  await p.click('[data-act="student"][data-id="ms-ana"]'); await p.waitForSelector("#portal"); await p.waitForTimeout(900);
  ok("a student's page says when they last opened theirs", /Last opened their page today/.test(await text("#portal")), await text("#portal").then((t) => t.slice(-400)));
  ok("and how what was missed in class is going", /Missed in class: 1 of 2 now holds\. Still coming back: 我要一杯咖啡。/.test(await text("#missed-how")), await text("#missed-how"));
  ok("words practised still counts words only", /1 word practised, 1 known well/.test(await text("#portal")), await text("#portal").then((t) => t.slice(-400)));
  await ac.close();
  // a practice sheet written between classes has no class to have missed things in
  await sheet("ms-a2", "ms-ana", true, { extra: true, practice: true });
  await p.goto(B + "/?student=ms-ana&y=1"); await p.waitForTimeout(1300);
  await p.click('main [data-act="lesson"][data-id="ms-a2"]'); await p.waitForSelector("#pv", { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500);
  ok("a practice sheet has no missed-in-class card", !(await p.$("#missed")));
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
