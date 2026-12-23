// A tutor's public page (kewai.app/t/<address>) and the trial-class requests it brings. The page is open to anyone, so
// most of this is about what it must not do: show a closed page, publish for an account that has not confirmed its
// email, keep what a program typed, let one place flood a tutor, or send kewai's email to the address a stranger typed.
// Then the page itself in a browser, and the tutor's side: the request on Home and under Students, and making a student of it.
// Starts its own copy of the app on port 4190 (nine below KEWAI_TEST_PORT, if set), against the scratch database, with
// stand-ins for the email service and for Apple's notifications.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn, execSync } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 9), B = "http://localhost:" + SIDE, H = { Origin: B };
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(process.env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 500) : "")); } };
const env = Object.assign({}, process.env, { PORT: SIDE, MAIL_FAKE: "1", PUSH_FAKE: "1", PUBLIC_URL: B }); delete env.VERCEL; delete env.MAIL_FAKE_DELAY_MS;
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env, stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OTHER = "t_trialtest000001";
const sweep = () => { psql("delete from docs where owner = 'tpage' and (data->>'owner' in ('tutor', '" + OTHER + "') or id like 'tr-%')"); psql("delete from docs where data->>'kind' = 'lead' and owner in ('tutor', '" + OTHER + "')");
  psql("delete from login_fails where kind in ('trial', 'trial-to')"); psql("delete from docs where owner = 'talklog' and id like '%|lead'"); psql("delete from docs where owner = '" + OTHER + "'"); psql("delete from tutors where id = '" + OTHER + "'"); };
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  sweep();
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  const watch = (c) => c.on("page", (p) => { p.on("pageerror", (e) => errs.push(String(e.message))); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 200)); }); });
  watch(ctx);
  const out = await br.newContext(); watch(out);                                                    // somebody who is not signed in
  ok("signed out, the tutor's side answers nobody", (await out.request.get(B + "/api/trial")).status() === 401);
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const box = async () => (await (await ctx.request.get(B + "/api/talk?outbox=1")).json());
  const mine = async (body) => { const r = body === undefined ? await ctx.request.get(B + "/api/trial") : await ctx.request.post(B + "/api/trial", { data: body, headers: H }); return Object.assign(await r.json().catch(() => ({})), { status: r.status() }); };
  // The page's own requests: from nobody in particular, each test from its own address unless it is about the limit.
  let ipN = 0;
  const pub = async (body, ip) => { const r = await out.request.post(B + "/api/trial", { data: body, headers: Object.assign({ "X-Forwarded-For": ip || "10.9.0." + (++ipN) }, H) }); return Object.assign(await r.json().catch(() => ({})), { status: r.status() }); };
  const leads = async () => (await all()).filter((d) => d.data.kind === "lead").map((d) => d.data);
  const was = ((await all()).find((d) => d.id === "settings") || {}).data || null;
  const st = (more) => put("settings", Object.assign({ kind: "settings", tutorName: "Joyce Test", brand: "", signoff: "", voice: "", lang: "English", accent: "ink", replyTo: "tutor-me@example.com" }, more));

  // ---------- an address, and what it shows ----------
  await st({});
  let r = await mine();
  ok("a tutor starts with no page", r.status === 200 && r.slug === "" && r.can === true, r);
  ok("an address nobody has shows no page", (await pub({ to: "tr-nobody" })).status === 404);
  r = await mine({});
  ok("opening a page takes an address made from the tutor's name", r.status === 200 && r.slug === "joyce-test", r);
  ok("asking again keeps the same address", (await mine({})).slug === "joyce-test" && (await mine()).slug === "joyce-test");
  ok("the address shows nothing until the page is switched on", (await pub({ to: "joyce-test" })).status === 404);
  await st({ pageOn: true, pageIntro: "I teach <b>adults</b> and children.\n\nClasses are an hour.", pageMore: "First class: 20 minutes, free." });
  r = await pub({ to: "joyce-test" });
  ok("switched on, it gives the heading and the tutor's words", r.status === 200 && r.title === "Mandarin with Joyce Test" && r.tutor === "Joyce Test" && /^I teach <b>adults<\/b> and children\.\n\nClasses/.test(r.intro) && r.more === "First class: 20 minutes, free.", r);
  ok("and nothing else about the tutor", Object.keys(r).sort().join() === "intro,more,status,title,tutor", Object.keys(r));
  await st({ pageOn: true, brand: "Chinese with Joyce", pageIntro: "Hello." });
  ok("the line above the title is the heading when there is one", (await pub({ to: "joyce-test" })).title === "Chinese with Joyce");
  ok("an address with capitals or spaces is not one", (await mine({ slug: "No Good!" })).status === 400 && (await mine({ slug: "admin" })).status === 400);
  psql(`insert into docs (owner, id, data) values ('tpage', 'tr-taken', '{"owner":"t_someoneelse0001"}')`);
  ok("an address someone else has can't be taken", (await mine({ slug: "tr-taken" })).status === 409 && (await mine()).slug === "joyce-test");
  r = await mine({ slug: "TR-Joyce" });
  ok("a tutor can choose their address", r.status === 200 && r.slug === "tr-joyce" && (await mine()).slug === "tr-joyce", r);
  ok("the old address stops working, the new one works", (await pub({ to: "joyce-test" })).status === 404 && (await pub({ to: "tr-joyce" })).status === 200);
  ok("a request from another site is turned away", (await out.request.post(B + "/api/trial", { data: { to: "tr-joyce" }, headers: { Origin: "https://elsewhere.example" } })).status() === 403);

  // ---------- a request ----------
  const good = { to: "tr-joyce", name: "Ana Asker", email: "ana-asker@example.com", who: "child", learner: "Mia", level: "home", how: "person", note: "Saturday mornings.\n\nShe is nine." };
  ok("no name: not kept", (await pub(Object.assign({}, good, { name: "  " }))).error === "name");
  ok("something that is not an email address: not kept", (await pub(Object.assign({}, good, { email: "ana at example" }))).error === "email" && (await pub(Object.assign({}, good, { email: 7 }))).error === "email");
  r = await pub(Object.assign({}, good, { site: "http://spam.example" }));
  ok("a program that fills the unseen box is told it worked, and nothing is kept", r.status === 200 && r.ok === true && (await leads()).length === 0 && (await box()).sent.every((m) => !/asked about classes/.test(m.subject)), r);
  const n0 = (await box()).sent.length, p0 = (await box()).pushed.length;
  r = await pub(good);
  let ls = await leads(), one = ls[0] || {};
  ok("a real request is kept among the tutor's own records", r.status === 200 && r.ok === true && ls.length === 1 && /^lead-[0-9a-f]{16}$/.test(one.id || ""), ls);
  ok("with what they typed and when", one.name === "Ana Asker" && one.email === "ana-asker@example.com" && one.who === "child" && one.learner === "Mia" && one.level === "home" && one.how === "person" && one.note === good.note && Math.abs(Date.now() - one.at) < 60000, one);
  let b = await box(), m = b.sent.slice(n0), mail = m[0] || {};
  ok("the tutor's phone is told who asked, not what they wrote", b.pushed.slice(p0).some((p) => p.who === "tutor" && p.title === "Ana Asker" && !/Saturday/.test(p.body || "")), b.pushed.slice(p0));
  ok("the tutor gets one email, at their own address", m.length === 1 && mail.to === "tutor-me@example.com" && mail.subject === "Ana Asker asked about classes", m.map((x) => [x.to, x.subject]));
  ok("it carries what they typed, and replying answers them", /For their child: Mia/.test(mail.text || "") && /Speaks it at home/.test(mail.text) && /In person/.test(mail.text) && /Saturday mornings\./.test(mail.text) && mail.replyTo === "ana-asker@example.com", mail);
  ok("kewai writes nothing to the person who asked", b.sent.every((x) => x.to !== "ana-asker@example.com"));
  r = await pub({ to: "tr-joyce", name: "<b>Bo</b> \"Bold\"", email: "bo-bold@example.com", who: "robot", learner: "Ignored", level: 5, how: "", note: "x".repeat(2000) });
  ls = await leads(); one = ls.find((d) => d.email === "bo-bold@example.com") || {};
  ok("anything that is not one of the choices becomes the usual one, and a name carries no markup", r.ok === true && one.who === "me" && one.learner === "" && one.level === "unsure" && one.how === "either" && !/[<>"]/.test(one.name) && /Bo/.test(one.name), one);
  ok("a long note is cut to what the form allows", one.note.length === 800);
  ok("a second request soon after is kept, with no second email", ls.length === 2 && (await box()).sent.length === n0 + 1);
  // one place can ask three times in an hour
  for (let i = 0; i < 3; i++) r = await pub(Object.assign({}, good, { name: "Cy " + i, email: "cy" + i + "@example.com" }), "10.9.9.9");
  ok("three from one place go through", r.ok === true && (await leads()).length === 5);
  r = await pub(Object.assign({}, good, { name: "Cy 4", email: "cy4@example.com" }), "10.9.9.9");
  ok("the fourth is turned away and not kept", r.status === 429 && r.error === "too_many" && (await leads()).length === 5, r);
  ok("someone elsewhere can still ask", (await pub(Object.assign({}, good, { name: "Di Else", email: "di-else@example.com" }))).ok === true);
  // no more waiting than a tutor could answer
  psql(`insert into docs (owner, id, data) select 'tutor', 'lead-fill' || g, jsonb_build_object('id', 'lead-fill' || g, 'kind', 'lead', 'name', 'Fill ' || g, 'email', 'f@example.com', 'at', 1) from generate_series(1, 60) g`);
  r = await pub(Object.assign({}, good, { name: "Ed Late", email: "ed-late@example.com" }));
  ok("with sixty waiting, the next is turned away", r.status === 429 && r.error === "full", r);
  psql("delete from docs where owner = 'tutor' and id like 'lead-fill%'");
  psql("update login_fails set at = now() where kind = 'trial-to'"); psql(`insert into login_fails (kind, ip) select 'trial-to', 'tutor' from generate_series(1, 25)`);
  r = await pub(Object.assign({}, good, { name: "Fay Day", email: "fay-day@example.com" }));
  ok("and no more than twenty-five in a day for one tutor", r.status === 429 && r.error === "full", r);
  psql("delete from login_fails where kind in ('trial', 'trial-to')");
  // closed
  await st({ pageOn: false, brand: "Chinese with Joyce", pageIntro: "Hello." });
  ok("a closed page shows nothing and takes nothing", (await pub({ to: "tr-joyce" })).status === 404 && (await pub(Object.assign({}, good, { name: "Gus Shut", email: "gus-shut@example.com" }))).status === 404 && !(await leads()).some((d) => d.name === "Gus Shut"));
  await st({ pageOn: "yes", pageIntro: "Hello." });
  ok("only a page that was really switched on is open", (await pub({ to: "tr-joyce" })).status === 404);

  // ---------- an account that has not confirmed its email publishes nothing ----------
  psql(`insert into tutors (id, email, pass, name) values ('${OTHER}', 'other-tutor@example.com', 'x', 'Other')`);
  psql(`insert into docs (owner, id, data) values ('${OTHER}', 'settings', '{"kind":"settings","tutorName":"Other Tutor","pageOn":true,"pageIntro":"Hi","replyTo":"somewhere-else@example.com"}'), ('tpage', 'tr-other', '{"owner":"${OTHER}"}')`);
  ok("an account that has not confirmed its email has no page", (await pub({ to: "tr-other" })).status === 404 && (await pub(Object.assign({}, good, { to: "tr-other" }))).status === 404);
  psql(`update tutors set verified_at = now() where id = '${OTHER}'`);
  ok("once confirmed, the page opens", (await pub({ to: "tr-other" })).title === "Mandarin with Other Tutor");
  const n1 = (await box()).sent.length; r = await pub(Object.assign({}, good, { to: "tr-other", name: "Hal Other", email: "hal@example.com" }));
  m = (await box()).sent.slice(n1);
  ok("their request goes to that tutor only", r.ok === true && psql(`select count(*) from docs where owner = '${OTHER}' and data->>'kind' = 'lead'`) === "1" && !(await leads()).some((d) => d.name === "Hal Other"));
  ok("and the email goes to the address they confirmed, never the one typed into Settings", m.length === 1 && m[0].to === "other-tutor@example.com", m.map((x) => x.to));
  // the demo publishes nothing
  { const demo = await br.newContext(); const d = await demo.request.post(B + "/api/session", { data: { password: process.env.DEMO_PASSWORD }, headers: H });
    if (d.status() === 200) { const g = await (await demo.request.post(B + "/api/trial", { data: {}, headers: H })).json();
      ok("the demo can't open a page", g.can === false && g.slug === "" && g.why === "demo", g); }
    else ok("the demo signs in", false, d.status());
    await demo.close(); }

  // ---------- the page, in a browser ----------
  psql("delete from docs where data->>'kind' = 'lead' and owner = 'tutor'"); psql("delete from docs where owner = 'talklog' and id like '%|lead'");
  await st({ pageOn: true, pageIntro: "I teach <b>adults</b> and children.\n\nClasses are an hour.", pageMore: "First class: 20 minutes, free." });
  { const p = await out.newPage(); await p.goto(B + "/t/tr-nobody"); await p.waitForSelector("#gone:not([hidden])");
    ok("an address nobody has says there is no page", /There's no page here/.test(await p.textContent("#gone")) && await p.isHidden("#page"));
    await p.goto(B + "/t/tr-joyce"); await p.waitForSelector("#page:not([hidden])");
    ok("the page shows the heading and the tutor's words", (await p.textContent("#title")) === "Mandarin with Joyce Test" && (await p.title()) === "Mandarin with Joyce Test, kewai 课外" && (await p.$$eval("#intro p", (e) => e.map((x) => x.textContent))).join("|") === "I teach <b>adults</b> and children.|Classes are an hour.");
    ok("their words are shown as text, never as markup", (await p.$$("#intro b")).length === 0);
    ok("Good to know has its own box", await p.isVisible("#more") && /^Good to knowFirst class: 20 minutes, free\.$/.test(await p.textContent("#more")), await p.textContent("#more"));
    ok("it says who gets the request", /Tell Joyce Test a little/.test(await p.textContent("#sub")) && /This goes to Joyce Test and nobody else\./.test(await p.textContent("#small")) && (await p.getAttribute("#small a", "href")) === "/privacy");
    ok("the box for programs is off the screen and out of the way", await p.evaluate(() => { const b = document.querySelector(".site").getBoundingClientRect(), i = document.querySelector("#site"); return b.right < 0 && i.tabIndex === -1 && document.querySelector(".site").getAttribute("aria-hidden") === "true"; }));
    await p.click("#go");
    ok("sending it empty asks for a name and sends nothing", /Please add your name/.test(await p.textContent("#note2")) && (await leads()).length === 0);
    await p.fill("#name", "Ivy Parent"); await p.fill("#email", "ivy@"); await p.click("#go");
    ok("half an email is caught before sending", /doesn't look complete/.test(await p.textContent("#note2")) && (await leads()).length === 0);
    ok("their name is only asked for when someone else is learning", await p.isHidden("#learner-row"));
    await p.selectOption("#who", "child"); ok("choosing My child asks for it", await p.isVisible("#learner-row"));
    await p.fill("#learner", "Leo"); await p.fill("#email", "ivy-parent@example.com"); await p.selectOption("#level", "new"); await p.selectOption("#how", "online"); await p.fill("#note", "After school on Tuesdays.");
    await p.click("#go"); await p.waitForSelector("#done:not([hidden])");
    ok("sent: the page says who has it and where the answer will come", /Joyce Test has your request and will write to ivy-parent@example\.com\./.test(await p.textContent("#done")) && await p.isHidden("#page"));
    ls = await leads(); one = ls[0] || {};
    ok("and it was kept as typed", ls.length === 1 && one.name === "Ivy Parent" && one.learner === "Leo" && one.who === "child" && one.level === "new" && one.how === "online" && one.note === "After school on Tuesdays.", one);
    ok("the button can be seen: dark, with light words", await p.evaluate(() => { const g = getComputedStyle(document.querySelector("#go")), n = (c) => (c.match(/\d+/g) || []).slice(0, 3).reduce((a, b) => a + Number(b), 0); return !/rgba\(0, 0, 0, 0\)|transparent/.test(g.backgroundColor) && n(g.backgroundColor) < 200 && n(g.color) > 600; }));
    // Each small page names its colours after the shared ones. A name set to itself is no colour at all: buttons and lines vanish.
    for (const u of ["/t/tr-joyce", "/m", "/privacy", "/support", "/paid"]) { await p.goto(B + u); await p.waitForTimeout(250);
      const c = await p.evaluate(() => { const s = getComputedStyle(document.documentElement); return ["--ink", "--line", "--paper", "--mut"].map((k) => s.getPropertyValue(k).trim()); });
      ok("the colours of " + u + " are all set", c.every(Boolean), c); }
    await p.goto(B + "/t/tr-joyce"); await p.waitForSelector("#page:not([hidden])");
    await p.setViewportSize({ width: 360, height: 700 }); await p.goto(B + "/t/tr-joyce"); await p.waitForSelector("#page:not([hidden])");
    ok("on a phone nothing runs off the side", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.close(); }
  await pub({ to: "tr-joyce", name: "Jo Self", email: "jo-self@example.com", who: "me", level: "some", how: "either", note: "For a trip in March." });

  // ---------- the tutor's side ----------
  { const p = await ctx.newPage(); await p.goto(B + "/"); await p.waitForSelector(".need");
    const home = await p.evaluate(() => Array.from(document.querySelectorAll(".need")).map((e) => e.textContent.replace(/\s+/g, " ")));
    ok("Home says who asked, newest first", /Jo Self asked about classes: For a trip in March\./.test(home[0] || "") && /Ivy Parent asked about classes/.test(home[1] || ""), home.slice(0, 3));
    await p.click('[data-act="lead-go"]'); await p.waitForSelector("#leads");
    const rows = await p.evaluate(() => Array.from(document.querySelectorAll("#leads .need")).map((e) => e.textContent.replace(/\s+/g, " ")));
    ok("Students lists each request with what they said", rows.length === 2 && /Jo Self.*Knows a little · Online or in person.*For a trip in March\..*jo-self@example\.com/.test(rows[0]) && /Ivy Parent.*For their child: Leo · New to Chinese · Online.*After school on Tuesdays\./.test(rows[1]), rows);
    ok("Email them opens the tutor's own email, addressed to them", (await p.getAttribute("#leads .need a.btn", "href")) === "mailto:jo-self@example.com?subject=Your%20trial%20class");
    const ivy = (await leads()).find((d) => d.name === "Ivy Parent").id, jo = (await leads()).find((d) => d.name === "Jo Self").id;
    await p.click(`[data-act="lead-drop"][data-id="${jo}"]`); await p.waitForTimeout(900);
    ok("Remove takes the request away", !(await leads()).some((d) => d.id === jo) && (await p.$$("#leads .need")).length === 1);
    await p.click('#toast [data-act="undo"]'); await p.waitForTimeout(1500);
    ok("and Undo brings it back", (await leads()).some((d) => d.id === jo && d.email === "jo-self@example.com") && (await p.$$("#leads .need")).length === 2);
    await p.click(`[data-act="lead-add"][data-id="${ivy}"]`); await p.waitForTimeout(1600);
    const made = (await all()).map((d) => d.data).find((d) => d.kind === "student" && d.name === "Leo") || {};
    ok("Add as a student makes the learner a student, with the asker's email", made.name === "Leo" && (made.bill || {}).email === "ivy-parent@example.com" && made.level === "hsk1" && !made.levelUnset, made);
    ok("what they said starts the notes about them", /Asked for a trial class \(Ivy Parent asked for them\)\. New to Chinese\. Wants classes online\. They wrote: “After school on Tuesdays\.”/.test(made.about || ""), made.about);
    ok("the request is gone, and the tutor is on the new student's page", !(await leads()).some((d) => d.id === ivy) && /Leo/.test(await p.textContent("h1")));
    // Nothing is emailed to a student with no page of their own. Once they have one, the page says where it would go.
    ok("with no page of their own yet, nothing offers to email them", !(await p.$("#sheet-mail")));
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForSelector('[data-act="portal-make"]');      // the page waits to redraw while a box has the cursor
    await p.click('[data-act="portal-make"]'); await p.waitForSelector("#sheet-mail");
    ok("once they have a page, it shows where a new-sheet email would go", /On\. ivy-parent@example\.com gets a short email/.test(await p.evaluate(() => document.querySelector("#sheet-mail").textContent.replace(/\s+/g, " "))));
    if (made.id) await ctx.request.delete(B + "/api/docs?id=" + made.id, { data: {}, headers: H });
    // Settings: the link, the words, closing and opening
    await p.goto(B + "/#students"); await p.waitForSelector('[data-act="page-go"]');
    ok("Students has a way to the page", /Your public page/.test(await p.textContent('[data-act="page-go"]')));
    await p.click('[data-act="page-go"]'); await p.waitForSelector("#page-url");
    ok("Settings shows the page's link", (await p.inputValue("#page-url")) === B + "/t/tr-joyce" && (await p.getAttribute('a.btn[target="_blank"]', "href")) === B + "/t/tr-joyce");
    await p.fill("#st-pageIntro", "New words about me."); await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(1500);
    ok("what the tutor types there is what the page says", (await pub({ to: "tr-joyce" })).intro === "New words about me.");
    await p.click('[data-act="page-off"]'); await p.waitForTimeout(1500);
    ok("Close the page closes it", (await pub({ to: "tr-joyce" })).status === 404 && /Open my page again/.test(await p.textContent('[data-act="page-on"]')));
    await p.click('[data-act="page-on"]'); await p.waitForSelector("#page-url"); await p.waitForTimeout(1500);
    ok("and it opens again at the same address", (await pub({ to: "tr-joyce" })).status === 200 && (await p.inputValue("#page-url")) === B + "/t/tr-joyce");
    await p.fill("#page-slug", "tr-taken"); await p.click('[data-act="page-slug"]'); await p.waitForTimeout(800);
    ok("an address someone else has is refused, in words", /Someone else has that address/.test(await p.textContent("#toast")) && (await mine()).slug === "tr-joyce");
    await p.fill("#page-slug", "tr-joyce-2"); await p.click('[data-act="page-slug"]'); await p.waitForTimeout(900);
    ok("a free one is taken, and the link follows", (await mine()).slug === "tr-joyce-2" && (await p.inputValue("#page-url")) === B + "/t/tr-joyce-2" && (await pub({ to: "tr-joyce" })).status === 404);
    await p.close(); }
  ok("no page reported an error", errs.length === 0, errs);

  sweep();
  if (was) await put("settings", was); else await ctx.request.delete(B + "/api/docs?id=settings", { data: {}, headers: H });
  await br.close(); srv.kill();
  console.log(`A page for new students: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); try { sweep(); } catch (x) {} srv.kill(); process.exit(1); });
