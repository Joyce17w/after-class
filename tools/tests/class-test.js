// The class at the centre: Home's This week shows each class with where it is and one next step; a class page holds its
// plan, sheet, payment and changes; a plan can be made for one class in particular and follows it when it moves; a
// student's page lists their classes; New -> Plan a class; and the back button works throughout.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/dev/fusial/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B, "Content-Type": "application/json" };
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };
const pad = (n) => String(n).padStart(2, "0"), day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };

(async () => {
  const run = Math.random().toString(36).slice(2, 8), sid = "cls-" + run, sid2 = "cls2-" + run;
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const get = async (id) => ((await (await ctx.request.get(B + "/api/docs")).json()).docs.find((d) => d.id === id) || {}).data;
  // One-off classes: two days ago (sheet written, to invoice), yesterday (no sheet yet), tomorrow (no plan) and in three
  // days (a plan made for it). The name has HTML in it, which must show as text.
  const NAME = "Mei <b id=x>Li</b>";
  await put(sid, { id: sid, kind: "student", name: NAME, level: "hsk2", script: "simplified", pinyin: "all", slots: [],
    extras: [{ id: "a1", date: day(-2), time: "09:00", mins: 60 }, { id: "a2", date: day(-1), time: "09:00", mins: 60 }, { id: "a3", date: day(1), time: "16:00", mins: 50 }, { id: "a4", date: day(3), time: "16:00", mins: 50 }],
    bill: { rate: "40", per: "class", how: "invoice", since: day(-30), email: "parent@example.com", name: "Parent" } });
  await put(sid2, { id: sid2, kind: "student", name: "Bo " + run, level: "hsk1", script: "simplified", pinyin: "all", slots: [], extras: [{ id: "b1", date: day(2), time: "11:00", mins: 50 }] });
  const k1 = sid + "|" + day(-2) + "|a1", k2 = sid + "|" + day(-1) + "|a2", k3 = sid + "|" + day(1) + "|a3", k4 = sid + "|" + day(3) + "|a4", kb = sid2 + "|" + day(2) + "|b1";
  await put("sh-" + run, { id: "sh-" + run, kind: "lesson", studentId: sid, date: day(-2), shared: true, rawNotes: "n", review: { title: "Sheet two days ago", vocab: [], sentences: [], grammar: [], practice: [] } });
  await put("pl-" + run, { id: "pl-" + run, kind: "lesson", prep: true, forClass: k4, studentId: sid, date: day(0), rawNotes: "", review: { title: "Plan for the fourth" }, plan: { goal: "g", steps: [{ minutes: 5, do: "Talk" }] } });

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const rowOf = (key) => p.$(`.ar.wk [data-act="class-go"][data-id="${key}"]`);
  const rowText = async (key) => { const b = await rowOf(key); return b ? b.evaluate((x) => x.closest(".art").innerText) : ""; };
  const stepIn = async (key) => { const b = await rowOf(key); return b ? b.evaluate((x) => { const s = x.closest(".art").querySelector(":scope>.btn"); return s ? s.dataset.act + ":" + s.innerText : ""; }) : ""; };
  await p.goto(B + "/"); await p.waitForTimeout(1500);

  // --- Home: This week
  ok("Home has a This week list", /This week/.test(await text("main")));
  ok("a class from two days ago with its sheet written shows To invoice", /To invoice/.test(await rowText(k1)), await rowText(k1));
  ok("and its one step is the invoice, with the amount", /^class-bill:Invoice \$40\.00$/.test(await stepIn(k1)), await stepIn(k1));
  ok("yesterday's class without a sheet shows Write the sheet", /Write the sheet/.test(await rowText(k2)) && /^class-sheet:/.test(await stepIn(k2)), await stepIn(k2));
  ok("and, as it also needs invoicing, offers the invoice beside it", !!(await p.$(`.ar.wk:has([data-id="${k2}"]) [data-act="class-bill"][data-id="${k2}"]`)));
  ok("tomorrow's class with no plan shows No plan yet, Plan it", /No plan yet/.test(await rowText(k3)) && /^class-plan-for:Plan it$/.test(await stepIn(k3)), await stepIn(k3));
  ok("the class a plan was made for shows Plan ready, Open the plan", /Plan ready/.test(await rowText(k4)) && /^lesson:Open the plan$/.test(await stepIn(k4)), await stepIn(k4));
  ok("the plan made for one class doesn't show on the class before it", !/Plan ready/.test(await rowText(k3)));
  ok("Needs you no longer repeats classes to write up or invoice", !/Write the sheet|Invoice \$/.test(await text(".needs") || ""));
  ok("a name with HTML in it shows as text, never as HTML", !(await p.$("#x")) && (await rowText(k1)).includes("<b id=x>"));

  // --- a class page
  await (await rowOf(k3)).click(); await p.waitForTimeout(600);
  ok("tapping a row opens its class", /#class$/.test(p.url()) && (await text("main")).includes("Mei <b id=x>Li</b>") && !(await p.$("#x")));
  ok("the class page shows its steps, with Plan to do now", /Plan/.test(await text(".stepbar")) && (await p.$eval('.stepbar [aria-current="step"]', (e) => e.innerText)).includes("Plan"));
  ok("its plan card offers Plan this class", !!(await p.$('.classpage [data-act="class-plan-for"]')));
  await p.click('.card [data-act="class-plan-for"]'); await p.waitForTimeout(500);
  ok("Plan this class opens planning for that class's day", /Plan Mei/.test(await text("h1")) && (await text(".planhead")).includes("Tomorrow"), await text(".planhead"));
  ok("with a way back to the class", /The class/.test(await text(".toprow")));
  await p.click('.toprow [data-act="class-go"]'); await p.waitForTimeout(500);
  ok("which goes back to it", /#class$/.test(p.url()) && !!(await p.$(".classpage")));
  await p.goBack(); await p.waitForTimeout(500);
  ok("the browser's back button goes back too", /Plan Mei/.test(await text("h1")), await text("h1"));
  await p.goForward(); await p.waitForTimeout(500);
  ok("and forward returns to the class", !!(await p.$(".classpage")));

  // moving a class with a plan: the plan goes with it
  await p.goto(B + "/?m=1"); await p.waitForTimeout(1200); await (await rowOf(k4)).click(); await p.waitForTimeout(500);
  ok("the planned class's page shows its plan", /Plan for the fourth/.test(await text(".classpage")));
  await p.click('.classpage [data-act="class-move"]'); await p.waitForTimeout(300);
  await p.fill("#mv-date", day(4)); await p.selectOption("#mv-time", "17:00").catch(async () => { await p.fill("#mv-time", "17:00"); });
  await p.click('[data-act="class-move-save"]'); await p.waitForTimeout(1200);
  ok("after moving, the page shows the class at its new day", (await text(".classpage .planhead")).includes(String(new Date(day(4) + "T12:00").getDate())), await text(".classpage .planhead"));
  ok("and its plan went with it", /Plan for the fourth/.test(await text(".classpage")));
  ok("the moved plan is saved against the new class", ((await get("pl-" + run)) || {}).forClass === sid + "|" + day(4) + "|a4");

  // invoicing from the class page
  await p.goto(B + "/?i=1"); await p.waitForTimeout(1200);
  await p.click(`.ar.wk [data-act="class-bill"][data-id="${k1}"]`); await p.waitForTimeout(600);
  ok("Invoice opens the class page with the invoice form", /Payment/.test(await text(".classpage")) && /\$40\.00/.test(await text(".classpage")), (await text(".classpage")).slice(0, 300));
  const done = await p.$('.classpage [data-act="bill-done"]');
  ok("the form can mark it as invoiced", !!done);
  if (done) { await done.click(); await p.waitForTimeout(1200); }
  ok("then the class says it's waiting to be paid", /Waiting to be paid/.test(await text(".classpage")), (await text(".classpage")).slice(0, 300));
  await p.goto(B + "/?i=2"); await p.waitForTimeout(1200);
  ok("with nothing left to do, a past class leaves This week", !(await rowOf(k1)), await rowText(k1));

  // cancelling from the class page
  await (await rowOf(k3)).click(); await p.waitForTimeout(500);
  await p.click('.classpage [data-act="class-skip"]'); await p.waitForTimeout(1200);
  ok("removing a one-off class from its page says it's gone", /isn't on the schedule/.test(await text("main")), (await text("main")).slice(0, 200));
  const s0 = await get(sid);
  ok("and it is gone from the student's classes", !(s0.extras || []).some((x) => x.id === "a3"));

  // the student's page: Classes, newest first, opening each class with a way back to them
  await p.goto(B + "/?st=1#students"); await p.waitForTimeout(1000); await p.click(`[data-act="student"][data-id="${sid}"]`); await p.waitForTimeout(600);
  const cls = await p.$$eval('.card .ar.wk [data-act="class-go"]', (b) => b.map((x) => x.dataset.id));
  ok("the student's page lists their past classes, newest first", cls[0] === k2 && cls[1] === k1, cls);
  ok("each says what it has: the invoiced class shows Sheet and Invoiced", /Sheet · Invoiced/.test(await p.$eval(`.ar.wk [data-id="${k1}"]`, (e) => e.innerText)), await p.$eval(`.ar.wk [data-id="${k1}"]`, (e) => e.innerText));
  await p.click(`.ar.wk [data-act="class-go"][data-id="${k1}"]`); await p.waitForTimeout(500);
  ok("a class opened from there goes back to the student", (await text(".toprow")).includes("Mei"), await text(".toprow"));
  ok("and the menu still marks Students", /Students/.test(await text('.navi[aria-current="page"]')));

  // New -> Plan a class
  await p.goto(B + "/?n=1#planpick"); await p.waitForTimeout(1000);
  const pick = await p.$$eval('.ar.wk .arh', (b) => b.map((x) => x.dataset.act + ":" + x.dataset.id));
  ok("Plan a class lists students, soonest class first", pick.indexOf("class-plan-for:" + kb) >= 0 && pick.indexOf("class-plan-for:" + kb) < pick.indexOf("class-plan-for:" + sid + "|" + day(4) + "|a4"), pick);
  await p.click(`[data-act="class-plan-for"][data-id="${kb}"]`); await p.waitForTimeout(500);
  ok("and picking one opens planning for their next class", /Plan Bo/.test(await text("h1")));

  // a class that no longer exists, reached with the back button: the page says so instead of breaking
  await p.goto(B + "/?g=1"); await p.waitForTimeout(1000); await (await rowOf(kb)).click(); await p.waitForTimeout(400);
  await ctx.request.put(B + "/api/docs?id=" + sid2, { data: { data: Object.assign(await get(sid2), { extras: [] }) }, headers: H });
  await p.goto(B + "/?g=2"); await p.waitForTimeout(1200); await p.goBack(); await p.waitForTimeout(600); await p.goForward(); await p.waitForTimeout(600);
  ok("going back to a class that was removed meanwhile doesn't break the page", errs.length === 0 && !!(await p.$("main")));
  ok("no page errors", errs.length === 0, errs);
  for (const id of [sid, sid2, "sh-" + run, "pl-" + run]) await ctx.request.delete(B + "/api/docs?id=" + id, { headers: H });
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
