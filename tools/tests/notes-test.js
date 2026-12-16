// Class notes are never lost: they are saved as they're typed, per class, and come back after the page is closed (even
// straight after typing, before the account has them), after opening another class, and after a reload. They go once the
// sheet is made, or when discarded (with Undo). Runs against the test server on port 4199, or KEWAI_TEST_PORT (tools/check.sh starts it).
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
(async () => {
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  await ctx.request.delete(B + "/api/docs?id=drafts", { data: {}, headers: H });
  const base = { kind: "student", level: "hsk2", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {} };
  await put("nt-a", Object.assign({ id: "nt-a", name: "Arlo Notes", extras: [{ id: "x1", date: day(0), time: "00:01", mins: 30 }] }, base));
  await put("nt-b", Object.assign({ id: "nt-b", name: "Bea Notes", extras: [{ id: "x2", date: day(1), time: "10:00", mins: 30 }] }, base));

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const expandNeeds = async () => { await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1500 }).catch(() => {}); await p.waitForTimeout(200); };
  await p.goto(B + "/#today"); await p.waitForTimeout(1000); await expandNeeds();

  // write notes for Arlo's class, during class
  await p.click('.ar.wk:has-text("Arlo Notes") [data-act="class-sheet"]'); await p.waitForSelector("#box");
  await p.type("#box", "Arlo today\n咖啡 杯\nkept mixing up 杯 and 被");
  ok("the page says notes save as you type", /Saved as you type/.test(await text(".padbar")));
  await p.waitForTimeout(1500);
  let d = await doc("drafts");
  const ka = "nt-a|" + day(0);
  ok("a second later the account has them, for that class", d && d.items && d.items[ka] && /被/.test(d.items[ka].text) && d.items[ka].forId === "nt-a", d);

  // the app is closed and opened again later
  await p.reload(); await p.waitForTimeout(1200); await p.goto(B + "/#today"); await p.waitForTimeout(800); await expandNeeds();
  ok("Home shows the unfinished notes, for Arlo, with how they start", /Unfinished notes for Arlo Notes/.test(await text("main")) && /Arlo today · 咖啡 杯/.test(await text("main")), (await text("main")).slice(0, 400));
  await p.click('.need:has-text("Unfinished notes for Arlo") [data-act="draft-open"]'); await p.waitForSelector("#box");
  ok("Continue brings them back, word for word", (await p.inputValue("#box")) === "Arlo today\n咖啡 杯\nkept mixing up 杯 and 被", await p.inputValue("#box"));
  ok("and still for Arlo", (await p.getAttribute('[data-act="for"][data-id="nt-a"]', "aria-pressed")) === "true");

  // typing, then the app is killed at once: before the account could have it
  await p.type("#box", "\nhomework: 5 sentences");
  await p.evaluate(() => { window.stop(); }); await p.reload(); await p.waitForTimeout(1500);
  d = await doc("drafts");
  ok("closed straight after typing: this device had kept it, and the account gets it on opening", d.items[ka] && /homework: 5 sentences/.test(d.items[ka].text), d.items[ka]);

  // opening another class doesn't wipe Arlo's notes
  await p.goto(B + "/#today"); await p.waitForTimeout(800); await expandNeeds();
  await p.click('.ar.wk:has-text("Bea Notes") [data-act="class-sheet"]'); await p.waitForSelector("#box");
  ok("Bea's class opens empty, not with Arlo's notes", !/Arlo/.test(await p.inputValue("#box")), await p.inputValue("#box"));
  ok("and Arlo's notes are listed there to go back to", /Unfinished notes[\s\S]*Arlo Notes/.test(await text("main")));
  await p.type("#box", "Bea: 打车, 司机");
  await p.click('.card [data-act="draft-open"]'); await p.waitForTimeout(300);
  ok("going back to Arlo's notes: all there", /homework: 5 sentences/.test(await p.inputValue("#box")) && /Arlo today/.test(await p.inputValue("#box")));
  await p.waitForTimeout(1200); d = await doc("drafts");
  ok("both classes are kept separately", Object.keys(d.items).length === 2 && /打车/.test(d.items["nt-b|" + day(1)].text), Object.keys(d.items));

  // leaving the page and coming back by the menu keeps the class they're for
  await p.click('[data-act="nav"][data-id="money"]'); await p.waitForTimeout(300); await p.click('[data-act="new-menu"]').catch(() => {}); await p.click('.newmenu [data-id="new"]').catch(() => {}); await p.waitForTimeout(300);
  await p.type("#box", "!"); await p.waitForTimeout(1200); d = await doc("drafts");
  ok("going to another page and back doesn't move the notes off their class", d.items[ka] && d.items[ka].text.indexOf("!") >= 0 && /homework/.test(d.items[ka].text) && Object.keys(d.items).length === 2, Object.keys(d.items));

  // discard, and undo
  await p.goto(B + "/#today"); await p.waitForTimeout(800); await expandNeeds();
  await p.click('.need:has-text("Unfinished notes for Bea") [data-act="draft-del"]'); await p.waitForTimeout(300);
  ok("Discard removes them, with Undo", !/Unfinished notes for Bea/.test(await text("main")) && /Notes discarded/.test(await text("#toast")));
  await p.click('#toast [data-act="undo"]'); await p.waitForTimeout(400);
  ok("Undo puts them back", /Unfinished notes for Bea/.test(await text("main")));

  // making the sheet clears that class's notes only
  await p.click('.need:has-text("Unfinished notes for Arlo") [data-act="draft-open"]'); await p.waitForSelector("#box");
  await p.click('[data-act="make"]'); await p.waitForSelector("#pv", { timeout: 40000 }).catch(() => {});
  await p.waitForTimeout(1500); d = await doc("drafts");
  ok("once the sheet is made, Arlo's notes are cleared and Bea's stay", d && !d.items[ka] && !!d.items["nt-b|" + day(1)], d && Object.keys(d.items));
  const sheet = (await all()).find((x) => x.data.kind === "lesson" && x.data.studentId === "nt-a");
  ok("the sheet kept the notes it was made from", sheet && /homework: 5 sentences/.test(sheet.data.rawNotes), sheet && sheet.data.rawNotes);

  for (const id of ["nt-a", "nt-b", "drafts"].concat(sheet ? [sheet.id] : [])) await ctx.request.delete(B + "/api/docs?id=" + id, { data: {}, headers: H });
  ok("no page errors", errs.length === 0, errs);
  await br.close();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
