// Class notes kept on a shared browser stay with the tutor who wrote them: signing out leaves none of them behind, and
// another account signing in on the same browser (after a sign-out, or under an open page) never gets them. Also: a
// page opened from the device's copy, while kewai can't be reached, still says which account it holds.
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
    await p.click('.need:has-text("' + name + '") [data-act="class-sheet"]'); await p.waitForSelector("#box");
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

  ok("no page errors", errs.length === 0, errs);
  await ctx.request.delete(B + "/api/docs?id=nx-" + run, { headers: H }); await other.request.delete(B + "/api/docs?id=ny-" + run, { headers: H });
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
