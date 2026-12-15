// The Money page with PayPal connected: a PayPal student's class is requested through PayPal, reminded, taken back
// (cancelled in PayPal), requested again, and marked paid by itself once PayPal says so.
// Starts its own copy of the app on port 4198 (one below KEWAI_TEST_PORT, if set) with PAYPAL_FAKE=1 (PayPal answered by the stand-in in api/_paypal.js),
// against the same scratch database as the other tests.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 1), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x) : "")); } };
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE, PAYPAL_FAKE: "1", MAIL_FAKE: "1" }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  // PayPal's answers are remembered for 20 minutes; a fresh run starts with nothing remembered
  execSync(`psql "${process.env.DATABASE_URL}" -qc "delete from docs where owner like 'pp:%'"`);
  const st0 = await (await ctx.request.get(B + "/api/bill")).json();
  ok("the server says PayPal is connected", st0.paypal === true, st0);
  // Bill pays by PayPal, with his PayPal email on file; one class three days ago. No kewai email set up (no reply address): PayPal doesn't need it.
  const mc = (await doc("mc")) || { id: "mc", kind: "student", name: "Bill" };
  await put("mc", Object.assign(mc, { name: "Bill", slots: [], skips: [], billed: {}, extras: [{ id: "pa", date: day(3), time: "14:30", mins: 30 }], bill: { rate: "60", per: "class", how: "paypal", email: "bill@example.com", since: day(40) } }));
  await put("settings", Object.assign((await doc("settings")) || { kind: "settings" }, { replyTo: "", rate: "60", how: "paypal", cur: "$" }));

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const toast = async () => { await p.waitForTimeout(300); return text("#toast"); };
  await p.goto(B + "/#money"); await p.waitForSelector("#m-ask"); await p.waitForTimeout(1200);
  const btn = '#m-ask .need:has-text("Bill") [data-act="money-ask"]';
  ok("the button says PayPal will send the request", (await p.textContent(btn)) === "Send PayPal request for $60.00", await p.textContent(btn).catch(() => ""));
  await p.click('#m-ask .need:has-text("Bill") [data-act="bill-open"]'); await p.waitForTimeout(300);
  ok("the details say it comes from their PayPal account and is marked paid by itself", /PayPal sends Bill a payment request for \$60\.00 from your PayPal account, to bill@example\.com/.test(await text("#m-ask")) && /shows as paid here/.test(await text("#m-ask")), await text("#m-ask"));
  ok("no paypal.me link is offered when PayPal sends it", !/paypal\.me/.test(await text("#m-ask")));

  // send
  await p.click(btn); await p.waitForSelector("#m-wait", { timeout: 8000 }).catch(() => {});
  ok("sending says PayPal sent it", /PayPal sent the request to bill@example\.com/.test(await toast()), await text("#toast"));
  let b = await doc("mc"), k = Object.keys(b.billed || {})[0];
  ok("the class is marked as requested through PayPal", k && b.billed[k].pp === true && b.billed[k].how === "paypal" && b.billed[k].amt === 60, b.billed);
  ok("it's under Waiting, labelled as a PayPal request", /Bill[\s\S]*PayPal request sent/.test(await text("#m-wait")), await text("#m-wait"));
  ok("the Waiting note says PayPal requests mark themselves", /PayPal requests mark themselves/.test(await text("#m-wait")), await text("#m-wait"));
  const twice = await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: day(3), time: "14:30", xid: "pa", day: day(0) }, headers: H });
  ok("the server refuses to request the same class twice", twice.status() === 409, twice.status());

  // remind
  await p.click('#m-wait .need:has-text("Bill") [data-act="money-remind"]'); await p.waitForTimeout(1200);
  ok("a reminder goes through PayPal", /PayPal sent bill@example\.com a reminder/.test(await text("#toast")), await text("#toast"));

  // take it back: cancelled in PayPal, off the list, back to To request
  await p.click('#m-wait .need:has-text("Bill") [data-act="money-undo"]'); await p.waitForTimeout(1500);
  ok("Undo cancels it in PayPal and says so", /Cancelled in PayPal and taken off the list\. Bill can't pay it now/.test(await text("#toast")), await text("#toast"));
  b = await doc("mc");
  ok("the class is back under To request", !Object.keys(b.billed || {}).length && !!(await p.$(btn)) && !(await p.$('#m-wait .need:has-text("Bill")')), b.billed);

  // again, then PayPal says paid: History by itself, with no Mark unpaid (PayPal is the record)
  await p.click(btn); await p.waitForTimeout(1500);
  ok("requesting again works after a cancel", /PayPal sent the request/.test(await text("#toast")) && /PayPal request sent/.test(await text("#m-wait")), await text("#toast"));
  await p.waitForTimeout(8500);      // the stand-in for PayPal pays a request 8 seconds after it goes
  await p.reload(); await p.waitForSelector("#m-got"); await p.waitForTimeout(2000);
  ok("once PayPal says it's paid, it moves to History by itself", /Bill, \$60\.00\s*Paid [^\n]* by PayPal/.test(await text("#m-got")) && !(await p.$('#m-wait .need:has-text("Bill")')), { got: await text("#m-got"), wait: await text("#m-wait") });
  ok("a class PayPal says is paid can't be marked unpaid here", !(await p.$('#m-got .need:has-text("Bill") [data-act="money-unpaid"]')));

  // the student's own page says the same
  await p.goto(B + "/?student=mc"); await p.waitForTimeout(1500);
  ok("the student page offers their PayPal email", /Their PayPal email/.test(await p.evaluate(() => document.body.innerText)) || /bill@example\.com/.test(await p.evaluate(() => document.body.innerText)));
  ok("no page errors", !errs.length, errs);
  console.log(pass + " passed, " + fail + " failed");
  await br.close(); srv.kill(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("crash", e); srv.kill(); process.exit(1); });
