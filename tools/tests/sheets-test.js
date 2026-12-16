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
  // A plan made for the next class is on the student's page, in Next class, not only in the folded Sheets list.
  await put("plan1", { id: "plan1", kind: "lesson", prep: true, studentId: sid, date: new Date().toISOString().slice(0, 10), rawNotes: "at the pharmacy", created: Date.now(),
    review: { title: "At the pharmacy", vocab: [], sentences: [], grammar: [], practice: [] }, plan: { goal: "Ask for medicine", warmup: [], words: [{ hanzi: "药", pinyin: "yào", meaning: "medicine" }], patterns: [], steps: [{ minutes: 10, do: "Role-play the pharmacy", say: "" }], watch: [], homework: "" } });
  await p.goto(B + "/?p=1#students"); await p.waitForTimeout(1000); await p.click(`[data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(700);
  ok("a saved plan shows in the student's Next class card", /At the pharmacy/.test(await text(".planrow")), await text(".planrow"));
  await p.click(".planrow"); await p.waitForTimeout(700);
  ok("and opens the plan", /At the pharmacy/.test(await text("h1")) && /Class plan for/.test(await text("main")), { h1: await text("h1"), hash: await p.evaluate(() => location.hash), main: (await text("main")).slice(0, 200) });
  await p.goBack(); await p.waitForTimeout(700);
  if (await p.$('[data-act="replan-new"]')) { await p.click('[data-act="replan-new"]'); await p.waitForTimeout(400); }
  ok("Plan a different class brings back the topic box", !!(await p.$("#pt")));
  await ctx.request.delete(B + "/api/docs?id=plan1", { headers: H });
  // A plan with parts missing (as an older version might have saved it) still opens instead of crashing the page.
  await put("plan2", { id: "plan2", kind: "lesson", prep: true, studentId: sid, date: new Date().toISOString().slice(0, 10), created: Date.now(), review: { title: "Half a plan" }, plan: { goal: "Just a goal", words: "not a list", steps: [null, { do: "Talk" }] } });
  await p.goto(B + "/?p=2#students"); await p.waitForTimeout(1000); await p.click(`[data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(700);
  await p.click(".planrow"); await p.waitForTimeout(700);
  ok("a plan with parts missing still opens", /Half a plan/.test(await text("h1")) && /Just a goal/.test(await text("main")), await text("h1"));
  await ctx.request.delete(B + "/api/docs?id=plan2", { headers: H });
  // Plans saved in other shapes: patterns as text or without examples, steps and words as text, a plan that is only text.
  // Each opens, Copy as text works, and nothing written is lost.
  const odd = [
    ["plan3", { goal: "Patterns", patterns: ["了 for done things", { pattern: "A 比 B", how: "compare" }], steps: ["Role-play", "Review"], words: ["药"], warmup: ["Chat"], watch: "tones" }, ["了 for done things", "A 比 B", "Role-play", "Review", "药", "Chat", "tones"]],
    ["plan4", "Only a goal, as text", ["Only a goal, as text"]],
    ["plan5", { goal: 42, homework: ["read", "write"], steps: { do: "not in a list" }, warmup: { do: "hello there" }, watch: [{ note: "watch tones" }, ["nested one"]] }, ["42", "read", "write", "not in a list", "hello there", "watch tones", "nested one"]],
    ["plan6", [{ do: "Role-play it" }, null, "Review it"], ["Role-play it", "Review it"]],
    ["plan7", { goal: "x", steps: [{ minutes: "<b id=inj>5</b>", do: "Talk a lot" }, { minutes: 5 }], patterns: [{ how: "only a how" }, { pattern: "把 sentences", examples: "把书给我" }] }, ["Talk a lot", "only a how", "把 sentences", "把书给我"]],
    ["plan8", { goal: "y", words: [{ characters: "药店", pinyin: "yàodiàn" }] }, ["药店", "yàodiàn"]],
  ];
  for (const [id, plan, want] of odd) {
    await put(id, { id, kind: "lesson", prep: true, studentId: sid, date: new Date().toISOString().slice(0, 10), created: Date.now(), review: { title: "Odd " + id }, plan });
    const before = errs.length;
    await p.goto(B + "/?" + id + "=1#students"); await p.waitForTimeout(1000); await p.click(`[data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(700);
    await p.click(".planrow"); await p.waitForTimeout(700);
    const body = await text("main");
    ok(id + ": opens", new RegExp("Odd " + id).test(await text("h1")), await text("h1"));
    ok(id + ": shows everything that was written", want.every((w) => body.includes(w)), want.filter((w) => !body.includes(w)));
    ok(id + ": no undefined, null or [object Object] on the page", !/\bundefined\b|\bnull\b|\[object Object\]/.test(body), (body.match(/.{0,30}(undefined|null|\[object Object\]).{0,30}/) || [])[0]);
    ok(id + ": nothing written turns into HTML", !(await p.$("#inj")));
    await p.evaluate(() => { window.__copied = null; try { navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; } catch (e) {} });
    await p.click('[data-act="plan-copy"]'); await p.waitForTimeout(300);
    ok(id + ": Copy as text works", errs.length === before, errs.slice(before));
    // what gets saved back keeps every word too
    await p.evaluate(() => new Promise((r) => setTimeout(r, 200)));
    const saved = JSON.stringify(((await all()).find((d) => d.id === id) || {}));
    ok(id + ": what is stored still has every word", want.every((w) => saved.includes(w)), want.filter((w) => !saved.includes(w)));
    await ctx.request.delete(B + "/api/docs?id=" + id, { headers: H });
  }
  // "Plan a different class" on one student doesn't hide another student's plan, and can be taken back.
  const other = Object.keys(count).find((x) => x !== sid) || docs.find((d) => d.kind === "student" && d.id !== sid && !d.example).id;
  await put("planA", { id: "planA", kind: "lesson", prep: true, studentId: sid, date: new Date().toISOString().slice(0, 10), created: Date.now(), review: { title: "Plan for A" }, plan: { goal: "a", steps: [] } });
  await put("planB", { id: "planB", kind: "lesson", prep: true, studentId: other, date: new Date().toISOString().slice(0, 10), created: Date.now(), review: { title: "Plan for B" }, plan: { goal: "b", steps: [] } });
  // Visit B, then A; on A tap "Plan a different class"; then the browser's back button twice lands on B's page.
  const nav = (id) => p.click(`.navi[data-id="${id}"]`).then(() => p.waitForTimeout(400));
  await p.goto(B + "/?r=1#students"); await p.waitForTimeout(1000);
  await p.click(`[data-act="student"][data-id="${other}"]`); await p.waitForTimeout(500);
  await nav("students"); await p.click(`[data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(500);
  await p.click('[data-act="replan-new"]'); await p.waitForTimeout(300);
  await p.goBack(); await p.waitForTimeout(400); await p.goBack(); await p.waitForTimeout(600);
  ok("re-planning one student doesn't hide another's plan", /Plan for B/.test(await text(".planrow")), (await text("main")).slice(0, 200));
  await p.goForward(); await p.waitForTimeout(400); await p.goForward(); await p.waitForTimeout(600);
  ok("the first student still offers Keep the plan I have", !!(await p.$('[data-act="replan-back"]')), (await text("main")).slice(0, 200));
  if (await p.$('[data-act="replan-back"]')) { await p.click('[data-act="replan-back"]'); await p.waitForTimeout(300); }
  ok("which goes back to their plan", /Plan for A/.test(await text(".planrow")));
  for (const id of ["planA", "planB"]) await ctx.request.delete(B + "/api/docs?id=" + id, { headers: H });
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
