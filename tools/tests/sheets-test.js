// The Sheets page: student buttons, Recent, remembered choices, and coming back to the same place.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process"), path = require("path"), os = require("os");
const B = "http://localhost:4199", ROOT = path.join(__dirname, "../..");
const shot = (name) => (process.env.SHOT ? process.env.SHOT + "-" + name + ".png" : path.join(os.tmpdir(), "sheets-" + name + ".png"));
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
(async () => {
  execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${process.env.DATABASE_URL}" -q`, { stdio: "ignore" });
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 400, height: 760 }, deviceScaleFactor: 2 }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const docs = (await (await ctx.request.get(B + "/api/docs")).json()).docs.map((d) => d.data || d), lessons = docs.filter((d) => d.kind === "lesson");
  const count = {}; lessons.forEach((l) => { if (docs.some((d) => d.id === l.studentId)) count[l.studentId] = (count[l.studentId] || 0) + 1; });
  const sid = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#sheetrows [data-act="lesson"]')].map((b) => b.dataset.id));

  await p.goto(B + "/#sheets"); await p.waitForSelector("#sheetrows");
  ok("there is a button for each student with sheets, and All", (await p.$$('.whos [data-act="sheet-who"]')).length === Object.keys(count).length + 1, await p.$$eval(".whos button", (b) => b.map((x) => x.textContent)));
  await p.click(`.whos [data-id="${sid}"]`); await p.waitForTimeout(300);
  const mine = await rows(), want = lessons.filter((l) => l.studentId === sid).map((l) => l.id);
  ok("picking a student shows all of their sheets and nobody else's", mine.length === want.length && mine.every((id) => want.includes(id)), { shown: mine.length, want: want.length });
  await p.screenshot({ path: shot("one") });

  await p.goto(B + "/?r=1#sheets"); await p.waitForSelector("#sheetrows");
  ok("the choice is remembered after closing and reopening", (await p.getAttribute(`.whos [data-id="${sid}"]`, "aria-pressed")) === "true" && (await rows()).length === want.length);

  await p.click('.whos [data-id=""]'); await p.waitForTimeout(300);
  const all = await rows(); ok("All shows everyone's again", all.length >= lessons.length, { shown: all.length, total: lessons.length });
  const target = all[all.length - 3];
  await p.evaluate((id) => document.querySelector(`#sheetrows [data-id="${id}"]`).scrollIntoView({ block: "center" }), target); await p.waitForTimeout(200);
  const y = await p.evaluate(() => window.scrollY);
  await p.click(`#sheetrows [data-act="lesson"][data-id="${target}"]`); await p.waitForSelector("#pv");
  await p.click('[data-act="nav"][data-id="sheets"]'); await p.waitForSelector("#sheetrows"); await p.waitForTimeout(400);
  const y2 = await p.evaluate(() => window.scrollY);
  ok("coming back from a sheet returns to the same place", y > 200 && Math.abs(y2 - y) < 140, { y, y2 });

  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
  const first = await p.evaluate(() => { const h = document.querySelector("#sheetrows .gh h2"); return h && h.textContent === "Recent" ? h.closest("section").querySelector('[data-act="lesson"]').dataset.id : ""; });
  ok("the sheet just opened is first under Recent", first === target, first);
  await p.screenshot({ path: shot("all") });

  // a word typed as plain pinyin finds the sheets that have it, and the row says which word it was
  const withWord = lessons.find((l) => (l.review.vocab || []).some((v) => /[\u0300-\u036f]/.test(String(v.pinyin || "").normalize("NFD"))));
  if (withWord) { const v = withWord.review.vocab.find((v) => /[\u0300-\u036f]/.test(String(v.pinyin || "").normalize("NFD"))), typed = v.pinyin.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "").toLowerCase();
    await p.fill("#q", typed); await p.waitForTimeout(300);
    ok("pinyin typed without tones finds the sheet", (await rows()).includes(withWord.id), typed);
    ok("the row shows the word that matched", (await p.$$("#sheetrows .hit")).length > 0 || new RegExp(typed, "i").test(withWord.review.title)); }
  await p.fill("#q", ""); await p.waitForTimeout(200);
  const heads = await p.$$eval("#sheetrows .gh h2", (h) => h.map((x) => x.textContent));
  ok("sheets with no date come last", !heads.includes("No date") || heads[heads.length - 1] === "No date", heads);
  // a class plan opens as the plan itself, not as some other page
  const aPlan = lessons.find((l) => l.prep);
  if (aPlan) { await p.click(`#sheetrows [data-act="lesson"][data-id="${aPlan.id}"]`); await p.waitForTimeout(400);
    ok("a class plan opens as the plan", (await p.$$('[data-act="plan-done"]')).length === 1 && (await p.$$(".planpage")).length === 0);
    await p.click('[data-act="nav"][data-id="sheets"]'); await p.waitForSelector("#sheetrows"); }
  else ok("the test data has a class plan to open", false);
  await p.fill("#q", "zzzz-nothing"); await p.waitForTimeout(300);
  ok("search still works", /Nothing matches/.test(await p.evaluate(() => document.querySelector("#sheetrows").innerText)));
  ok("no page errors", errs.length === 0, errs);
  await br.close(); console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
