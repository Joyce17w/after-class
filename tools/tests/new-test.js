const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B, "Content-Type": "application/json" };
const sql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -Atqc "${q}"`).toString().trim();      // the database the test server uses, never whichever one psql reaches by default
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + " -> " + JSON.stringify(x)); } };
const cookie = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
(async () => {
  // ---- demo: a visitor after a quiet spell finds it as made; someone mid-visit is left alone
  const inn = async () => { const r = await fetch(B + "/api/session", { method: "POST", headers: H, body: JSON.stringify({ password: process.env.DEMO_PASSWORD }) }); return cookie(r); };
  const ids = async (c) => (await (await fetch(B + "/api/docs", { headers: { Cookie: c, "X-Space": "demo" } })).json()).docs.map((d) => d.id).sort().join(",");
  sql("delete from demo_docs"); let c = await inn(); const made = await ids(c);
  ok("demo seeds", /demo-ana/.test(made) && /demo-l1/.test(made), made);
  await fetch(B + "/api/docs?id=demo-l1", { method: "DELETE", headers: Object.assign({ Cookie: c, "X-Space": "demo" }, H), body: "{}" });
  await fetch(B + "/api/docs?id=junk1", { method: "PUT", headers: Object.assign({ Cookie: c, "X-Space": "demo" }, H), body: JSON.stringify({ data: { id: "junk1", kind: "student", name: "Junk" } }) });
  c = await inn(); let now = await ids(c);
  ok("a second sign-in minutes later does not reset someone's visit", /junk1/.test(now) && !/demo-l1/.test(now), now);
  sql("update demo_docs set updated_at = updated_at - interval '45 minutes'");
  c = await inn(); now = await ids(c);
  ok("after a quiet half hour the next visitor gets the demo as made", now === made, now);
  sql("update demo_docs set updated_at = updated_at - interval '45 minutes'");
  c = await inn(); const m1 = sql("select updated_at from demo_docs where owner='sys' and id='demo-seed'"); c = await inn();
  ok("an untouched demo is not reseeded again", sql("select updated_at from demo_docs where owner='sys' and id='demo-seed'") === m1);
  // deleted-only damage, then quiet
  await fetch(B + "/api/docs?id=demo-l2", { method: "DELETE", headers: Object.assign({ Cookie: c, "X-Space": "demo" }, H), body: "{}" });
  sql("update demo_docs set updated_at = updated_at - interval '45 minutes'"); c = await inn(); ok("a deletion is repaired too", (await ids(c)) === made);

  // ---- tutor page: confirm steps, and two classes on one day
  execSync(`python3 ${require("path").join(__dirname, "../monkey-seed.py")} | psql "${process.env.DATABASE_URL}" -q`);
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }); const errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } });
  const wd = new Date().getDay();
  await ctx.request.put(B + "/api/docs?id=mc", { data: { data: { id: "mc", kind: "student", name: "Three", level: "hsk1", slots: [{ id: "a1", day: wd, time: "00:05", mins: 5, since: "2026-01-01" }, { id: "a2", day: wd, time: "00:20", mins: 5, since: "2026-01-01" }], bill: { rate: "45,50", per: "class", how: "cash", since: "2026-01-01" } } }, headers: { Origin: B } });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B + "/#today"); await p.waitForTimeout(2000);
  const keys = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-id]")].map((b) => b.dataset.id).filter((k) => /^mc\|/.test(k)))]);
  ok("two classes on one day have different keys", keys.length >= 2 && keys.some((k) => /@00:20$/.test(k)) && keys.some((k) => /^mc\|\d{4}-\d\d-\d\d$/.test(k)), keys);
  const txt = await p.evaluate(() => document.body.innerText);
  ok("45,50 is read as 45.50", /45\.50/.test(txt) || !/4550/.test(txt), txt.match(/\$?\d+[.,]\d\d/g));
  // open the student, open a slot, Remove asks first
  await p.evaluate(() => { location.hash = ""; }); await p.goto(B + "/?student=mc"); await p.waitForTimeout(1500);
  const opened = await p.evaluate(() => { const b = document.querySelector('[data-act="slot-open"]'); if (b) b.click(); return !!b; }); await p.waitForTimeout(400);
  const ask = await p.$('[data-act="ask"][data-id^="slot:"]');
  ok("Remove this class asks first", !!ask, { opened, acts: await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-act]")].map((b) => b.dataset.act))].join(" ")) });
  if (ask) { await ask.dblclick(); await p.waitForTimeout(900);
    let d = await (await ctx.request.get(B + "/api/docs")).json(); ok("a double tap does not delete", (d.docs.find((x) => x.id === "mc").data.slots || []).length === 2, d.docs.find((x) => x.id === "mc"));
    const yes = await p.$('[data-act="slot-del"]'); ok("the confirm button is showing", !!yes); if (yes) { await p.waitForTimeout(700); await yes.click(); await p.waitForTimeout(1500);
      d = await (await ctx.request.get(B + "/api/docs")).json(); ok("the second tap removes it", (d.docs.find((x) => x.id === "mc").data.slots || []).length === 1, d.docs.find((x) => x.id === "mc").data.slots); } }
  // ---- the time of a class is picked from the app's own list, and what is picked is what is saved
  await p.goto(B + "/?student=mc&t=1"); await p.waitForTimeout(1500);
  await p.evaluate(() => { const b = document.querySelector('[data-act="slot-open"]'); if (b) b.click(); }); await p.waitForTimeout(400);
  const tf = await p.$('select[data-slot="slots"][data-f="time"]'), before = ((await (await ctx.request.get(B + "/api/docs")).json()).docs.find((x) => x.id === "mc").data.slots || [])[0] || {};
  ok("the time field is a list showing the class's own time", !!tf && !(await p.$('input[type="time"]')) && (await tf.inputValue()) === before.time, { time: before.time, shown: tf && (await tf.inputValue()) });
  if (tf) { const to = before.time === "18:45" ? "07:15" : "18:45"; await tf.selectOption(to); await p.waitForTimeout(1500);
    const after = (await (await ctx.request.get(B + "/api/docs")).json()).docs.find((x) => x.id === "mc").data.slots[0];
    ok("picking another time saves it", after.time === to, after);
    await p.screenshot({ path: require("path").join(require("os").tmpdir(), "time-list.png") }); }
  await p.goto(B + "/?t=2#students"); await p.waitForTimeout(1200);
  await p.evaluate(() => { location.hash = ""; }); await p.goto(B + "/?t=3"); await p.waitForTimeout(1500);
  const addB = await p.$('[data-act="class-add"]');
  if (addB) { await addB.click(); await p.waitForTimeout(400); const at = await p.$("select#ac-time");
    ok("adding a class uses the same list", !!at && (await p.$$eval("#ac-time option", (o) => o.length)) >= 96, !!at); }
  // ---- a coming class can be cancelled or removed from its class page, and put back (it used to be a bin on each row)
  await p.goto(B + "/?t=4"); await p.waitForTimeout(1500);
  const rows = await p.$$('.ar.wk [data-act="class-go"]');
  ok("This week lists the coming classes", rows.length > 0, rows.length);
  if (rows.length) {
    const key = await rows[0].getAttribute("data-id"), sid = key.split("|")[0], get = async () => JSON.stringify((await (await ctx.request.get(B + "/api/docs")).json()).docs.find((x) => x.id === sid).data);
    const was = await get(); await rows[0].click(); await p.waitForTimeout(500);
    await p.click('.classpage [data-act="class-skip"]'); await p.waitForTimeout(1500);
    ok("one tap on its page takes that class off and saves it", (await get()) !== was);
    const back = await p.$('[data-act="class-undo"], #toast button');
    ok("there is a way to put it back", !!back, key);
    if (back) { await back.click(); await p.waitForTimeout(1500); ok("and putting it back restores it", JSON.parse(await get()).extras?.length === JSON.parse(was).extras?.length && (JSON.parse(await get()).skips || []).length === (JSON.parse(was).skips || []).length); } }
  ok("no page errors", !errs.length, errs);
  await br.close(); console.log(pass + " passed, " + fail + " failed");
})().catch((e) => { console.error(e); process.exit(1); });
