// A practice sheet: made for a student with no class and no notes, from what they were already taught. Found from the
// New menu, the New sheet page and the student's page. It is kept as an extra, so it never stands in for a class's own
// sheet, and its words are headed as ones to go back over, on the tutor's page and on the student's.
// Home offers one for a student who has had no class for three weeks, until one is made or the tutor says there's no need.
// Starts its own copy of the app on port 4193 (six below KEWAI_TEST_PORT, if set), against the scratch database,
// with its own stand-in AI answer.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 6), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
const FAKE = JSON.stringify({ title: "Café words again", note: "Here are the café words, with new sentences to try them in.", vocab: [{ hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee", note: "" }, { hanzi: "杯", pinyin: "bēi", meaning: "cup", note: "" }],
  sentences: [{ hanzi: "我要一杯咖啡。", pinyin: "Wǒ yào yì bēi kāfēi.", meaning: "I would like a coffee." }], builds: [], grammar: [], practice: [{ prompt: "Say it in Chinese: how much is it?", answer: "多少钱？" }], homework: "", check: ["Nothing new on this one."] });
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE, DRAFT_FAKE: "2|" + FAKE }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const student = (id, name, extras) => put(id, { id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: ["drops 杯 after a number"], slots: [], skips: [], billed: {}, extras });
  const sheet = (id, sid, date, title, vocab) => put(id, { id, kind: "lesson", studentId: sid, date, rawNotes: "notes", shared: true, review: { title, note: "", vocab, sentences: [], builds: [], grammar: [], practice: [{ prompt: "Say: one coffee", answer: "一杯咖啡" }], homework: "" }, check: [], nextIdeas: sid === "pr-maya" ? ["Ordering food to take away"] : [], created: Date.now() });
  const before = (await all()).map((d) => d.id);
  // Maya: last taught 30 days ago. Tom: 3 days ago. Ana: never. Zoe: a class earlier today that still has no sheet, and a practice sheet dated today.
  const late = new Date().getHours() >= 1;      // the class "earlier today" is at midnight; in the half hour after midnight it is not over yet
  await student("pr-maya", "Maya Practice", [{ id: "e0", date: day(30), time: "10:00", mins: 30 }]);
  await student("pr-zoe", "Zoe Practice", [{ id: "e1", date: day(0), time: "00:00", mins: 30 }]);
  await put("pr-lz", { id: "pr-lz", kind: "lesson", extra: true, practice: true, shared: false, studentId: "pr-zoe", date: day(0), rawNotes: "", ask: "", review: { title: "Zoe's practice", note: "", vocab: [{ hanzi: "茶", pinyin: "chá", meaning: "tea", note: "" }], sentences: [], builds: [], grammar: [], practice: [], homework: "" }, check: [], nextIdeas: [], created: Date.now() });
  await student("pr-tom", "Tom Practice", [{ id: "e0", date: day(3), time: "10:00", mins: 30 }]);
  await student("pr-ana", "Ana Practice", []);
  // Wen: 40 days, nothing booked. Xu: 40 days, but a class in two days. Yu: last taught 100 days ago. (Named to sort after Tom: the New sheet page shows the first ten names.)
  await student("pr-wen", "Wen Practice", [{ id: "e0", date: day(40), time: "10:00", mins: 30 }]);
  await student("pr-xu", "Xu Practice", [{ id: "e0", date: day(40), time: "10:00", mins: 30 }, { id: "e1", date: day(-2), time: "10:00", mins: 30 }]);
  await student("pr-yu", "Yu Practice", []);
  // Yao: no sheets, and a class on the schedule 75 days ago (the schedule is read back as far as Home goes on asking)
  await student("pr-yao", "Yao Practice", [{ id: "e0", date: day(75), time: "10:00", mins: 30 }]);
  await put("pr-lo", { id: "pr-lo", kind: "lesson", studentId: "pr-yu", date: day(100), rawNotes: "notes", review: { title: "Long ago", note: "", vocab: [], sentences: [], builds: [], grammar: [], practice: [], homework: "" }, check: [], nextIdeas: [], created: Date.now() });
  await sheet("pr-l1", "pr-maya", day(30), "Ordering drinks", [{ hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee", note: "" }, { hanzi: "杯", pinyin: "bēi", meaning: "cup", note: "" }, { hanzi: "多少钱", pinyin: "duōshao qián", meaning: "how much", note: "" }]);
  await sheet("pr-l2", "pr-tom", day(3), "Weather", [{ hanzi: "天气", pinyin: "tiānqì", meaning: "weather", note: "" }]);

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const asked = []; p.on("request", (r) => { if (r.method() === "POST" && /\/api\/draft$/.test(new URL(r.url()).pathname)) { try { asked.push(String(r.postDataJSON().messages[0].content)); } catch (e) { asked.push(""); } } });
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const paper = () => p.evaluate(() => { const h = document.querySelector("#pv"); return h && h.shadowRoot ? h.shadowRoot.querySelector(".sheet").innerText : ""; });
  const mine = async () => (await all()).filter((d) => d.data && d.data.kind === "lesson" && d.data.practice === true && /^pr-(maya|tom|ana)$/.test(d.data.studentId)).map((d) => d.data);

  // 1. from the New menu: who it is for, the longest without a class first
  await p.goto(B + "/#today"); await p.waitForSelector(".newbtn"); await p.waitForTimeout(900);
  // 0. Home says who has gone quiet: three weeks without a class and none coming, and nobody else
  const more = async () => { await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1000 }).catch(() => {}); await p.waitForTimeout(200); };
  const nudged = async () => p.$$eval('.need [data-act="practice-for"]', (els) => els.map((e) => e.getAttribute("data-id")).filter((id) => /^pr-/.test(id)));
  const need = (id) => p.innerText(`.need:has([data-act="practice-for"][data-id="${id}"])`).catch(() => "");
  await more();
  ok("Home offers a practice sheet for the three who have gone quiet, the longest first", (await nudged()).join() === "pr-yao,pr-wen,pr-maya", await nudged());
  ok("and says how long it has been", /Maya Practice hasn't had a class in 4 weeks/.test(await need("pr-maya")) && /Wen Practice hasn't had a class in 6 weeks/.test(await need("pr-wen")), await need("pr-maya"));
  await p.click('.need [data-act="quiet-skip"][data-id="pr-wen"]'); await p.waitForTimeout(300);
  ok("No need says it won't ask again until her next class", /Won't ask again until Wen Practice has had another class/.test(await text("#toast")), await text("#toast"));
  await p.waitForTimeout(1300); await p.goto(B + "/#today"); await p.waitForSelector(".newbtn"); await p.waitForTimeout(900); await more();
  ok("and it stays quiet after a reload", (await nudged()).join() === "pr-yao,pr-maya" && (await all()).some((d) => d.id === "pr-wen" && d.data.quietSkip === day(40)), await nudged());
  await p.click('.need [data-act="practice-for"][data-id="pr-maya"]'); await p.waitForTimeout(400);
  ok("the button opens her practice page, and back goes Home", /A practice sheet for Maya/.test(await text("main")) && /Home/.test(await text(".toprow")), (await text("main")).slice(0, 120));
  await p.click('.toprow [data-act="nav"]'); await p.waitForTimeout(400);
  ok("back on Home", /Needs you/.test(await text("main")));
  await p.click(".newbtn"); await p.waitForTimeout(300);
  ok("the New menu offers a practice sheet", /Practice sheet/.test(await text(".newmenu")), await text(".newmenu"));
  await p.click('.newmenu [data-id="practicepick"]'); await p.waitForTimeout(400);
  const order = await p.$$eval('[data-act="practice-for"]', (els) => els.map((e) => e.getAttribute("data-id")).filter((id) => /^pr-(maya|tom|ana)$/.test(id)));
  ok("whoever has waited longest comes first, and one never taught comes last", order.join() === "pr-maya,pr-tom,pr-ana", order);
  const row = await p.innerText('[data-act="practice-for"][data-id="pr-maya"]');
  ok("her row says how long it has been, and how much she knows", /Last class 4 weeks ago/.test(row) && /3 words taught/.test(row), row);
  ok("one never taught says so", /No class yet/.test(await p.innerText('[data-act="practice-for"][data-id="pr-ana"]')));

  // 2. from the student's page: say what it is about, and it is written with no notes
  await p.goto(B + "/#students"); await p.waitForSelector('[data-act="student"][data-id="pr-maya"]'); await p.click('[data-act="student"][data-id="pr-maya"]'); await p.waitForTimeout(500);
  await p.click('.ph [data-act="practice-for"]'); await p.waitForTimeout(400);
  ok("her page opens the practice page for her", /A practice sheet for Maya/.test(await text("main")) && /3 words Maya has already been taught/.test(await text("main")), (await text("main")).slice(0, 300));
  await p.click('[data-act="practice-idea"][data-id="1"]'); await p.waitForTimeout(200);
  ok("an idea fills the box", (await p.inputValue("#pa")) === "The things they found hard", await p.inputValue("#pa"));
  await p.fill("#pa", "the café words, and 杯"); await p.click('[data-act="practice"]');
  await p.waitForSelector("#pv", { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500);      // saves go 0.7 seconds after a change
  ok("the sheet opens", /Café words again/.test(await paper()), (await paper()).slice(0, 200));
  ok("its words are headed as ones to go back over, not new ones", /Words to go back over/.test(await paper()) && !/New words/.test(await paper()));
  const q = asked[0] || "";
  ok("what was asked of the AI: no class, her words, what she found hard, and what the tutor asked for", /There was no class/.test(q) && /咖啡/.test(q) && /多少钱/.test(q) && /drops 杯 after a number/.test(q) && /the café words, and 杯/.test(q) && !/HER NOTES/.test(q), q.slice(0, 300));
  ok("it knows the question already asked, so as not to ask it again", /Say: one coffee/.test(q));
  let made = await mine();
  ok("one practice sheet is saved, for her, dated today", made.length === 1 && made[0].studentId === "pr-maya" && made[0].date === day(0), made.map((l) => [l.studentId, l.date]));
  ok("it is an extra, not sent yet, with no notes and what was asked kept", made[0] && made[0].extra === true && made[0].shared !== true && made[0].rawNotes === "" && made[0].ask === "the café words, and 杯", made[0] && { extra: made[0].extra, shared: made[0].shared, ask: made[0].ask });
  const rail = await text(".rail");
  ok("the side column says what it is, with no class notes to show", /Practice sheet/.test(rail) && /doesn't count as a class/.test(rail) && /the café words, and 杯/.test(rail) && !/Your notes from this class/.test(rail), rail.slice(0, 300));
  ok("what to check before sending is shown", /Nothing new on this one/.test(rail));

  // 3. writing a different one asks first, then writes another the same way (never "from my notes")
  await p.click('.rail [data-act="ask"][data-id="rebuild2"]', { timeout: 3000 }).catch((e) => errs.push("ask: " + e.message.slice(0, 200))); await p.waitForTimeout(800);      // a tap straight after the question is taken as a double tap
  await p.click('.rail [data-act="rebuild"]', { timeout: 3000 }).catch((e) => errs.push("rebuild: " + e.message.slice(0, 200))); await p.waitForTimeout(3500);
  ok("writing a different one asks the same kind of thing again", asked.length === 2 && /There was no class/.test(asked[1]) && /the café words, and 杯/.test(asked[1]) && !/HER NOTES/.test(asked[1]), { n: asked.length, q: (asked[1] || "").slice(0, 120) });
  ok("and still one practice sheet, not two", (await mine()).length === 1, (await mine()).length);

  // 4. it does not stand in for a class: Zoe's class today still wants its own sheet, though her practice sheet has today's date
  await p.goto(B + "/#today"); await p.waitForTimeout(1000);
  await more();
  ok("with a practice sheet made for her, Home stops asking about Maya", (await nudged()).join() === "pr-yao", await nudged());
  const todayRow = await p.innerText(`.ar.wk:has([data-act="class-go"][data-id="pr-zoe|${day(0)}|e1"])`).catch(() => "");
  if (late) ok("today's class still asks for its own sheet", /Write the sheet/.test(todayRow), todayRow);
  await p.goto(B + "/#students"); await p.waitForSelector('[data-act="student"][data-id="pr-maya"]'); await p.click('[data-act="student"][data-id="pr-maya"]'); await p.waitForTimeout(500);
  ok("ideas for her next class are still the ones from her last class", /Ordering food to take away/.test(await text('[data-act="prep-idea"]')), await text("main").then((t) => t.slice(0, 300)));
  await p.goto(B + "/#sheets"); await p.waitForTimeout(800);
  ok("in Sheets it is marked as practice", /Café words again[\s\S]{0,80}Practice/.test(await text("#sheetrows")), (await text("#sheetrows")).slice(0, 300));

  // 5. from the New sheet page, with the student already chosen
  await p.goto(B + "/#new"); await p.waitForSelector("#box"); await p.waitForTimeout(500);
  ok("the notes page offers a way without notes", /No class to write up/.test(await text("main")));
  await p.click('[data-act="for"][data-id="pr-tom"]'); await p.waitForTimeout(300);
  ok("with Tom chosen the button is for Tom", /Practice sheet for Tom/.test(await text('[data-act="practice-go"]')), await text('[data-act="practice-go"]'));
  await p.click('[data-act="practice-go"]'); await p.waitForTimeout(400);
  ok("and it goes straight to his practice page", /A practice sheet for Tom/.test(await text("main")) && /Last class 3 days ago/.test(await text("main")), (await text("main")).slice(0, 200));
  await p.click('.toprow [data-act="nav"]'); await p.waitForTimeout(300);
  ok("back goes to the notes page", !!(await p.$("#box")));

  // 5b. while one is being written a second cannot start, and leaving the page does not drag her back to the sheet
  await p.goto(B + "/#practicepick"); await p.waitForSelector('[data-act="practice-for"][data-id="pr-tom"]'); await p.click('[data-act="practice-for"][data-id="pr-tom"]'); await p.waitForTimeout(300);
  await p.click('[data-act="practice"]'); await p.waitForTimeout(150);
  await p.evaluate(() => { location.hash = "practicepick"; }); await p.waitForSelector('[data-act="practice-for"][data-id="pr-ana"]');
  await p.click('[data-act="practice-for"][data-id="pr-ana"]'); await p.waitForTimeout(150);
  await p.click('[data-act="practice"]'); await p.waitForTimeout(250);
  ok("a second cannot start while one is being written", /still being written/.test(await text("#toast")) && asked.length === 3, { toast: await text("#toast"), n: asked.length });
  await p.waitForTimeout(3200);
  ok("she is left on the page she went to, and told the sheet is ready", /A practice sheet for Ana/.test(await text("main")) && !(await p.$("#pv")) && /Tom Practice's practice sheet is ready/.test(await text("#toast")), { main: (await text("main")).slice(0, 80), toast: await text("#toast") });
  await p.waitForTimeout(900);
  ok("and Tom's sheet is saved all the same", (await mine()).some((l) => l.studentId === "pr-tom"));

  // 6. nothing taught yet: the page says it will be a first sheet, and the AI is told to choose words
  await p.goto(B + "/#practicepick"); await p.waitForSelector('[data-act="practice-for"][data-id="pr-ana"]'); await p.click('[data-act="practice-for"][data-id="pr-ana"]'); await p.waitForTimeout(400);
  ok("a student with nothing taught is told it will be a first sheet", /Nothing is recorded as taught to Ana yet/.test(await text("main")), (await text("main")).slice(0, 300));
  await p.click('[data-act="practice"]'); await p.waitForSelector("#pv", { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500);
  ok("and the AI is asked to choose words for their level", /nothing is recorded as taught yet/.test(asked[3] || "") && /\(none yet\)/.test(asked[3] || ""), (asked[3] || "").slice(0, 200));
  ok("words new to the student are headed plainly, not as ones to go back over", /Words/.test(await paper()) && !/Words to go back over/.test(await paper()) && !/New words/.test(await paper()) && (await mine()).some((l) => l.studentId === "pr-ana" && l.newWords === true), (await paper()).slice(0, 200));
  ok("while Maya's, all words she knows, has no such mark", (await mine()).some((l) => l.studentId === "pr-maya" && l.newWords === undefined));

  // 7. sent to her side, the student sees the same heading
  made = await mine(); const hers = made.find((l) => l.studentId === "pr-maya");
  if (hers) await put(hers.id, Object.assign({}, hers, { shared: true }));
  const sp = await ctx.newPage(); sp.on("pageerror", (e) => errs.push("student: " + e.message));
  await sp.goto(B + "/s?as=pr-maya"); await sp.waitForTimeout(1500);
  const sheets = await sp.evaluate(async () => (await (await fetch("api/student?as=pr-maya", { credentials: "same-origin" })).json()).sheets || []).catch(() => []);
  ok("her side is told which sheet is practice", sheets.some((s) => s.practice === true && s.extra === true) && sheets.some((s) => s.practice === false), sheets.map((s) => [s.practice, s.extra]));
  await sp.click('[data-act="sheet"]', { timeout: 3000 }).catch(() => {}); await sp.waitForTimeout(800);
  const side = await sp.evaluate(() => document.body.innerText + [...document.querySelectorAll("*")].filter((e) => e.shadowRoot).map((e) => e.shadowRoot.textContent).join(" "));
  ok("on her side the words are ones to go back over", /Café words again/.test(side) && /Words to go back over/.test(side), side.slice(0, 300));
  await sp.close();

  for (const d of await all()) if (before.indexOf(d.id) < 0) await ctx.request.delete(B + "/api/docs?id=" + d.id, { data: {}, headers: H });
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
