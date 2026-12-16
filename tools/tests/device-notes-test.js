// Class notes kept on a shared browser stay with the tutor who wrote them: signing out leaves none of them behind, and
// another account signing in on the same browser (after a sign-out, or under an open page) never gets them. Also: a
// page opened from the device's copy, while kewai can't be reached, still says which account (and space) it holds; and
// a session that ends without Sign out on this browser leaves none of the account's notes behind either.
// Runs against the test server tools/check.sh starts.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
const rnd = () => Math.random().toString(36).slice(2, 10);
const ip = () => "10.66." + Math.floor(Math.random() * 250) + "." + Math.floor(Math.random() * 250);
const day = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const student = (id, name) => ({ id, name, kind: "student", level: "hsk2", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {}, extras: [{ id: "x1", date: day(), time: "00:01", mins: 30 }] });

(async () => {
  const run = rnd(), PW = "long enough password " + run, X = "notes-x-" + run + "@example.com", Y = "notes-y-" + run + "@example.com";
  const br = await chromium.launch(), errs = [];
  // Y's account, made elsewhere
  const other = await br.newContext();
  await other.request.post(B + "/api/account", { data: { action: "signup", email: Y, password: PW }, headers: Object.assign({ "x-real-ip": ip() }, H) });
  await other.request.put(B + "/api/docs?id=ny-" + run, { data: { data: student("ny-" + run, "Yuri Notes") }, headers: H });

  // X, on this browser
  const ctx = await br.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.request.post(B + "/api/account", { data: { action: "signup", email: X, password: PW }, headers: Object.assign({ "x-real-ip": ip() }, H) });
  const xId = (await (await ctx.request.get(B + "/api/session")).json()).me;
  await ctx.request.put(B + "/api/docs?id=nx-" + run, { data: { data: student("nx-" + run, "Xena Notes") }, headers: H });
  const drafts = async () => JSON.stringify((((await (await ctx.request.get(B + "/api/docs")).json()).docs || []).find((d) => d.id === "drafts") || {}).data || {});
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const local = () => p.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join("\n"));
  const signin = () => p.waitForSelector("#signin form", { timeout: 10000 });
  const notes = async (name, words) => {
    await p.goto(B + "/#today"); await p.waitForTimeout(1000);
    await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1500 }).catch(() => {});
    await p.click('.ar.wk:has-text("' + name + '") [data-act="class-sheet"]'); await p.waitForSelector("#box");
    await p.type("#box", words); await p.waitForTimeout(1500);
  };
  const signOut = async () => { await p.goto(B + "/?s=" + rnd() + "#style"); await p.waitForSelector('[data-act="set-open"][data-id="device"]'); await p.click('[data-act="set-open"][data-id="device"]');
    await p.waitForSelector('[data-local="signout"]'); await p.click('[data-local="signout"]'); await signin(); };
  const signIn = async (email) => { await p.fill("#signin input[name=email]", email); await p.fill("#signin input[name=password]", PW); await p.click("#signin button[type=submit]");
    await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {}); await p.waitForTimeout(2000); };

  // X writes notes, signs out; Y signs in on the same browser
  const xWords = "Xena secret notes " + run;
  await notes("Xena Notes", xWords);
  ok("X's notes are kept on this device as they're typed", (await local()).includes(xWords));
  await signOut();
  ok("signing out leaves none of X's notes on the device", !(await local()).includes(xWords));
  await signIn(Y);
  ok("Y is signed in", !(await p.$("#signin")));
  ok("Y's account never gets X's notes", !(await drafts()).includes(xWords), await drafts());

  // Y writes notes; X signs in under Y's open page (another tab, say): X doesn't get Y's notes either
  const yWords = "Yuri secret notes " + run;
  await notes("Yuri Notes", yWords);
  await p.evaluate((x) => fetch("api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "signin", email: x.e, password: x.pw }) }), { e: X, pw: PW });
  await p.goto(B + "/?s=" + rnd() + "#today"); await p.waitForTimeout(2500);
  ok("now X is signed in", (await p.evaluate(() => fetch("api/account").then((r) => r.json()))).email === X);
  ok("X's account never gets Y's notes", !(await drafts()).includes(yWords), await drafts());
  ok("X's own notes are still in X's account", (await drafts()).includes(xWords), await drafts());

  // opened from the device's copy while kewai can't be reached: the page still says which account it holds
  await p.route("**/api/session", (r) => r.abort());
  let sent = null; p.on("request", (r) => { if (/\/api\/docs$/.test(r.url())) sent = r.headers()["x-tutor"] || ""; });
  await p.reload(); await p.waitForTimeout(3000);
  ok("a page opened offline still sends which account it holds", sent === xId, { sent, xId });
  await p.unroute("**/api/session");

  // the session ends without Sign out on this browser (signed out on every device, from another one): X's unsent notes
  // don't stay behind here
  await p.goto(B + "/?s=" + rnd() + "#today"); await p.waitForTimeout(1500);
  const xMore = "Xena more notes " + run;
  await notes("Xena Notes", "\n" + xMore);
  ok("X's newer notes are kept on this device", (await local()).includes(xMore));
  const elsewhere = await br.newContext();
  await elsewhere.request.post(B + "/api/account", { data: { action: "signin", email: X, password: PW }, headers: Object.assign({ "x-real-ip": ip() }, H) });
  ok("X signs out on every device, from another one", (await elsewhere.request.post(B + "/api/session", { data: { everywhere: true }, headers: H })).status() === 200);
  await p.type("#box", " and then").catch(() => {}); await p.waitForTimeout(3000); await p.waitForLoadState("load");
  await signin().catch(() => {});
  ok("this page finds it is signed out", !!(await p.$("#signin form")));
  ok("and none of X's notes are left on the device", !(await local()).includes(xMore) && !(await local()).includes(xWords));
  await elsewhere.close();

  // the demo space, opened offline from the device's copy, stays the demo space: its notes are never kept as the first
  // tutor's (which would put them into the real account later)
  const dctx = await br.newContext({ viewport: { width: 1100, height: 900 } });
  ok("the demo space signs in", (await dctx.request.post(B + "/api/session", { data: { password: process.env.DEMO_PASSWORD }, headers: H })).status() === 200);
  const dp = await dctx.newPage(); dp.on("pageerror", (e) => errs.push(e.message));
  await dp.goto(B + "/#today"); await dp.waitForSelector(".nav", { timeout: 10000 }); await dp.waitForTimeout(1500);
  ok("online, its notes are kept as the demo's", (await dp.evaluate(() => window.kewaiWho())) === "demo:tutor", await dp.evaluate(() => window.kewaiWho()));
  await dp.route("**/api/session", (r) => r.abort());
  let space = null; dp.on("request", (r) => { if (/\/api\/docs$/.test(r.url())) space = r.headers()["x-space"] || ""; });
  await dp.reload(); await dp.waitForTimeout(3000);
  ok("offline too", (await dp.evaluate(() => window.kewaiWho ? window.kewaiWho() : "")) === "demo:tutor", await dp.evaluate(() => window.kewaiWho ? window.kewaiWho() : ""));
  ok("and its requests still say they are for the demo space", space === "demo", space);
  await dctx.close();

  ok("no page errors", errs.length === 0, errs);
  await ctx.request.delete(B + "/api/docs?id=nx-" + run, { headers: H }); await other.request.delete(B + "/api/docs?id=ny-" + run, { headers: H });
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
