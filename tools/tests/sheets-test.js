// Sheets live under their student: no Sheets item in the menu, each student's page lists their sheets, a sheet's Back
// returns to that student, and a sheet that isn't anyone's yet waits on the Students page until it is assigned.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process"), path = require("path"), os = require("os");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), ROOT = path.join(__dirname, "../.."), H = { Origin: B };
const shot = (name) => (process.env.SHOT ? process.env.SHOT + "-" + name + ".png" : path.join(os.tmpdir(), "sheets-" + name + ".png"));
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
(async () => {
  execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${process.env.DATABASE_URL}" -q`, { stdio: "ignore" });
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 860 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs.map((d) => d.data || d);
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const docs = await all(), lessons = docs.filter((d) => d.kind === "lesson" && !d.example);
  const count = {}; lessons.forEach((l) => { if (docs.some((d) => d.id === l.studentId && d.kind === "student")) count[l.studentId] = (count[l.studentId] || 0) + 1; });
  const sid = Object.keys(count).sort((a, b) => count[b] - count[a])[0], sname = docs.find((d) => d.id === sid).name;
  // one sheet that is nobody's yet
  const src = lessons.find((l) => l.studentId === sid);
  await put("loose1", Object.assign(JSON.parse(JSON.stringify(src)), { id: "loose1", studentId: "", review: Object.assign({}, src.review, { title: "A sheet for nobody yet" }) }));

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  await p.goto(B + "/#today"); await p.waitForTimeout(1200);
  const items = await p.$$eval(".nav .navi", (b) => b.map((x) => x.dataset.id));
  ok("the menu is Home, Students, Messages and Money: no Sheets", !items.includes("sheets") && ["today", "students", "money"].every((k) => items.includes(k)), items);

  // a student's page lists all of their sheets
  await p.goto(B + "/?student=" + sid); await p.waitForTimeout(1200);
  const shown0 = (await p.$$eval('.fold-sec .tbl [data-act="lesson"]', (b) => [...new Set(b.map((x) => x.dataset.id))])).length;
  ok("a long list shows the latest 5 sheets first", shown0 === Math.min(5, lessons.filter((l) => l.studentId === sid).length), shown0);
  if (await p.$(`[data-act="fold-sec"][data-id="sa:${sid}"]`)) { await p.click(`[data-act="fold-sec"][data-id="sa:${sid}"]`); await p.waitForTimeout(300); }
  const mine = await p.$$eval('main [data-act="lesson"]', (b) => [...new Set(b.map((x) => x.dataset.id))]), want = lessons.filter((l) => l.studentId === sid).map((l) => l.id);
  ok("a student's page lists every sheet of theirs and nobody else's", want.every((id) => mine.includes(id)) && mine.every((id) => want.includes(id)), { shown: mine.length, want: want.length });
  await p.screenshot({ path: shot("student") });
  await p.click(`[data-act="fold-sec"][data-id="sh:${sid}"]`); await p.waitForTimeout(300);
  ok("tapping Sheets folds the list away", !(await p.$('.fold-sec .tbl')) && (await p.getAttribute(`[data-act="fold-sec"][data-id="sh:${sid}"]`, "aria-expanded")) === "false");
  await p.click(`[data-act="fold-sec"][data-id="sh:${sid}"]`); await p.waitForTimeout(300);
  ok("and tapping again opens it", !!(await p.$('.fold-sec .tbl [data-act="lesson"]')));
  const wd = await p.$(`[data-act="fold-sec"][data-id="wd:${sid}"]`);
  if (wd) { ok("Words taught starts folded, with the count", !(await p.$("main .bank")) && /\d/.test(await text(`[data-id="wd:${sid}"]`)));
    await wd.click(); await p.waitForTimeout(300); ok("and opens to show the words", !!(await p.$("main .bank span"))); }

  // a sheet's Back returns to its student
  await p.click(`main [data-act="lesson"][data-id="${want[0]}"]`); await p.waitForSelector("#pv", { timeout: 8000 }).catch(() => {});
  ok("Back on a sheet says the student's name", new RegExp(sname.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(await text(".topbar")), await text(".topbar"));
  await p.click(`.topbar [data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(600);
  ok("and goes back to that student's page", (await p.evaluate(() => location.hash)) === "#student" && /Students/.test(await text('.navi[aria-current="page"]')), await p.evaluate(() => location.hash));

  // a sheet that's nobody's waits on the Students page, and moves under a student once assigned
  await p.goto(B + "/?a=1#students"); await p.waitForTimeout(1200);
  ok("Students lists sheets not assigned to anyone", /Not assigned to anyone/.test(await text("main")) && !!(await p.$('main [data-act="lesson"][data-id="loose1"]')), await text("main").then((t) => t.slice(-300)));
  await p.click('main [data-act="lesson"][data-id="loose1"]'); await p.waitForTimeout(800);
  ok("its Back goes to Students", /Students/.test(await text(".topbar")), await text(".topbar"));
  await p.click(`[data-act="assign"][data-id="${sid}"]`).catch(() => {}); await p.waitForTimeout(800);
  ok("assigned, it belongs to that student", ((await all()).find((d) => d.id === "loose1") || {}).studentId === sid);
  await p.goto(B + "/?b=1#students"); await p.waitForTimeout(1200);
  ok("and no longer waits on the Students page", !(await p.$('main [data-act="lesson"][data-id="loose1"]')));
  await p.goto(B + "/?student=" + sid); await p.waitForTimeout(1200);
  ok("it shows on the student's page instead", !!(await p.$('main [data-act="lesson"][data-id="loose1"]')));

  // deleting a sheet returns to its student; an old #sheets link still opens without error
  await p.goto(B + "/?c=1#sheets"); await p.waitForTimeout(1200);
  ok("an old link to #sheets still opens", !!(await p.$("main h1")), await text("main").then((t) => t.slice(0, 100)));
  await ctx.request.delete(B + "/api/docs?id=loose1", { data: {}, headers: H });

  ok("no page errors", errs.length === 0, errs);
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
