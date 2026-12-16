// Messages in kewai: the tutor writes to a student from their page, it is emailed with a Write back button, the other
// person answers on the Write back page, and the answer shows on Home and on the student's page. Also the guards: wrong
// keys, other people's threads, sizes, and that a payment email and a PayPal request carry the Write back link.
// Starts its own copy of the app on port 4197 (two below KEWAI_TEST_PORT, if set) with MAIL_FAKE=1 and PAYPAL_FAKE=1, against the scratch database.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 2), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE, PAYPAL_FAKE: "1", MAIL_FAKE: "1" }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const outbox = async () => (await (await ctx.request.get(B + "/api/talk?outbox=1")).json()).sent || [];
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  execSync(`psql "${process.env.DATABASE_URL}" -qc "delete from docs where owner in ('talk', 'talklog') or owner like 'pp:%'; delete from login_fails where kind = 'talk'"`);

  // Bill pays by PayPal; Rui has no email yet.
  const mc = (await doc("mc")) || { id: "mc", kind: "student", name: "Bill" };
  await put("mc", Object.assign(mc, { kind: "student", name: "Bill Chen", slots: [], skips: [], billed: {}, extras: [{ id: "ta", date: day(2), time: "15:00", mins: 50 }], bill: { rate: "60", per: "class", how: "paypal", email: "bill@example.com", since: day(40) } }));
  const md = (await doc("md")) || { id: "md", kind: "student", name: "Rui" };
  await put("md", Object.assign(md, { kind: "student", bill: Object.assign({}, md.bill, { email: "" }) }));
  await put("settings", Object.assign((await doc("settings")) || { kind: "settings" }, { replyTo: "tutor@example.com", tutorName: "Chunyu", cur: "$" }));

  // ---- the tutor writes from Bill's page
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const toast = async () => { await p.waitForTimeout(300); return text("#toast"); };
  await p.goto(B + "/"); await p.waitForTimeout(800);
  await p.evaluate(() => { location.hash = "students"; }); await p.waitForTimeout(400);
  await p.click('[data-act="student"][data-id="mc"]').catch(async () => { await p.goto(B + "/?student=mc"); });
  // On a student's page Messages starts folded to one line; it opens with a tap.
  const unfold = async () => { const f = await p.$('#talk .fold'); if (f) { await f.click(); await p.waitForSelector("#tk-text", { timeout: 4000 }).catch(() => {}); await p.waitForTimeout(400); } };
  await p.waitForSelector("#talk"); await p.waitForTimeout(600); await unfold();
  ok("Bill's page has a Messages box that says where it goes", /Messages/.test(await text("#talk")) && /Goes to bill@example\.com by email/.test(await text("#talk")), await text("#talk"));
  await p.fill("#tk-text", "Hi Bill, could we move Thursday to 4:10?\n\nThanks!");
  await p.click('[data-act="talk-send"]'); await p.waitForTimeout(700);
  ok("sending says it went to Bill's email", /Sent to bill@example\.com/.test(await toast()), await text("#toast"));
  ok("the message shows in the thread and the box is empty", /move Thursday to 4:10/.test(await text("#talk .talk")) && (await p.inputValue("#tk-text")) === "", await text("#talk"));
  let mail = (await outbox()).filter((m) => m.to === "bill@example.com").pop() || {};
  ok("the email is from the tutor, to Bill, with the words", mail.subject === "Message from Chunyu" && /Chunyu via kewai/.test(mail.from) && /move Thursday to 4:10/.test(mail.text), mail);
  ok("replying to the email still reaches the tutor", mail.replyTo === "tutor@example.com", mail.replyTo);
  const link = (/(https?:\/\/\S+\/m#[A-Za-z0-9_-]+)/.exec(mail.text || "") || [])[1] || "";
  ok("the email has a Write back link, as text and as a button", !!link && (mail.html || "").indexOf("Write back to Chunyu") >= 0 && (mail.html || "").indexOf(link.replace(/&/g, "&amp;")) >= 0, link);
  const key = link.split("#")[1] || "";

  // ---- Bill opens the link (a separate browser, not signed in)
  const bc = await br.newContext({ viewport: { width: 390, height: 800 } }), bp = await bc.newPage(); bp.on("pageerror", (e) => errs.push("bill: " + e.message));
  await bp.goto(B + "/m#" + key); await bp.waitForSelector("#talk:not([hidden])", { timeout: 6000 }).catch(() => {});
  const btext = async (sel) => bp.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  ok("Bill sees the conversation with the tutor's name", /Messages with Chunyu/.test(await btext("#talk")) && /move Thursday to 4:10/.test(await btext("#list")), await btext("main"));
  await bp.fill("#text", "Sure, 4:10 works. Also, did my PayPal go through?");
  await bp.click("#go"); await bp.waitForTimeout(800);
  ok("Bill is told it was sent", /Sent\. Chunyu will see it/.test(await btext("#note")), await btext("#note"));
  ok("Bill's message shows on his side as his", /You,/.test(await btext("#list")) && /4:10 works/.test(await btext("#list")));
  mail = (await outbox()).filter((m) => m.to === "tutor@example.com").pop() || {};
  ok("the tutor gets an email saying Bill wrote back, with what he wrote", /Bill Chen wrote back/.test(mail.subject || "") && /4:10 works/.test(mail.text || "") && /#talk-mc/.test(mail.text || ""), mail);
  await bp.fill("#text", "One more thing"); await bp.click("#go"); await bp.waitForTimeout(600);
  ok("a second message right after doesn't send the tutor a second email", (await outbox()).filter((m) => m.to === "tutor@example.com").length === 1);

  // ---- the tutor sees it on Home
  const th = await (await ctx.request.get(B + "/api/talk?all=1")).json();
  ok("the server counts two unread", th.threads && th.threads.mc && th.threads.mc.unread === 2, th);
  await p.waitForTimeout(5200); await p.goto(B + "/#today"); await p.waitForTimeout(1500);
  ok("the Messages item in the menu shows something new", !!(await p.$('.navi[data-id="messages"] .dot')) && !(await p.$('.navi[data-id="import"]')), await p.$$eval(".navi", (b) => b.map((x) => x.dataset.id)));
  ok("Home says Bill wrote back, with his words", /Bill Chen wrote back: One more thing/.test(await text("main")), await text("main"));
  await p.click('[data-act="talk-go"][data-id="mc"]'); await p.waitForTimeout(900);
  ok("Read opens Messages, with Bill's conversation picked in the list", /^Messages/.test(await text("main h1")) && /Bill Chen/.test(await text(".mthread.on")), await text("main").then((t) => t.slice(0, 300)));
  ok("Read opens Bill's messages with both his replies", /4:10 works/.test(await text("#talk .talk")) && /One more thing/.test(await text("#talk .talk")), await text("#talk"));
  const th2 = await (await ctx.request.get(B + "/api/talk?all=1")).json();
  ok("opening them counts them as read", th2.threads.mc.unread === 0, th2.threads.mc);
  await p.goto(B + "/#today"); await p.waitForTimeout(1200);
  ok("Home no longer lists it", !/wrote back/.test(await text("main")));

  // ---- the tutor's email link opens the thread
  await p.goto(B + "/#talk-mc"); await p.waitForTimeout(1500);
  ok("the link in the tutor's email opens Bill's messages", /^Messages/.test(await text("main h1")) && /Bill Chen/.test(await text("#talk h2")) && /One more thing/.test(await text("#talk")), await text("main").then((t) => t.slice(0, 300)));
  const fresh = await ctx.newPage(); await fresh.goto(B + "/#talk-mc"); await fresh.waitForTimeout(2000);
  ok("opened in a new window, the link still opens Bill's conversation in Messages", /^Messages/.test(await fresh.evaluate(() => (document.querySelector("main h1") || {}).innerText || "")) && /One more thing/.test(await fresh.evaluate(() => (document.querySelector("#talk") || {}).innerText || "")), await fresh.evaluate(() => document.querySelector("main").innerText.slice(0, 200))); await fresh.close();

  // ---- one New button: Write a sheet or Import
  await p.click('[data-act="new-menu"]'); await p.waitForTimeout(300);
  ok("New offers Write a sheet and Import", /Write a sheet/.test(await text(".newmenu")) && /Import/.test(await text(".newmenu")), await text(".newmenu"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  ok("Escape closes it", !(await p.$(".newmenu")));
  await p.click('[data-act="new-menu"]'); await p.click('.newmenu [data-id="import"]'); await p.waitForTimeout(500);
  ok("Import opens the import page", (await p.evaluate(() => location.hash)) === "#import" && !(await p.$(".newmenu")), await p.evaluate(() => location.hash));
  await p.click('[data-act="new-menu"]'); await p.click('.newmenu [data-id="new"]'); await p.waitForTimeout(500);
  ok("Write a sheet opens the notes page", !!(await p.$("#box")));
  await p.goto(B + "/?fresh=1#messages"); await p.waitForTimeout(1500);
  ok("Messages lists conversations newest first, and picks none until asked", /Bill Chen/.test(await text(".mlist")) && /Pick a conversation/.test(await text(".mopen")), await text("main").then((t) => t.slice(0, 300)));

  // ---- guards
  const anon = async (body, origin) => { const r = await fetch(B + "/api/talk", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, origin === false ? {} : { Origin: origin || B }), body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  let r = await anon({ key: "x".repeat(24) });
  ok("a wrong key opens nothing", r.s === 404 && !r.j.items, r);
  r = await anon({ key }, "https://evil.example");
  ok("another site can't use the key", r.s === 403, r);
  r = await anon({ key, text: "x".repeat(9000) });
  const view = await anon({ key });
  ok("a very long message is cut to size", r.s === 200 && view.j.items.find((x) => x.id === r.j.item.id).text.length === 4000, r.s);
  ok("the key view never shows the student's email or other students", JSON.stringify(view.j).indexOf("bill@example.com") < 0 && !view.j.to && Object.keys(view.j).sort().join() === "items,name,tutor", Object.keys(view.j));
  const signedOut = await fetch(B + "/api/talk?all=1"); ok("the tutor's list needs the tutor signed in", signedOut.status === 401, signedOut.status);
  const postOut = await fetch(B + "/api/talk", { method: "POST", headers: { "Content-Type": "application/json", Origin: B }, body: JSON.stringify({ student: "mc", text: "hi" }) });
  ok("writing as the tutor needs the tutor signed in", postOut.status === 401, postOut.status);
  const empty = await ctx.request.post(B + "/api/talk", { data: { student: "mc", text: "   " }, headers: H });
  ok("an empty message is refused", empty.status() === 400, empty.status());
  const nobody = await ctx.request.post(B + "/api/talk", { data: { student: "nope", text: "hi" }, headers: H });
  ok("a student who doesn't exist is refused", nobody.status() === 404, nobody.status());
  // a student with neither an email nor a page: nowhere to reach them
  await put("tk-none", { id: "tk-none", kind: "student", name: "Nobody Yet", bill: { how: "cash" } });
  const noneR = await (await ctx.request.post(B + "/api/talk", { data: { student: "tk-none", text: "hello" }, headers: H })).json();
  ok("with no email and no page, it's kept but not sent, and says why", noneR.ok && noneR.mailed === false && noneR.page === false && noneR.why === "no_email", noneR);
  await p.goto(B + "/?student=tk-none"); await p.waitForSelector("#talk"); await p.waitForTimeout(800); await unfold();
  ok("no email and no page: the box says how to reach them, and Send is off", /add their email under Getting paid, or make their page/.test(await text("#talk")) && await p.isDisabled('[data-act="talk-send"]'), await text("#talk"));
  await ctx.request.delete(B + "/api/docs?id=tk-none", { data: {}, headers: H });

  // ---- a student with a page but no email (like Bill): messages go to their page, and they answer there
  await put("tk-page", { id: "tk-page", kind: "student", name: "Page Only", level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], bill: { how: "cash" } });
  const link0 = await (await ctx.request.post(B + "/api/invite?student=tk-page", { data: {}, headers: H })).json();
  await p.goto(B + "/?student=tk-page"); await p.waitForSelector("#talk"); await p.waitForTimeout(900); await unfold();
  ok("page but no email: the box never says it goes by email", !/by email/.test(await text("#talk")), await text("#talk"));
  ok("page but no email: the box says it shows on their page, and Send is on", /Shows on Page Only's page, since there's no email/.test(await text("#talk")) && !(await p.isDisabled('[data-act="talk-send"]')), await text("#talk"));
  await p.fill("#tk-text", "Hi! Class is at 4:10 on Thursday."); await p.click('[data-act="talk-send"]'); await p.waitForTimeout(700);
  ok("sending says it's on their page", /It's on Page Only's page/.test(await toast()), await text("#toast"));
  ok("nothing was emailed for them", !(await outbox()).some((m) => /Class is at 4:10/.test(m.text || "")));
  const sc = await br.newContext({ viewport: { width: 390, height: 844 } }), sp = await sc.newPage(); sp.on("pageerror", (e) => errs.push("student: " + e.message));
  const stext = async (sel) => sp.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ""; }, sel);
  await sp.goto(B + "/" + link0.slug + "#" + link0.token); await sp.waitForSelector("#talk", { timeout: 8000 }).catch(() => {}); await sp.waitForTimeout(600);
  ok("their page shows the message, marked new", /New message from your tutor/.test(await stext("#talk")) && /Class is at 4:10/.test(await stext("#talk")), await stext("main").then((t) => t.slice(0, 300)));
  ok("it's signed with the tutor's name", /Chunyu, /.test(await stext("#talk .talk")), await stext("#talk"));
  ok("a new message goes first on their page, open", await sp.evaluate(() => { const t = document.getElementById("talk"), all = [...document.querySelectorAll("main .box")]; return !!t && all[0] === t && !t.querySelector(".fold"); }), await stext("main").then((t) => t.slice(0, 200)));
  await sp.fill("#t-text", "Great, see you then. Is cash OK?"); await sp.click('[data-act="talk-send"]'); await sp.waitForTimeout(800);
  ok("they're told it was sent, and it shows as theirs", /Sent\. Your tutor will see it/.test(await sp.evaluate(() => document.querySelector("#toast").innerText)) && /You, /.test(await stext("#talk .talk")) && /Is cash OK/.test(await stext("#talk .talk")));
  const thp = await (await ctx.request.get(B + "/api/talk?all=1")).json();
  ok("the tutor has it as unread", thp.threads["tk-page"] && thp.threads["tk-page"].unread === 1 && /Is cash OK/.test(thp.threads["tk-page"].last.text), thp.threads["tk-page"]);
  await sp.waitForTimeout(1200); await sp.reload(); await sp.waitForSelector("#talk"); await sp.waitForTimeout(500);
  ok("once read, the message isn't marked new again, and Messages is one folded line at the bottom", !/New message/.test(await stext("#talk")) && await sp.evaluate(() => { const t = document.getElementById("talk"), sib = t ? [...t.parentNode.children] : []; return !!t && !!t.querySelector(".fold") && sib[sib.length - 1] === t && sib[0] !== t; }) && /Is cash OK/.test(await stext("#talk")), await stext("main").then((t) => t.slice(0, 400)));
  await sp.click("#talk .fold"); await sp.waitForTimeout(400);
  ok("tapping it opens the conversation to write in", !!(await sp.$("#t-text")) && /Is cash OK/.test(await stext("#talk .talk")), await stext("#talk"));
  const asTutor = await ctx.request.put(B + "/api/student?doc=talk&as=tk-page", { data: { text: "pretending" }, headers: H });
  ok("the tutor viewing their page can't send as them", asTutor.status() === 403, asTutor.status());
  const anonPut = await fetch(B + "/api/student?doc=talk", { method: "PUT", headers: { "Content-Type": "application/json", Origin: B }, body: JSON.stringify({ text: "hi" }) });
  ok("nobody signed out can send from a page", anonPut.status === 401, anonPut.status);
  await sc.close(); await ctx.request.delete(B + "/api/docs?id=tk-page", { data: {}, headers: H });
  // wrong keys are counted per address
  let blocked = false; for (let i = 0; i < 25 && !blocked; i++) { const x = await anon({ key: "y".repeat(22) + i }); if (x.s === 429) blocked = true; }
  ok("many wrong keys from one place are slowed down", blocked);
  execSync(`psql "${process.env.DATABASE_URL}" -qc "delete from login_fails where kind = 'talk'"`);

  // ---- payment requests carry the Write back link
  await put("mc", Object.assign(await doc("mc"), { bill: { rate: "60", per: "class", how: "other", email: "bill@example.com", since: day(40) } }));
  const pay = await (await ctx.request.post(B + "/api/bill", { data: { student: "mc", date: day(2), time: "15:00", xid: "ta", day: day(0) }, headers: H })).json();
  ok("a payment email has the same Write back link", pay.ok && pay.sent && pay.sent.text.indexOf(link) >= 0 && /Questions about this\? Write back to Chunyu/.test(pay.sent.text) && pay.sent.html.indexOf(">Write back</a>") >= 0, pay);
  ok("the payment email no longer says to reply to the email", pay.sent && !/Reply to this email/.test(pay.sent.text));

  // ---- deleting a student deletes their messages and retires the link
  await put("tk-gone", { id: "tk-gone", kind: "student", name: "Gone Soon", bill: { email: "gone@example.com", how: "other" } });
  await ctx.request.post(B + "/api/talk", { data: { student: "tk-gone", text: "bye" }, headers: H });
  const gl = (/(\/m#[A-Za-z0-9_-]+)/.exec(((await outbox()).filter((m) => m.to === "gone@example.com").pop() || {}).text || "") || [])[1] || "";
  ok("the second student's link works before", gl && (await anon({ key: gl.split("#")[1] })).s === 200, gl);
  await ctx.request.delete(B + "/api/docs?id=tk-gone", { data: {}, headers: H });
  ok("after deleting the student, the link opens nothing", (await anon({ key: gl.split("#")[1] })).s === 404);
  ok("and their messages are gone from the database", execSync(`psql "${process.env.DATABASE_URL}" -tAc "select count(*) from docs where (owner = 'talk' and id = 'tk-gone') or (owner = 'talklog' and id like 'tk-gone|%')"`).toString().trim() === "0");
  await bp.goto(B + "/m"); await bp.waitForTimeout(500);
  ok("the Write back page without a key says the link doesn't work", /This link doesn't work/.test(await btext("main")));
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
