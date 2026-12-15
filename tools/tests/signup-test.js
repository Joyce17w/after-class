// A new tutor in the browser: makes an account on the sign-in screen, lands in an empty kewai, finds their account in
// Settings, changes the password, signs out and back in, forgets the password and resets it from the emailed link,
// and deletes the account. The first tutor's own sign-in (no email, the server password) still works.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/dev/fusial/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };

(async () => {
  const run = Math.random().toString(36).slice(2, 9), email = "new-" + run + "@example.com", PW = "plum tree river " + run;
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 1100, height: 860 } }), p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const signin = () => p.waitForSelector("#signin form", { timeout: 10000 });

  await p.goto(B + "/"); await signin();
  ok("the sign-in screen asks for an email and a password", !!(await p.$('#signin input[name=email]:visible')) && !!(await p.$('#signin input[name=password]:visible')));
  await p.click('#signin [data-go="up"]');
  ok("Create an account asks for a name too, and says it's free", !!(await p.$('#signin input[name=name]:visible')) && /Free/.test(await text("#signin")));
  await p.fill("#signin input[name=name]", "Mei"); await p.fill("#signin input[name=email]", email); await p.fill("#signin input[name=password]", "short");
  await p.click("#signin button[type=submit]"); await p.waitForTimeout(600);
  ok("a short password is explained", /at least 10 characters/i.test(await text("#signin .err")), await text("#signin .err"));
  await p.fill("#signin input[name=password]", PW); await p.click("#signin button[type=submit]");
  await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});
  ok("making the account opens kewai", !(await p.$("#signin")) && !!(await p.$(".nav")), await text("body").then((t) => t.slice(0, 200)));

  // confirming the email: until then a note says what waits on it, and sends the link again
  const look = await (await br.newContext()).newPage();
  await look.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } });
  const mailsTo = async (who, re) => ((await (await look.request.get(B + "/api/talk?outbox=1")).json()).sent || []).filter((m) => m.to === who && re.test(m.text || ""));
  ok("a new account is emailed a link to confirm the address", (await mailsTo(email, /#verify=/)).length === 1);
  await p.waitForSelector("#verify-bar", { timeout: 5000 }).catch(() => {});
  ok("a note says the email isn't confirmed, and what waits on it", /Confirm your email/.test(await text("#verify-bar")) && /won't email your students/.test(await text("#verify-bar")), await text("#verify-bar"));
  await p.click('#verify-bar [data-verify="send"]'); await p.waitForTimeout(1200);
  ok("Send the link again sends it again, and says so", (await mailsTo(email, /#verify=/)).length === 2 && /Sent again to/.test(await text("#verify-bar")), await text("#verify-bar"));
  const vlink = ((await mailsTo(email, /#verify=/)).pop().text.match(/https?:\/\/\S+#verify=[A-Za-z0-9_.-]+/) || [])[0];
  await p.goto(B + "/" + vlink.slice(vlink.indexOf("#"))); await p.reload(); await p.waitForSelector("#kw-notice", { timeout: 8000 }).catch(() => {});
  ok("the link confirms it, and says so", /your email is confirmed/.test(await text("#kw-notice")), await text("body").then((x) => x.slice(0, 200)));
  await p.waitForTimeout(800);
  ok("and the note is gone", !(await p.$("#verify-bar")) && !/verify=/.test(p.url()), p.url());
  await p.waitForTimeout(1200);
  const students = await p.evaluate(() => fetch("/api/docs").then((r) => r.json()).then((j) => j.docs.filter((d) => d.data.kind === "student" && !d.data.example).length));
  ok("a new account starts with no real students", students === 0, students);

  await p.goto(B + "/?s=1#style"); await p.waitForSelector('[data-act="set-open"][data-id="device"]'); await p.click('[data-act="set-open"][data-id="device"]'); await p.waitForSelector("#local-card"); await p.waitForTimeout(800);
  ok("Settings shows which account is signed in", (await text("#local-card")).includes(email), await text("#local-card"));
  await p.click('[data-local="pw-open"]'); await p.fill("#ac-old", PW); await p.fill("#ac-new", PW + "!"); await p.click('[data-local="pw-save"]'); await p.waitForTimeout(1500);
  ok("the password is changed from Settings", /New password saved/.test(await text("#local-card")), await text("#local-card"));
  await p.click('[data-local="signout"]'); await signin();
  ok("Sign out goes back to the sign-in screen", !!(await p.$("#signin")));
  await p.fill("#signin input[name=email]", email); await p.fill("#signin input[name=password]", PW); await p.click("#signin button[type=submit]"); await p.waitForTimeout(1200);
  ok("the old password is refused, and says so", /don't match/.test(await text("#signin .err")), await text("#signin .err"));
  await p.fill("#signin input[name=password]", PW + "!"); await p.click("#signin button[type=submit]");
  await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});
  ok("the new password signs in", !(await p.$("#signin")));

  // forgot: the link comes by (stand-in) email
  await p.goto(B + "/?s=2#style"); await p.waitForSelector('[data-act="set-open"][data-id="device"]'); await p.click('[data-act="set-open"][data-id="device"]'); await p.waitForSelector("#local-card"); await p.click('[data-local="signout"]'); await signin();
  await p.click('#signin [data-go="forgot"]'); await p.fill("#signin input[name=email]", email); await p.click("#signin button[type=submit]"); await p.waitForTimeout(1500);
  ok("Forgot your password says a link is on its way", /a link is on its way/.test(await text("#signin .okmsg")), await text("#signin"));
  const peek = await br.newContext(), q = await peek.newPage();
  await q.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } });
  const out = await (await q.request.get(B + "/api/talk?outbox=1")).json();
  const mail = (out.sent || []).filter((m) => m.to === email).pop(), link = mail && (/https?:\/\/\S+#reset=[A-Za-z0-9_.-]+/.exec(mail.text) || [])[0];
  ok("the email has a link to choose a new password", !!link, mail && mail.text);
  if (link) {
    await p.goto(B + "/" + link.slice(link.indexOf("#"))); await p.reload(); await signin();
    ok("the link opens Choose a new password", /Choose a new password/.test(await text("#signin")));
    await p.fill("#signin input[name=password]", PW + "?"); await p.click("#signin button[type=submit]");
    await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});
    ok("saving it signs in", !(await p.$("#signin")) && !/reset=/.test(p.url()), p.url());
    const again = await peek.request.post(B + "/api/account", { data: { action: "reset", token: link.split("#reset=")[1], next: "another long password" }, headers: { Origin: B } });
    ok("the same link can't be used twice", again.status() === 400);
  }
  // nobody with that email: the same answer, and no email
  const n0 = ((await (await q.request.get(B + "/api/talk?outbox=1")).json()).sent || []).length;
  const none = await peek.request.post(B + "/api/account", { data: { action: "forgot", email: "nobody-" + run + "@example.com" }, headers: { Origin: B } });
  ok("an unknown email gets the same answer and no email is sent", none.status() === 200 && ((await (await q.request.get(B + "/api/talk?outbox=1")).json()).sent || []).length === n0);

  // a reset link opened while signed in: offered a way to sign out and use it
  const n5 = (await mailsTo(email, /#reset=/)).length;
  await peek.request.post(B + "/api/account", { data: { action: "forgot", email }, headers: { Origin: B } });
  const link2 = (((await mailsTo(email, /#reset=/))[n5] || {}).text || "").match(/https?:\/\/\S+#reset=[A-Za-z0-9_.-]+/);
  ok("another reset link came", !!link2);
  await p.goto(B + "/" + link2[0].slice(link2[0].indexOf("#"))); await p.reload(); await p.waitForSelector("#reset-ask", { timeout: 8000 }).catch(() => {});
  ok("opened while signed in, it says so and offers to sign out", /signed in to kewai on this device/.test(await text("#reset-ask")), await text("body").then((x) => x.slice(0, 200)));
  await p.click('#reset-ask [data-r="out"]'); await signin();
  ok("signing out opens Choose a new password", /Choose a new password/.test(await text("#signin")));
  await p.fill("#signin input[name=password]", PW + "#"); await p.click("#signin button[type=submit]");
  await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});
  ok("and the new password is saved and signs in", !(await p.$("#signin")) && (await peek.request.post(B + "/api/account", { data: { action: "signin", email, password: PW + "#" }, headers: { Origin: B } })).status() === 200);

  // another account signing in on this browser: a tab still open for the first one can't save into it
  await p.goto(B + "/?s=4#style"); await p.waitForSelector('[data-act="set-open"][data-id="device"]');
  const other = "other-" + run + "@example.com";
  await peek.request.post(B + "/api/account", { data: { action: "signup", email: other, password: PW }, headers: { Origin: B, "x-real-ip": "10.99.1." + (run.charCodeAt(0) % 200) } });
  const p3 = await ctx.newPage(); p3.on("pageerror", (e) => errs.push(e.message));
  await p3.goto(B + "/?s=5"); await p3.waitForSelector(".nav", { timeout: 10000 });
  ok("a second tab of the same browser opens the same account", (await p3.evaluate(() => fetch("api/account").then((r) => r.json()))).email === email);
  await p3.evaluate((x) => fetch("api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "signin", email: x.other, password: x.pw }) }), { other, pw: PW });
  await p.evaluate(() => { window.__old = 1; window.claude.use("db").then((d) => d.collection("x").doc("from-old-tab").set({ id: "from-old-tab", kind: "note", text: "meant for the first account" })).catch(() => {}); });
  await p.waitForTimeout(2500);
  const docsNow = await p3.evaluate(() => fetch("api/docs").then((r) => r.json()));
  ok("a save from a tab still open for the first account doesn't land in the other account", !(docsNow.docs || []).some((d) => d.id === "from-old-tab"), (docsNow.docs || []).map((d) => d.id));
  await p.waitForLoadState("load"); await p.waitForSelector(".nav", { timeout: 10000 });
  ok("that tab starts again instead", (await p.evaluate(() => window.__old)) === undefined);
  ok("now as the account signed in", (await p.evaluate(() => fetch("api/account").then((r) => r.json()))).email === other);
  // Sign out pressed in one tab: the other starts again at once, at the sign-in screen
  await p3.goto(B + "/?s=6#style"); await p3.waitForSelector('[data-act="set-open"][data-id="device"]'); await p3.click('[data-act="set-open"][data-id="device"]'); await p3.waitForSelector('[data-local="signout"]');
  await p.evaluate(() => { window.__old = 1; });
  await p3.click('[data-local="signout"]'); await p3.waitForSelector("#signin form", { timeout: 10000 });
  await p.waitForTimeout(1500); await p.waitForLoadState("load"); await p.waitForSelector("#signin form", { timeout: 10000 }).catch(() => {});
  ok("a sign-out in another tab starts this one again at once", (await p.evaluate(() => window.__old)) === undefined && !!(await p.$("#signin form")));
  await p3.close();
  await p.goto(B + "/"); await signin();
  await p.fill("#signin input[name=email]", email); await p.fill("#signin input[name=password]", PW + "#"); await p.click("#signin button[type=submit]");
  await p.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});

  // delete
  await p.goto(B + "/?s=3#style"); await p.waitForSelector('[data-act="set-open"][data-id="device"]'); await p.click('[data-act="set-open"][data-id="device"]'); await p.waitForSelector("#local-card"); await p.waitForTimeout(600);
  await p.click('[data-local="del-open"]');
  ok("Delete account says what goes, for good", /everything in it, for good/.test(await text("#local-card")));
  await p.fill("#ac-del", "wrong password"); await p.click('[data-local="del-go"]'); await p.waitForTimeout(1200);
  ok("a wrong password deletes nothing", /isn't right/.test(await text("#local-card")), await text("#local-card"));
  await p.fill("#ac-del", PW + "#"); await p.click('[data-local="del-go"]'); await signin();
  ok("deleting signs out", !!(await p.$("#signin")));
  ok("and the account is gone", (await peek.request.post(B + "/api/account", { data: { action: "signin", email, password: PW + "#" }, headers: { Origin: B } })).status() === 401);

  // the first tutor: no email, the server password
  const f = await (await br.newContext()).newPage(); f.on("pageerror", (e) => errs.push(e.message));
  await f.goto(B + "/"); await f.waitForSelector("#signin form"); await f.fill("#signin input[name=password]", process.env.TUTOR_PASSWORD); await f.click("#signin button[type=submit]");
  await f.waitForSelector("#signin", { state: "detached", timeout: 10000 }).catch(() => {});
  ok("the first tutor still signs in with just the password", !(await f.$("#signin")));

  ok("no page errors", errs.length === 0, errs);
  console.log(pass + " passed, " + fail + " failed"); await br.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
