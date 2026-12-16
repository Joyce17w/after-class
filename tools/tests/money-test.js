// The Money page: one tap asks for payment, what is owed waits in its own list, and what is paid lands in History with the right totals.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process"), path = require("path"), os = require("os");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), ROOT = path.join(__dirname, "../.."), H = { Origin: B };
const shot = (name) => path.join(os.tmpdir(), "money-" + name + ".png");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
(async () => {
  execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${process.env.DATABASE_URL}" -q`, { stdio: "ignore" });
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  // Three pays by PayPal with an email on file; Rich pays cash. Both have had classes in the last weeks.
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  await put("mc", Object.assign(await doc("mc"), { slots: [], skips: [], extras: [{ id: "xa", date: day(3), time: "10:00", mins: 50 }, { id: "xb", date: day(10), time: "10:00", mins: 50 }], bill: { rate: "50", per: "class", how: "paypal", email: "three@example.com", since: day(40) } }));
  await put("md", Object.assign(await doc("md"), { extras: [{ id: "xc", date: day(2), time: "09:00", mins: 60 }], bill: { rate: "40", per: "class", how: "cash", since: day(40) } }));
  await put("settings", Object.assign((await doc("settings")) || { kind: "settings" }, { replyTo: "tutor@example.com", paypal: "testname", rate: "60", how: "paypal" }));

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B + "/#money"); await p.waitForSelector("#m-ask"); await p.waitForTimeout(1200);
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const asks = await p.$$eval('#m-ask [data-act="money-ask"]', (b) => b.map((x) => x.textContent));
  ok("every finished class with a rate is listed to request", asks.length === 3, asks);
  ok("the button says what one tap will do", asks.filter((t) => /^Email request for \$50\.00$/.test(t)).length === 2 && asks.some((t) => /^Got \$40\.00 in cash$/.test(t)), asks);
  ok("the top line adds up what is still to request", /\$140\.00\s*to request/.test(await text(".stats")), await text(".stats"));
  await p.screenshot({ path: shot("start"), fullPage: true });

  // one tap emails the request, and the class moves to Waiting
  await p.click('#m-ask [data-act="money-ask"]:has-text("Email request")'); await p.waitForSelector("#m-wait", { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(800);
  let mc = await doc("mc"), keys = Object.keys(mc.billed || {});
  ok("one tap sends the request and marks the class", keys.length === 1 && mc.billed[keys[0]].mail === true && mc.billed[keys[0]].amt === 50, mc.billed);
  ok("the class is now under Waiting, not To request", /Three/.test(await text("#m-wait")) && (await p.$$('#m-ask [data-act="money-ask"]')).length === 2, await text("#m-wait"));
  ok("the top line shows it as waiting", /\$50\.00\s*waiting/.test(await text(".stats")), await text(".stats"));

  // a reminder goes once a day
  await p.click('#m-wait [data-act="money-remind"]'); await p.waitForTimeout(1500);
  mc = await doc("mc");
  ok("a reminder is sent and noted", mc.billed[keys[0]].reminded === new Date().toISOString().slice(0, 10) || mc.billed[keys[0]].reminded === day(0), mc.billed[keys[0]]);
  ok("a second reminder the same day is not offered", await p.$eval('#m-wait [data-act="money-remind"]', (b) => b.disabled));
  const again = await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: keys[0].slice(0, 10), time: "10:00", xid: keys[0].split("|")[1], remind: true, day: day(0) }, headers: H });
  ok("the server refuses a second reminder the same day", again.status() === 409, again.status());
  const twice = await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: keys[0].slice(0, 10), time: "10:00", xid: keys[0].split("|")[1] }, headers: H });
  ok("the server refuses to request the same class twice", twice.status() === 409, twice.status());

  // Paid moves it to History, with the month's total
  await p.click('#m-wait [data-act="money-paid"]'); await p.waitForTimeout(1500);
  mc = await doc("mc");
  ok("Paid is saved with today's date", mc.billed[keys[0]].paid === day(0), mc.billed[keys[0]]);
  ok("it is listed under History with the month's total", /Three/.test(await text("#m-got")) && /\$50\.00/.test(await text("#m-got .mhead")) && !(await p.$("#m-wait")), await text("#m-got"));

  // cash is paid the moment it is marked
  await p.click('#m-ask [data-act="money-ask"]:has-text("in cash")'); await p.waitForTimeout(1500);
  ok("cash goes straight to History", /Rich/.test(await text("#m-got")) && /\$90\.00/.test(await text("#m-got .mhead")) && !(await p.$("#m-wait")), await text("#m-got"));
  ok("the top line shows this month's total", new RegExp("\\$90\\.00\\s*in ").test(await text(".stats")), await text(".stats"));
  await p.screenshot({ path: shot("after"), fullPage: true });

  // Not paid puts a request back under Waiting
  await p.click('#m-got .need:has-text("Three") [data-act="money-unpaid"]'); await p.waitForTimeout(1200);
  ok("Not paid puts it back under Waiting", /Three/.test(await text("#m-wait")) && !(await doc("mc")).billed[keys[0]].paid);

  // setup lives on the same page, and saves
  if (!(await p.$(".mset"))) { await p.click('[data-act="money-setup"]'); await p.waitForTimeout(300); }
  await p.fill('.mrow input[data-bill="rate"][data-sid="mb"]', "35"); await p.waitForTimeout(1500);
  ok("a rate typed on the Money page is saved for that student", ((await doc("mb")).bill || {}).rate === "35", (await doc("mb")).bill);

  // a new student starts with the usual rate
  await p.goto(B + "/?m=1#students"); await p.waitForSelector("#qa-name"); await p.fill("#qa-name", "Zed"); await p.click('[data-act="quick-add"]'); await p.waitForTimeout(3500);
  const zed = (await all()).map((d) => d.data).find((d) => d && d.kind === "student" && d.name === "Zed");
  ok("a new student starts with the usual rate and way of paying", !!zed && zed.bill && zed.bill.rate === "60" && zed.bill.how === "paypal", zed && zed.bill);

  // the tutor's own wording is what goes out, the pay button is never lost, and the preview shows the same
  await p.goto(B + "/?m=w#money"); await p.waitForSelector("#m-ask");
  if (!(await p.$(".mset"))) { await p.click('[data-act="money-setup"]'); await p.waitForTimeout(300); }
  await p.click('[data-act="money-words"]'); await p.waitForSelector(".mwords textarea");
  ok("the message box starts with the usual wording", /For our class on \{date\}/.test(await p.inputValue('.mwords textarea[data-set="askMsg"]')));
  await p.fill('.mwords textarea[data-set="askMsg"]', "Dear {name},\n\nThat was a lovely class on {date} <3\n\n{amount} when you can.\n{me}"); await p.fill('.mwords input[data-set="askSubj"]', "{amount} for {date}"); await p.waitForTimeout(1500);
  const prev = await text("#mw-prev");
  ok("the preview shows the tutor's words with the blanks filled in", /Dear \w+,/.test(prev) && /lovely class on \w+day \d+ \w+ <3/.test(prev) && !/\{/.test(prev) && /Pay \$[\d.]+ with PayPal/.test(prev), prev);
  ok("the wording is saved", /lovely class/.test(((await doc("settings")) || {}).askMsg || ""));
  const left = Object.keys((await doc("mc")).billed || {}).some((k) => /xb$/.test(k)) ? { date: day(3), xid: "xa" } : { date: day(10), xid: "xb" };
  const own = await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: left.date, time: "10:00", xid: left.xid }, headers: H }), oj = await own.json().catch(() => ({}));
  ok("the email goes out in the tutor's words", own.status() === 200 && oj.sent && /^Dear Three,\n\nThat was a lovely class on \w+day \d+ \w+ <3\n\n\$50\.00 when you can\./.test(oj.sent.text) && /^\$50\.00 for \w+day \d+ \w+$/.test(oj.sent.subject), oj.sent || own.status());
  ok("the pay button is added when the message leaves it out, and nothing typed becomes markup", oj.sent && /paypal\.me\/testname\/50/.test(oj.sent.html) && /&lt;3/.test(oj.sent.html) && !/<3/.test(oj.sent.html) && /paypal\.me\/testname\/50/.test(oj.sent.text), oj.sent && oj.sent.html);
  await p.click('[data-act="money-words-reset"]'); await p.waitForTimeout(1500);
  ok("Back to the usual wording clears it", !((await doc("settings")) || {}).askMsg && /For our class on/.test(await text("#mw-prev")), await text("#mw-prev"));

  // a student who is invoiced gets a Mercury invoice in one tap, and it marks itself paid
  await put("mb", Object.assign(await doc("mb"), { extras: [{ id: "xm", date: day(1), time: "11:00", mins: 50 }], bill: { rate: "35", per: "class", how: "invoice", email: "one@example.com", since: day(40) } }));
  await p.goto(B + "/?m=2#money"); await p.waitForSelector("#m-ask"); await p.waitForTimeout(1200);
  const inv = await p.$('#m-ask [data-act="money-ask"]:has-text("Send invoice for $35.00")');
  ok("an invoiced student's button sends the invoice", !!inv, await p.$$eval('#m-ask [data-act="money-ask"]', (b) => b.map((x) => x.textContent)));
  await p.click('#m-ask .need:has-text("One") [data-act="bill-open"]'); await p.waitForSelector("#bf-name"); await p.fill("#bf-name", "One Family Ltd");
  if (inv) { await p.click('#m-ask [data-act="money-ask"]:has-text("Send invoice for $35.00")'); await p.waitForTimeout(2000);
    const mb = await doc("mb"), k = Object.keys(mb.billed || {})[0];
    ok("the invoice is sent through Mercury and the class is marked", !!k && mb.billed[k].bank === true && mb.billed[k].amt === 35, mb.billed);
    ok("the name typed beside the invoice is saved before it goes", (mb.bill || {}).name === "One Family Ltd", mb.bill);
    ok("it waits under Waiting as an invoice", /One[\s\S]*Invoice sent/.test(await text("#m-wait")), await text("#m-wait"));
    const dup = await ctx.request.post(B + "/api/bill", { data: { student: "mb", date: day(1), time: "11:00", xid: "xm" }, headers: H });
    ok("the same class can't be invoiced twice", dup.status() === 409, dup.status());
    await p.click('#m-wait .need:has-text("One") [data-act="money-undo"]'); await p.waitForTimeout(1500);
    ok("Undo cancels the invoice in Mercury and says so", /Cancelled in Mercury and taken off the list/.test(await text("#toast")) && !Object.keys((await doc("mb")).billed || {}).length, await text("#toast"));
    await p.click('#m-ask [data-act="money-ask"]:has-text("Send invoice for $35.00")'); await p.waitForTimeout(2000);
    ok("invoicing again after Undo sends a new invoice", Object.keys((await doc("mb")).billed || {}).length === 1 && /One[\s\S]*Invoice sent/.test(await text("#m-wait")), await text("#m-wait"));
    // what Undo says for each answer Mercury can give, with the answer faked on the way back to the page
    const undoWith = async (answer) => { await p.route("**/api/bill", (rt) => rt.request().method() === "POST" && /"cancel":true/.test(rt.request().postData() || "") ? rt.fulfill(answer) : rt.continue());
      await p.click('#m-wait .need:has-text("One") [data-act="money-undo"]'); await p.waitForTimeout(1200); await p.unroute("**/api/bill"); return text("#toast"); };
    const still = async () => Object.keys((await doc("mb")).billed || {}).length === 1 && /One/.test(await text("#m-wait"));
    let t = await undoWith({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "mercury", why: "Only unpaid invoices can be canceled" }) });
    ok("Mercury refusing: says so with Mercury's reason, and nothing changes", /^Mercury didn't cancel it: Only unpaid invoices can be canceled\. Nothing changed\.$/.test(t) && await still(), t);
    t = await undoWith({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, via: "mercury", processing: true }) });
    ok("a payment on its way: says it can't be cancelled, and nothing changes", /Mercury says their payment is already on its way/.test(t) && await still(), t);
    t = await undoWith({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "failed" }) });
    ok("kewai failing: nothing changes, try again", /^Couldn't cancel it\. Nothing changed; try again\.$/.test(t) && await still(), t);
    t = await undoWith({ status: 200, contentType: "text/html", body: "<html>gateway</html>" });
    ok("a garbled answer: nothing changes", /Nothing changed/.test(t) && await still(), t);
    await p.route("**/api/bill", (rt) => rt.request().method() === "POST" ? rt.abort() : rt.continue());
    await p.click('#m-wait .need:has-text("One") [data-act="money-undo"]'); await p.waitForTimeout(1200); await p.unroute("**/api/bill"); t = await text("#toast");
    ok("no connection: nothing changes", /^Couldn't reach kewai\. Nothing changed; try again\.$/.test(t) && await still(), t);
    // a slow answer: the button says Cancelling… and a second tap does nothing
    let posts = 0; await p.route("**/api/bill", async (rt) => { if (rt.request().method() === "POST") { posts++; await new Promise((r) => setTimeout(r, 1500)); return rt.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, via: "mercury", processing: true }) }); } return rt.continue(); });
    await p.click('#m-wait .need:has-text("One") [data-act="money-undo"]'); await p.waitForTimeout(300);
    const busy = await text("#m-wait"); await p.click('#m-wait .need:has-text("One") [data-act="money-undo"]', { force: true, timeout: 1000 }).catch(() => {}); await p.waitForTimeout(2200); await p.unroute("**/api/bill");
    ok("while it's cancelling the button says so, and a second tap sends nothing more", /Cancelling…/.test(busy) && posts === 1, { busy, posts });
    t = await undoWith({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, via: "mercury", paid: true }) });
    ok("already paid: kept, as paid, and moved to History", /Mercury says that one is already paid/.test(t) && !/One/.test(await text("#m-wait")) && /One/.test(await text("#m-got")) && Object.values((await doc("mb")).billed || {}).some((r) => r.paid), t);
    await p.goto(B + "/?m=3#money"); await p.waitForSelector("#m-got"); await p.waitForTimeout(2000);
    ok("once Mercury says it's paid, it moves to History by itself", /One[\s\S]*by invoice/.test(await text("#m-got")) && !/One/.test(await text("#m-wait")), { got: await text("#m-got"), wait: await text("#m-wait") }); }

  // Home: the class's Invoice step opens the class page, whose invoice form sends it from Mercury too (it used to be in Needs you)
  if (inv) { const mb0 = await doc("mb"); await put("mb", Object.assign(mb0, { extras: (mb0.extras || []).concat([{ id: "xh", date: day(2), time: "09:00", mins: 50 }]) }));
    await p.goto(B + "/?m=4#today"); await p.waitForTimeout(1500);
    const step = await p.$(`.ar.wk [data-act="class-bill"][data-id="mb|${day(2)}|xh"]`);
    ok("This week shows the class's Invoice step", !!step, await text("main"));
    if (step) { await step.click(); await p.waitForTimeout(700); }
    const send = await p.$('.classpage [data-act="bill-mail"]:has-text("Send invoice from Mercury")');
    ok("its class page has a Send invoice from Mercury button for an invoiced student", !!send, await text(".classpage"));
    ok("and says Mercury will email it", /Mercury emails one@example\.com an invoice/.test(await text(".classpage")), await text(".classpage"));
    if (send) { const before = Object.keys((await doc("mb")).billed || {}).length; await send.click(); await p.waitForTimeout(2000);
      const b = (await doc("mb")).billed || {};
      ok("tapping it sends through Mercury and marks the class", Object.keys(b).length === before + 1 && Object.values(b).filter((r) => r.bank).length === before + 1, b);
      ok("and says it went", /Invoice sent to one@example\.com from Mercury/.test(await text("#toast")), await text("#toast")); } }

  // New > Invoice: a one-off charge, sent from Mercury or marked as sent by hand, then in Waiting, and Undo cancels it
  if (inv) { await p.goto(B + "/?m=5#today"); await p.waitForTimeout(1200);
    await p.click('[data-act="new-menu"]'); await p.waitForTimeout(300);
    ok("New offers Invoice", !!(await p.$('.newmenu [data-id="invoice"]')));
    await p.click('.newmenu [data-id="invoice"]'); await p.waitForSelector("#inv-who");
    await p.selectOption("#inv-who", "mb"); await p.waitForSelector("#inv-amt");
    ok("picking a student fills in their email", (await p.inputValue("#inv-email")) === "one@example.com", await p.inputValue("#inv-email"));
    await p.click('[data-act="inv-send"]'); await p.waitForTimeout(400);
    ok("no amount: says so and sends nothing", /Put in the amount/.test(await text("#toast")) && !((await doc("mb")).charges || []).length, await text("#toast"));
    await p.fill("#inv-amt", "120"); await p.fill("#inv-what", "Workbook and 4-lesson package"); await p.fill("#inv-name", "One Family Ltd");
    await p.click('[data-act="inv-send"]'); await p.waitForTimeout(2200);
    let mb = await doc("mb"), ch = (mb.charges || [])[0], k = ch ? ch.date + "|" + ch.id : "";
    ok("Send keeps the charge on the student", !!ch && ch.amt === 120 && ch.what === "Workbook and 4-lesson package", mb.charges);
    ok("and sends it from Mercury, marked as such", !!k && mb.billed[k] && mb.billed[k].bank === true && mb.billed[k].amt === 120, mb.billed);
    ok("and lands on Money, under Waiting, with what it's for", /Workbook and 4-lesson package/.test(await text("#m-wait")) && /Invoice sent to one@example\.com from Mercury/.test(await text("#toast")), await text("#m-wait"));
    const dup = await ctx.request.post(B + "/api/bill", { data: { student: "mb", date: ch.date, time: "00:00", xid: ch.id }, headers: H });
    ok("the same one-off invoice can't go twice", dup.status() === 409, dup.status());
    const fake = await ctx.request.post(B + "/api/bill", { data: { student: "mb", date: ch.date, time: "00:00", xid: "c-made-up" }, headers: H });
    ok("an invoice that isn't on the student is refused", fake.status() === 400, fake.status());
    await p.click('#m-wait .need:has-text("Workbook") [data-act="money-undo"]'); await p.waitForTimeout(1800);
    ok("Undo cancels it in Mercury and takes it off", /Cancelled in Mercury/.test(await text("#toast")) && !((await doc("mb")).billed || {})[k], await text("#toast"));
    // by hand
    await p.goto(B + "/?m=6#invoice"); await p.waitForSelector("#inv-who"); await p.selectOption("#inv-who", "mb"); await p.waitForSelector("#inv-amt");
    await p.fill("#inv-amt", "40"); await p.fill("#inv-what", "Makeup fee");
    await p.click('[data-act="inv-mark"]'); await p.waitForTimeout(1200);
    mb = await doc("mb"); const ch2 = (mb.charges || []).find((x) => x.what === "Makeup fee"), k2 = ch2 ? ch2.date + "|" + ch2.id : "";
    ok("Mark as invoiced keeps it without sending anything", !!ch2 && mb.billed[k2] && !mb.billed[k2].bank && mb.billed[k2].amt === 40, mb.billed);
    ok("and it waits in Money", /Makeup fee/.test(await text("#m-wait")), await text("#m-wait")); }

  // on a phone: Money is in the bar, and Settings is reached from the top of Today
  const ph = await br.newContext({ viewport: { width: 400, height: 780 }, deviceScaleFactor: 2 });
  await ph.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const q = await ph.newPage(); q.on("pageerror", (e) => errs.push(e.message));
  await q.goto(B + "/"); await q.waitForTimeout(1500);
  ok("on a phone Money is in the bottom bar", await q.isVisible('.navi[data-id="money"]'));
  await q.click('.navi[data-id="money"]'); await q.waitForSelector("#m-ask"); await q.waitForTimeout(500);
  await q.screenshot({ path: shot("phone"), fullPage: true });
  const wide = await q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok("the Money page fits a phone without sideways scrolling", !wide);
  await q.click('.ph [data-act="nav"][data-id="style"]'); await q.waitForTimeout(500);
  ok("Settings opens from the top of the page on a phone", /Settings/.test(await q.evaluate(() => document.querySelector("h1").textContent)));
  ok("no page errors", errs.length === 0, errs);
  await br.close(); console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
