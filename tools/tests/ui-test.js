// Targeted browser checks for the fixes made on 4 Dec: saves that retry, nothing written after a failed load,
// typed text kept across background redraws, save conflicts on the student side, start-up when the server stumbles.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const fs = require("fs"), { execSync } = require("child_process");
const ROOT = require("path").join(__dirname, "../.."), B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
const env = {}; fs.readFileSync(__dirname + "/../.env.test", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2]; });
if (process.env.DATABASE_URL) env.DATABASE_URL = process.env.DATABASE_URL;      // tools/check.sh may point the run at another scratch database
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
const reseed = () => execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${env.DATABASE_URL}" -q`, { stdio: "ignore" });
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const mk = async () => { const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
    ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push("pageerror: " + e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); }); });
    return ctx; };
  const tutor = async (ctx) => { const r = await ctx.request.post(B + "/api/session", { data: { password: env.TUTOR_PASSWORD }, headers: { Origin: B } }); if (r.status() !== 200) throw new Error("tutor sign-in " + r.status()); };
  const student = async (ctx, id) => { const r = await ctx.request.post(B + "/api/student", { data: { token: "monkeytoken_" + id + "_abcdefghijklmnop" }, headers: { Origin: B } }); if (r.status() !== 200) throw new Error("student sign-in " + r.status()); };
  const docsOf = async (ctx) => (await (await ctx.request.get(B + "/api/docs")).json());

  // ---------- tutor: a failed save is tried again by itself ----------
  reseed();
  { const ctx = await mk(); await tutor(ctx); const p = await ctx.newPage();
    await p.goto(B + "/#students"); await p.waitForSelector("#qa-name");
    let block = true, puts = 0;
    await p.route("**/api/docs**", (r) => { if (r.request().method() === "PUT") { puts++; if (block) return r.abort(); } r.continue(); });
    await p.evaluate(() => { location.hash = "#style"; }); await p.goto(B + "/#style"); await p.waitForTimeout(600);
    await p.evaluate(() => { document.querySelector('[data-act="set-open"], [data-act="setopen"]'); });
    // change a setting straight through the page's own handler: any input bound with data-set
    const changed = await p.evaluate(() => { const rows = [...document.querySelectorAll("[data-act]")].filter((b) => /Wording|Getting paid|paid/i.test(b.textContent)); if (rows[0]) rows[0].click(); return rows.length; });
    await p.waitForTimeout(400);
    const has = await p.$("[data-set]");
    if (!has) { const any = await p.evaluate(() => [...document.querySelectorAll("[data-act]")].map((b) => b.dataset.act + ":" + b.textContent.trim().slice(0, 20)).slice(0, 40)); console.log("no data-set input found; acts:", any.join(" | ")); }
    else {
      await p.fill("[data-set]", "Stress wording 1"); await p.waitForTimeout(1500);
      const t1 = await p.textContent("#saved");
      ok("a failed save says it is not saved yet", /Not saved yet/.test(t1 || ""), t1);
      block = false; await p.waitForTimeout(5500);
      const t2 = await p.textContent("#saved");
      ok("the failed save is retried and lands", /^Saved$/.test((t2 || "").trim()), t2);
      const d = await docsOf(ctx), st = (d.docs || d).find ? (d.docs || d).find((x) => x.id === "settings") : null;
      ok("the retried save is on the server", JSON.stringify(d).includes("Stress wording 1"), puts);
    }
    await ctx.close(); }

  // ---------- tutor: after a failed load nothing is written ----------
  reseed();
  { const ctx = await mk(); await tutor(ctx); const p = await ctx.newPage(); let puts = 0, dels = 0, failGet = true;
    await p.route("**/api/docs**", (r) => { const m = r.request().method(); if (m === "PUT") puts++; if (m === "DELETE") dels++; if (m === "GET" && failGet) return r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"failed"}' }); r.continue(); });
    await p.goto(B + "/"); await p.waitForTimeout(2500);
    const banner = await p.evaluate(() => !!document.querySelector('[data-act="retry"]'));
    ok("a failed load shows Try again", banner, await p.evaluate(() => document.body.innerText.slice(0, 200)));
    // tap around a little, then check nothing was sent
    await p.evaluate(() => { location.hash = "#style"; }); await p.goto(B + "/#style"); await p.waitForTimeout(1500);
    await p.evaluate(() => { const rows = [...document.querySelectorAll("[data-act]")].filter((b) => /Wording|paid/i.test(b.textContent)); if (rows[0]) rows[0].click(); }); await p.waitForTimeout(300);
    if (await p.$("[data-set]")) { await p.fill("[data-set]", "should never be saved"); await p.waitForTimeout(1500); }
    ok("nothing is saved while the load has failed", puts === 0 && dels === 0, { puts, dels });
    const d = await docsOf(ctx); ok("server copy untouched", !JSON.stringify(d).includes("should never be saved") && JSON.stringify(d).includes("Mandarin with Test"));
    failGet = false;
    if (await p.$('[data-act="retry"]')) { await p.click('[data-act="retry"]'); await p.waitForTimeout(2000); ok("Try again recovers", !(await p.$('[data-act="retry"]'))); }
    await ctx.close(); }

  // ---------- tutor: typed text survives a background redraw; it catches up when typing stops ----------
  reseed();
  { const ctx = await mk(); await tutor(ctx); const p = await ctx.newPage();
    await p.goto(B + "/#students"); await p.waitForSelector("#qa-name"); await p.waitForTimeout(1200);
    await p.click("#qa-name"); await p.keyboard.type("Half a name");
    await p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForTimeout(1200);
    ok("typed name is still there after a background refresh", (await p.inputValue("#qa-name")) === "Half a name", await p.inputValue("#qa-name").catch(() => "gone"));
    // refresh from the server after a while away: another device added a student
    await p.evaluate(() => { document.activeElement.blur(); });
    await ctx.request.put(B + "/api/docs?id=zz1", { data: { data: { id: "zz1", kind: "student", name: "Added Elsewhere", level: "hsk1" } }, headers: { Origin: B } });
    await p.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 120000; document.dispatchEvent(new Event("visibilitychange")); });
    await p.waitForTimeout(2000);
    ok("coming back shows what another device added", (await p.evaluate(() => document.body.innerText)).includes("Added Elsewhere"));
    await ctx.close(); }

  // ---------- tutor: start-up when the server stumbles ----------
  { const ctx = await mk(); await tutor(ctx); const p = await ctx.newPage();
    await p.goto(B + "/"); await p.waitForTimeout(1500);
    ok("reaching the app is remembered", (await p.evaluate(() => localStorage.getItem("kehou-hosted"))) === "1");
    await p.evaluate(() => { localStorage.removeItem("kehou-signed-in"); for (const k of Object.keys(localStorage)) if (/mirror/i.test(k)) localStorage.removeItem(k); });
    let n = 0; await p.route("**/api/session", (r) => { n++; r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"failed"}' }); });
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k !== "kehou-hosted") localStorage.removeItem(k); });
    await p.reload(); await p.waitForTimeout(5000);
    const txt = await p.evaluate(() => document.body.innerText);
    ok("a stumbling server shows Try again, not a sample student", /can't be reached/.test(txt) && n >= 3, { n, txt: txt.slice(0, 120) });
    await p.unroute("**/api/session"); await p.click("#signin button"); await p.waitForTimeout(2500);
    ok("Try again brings the real page back", /Empty|One|Three|Rich/.test(await p.evaluate(() => document.body.innerText)));
    await ctx.close(); }

  // ---------- student: a save conflict reloads that record, and the next change saves ----------
  reseed();
  { const a = await mk(), b = await mk(); await student(a, "mb"); await student(b, "mb");
    const pa = await a.newPage(), pb = await b.newPage();
    await pa.goto(B + "/s?tab=mine"); await pb.goto(B + "/s?tab=mine"); await pa.waitForSelector("#c-h"); await pb.waitForSelector("#c-h");
    const add = async (p, h, m) => { await p.fill("#c-h", h); await p.fill("#c-p", "x"); const mm = await p.$("#c-m"); if (mm) await p.fill("#c-m", m); await p.click('[data-act="card-add"]'); await p.waitForTimeout(1200); };
    await add(pa, "甲", "first"); await add(pb, "乙", "second");
    await pb.waitForTimeout(1500);
    const tb = await pb.evaluate(() => document.body.innerText);
    ok("the second device is shown the first one's word after a conflict", tb.includes("甲"), tb.slice(0, 300));
    await add(pb, "丙", "third"); await pb.waitForTimeout(1500);
    const me = await (await b.request.get(B + "/api/student")).json(), hs = ((me.own.cards || {}).items || []).map((c) => c.h);
    ok("after the conflict the next change saves", hs.includes("甲") && hs.includes("丙"), hs);
    await a.close(); await b.close(); }

  // ---------- student: small switches keep what is typed; odd tab names are ignored ----------
  { const ctx = await mk(); await student(ctx, "md"); const p = await ctx.newPage();
    await p.goto(B + "/s?tab=constructor"); await p.waitForTimeout(1200);
    ok("?tab=constructor opens Home", !/object Object|Something went wrong/.test(await p.evaluate(() => document.body.innerText)));
    await p.goto(B + "/s?tab=mine"); await p.waitForSelector("#c-h");
    await p.fill("#c-h", "写到一半");
    const sw = await p.$$('[data-act="accent"]'); if (sw.length > 1) { await sw[1].click(); await p.waitForTimeout(500); }
    ok("choosing a colour keeps what was typed", (await p.inputValue("#c-h")) === "写到一半", await p.inputValue("#c-h"));
    const before = await p.evaluate(() => document.querySelectorAll('[data-act="card-del"]').length);
    await p.evaluate(() => { const t = document.querySelector('[data-act="words-toggle"]'); if (t) t.click(); }); await p.waitForTimeout(300);
    ok("typed text survives Show all", (await p.inputValue("#c-h")) === "写到一半");
    await ctx.close(); }

  await browser.close();
  const uniq = [...new Set(errs)];
  console.log(pass + " passed, " + fail + " failed; page errors: " + uniq.length); uniq.slice(0, 12).forEach((e) => console.log("  " + e));
})().catch((e) => { console.error(e); process.exit(1); });
