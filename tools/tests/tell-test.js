// A student hears when a sheet is put on their side: an email to the address saved for them, and in the iPhone app an
// offer, once, to be told on the phone. The email says only that something is waiting. It must go once and only when it
// should: not for a plan or an edit, not twice for sheets sent together, not when the tutor switched it off, not in the demo.
// Starts its own copy of the app on port 4191 (eight below KEWAI_TEST_PORT, if set), against the scratch database, with
// stand-ins for the email service and for Apple's notifications.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 8), B = "http://localhost:" + SIDE, H = { Origin: B };
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(process.env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 500) : "")); } };
const env = Object.assign({}, process.env, { PORT: SIDE, MAIL_FAKE: "1", PUSH_FAKE: "1", PUBLIC_URL: B }); delete env.VERCEL; delete env.MAIL_FAKE_DELAY_MS;
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env, stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  psql("delete from docs where owner = 'talklog' and id like 'tl-%'");
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  const watch = (c) => c.on("page", (p) => { p.on("pageerror", (e) => errs.push(String(e.message))); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 200)); }); });
  watch(ctx);
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs;
  const put = async (id, data, c) => { const r = await (c || ctx).request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const box = async () => { await wait(350); return (await (await ctx.request.get(B + "/api/talk?outbox=1")).json()); };      // the email goes just after the save answers
  const mails = async (to) => (await box()).sent.filter((m) => m.to === to);
  const student = (id, name, email, more) => put(id, Object.assign({ id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {}, bill: email ? { email } : {} }, more || {}));
  const page = async (id) => (await (await ctx.request.post(B + "/api/invite?student=" + id, { data: {}, headers: H })).json());
  const sheet = (id, sid, shared, more) => put(id, Object.assign({ id, kind: "lesson", studentId: sid, date: "2026-12-01", rawNotes: "secret notes", shared, review: { title: "Ordering coffee quietly", note: "", vocab: [{ hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee", note: "" }], sentences: [], builds: [], grammar: [], practice: [], homework: "" }, check: [] }, more || {}));
  const again = (sid) => psql(`update docs set data = '{"at":0}' where owner = 'talklog' and id = '${sid}|sheetmail'`);      // as if ten minutes had passed
  const before = (await all()).map((d) => d.id);

  // ---------- the email ----------
  await student("tl-ana", "Ana Tell", "ana-tell@example.com"); const ana = await page("tl-ana");
  await sheet("tl-ana-1", "tl-ana", false);
  ok("a sheet that is not on their side emails nobody", (await mails("ana-tell@example.com")).length === 0);
  await sheet("tl-ana-1", "tl-ana", true);
  let m = await mails("ana-tell@example.com"), one = m[0] || {};
  ok("putting it on their side sends one email to the address saved for them", m.length === 1, m.map((x) => x.subject));
  ok("it says who it is for and where to open it", /^New from .+ for Ana$/.test(one.subject || "") && (one.text || "").includes("put a new review sheet on Ana's kewai page") && (one.text || "").includes("Open it: " + B + "/" + ana.slug + "\n"), one);
  ok("it never carries their private link", !!ana.token && !(one.text || "").includes(ana.token) && !(one.html || "").includes(ana.token) && !/#/.test(one.text || ""));
  ok("nor anything the sheet says", !/coffee|咖啡|Ordering|secret/.test((one.text || "") + (one.html || "") + (one.subject || "")));
  ok("the button opens their address", (one.html || "").includes('href="' + B + "/" + ana.slug + '"') && /Open Ana(&#39;|')s page/.test(one.html || ""), (one.html || "").slice(0, 300));
  ok("it says how to stop them", /To stop these emails, ask |or to ask for these to stop\./.test(one.text || ""));
  ok("the phone is told as before", (await box()).pushed.some((p) => p.who === "s:tl-ana" && p.body === "Your review sheet is ready."));
  await sheet("tl-ana-1", "tl-ana", true, { rawNotes: "edited" });
  ok("editing a sheet already there sends nothing", (await mails("ana-tell@example.com")).length === 1);
  await sheet("tl-ana-2", "tl-ana", true); await sheet("tl-ana-3", "tl-ana", true);
  ok("more sheets sent in the same ten minutes are covered by the one email", (await mails("ana-tell@example.com")).length === 1);
  again("tl-ana"); await sheet("tl-ana-4", "tl-ana", true, { extra: true, practice: true });
  m = await mails("ana-tell@example.com");
  ok("after ten minutes a new one is told, and a practice sheet is called something new", m.length === 2 && (m[1].text || "").includes("put something new on Ana's kewai page"), m.map((x) => x.text));
  again("tl-ana"); await put("tl-ana-plan", { id: "tl-ana-plan", kind: "lesson", prep: true, shared: true, studentId: "tl-ana", date: "2026-12-02", review: { title: "Plan" }, plan: { goal: "g", steps: [] } });
  ok("a class plan is never announced", (await mails("ana-tell@example.com")).length === 2);
  // the tutor sharing from the student's side
  await sheet("tl-ana-5", "tl-ana", false);
  const sh = await ctx.request.put(B + "/api/student?doc=share&as=tl-ana", { data: { data: { id: "tl-ana-5", shared: true } }, headers: H });
  ok("sharing from the student's side tells them too", sh.status() === 200 && (await mails("ana-tell@example.com")).length === 3, sh.status());

  // ---------- who is not emailed ----------
  await student("tl-off", "Bo Off", "bo-off@example.com", { sheetMail: false }); await page("tl-off"); await sheet("tl-off-1", "tl-off", true);
  ok("switched off for a student: nothing is sent", (await mails("bo-off@example.com")).length === 0);
  ok("their phone is still told", (await box()).pushed.some((p) => p.who === "s:tl-off"));
  await student("tl-nopage", "Cy Nopage", "cy-nopage@example.com"); await sheet("tl-nopage-1", "tl-nopage", true);
  ok("a student with no page to open is not emailed", (await mails("cy-nopage@example.com")).length === 0);
  await student("tl-nomail", "Di Nomail", ""); await page("tl-nomail"); const n0 = (await box()).sent.length; await sheet("tl-nomail-1", "tl-nomail", true);
  ok("no email saved: nothing is sent", (await box()).sent.length === n0);
  await student("tl-bad", "Ed Bad", "not an email"); await page("tl-bad"); await sheet("tl-bad-1", "tl-bad", true);
  ok("something that is not an email address is not written to", (await box()).sent.length === n0);
  // a stuck button can't flood anyone: six in a day at most
  await student("tl-many", "Fay Many", "fay-many@example.com"); await page("tl-many");
  for (let i = 0; i < 8; i++) { await sheet("tl-many-" + i, "tl-many", true); await wait(250); again("tl-many"); }
  ok("no more than six in a day for one student", (await mails("fay-many@example.com")).length === 6, (await mails("fay-many@example.com")).length);
  // the demo space sends no email
  { const demo = await br.newContext(); const r = await demo.request.post(B + "/api/session", { data: { password: process.env.DEMO_PASSWORD }, headers: H });
    if (r.status() === 200) { await student("tl-demo", "Gus Demo", "gus-demo@example.com"); await demo.request.put(B + "/api/docs?id=tl-demo", { data: { data: { id: "tl-demo", kind: "student", name: "Gus Demo", level: "hsk1", script: "simplified", pinyin: "all", memory: [], bill: { email: "gus-demo@example.com" } } }, headers: H });
      await demo.request.post(B + "/api/invite?student=tl-demo", { data: {}, headers: H });
      await put("tl-demo-1", { id: "tl-demo-1", kind: "lesson", studentId: "tl-demo", date: "2026-12-01", shared: true, review: { title: "T", vocab: [] } }, demo);
      ok("the demo sends no email", (await mails("gus-demo@example.com")).length === 0);
      await demo.request.delete(B + "/api/docs?id=tl-demo-1", { data: {}, headers: H }); await demo.request.delete(B + "/api/docs?id=tl-demo", { data: {}, headers: H }); }
    else ok("the demo signs in", false, r.status());
    await demo.close(); }

  // ---------- the tutor's switch, on the student's page ----------
  { const p = await ctx.newPage(); await p.goto(B + "/#students"); await p.waitForSelector(`[data-act="student"][data-id="tl-ana"]`); await p.click(`[data-act="student"][data-id="tl-ana"]`);
    await p.waitForSelector("#sheet-mail"); const row = () => p.evaluate(() => document.querySelector("#sheet-mail").textContent.replace(/\s+/g, " "));
    ok("the student's page says where the email goes", /On\. ana-tell@example\.com gets a short email/.test(await row()) && /Stop these emails/.test(await row()), await row());
    await p.click('#sheet-mail [data-act="sheet-mail"]'); await p.waitForTimeout(1300);
    ok("Stop these emails turns it off, and it is saved", /Off\. Nothing is emailed to ana-tell@example\.com/.test(await row()) && ((await all()).find((d) => d.id === "tl-ana") || { data: {} }).data.sheetMail === false, await row());
    again("tl-ana"); await sheet("tl-ana-6", "tl-ana", true);
    ok("and then a sent sheet emails nobody", (await mails("ana-tell@example.com")).length === 3);
    await p.click('#sheet-mail [data-act="sheet-mail"]'); await p.waitForTimeout(1300);
    ok("it can be turned back on", /On\. ana-tell@example\.com/.test(await row()) && ((await all()).find((d) => d.id === "tl-ana") || { data: {} }).data.sheetMail !== false);
    await p.goto(B + "/#students"); await p.waitForSelector(`[data-act="student"][data-id="tl-nomail"]`); await p.click(`[data-act="student"][data-id="tl-nomail"]`); await p.waitForSelector("#sheet-mail");
    ok("with no email saved, it offers a place to add one", /isn't told by email yet/.test(await row()) && !!(await p.$('#sheet-mail input[data-bill="email"]')), await row());
    await p.fill('#sheet-mail input[data-bill="email"]', "di-new@example.com"); await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(1500);
    ok("an email typed there is saved for them", (((await all()).find((d) => d.id === "tl-nomail") || { data: {} }).data.bill || {}).email === "di-new@example.com" && /On\. di-new@example\.com/.test(await row()), await row());
    await p.close(); }

  // ---------- the iPhone app: an offer to be told, once ----------
  // A stand-in for the phone: it grants notifications when asked, and counts the asking.
  const phone = () => { window.__asked = 0; window.__joined = 0; const yes = { display: "granted", receive: "granted" };
    window.Capacitor = { isNativePlatform: () => true, nativePromise: () => Promise.resolve(), Plugins: {
      App: { addListener: () => Promise.resolve() },
      LocalNotifications: { checkPermissions: () => Promise.resolve(window.__asked ? yes : { display: "prompt" }), requestPermissions: () => { window.__asked++; return Promise.resolve(yes); }, cancel: () => Promise.resolve(), schedule: () => Promise.resolve() },
      PushNotifications: { checkPermissions: () => Promise.resolve(yes), addListener: () => Promise.resolve(), register: () => { window.__joined++; return Promise.resolve(); } } } }; };
  const open = async (opts, native) => { const c = await br.newContext(Object.assign({ viewport: { width: 390, height: 780 } }, opts || {})); watch(c); if (native) await c.addInitScript(phone);
    const p = await c.newPage(); await p.goto(B + "/" + ana.slug + "#" + ana.token); await p.waitForSelector("#tabs:not([hidden])"); await p.waitForTimeout(700); return { c, p }; };
  { const { c, p } = await open(null, true);
    ok("in the app, Home offers to tell them when something new arrives", /Hear when something new arrives\?/.test(await p.evaluate(() => (document.querySelector("#news-ask") || {}).textContent || "")));
    ok("the phone has not been asked anything yet", (await p.evaluate(() => window.__asked)) === 0);
    await p.click('#news-ask [data-act="news-no"]'); await p.waitForTimeout(300);
    ok("Not now puts it away without asking the phone", !(await p.$("#news-ask")) && (await p.evaluate(() => window.__asked)) === 0);
    await p.reload(); await p.waitForSelector("#tabs:not([hidden])"); await p.waitForTimeout(700);
    ok("and it does not come back", !(await p.$("#news-ask")));
    await c.close(); }
  { const { c, p } = await open(null, true);
    await p.click('#news-ask [data-act="news-yes"]'); await p.waitForTimeout(600);
    ok("Tell me asks the phone once and joins it up", (await p.evaluate(() => [window.__asked, window.__joined])).join() === "1,1" && !(await p.$("#news-ask")), await p.evaluate(() => [window.__asked, window.__joined]));
    ok("the switch for it is now on", await p.evaluate(() => window.kewaiNative.prefs().news === true));
    await c.close(); }
  { const { c, p } = await open(null, false);
    ok("in a browser, where the phone can't be told, nothing is offered", !(await p.$("#news-ask")));
    await c.close(); }
  { const c = await br.newContext({ viewport: { width: 390, height: 780 } }); watch(c); await c.addInitScript(phone); await c.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
    const p = await c.newPage(); await p.goto(B + "/s?as=tl-ana"); await p.waitForTimeout(1500);
    ok("the tutor looking at their side is not offered it", !(await p.$("#news-ask")) && /Ana/.test(await p.evaluate(() => document.body.textContent)));
    await c.close(); }

  for (const d of await all()) if (before.indexOf(d.id) < 0) await ctx.request.delete(B + "/api/docs?id=" + d.id, { data: {}, headers: H });
  psql("delete from docs where owner = 'talklog' and id like 'tl-%'");
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
