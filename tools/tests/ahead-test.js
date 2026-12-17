// Students who pay ahead: money goes on a balance, finished classes come off it, nothing is asked for while it lasts, and
// payments PayPal received go on by themselves. Starts its own copy of the app (four below KEWAI_TEST_PORT, if set) with
// PayPal answered by the stand-in in api/_paypal.js, against the same scratch database as the other tests.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 4), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x) : "")); } };
const tx = (id, v, days, who) => ({ transaction_info: { transaction_id: id, transaction_event_code: "T0000", transaction_status: "S", transaction_initiation_date: new Date(Date.now() - days * 864e5).toISOString(), transaction_amount: { currency_code: "USD", value: v } }, payer_info: who });
const BILL = { account_id: "PAYERBILL1", email_address: "william.s@example.com", payer_name: { alternate_full_name: "William Smith" } };
const FAKE = [tx("TXAAAAAAA1", "80.00", 4, BILL), tx("TXAAAAAAA2", "30.00", 1, BILL), tx("TXAAAAAAA3", "999.00", 2, { account_id: "SOMEONE", email_address: "shop@example.com", payer_name: { alternate_full_name: "A Shop" } })];
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE, PAYPAL_FAKE: "1", PAYPAL_FAKE_TX: JSON.stringify(FAKE), MAIL_FAKE: "1" }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const forget = () => execSync(`psql "${process.env.DATABASE_URL}" -qc "delete from docs where owner like 'pp:%'"`); forget();
  const before = await doc("mc"), others = (await all()).filter((d) => d.data && d.data.kind === "student" && d.id !== "mc");
  const ex = (id, n) => ({ id, date: day(n), time: "00:05", mins: 30 });
  const bill = (extras, b, more) => put("mc", Object.assign({ id: "mc", kind: "student", name: "Bill", level: "hsk1", script: "simplified", pinyin: "all", memory: [], slots: [], skips: [], billed: {}, extras, bill: Object.assign({ rate: "30", per: "class", how: "paypal", since: day(40) }, b) }, more || {}));
  await put("settings", Object.assign((await doc("settings")) || { kind: "settings" }, { paypal: "fusial", cur: "$" }));
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(() => { window.__copied = ""; Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const open = async (h) => { await p.goto("about:blank"); await p.goto(B + "/#" + (h || "money")); await p.waitForSelector(h === "today" ? ".page" : "#m-ask"); await p.waitForTimeout(1300); };
  const row = '#m-ahead .need.balance:has-text("Bill")', rowText = async () => ((await p.$(row)) ? p.innerText(row) : "");
  const btn = (act) => row + ` [data-act="${act}"]`;

  // ---- switching it on from a class kewai is asking about, and typing in the money
  await bill([ex("a1", 10), ex("a2", 3)]); await open();
  ok("before: both classes are asked for", (await p.$$('#m-ask .need:has-text("Bill") [data-act="money-ask"]')).length === 2);
  const ask2 = '#m-ask .need:has-text("Bill") >> nth=1'; await p.click(ask2 + ' >> [data-act="bill-open"]'); await p.waitForTimeout(200);
  await p.click('#m-ask [data-act="ahead-on"]'); await p.waitForTimeout(500);
  ok("'Bill pays ahead' opens the form for the money", !!(await p.$("#tu-amt")) && /Put in what Bill has paid/.test(await text("#toast")), await text("#toast"));
  ok("that class stops being asked for; the earlier one still is", (await p.$$('#m-ask .need:has-text("Bill") [data-act="money-ask"]')).length === 1);
  await p.click('[data-act="topup-save"]'); ok("an empty amount is refused", /Put in the amount/.test(await text("#toast")));
  await p.fill("#tu-amt", "80"); await p.fill("#tu-date", day(4)); await p.click('[data-act="topup-save"]'); await p.waitForTimeout(900);
  ok("$80 less one $30 class leaves $50, enough for 1 more", /\$50\.00 left/.test(await rowText()) && /Enough for 1 more class/.test(await rowText()), await rowText());
  let s = await doc("mc"); ok("it is saved", s.topups.length === 1 && s.topups[0].amt === 80 && s.topups[0].on === day(4) && s.bill.ahead === true, [s.topups, s.bill]);
  ok("History shows the $80 as money in, once, and not the class", /Bill, \$80\.00/.test(await text("#m-got")) && !/Bill, \$30\.00/.test(await text("#m-got")), await text("#m-got"));
  const sv = await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: day(3), time: "00:05", xid: "a2", day: day(0) }, headers: H });
  ok("the server refuses to bill a class that comes off the balance", sv.status() === 400 && (await sv.json()).error === "paid_ahead", sv.status());

  // ---- PayPal's copy of the same payment, then the next one by itself
  forget(); await open(); await p.click(btn("topup-open")); await p.waitForTimeout(300);
  ok("payments PayPal shows are offered, not added, while it isn't known whose they are", /William Smith/.test(await text(".topform")) && /\$50\.00 left/.test(await rowText()), await text(".topform"));
  await p.click('.topform .need:has-text("$80.00") [data-act="topup-pp"]'); await p.waitForTimeout(900); s = await doc("mc");
  ok("it says the payment was already in, not that it was added", /already put in, so nothing was added twice/.test(await text("#toast")), await text("#toast"));
  ok("the payment typed in by hand is recognised, not added twice", s.topups.length === 1 && s.topups[0].pp === "TXAAAAAAA1" && s.bill.ppPayer === "PAYERBILL1" && /\$50\.00 left/.test(await rowText()), [s.topups, await rowText()]);
  await open(); s = await doc("mc");
  ok("the next payment from that account goes on by itself", s.topups.length === 2 && /\$80\.00 left/.test(await rowText()) && /PayPal/.test(await text("#toast")), [s.topups, await rowText(), await text("#toast")]);
  ok("someone else's payment is never added", !s.topups.some((t) => t.amt === 999));
  await open(); ok("opening again adds nothing more", (await doc("mc")).topups.length === 2 && /\$80\.00 left/.test(await rowText()));
  ok("the class is written down at its price", (await doc("mc")).billed[day(3) + "|a2"].amt === 30 && (await doc("mc")).billed[day(3) + "|a2"].ahead === true, (await doc("mc")).billed);

  // ---- removing, undoing, no charge
  await p.click(btn("balance-open")); await p.waitForTimeout(200);
  ok("Details lists both payments and the class", (await p.$$("#m-ahead .balrows .need")).length === 3, await text("#m-ahead .balrows"));
  await p.click('#m-ahead .balrows .need:has-text("+$30.00") [data-act="topup-del"]'); await p.waitForTimeout(900); ok("removing a payment takes it off", /\$50\.00 left/.test(await rowText()));
  await open(); ok("a removed PayPal payment doesn't come back by itself", /\$50\.00 left/.test(await rowText()) && (await doc("mc")).topups.length === 1);
  await p.click(btn("balance-open")); await p.waitForTimeout(200); await p.click('#m-ahead .balrows [data-act="topup-del"]'); await p.waitForTimeout(150); await p.click('#toast [data-act="undo"]'); await p.waitForTimeout(800);
  ok("Undo puts it back", /\$50\.00 left/.test(await rowText()), await rowText());
  await p.click('#m-ahead .balrows [data-act="bill-skip"]'); await p.waitForTimeout(900); ok("No charge gives the class's money back", /\$80\.00 left/.test(await rowText()), await rowText());
  await p.click('#m-ahead .balrows [data-act="bill-undo"]'); await p.waitForTimeout(900); ok("and Charge it takes it again", /\$50\.00 left/.test(await rowText()), await rowText());

  // ---- price changes, cancelled classes
  const known = { topups: [{ id: "t1", on: day(12), amt: 80, via: "cash" }], topupsOff: ["TXAAAAAAA1", "TXAAAAAAA2"] }, on = { ahead: true, aheadFrom: day(12) };
  await bill([ex("b1", 5)], on, known); await open(); await p.evaluate(() => 0);
  await p.click('[data-act="money-setup"]').catch(() => {}); await p.waitForTimeout(200); if (!(await p.$('input[data-bill="rate"][data-sid="mc"]'))) await p.click('[data-act="money-setup"]');
  await p.fill('input[data-bill="rate"][data-sid="mc"]', "45"); await p.waitForTimeout(900); await open();
  ok("a new rate doesn't change what past classes cost", /\$50\.00 left/.test(await rowText()) && /Enough for 1 more class/.test(await rowText()), await rowText());
  s = await doc("mc"); await put("mc", Object.assign(s, { extras: [] })); await open(); ok("a class that is removed gives its money back", /\$80\.00 left/.test(await rowText()) && !Object.keys((await doc("mc")).billed).length, await rowText());
  const wd = new Date(Date.now() - 2 * 864e5).getDay(), slot = { id: "w", day: wd, time: "00:05", mins: 30, since: day(9) };
  await bill([], on, Object.assign({ slots: [slot] }, known)); await open(); ok("weekly classes come off too", /\$20\.00 left/.test(await rowText()), await rowText());
  s = await doc("mc"); await put("mc", Object.assign(s, { skips: [day(2)] })); await open(); ok("a cancelled weekly class gives its money back", /\$50\.00 left/.test(await rowText()), await rowText());

  // ---- running low, owing, asking
  await bill([ex("c1", 5), ex("c2", 3)], on, known); await open("today");
  const home = await p.evaluate(() => document.body.innerText); ok("Home says when the balance won't cover a class", /Bill has \$20\.00 left/.test(home) && !/Send PayPal request|PayPal \$30/.test(home), home.slice(0, 500));
  await p.click('.need:has-text("Bill") [data-act="topup-ask"]'); await p.waitForTimeout(900); const msg = await p.evaluate(() => window.__copied);
  ok("the message says what's left, with the PayPal link", /^Hi Bill, you have \$20\.00 left for lessons, which is less than one class\. You can top up here: https:\/\/paypal\.me\/fusial Thank you!$/.test(msg), msg);
  ok("once asked, Home is quiet about it", !(await p.$('.need:has-text("Bill") [data-act="topup-ask"]')));
  await bill([ex("d1", 6), ex("d2", 5), ex("d3", 3)], on, known); await open(); ok("going over says what is owed, and asks for no single class", /owes \$10\.00/.test(await rowText()) && !(await p.$('#m-ask .need:has-text("Bill")')), await rowText());
  await p.click(btn("topup-open")); await p.fill("#tu-amt", "1,200.50"); await p.click('[data-act="topup-save"]'); await p.waitForTimeout(700); ok("a typed 1,200.50 means that", /\$1190\.50 left/.test(await rowText()), await rowText());

  // ---- hourly, cents, old marks, starting balance
  await bill([ex("e1", 3)], Object.assign({ per: "hour" }, on, { }), { topups: [{ id: "t1", on: day(12), amt: 0.1, via: "cash" }, { id: "t2", on: day(12), amt: 0.2, via: "cash" }, { id: "t3", on: day(12), amt: 14.7, via: "start" }], topupsOff: known.topupsOff }); await open();
  ok("half an hour at $30 an hour is $15, and cents add up exactly", /\$0\.00 left/.test(await rowText()) && /Nothing left/.test(await rowText()), await rowText());
  ok("money that was already on the balance isn't counted as new income", !/14\.70/.test(await text("#m-got")), await text("#m-got"));
  await bill([ex("f1", 3)], on, Object.assign({}, known, { billed: { [day(500)]: { on: day(500), amt: 20, how: "ahead", ahead: true }, [day(490)]: { on: day(490), amt: 5, how: "cash" } } })); await open(); await p.click(btn("balance-open")); await p.click('#m-ahead .balrows [data-act="bill-skip"]'); await p.waitForTimeout(900);
  ok("clearing out old history never changes the balance", /\$60\.00 left/.test(await rowText()) && !!(await doc("mc")).billed[day(500)], await rowText());

  // ---- the student's page, the class page, a phone, and switching it off
  await bill([ex("g1", 3)], on, known); await open(); await p.evaluate(() => 0);
  await p.setViewportSize({ width: 390, height: 844 }); await open(); await p.click(btn("topup-open")); await p.waitForTimeout(200);
  ok("nothing runs off a phone's screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await p.screenshot({ path: "/tmp/ahead-phone.png", fullPage: true });
  await p.setViewportSize({ width: 1100, height: 900 }); await open(); await p.click(btn("balance-open")); await p.waitForTimeout(200); await p.screenshot({ path: "/tmp/ahead-money.png", fullPage: true });
  await p.evaluate(() => { const b = document.querySelector('.nav [data-id="students"]'); b.click(); }); await p.waitForTimeout(300); await p.click('[data-act="student"][data-id="mc"]'); await p.waitForTimeout(500);
  ok("the student's page has the same balance", /\$50\.00 left/.test(await text("#billing")) && /paid ahead/.test(await text("#billing")), await text("#billing")); await (await p.$("#billing")).screenshot({ path: "/tmp/ahead-student.png" });
  // one place to write to a student; extra practice is folded under its own name
  ok("the page opens with Extra practice folded and only Messages to write in", /Extra practice/.test(await text("#send")) && !(await p.$("#sx-text")), await text("#send")); await p.screenshot({ path: "/tmp/ahead-page.png", fullPage: true });
  await p.click("#send .fold"); await p.fill("#sx-title", "Trip words"); await p.fill("#sx-text", "苹果, píngguǒ, apple"); await p.click('[data-act="send-note"]'); await p.waitForTimeout(900);
  const kept = (await all()).find((d) => d.data && d.data.extra && d.data.studentId === "mc" && d.data.review.title === "Trip words"); ok("what is added there lands with their sheets", !!kept && kept.data.shared === true && kept.data.review.vocab[0].meaning === "apple"); if (kept) await ctx.request.delete(B + "/api/docs?id=" + kept.id, { data: {}, headers: H });
  await (await p.$("#send")).screenshot({ path: "/tmp/ahead-send.png" });
  await p.click('[data-act="class-go"][data-id="mc|' + day(3) + '|g1"]'); await p.waitForTimeout(400); ok("the class page says it came off the balance", /\$30\.00 came off Bill's balance: \$50\.00 left/.test(await text("#pay")), await text("#pay"));
  s = await doc("mc"); await put("mc", Object.assign(s, { bill: Object.assign({}, s.bill, { ahead: false }) })); await open(); ok("switched off, the paid class isn't asked for again", !(await p.$('#m-ask .need:has-text("Bill")')) && !(await p.$("#m-ahead")));
  const pub = await (await ctx.request.get(B + "/api/docs")).text(); ok("other students are untouched", JSON.stringify((await all()).filter((d) => d.data && d.data.kind === "student" && d.id !== "mc").map((d) => d.data.topups || 0)) === JSON.stringify(others.map((d) => d.data.topups || 0)) && pub.length > 0);
  ok("no page errors", !errs.length, errs);
  if (before) await put("mc", before); forget(); await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("  FAIL crashed: " + (e.stack || e)); console.log(pass + " passed, " + (fail + 1) + " failed"); srv.kill(); process.exit(1); });
