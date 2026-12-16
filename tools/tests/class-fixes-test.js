// The class pages, checked against what a tutor could do before them (from an independent review): a cancelled class can
// be put back; a past class without a sheet can still be moved; invoices owed from up to 45 days back still show on Home,
// and older classes aren't offered for invoicing (their buttons would do nothing); an invoiced class shows the amount it
// was invoiced for; a class moved to another time on the same day stays on Home; and a plan made for one class doesn't
// hide the plan for the class before it.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/dev/fusial/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B, "Content-Type": "application/json" };
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };
const pad = (n) => String(n).padStart(2, "0"), day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };

(async () => {
  const run = Math.random().toString(36).slice(2, 8), A = "cfa-" + run, Bs = "cfb-" + run, C = "cfc-" + run, D = "cfd-" + run, E = "cfe-" + run;
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const get = async (id) => ((await (await ctx.request.get(B + "/api/docs")).json()).docs.find((d) => d.id === id) || {}).data;
  const base = (id, name, more) => Object.assign({ id, kind: "student", name: name + " " + run, level: "hsk2", script: "simplified", pinyin: "all", slots: [], extras: [], skips: [], billed: {} }, more);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);

  // A: a weekly class, tomorrow's weekday
  await put(A, base(A, "Ava", { noSheets: true, slots: [{ id: "w1", day: tomorrow.getDay(), time: "15:00", mins: 50, since: day(-30) }] }));
  // B: a one-off class yesterday, no sheet
  await put(Bs, base(Bs, "Ben", { extras: [{ id: "b1", date: day(-1), time: "10:00", mins: 50 }] }));
  // C: invoiced students: 20 days ago unbilled, 50 days ago unbilled, 10 days ago invoiced at $40 (the rate is now $45)
  await put(C, base(C, "Cai", { noSheets: true, extras: [{ id: "c1", date: day(-20), time: "10:00", mins: 50 }, { id: "c2", date: day(-50), time: "10:00", mins: 50 }, { id: "c3", date: day(-10), time: "10:00", mins: 50 }],
    billed: { [day(-10) + "|c3"]: { on: day(-9), amt: "40", how: "invoice" } }, bill: { rate: "45", per: "class", how: "invoice", since: day(-90), email: "cai@example.com" } }));
  // D: a class moved from 10:00 to 18:00 on the same day, yesterday
  await put(D, base(D, "Dee", { extras: [{ id: "d1", date: day(-1), time: "18:00", mins: 50, from: day(-1) }] }));
  // E: classes tomorrow and in three days; an untied plan (for the next class), then a plan made for the later class
  const kE1 = E + "|" + day(1) + "|e1", kE2 = E + "|" + day(3) + "|e2";
  await put(E, base(E, "Eli", { extras: [{ id: "e1", date: day(1), time: "16:00", mins: 50 }, { id: "e2", date: day(3), time: "16:00", mins: 50 }] }));
  const plan = (id, title, forClass) => put(id, Object.assign({ id, kind: "lesson", prep: true, studentId: E, date: day(0), rawNotes: "", review: { title }, plan: { goal: "g", steps: [{ minutes: 5, do: "Talk" }] } }, forClass ? { forClass } : {}));
  await plan("pe1-" + run, "Plan for the next class " + run); await new Promise((r) => setTimeout(r, 30)); await plan("pe2-" + run, "Plan for the later class " + run, kE2);

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const openClass = async (key) => { await p.goto(B + "/"); await p.waitForTimeout(1200); const b = await p.$(`[data-act="class-go"][data-id="${key}"]`);
    if (b) { await b.click(); } else { await p.goto(B + "/?student=" + key.split("|")[0]); await p.waitForTimeout(1000); const c = await p.$(`[data-act="class-go"][data-id="${key}"]`); if (c) await c.click(); }
    await p.waitForTimeout(600); return !!(await p.$(".classpage")); };

  // --- 1. a cancelled class can be put back, from its page and from Home
  const kA = A + "|" + day(1);
  ok("the weekly class opens on its own page", await openClass(kA), kA);
  await p.click('.classpage [data-act="class-skip"]'); await p.waitForTimeout(1500);
  ok("cancelling it is saved", ((await get(A)).skips || []).includes(day(1)));
  await p.goto(B + "/"); await p.waitForTimeout(1200);
  ok("This week offers to put a cancelled class back", !!(await p.$(`.ar.wk [data-act="class-skip"][data-id="${kA}"]`)));
  await p.click(`[data-act="class-go"][data-id="${kA}"]`); await p.waitForTimeout(600);
  const putBack = await p.$('.classpage [data-act="class-skip"]:has-text("Put it back")');
  ok("its page says Cancelled and offers Put it back", /Cancelled/.test(await text(".classpage")) && !!putBack, await text(".classpage"));
  if (putBack) { await putBack.click(); await p.waitForTimeout(1500); }
  ok("putting it back is saved", !((await get(A)).skips || []).includes(day(1)));

  // --- 2. a past class without a sheet can still be moved
  const kB = Bs + "|" + day(-1) + "|b1";
  ok("yesterday's class opens on its page", await openClass(kB), kB);
  ok("and offers Move (a class that didn't take place is moved to a later day)", !!(await p.$('.classpage [data-act="class-move"]')));

  // --- 3. invoices owed from up to 45 days back; older classes aren't offered
  const kC1 = C + "|" + day(-20) + "|c1", kC2 = C + "|" + day(-50) + "|c2", kC3 = C + "|" + day(-10) + "|c3";
  await p.goto(B + "/"); await p.waitForTimeout(1200);
  ok("a class from 20 days ago still to invoice shows on Home with its invoice step", !!(await p.$(`.ar.wk [data-act="class-bill"][data-id="${kC1}"]`)));
  ok("a class from 50 days ago isn't on Home", !(await p.$(`.ar.wk [data-id="${kC2}"]`)));
  await p.goto(B + "/?student=" + C); await p.waitForTimeout(1000);
  await p.click(`[data-act="fold"][data-id="cl:${C}"]`).catch(() => {}); await p.waitForTimeout(300);
  const row50 = await p.$(`[data-act="class-go"][data-id="${kC2}"]`), row50t = row50 ? await row50.evaluate((x) => x.closest(".art").innerText) : "";
  ok("on the student's page the 50-day-old class doesn't say To invoice", !!row50 && !/To invoice/.test(row50t), row50t);
  if (row50) { await row50.click(); await p.waitForTimeout(600); }
  ok("and its page offers no invoice buttons that would do nothing", !!(await p.$(".classpage")) && !(await p.$('.classpage [data-act="bill-done"]')), await text(".classpage"));
  // --- 7. an invoiced class shows what it was invoiced for, not today's rate
  ok("the class invoiced at $40 opens on its page", await openClass(kC3), kC3);
  ok("and shows $40.00, though the rate is now $45", /\$40\.00/.test(await text(".classpage")) && !/\$45/.test(await text(".classpage")), await text(".classpage"));

  // --- 4. a class moved to another time on the same day stays on Home
  const kD = D + "|" + day(-1) + "|d1";
  await p.goto(B + "/"); await p.waitForTimeout(1200);
  ok("a class moved to later the same day still shows on This week", !!(await p.$(`.ar.wk [data-act="class-go"][data-id="${kD}"]`)));

  // --- 5. a plan made for a later class doesn't hide the plan for the next one
  const rowE1 = await p.$(`.ar.wk [data-act="class-go"][data-id="${kE1}"]`), rowE1t = rowE1 ? await rowE1.evaluate((x) => x.closest(".art").innerText) : "";
  ok("the next class still shows Plan ready", /Plan ready/.test(rowE1t), rowE1t);
  ok("its page shows its own plan", await openClass(kE1) && (await text(".classpage")).includes("Plan for the next class " + run), await text(".classpage"));
  ok("the later class's page shows the plan made for it", await openClass(kE2) && (await text(".classpage")).includes("Plan for the later class " + run), await text(".classpage"));
  await p.goto(B + "/?student=" + E); await p.waitForTimeout(1000);
  ok("the student's Next class card shows the next class's plan", (await text("main")).includes("Plan for the next class " + run), (await text("main")).slice(0, 500));

  for (const id of [A, Bs, C, D, E, "pe1-" + run, "pe2-" + run]) await ctx.request.delete(B + "/api/docs?id=" + id, { data: {}, headers: H });
  ok("no page errors", errs.length === 0, errs);
  await br.close(); console.log(pass + " passed, " + fail + " failed");
})().catch((e) => { console.error(e); process.exit(1); });
