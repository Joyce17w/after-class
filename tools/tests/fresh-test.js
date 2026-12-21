// A newer kewai goes live while a page stays open: the page notices and offers a reload (fresh.js). It must speak up when
// a file changed and only then, never reload by itself, and its Reload must not cost a change that was still being saved.
// The host labels each file with a fingerprint (the ETag); here a "new version" is a label this test swaps on the way back.
// Starts its own copy of the app on port 4192 (seven below KEWAI_TEST_PORT, if set), against the scratch database.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 7), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), errs = [];
  const mk = async (opts) => { const ctx = await br.newContext(Object.assign({ viewport: { width: 1100, height: 900 } }, opts || {}));
    ctx.on("page", (p) => { p.on("pageerror", (e) => errs.push(String(e.message))); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 200)); }); });
    return ctx; };
  const ctx = await mk();
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const before = (await all()).map((d) => d.id);
  // Two students who have gone quiet: Home offers "No need" for each, a one-tap change that saves.
  for (const [id, name] of [["fr-ana", "Ana Fresh"], ["fr-bo", "Bo Fresh"]]) {
    await put(id, { id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {} });
    await put(id + "-l", { id: id + "-l", kind: "lesson", studentId: id, date: day(30), rawNotes: "notes", shared: true, review: { title: "Old sheet", note: "", vocab: [], sentences: [], builds: [], grammar: [], practice: [], homework: "" }, check: [] });
  }
  const bar = (p) => p.evaluate(() => { const b = document.querySelector("#fresh"); return b ? b.textContent : null; });
  const check = (p) => p.evaluate(() => window.kewaiFresh.check());
  // From now on this file reads as changed (or as the test says) when the page asks for its label.
  const label = (p, glob, how) => p.route(glob, (r) => { if (r.request().method() !== "HEAD") return r.continue(); const a = how(); if (a === "fail") return r.abort(); if (a === "error") return r.fulfill({ status: 503, body: "" }); r.fulfill({ status: 200, headers: { ETag: a }, body: "" }); });
  const home = async (p) => { await p.goto(B + "/#today"); await p.waitForSelector(".newbtn"); await p.waitForTimeout(900); };
  const more = async (p) => { await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1000 }).catch(() => {}); await p.waitForTimeout(200); };

  // ---------- the tutor's page: what it watches, and when it speaks ----------
  { const p = await ctx.newPage(), heads = []; p.on("request", (q) => { if (q.method() === "HEAD") heads.push(new URL(q.url()).pathname); });
    await home(p);
    ok("on loading, the page notes its own files", ["/", "/app.js", "/fresh.js", "/sheet.js", "/platform.js", "/ui.css"].every((f) => heads.indexOf(f) >= 0), heads);
    ok("files that never change are left alone", !heads.some((f) => /^\/vendor\//.test(f)), heads);
    ok("nothing changed: no notice", (await check(p)) === false && (await bar(p)) === null);
    ok("and it works with the offline copy in charge", await p.evaluate(() => !!navigator.serviceWorker.controller));
    // a file that can't be read, a server error, and the same label marked as compressed are none of them a new version
    const real = (await fetch(B + "/app.js", { method: "HEAD" })).headers.get("etag"); let how = "fail";
    await label(p, "**/app.js", () => how);
    ok("a file that can't be reached is not a new version", (await check(p)) === false && (await bar(p)) === null);
    how = "error"; ok("nor is a server error", (await check(p)) === false && (await bar(p)) === null);
    how = "W/" + real; ok("nor is the same file sent compressed", (await check(p)) === false && (await bar(p)) === null, real);
    how = '"a-newer-app"';
    ok("a changed file is", (await check(p)) === true);
    ok("the notice says so and offers Reload and Later", /A new version of kewai is ready\.ReloadLater/.test(await bar(p) || ""), await bar(p));
    ok("the page did not reload by itself", await p.evaluate(() => { window.__same = 1; return true; }) && (await p.waitForTimeout(600), await p.evaluate(() => window.__same === 1)));
    const box = await p.evaluate(() => { const r = document.querySelector("#fresh").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), innerWidth]; });
    ok("the notice sits inside the window", box[0] >= 0 && box[1] <= box[3] && box[2] >= 0, box);
    await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(300);
    const small = await p.evaluate(() => { const r = document.querySelector("#fresh").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth, Math.round(r.height)]; });
    ok("and inside a phone's width, on one line", small[0] >= 0 && small[1] <= small[2] && small[3] < 60, small);
    await p.setViewportSize({ width: 1100, height: 900 });
    // Later puts it away; it is back when the page is next returned to
    await p.click('#fresh [data-fresh="later"]'); await p.waitForTimeout(200);
    ok("Later puts the notice away", (await bar(p)) === null);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(200);
    ok("it is back on returning to the page", /A new version/.test(await bar(p) || ""));

    // ---------- Reload waits for a save that is on its way ----------
    await more(p);
    let putDone = 0, navAt = 0, slow = true;
    await p.route("**/api/docs**", async (r) => { if (r.request().method() !== "PUT" || !slow) return r.continue(); await wait(1500); await r.continue(); });
    p.on("response", (r) => { if (r.request().method() === "PUT" && /api\/docs/.test(r.url()) && r.status() < 300) putDone = Date.now(); });
    p.on("framenavigated", (f) => { if (f === p.mainFrame()) navAt = Date.now(); });
    await p.click('.need [data-act="quiet-skip"][data-id="fr-ana"]'); await p.waitForTimeout(100);
    navAt = 0; await p.click('#fresh [data-fresh="go"]'); await p.waitForTimeout(400);
    ok("while a save is on its way, it waits and says so", navAt === 0 && /Reloading as soon as this is finished/.test(await bar(p) || ""), await bar(p).catch(() => "gone"));
    for (let i = 0; i < 40 && !navAt; i++) await wait(250);
    await p.waitForSelector(".newbtn"); await p.waitForTimeout(600);
    ok("then it reloads, after the save landed", navAt > 0 && putDone > 0 && navAt >= putDone, { navAt, putDone });
    ok("and the change was kept", !!((await all()).find((d) => d.id === "fr-ana") || { data: {} }).data.quietSkip);
    ok("the reloaded page is the new version: no notice", (await p.evaluate(() => window.__same)) === undefined && (await check(p)) === false && (await bar(p)) === null);

    // ---------- Reload refuses while a save has failed ----------
    slow = false; how = '"newer-again"'; let block = true;
    await p.route("**/api/docs**", (r) => { if (r.request().method() === "PUT" && block) return r.abort(); r.fallback(); });
    await check(p); await more(p);
    await p.click('.need [data-act="quiet-skip"][data-id="fr-bo"]'); await p.waitForTimeout(1600);      // the save is tried, and fails
    navAt = 0; await p.click('#fresh [data-fresh="go"]'); await p.waitForTimeout(900);
    ok("a failed save: it does not reload, and says why", navAt === 0 && /Not reloaded: a change here hasn't saved yet/.test(await bar(p) || ""), await bar(p).catch(() => "gone"));
    ok("and Reload can be pressed again", await p.evaluate(() => !document.querySelector('#fresh [data-fresh="go"]').disabled));
    block = false; await p.evaluate(() => window.dispatchEvent(new Event("online"))); await p.waitForTimeout(1200);
    await p.click('#fresh [data-fresh="go"]');
    for (let i = 0; i < 40 && !navAt; i++) await wait(250);
    await p.waitForSelector(".newbtn"); await p.waitForTimeout(400);
    ok("once it has saved, Reload goes through with the change kept", navAt > 0 && !!((await all()).find((d) => d.id === "fr-bo") || { data: {} }).data.quietSkip);
    await p.close(); }

  // ---------- it asks again by itself: after a quarter of an hour in view, and on coming back to the page ----------
  { const p = await ctx.newPage(); let n = 0, how = null; await p.clock.install();
    await p.route("**/sheet.js", (r) => { if (r.request().method() !== "HEAD") return r.continue(); n++; if (how) return r.fulfill({ status: 200, headers: { ETag: how }, body: "" }); r.continue(); });
    await p.goto(B + "/#today"); await p.waitForSelector(".newbtn"); await p.clock.runFor(1000);
    ok("it asks once on loading", n === 1, n);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.clock.runFor(500);
    ok("coming straight back does not ask again", n === 1, n);
    await p.clock.fastForward("03:00"); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.clock.runFor(500); await p.waitForTimeout(300);
    ok("coming back after a few minutes does", n === 2 && (await bar(p)) === null, n);
    how = '"a-newer-sheet"'; await p.clock.fastForward("16:00"); await p.waitForTimeout(500); await p.clock.runFor(200);
    ok("a page left in view hears of a new version within a quarter of an hour", n === 3 && /A new version/.test(await bar(p) || ""), { n, bar: await bar(p) });
    await p.clock.fastForward("20:00"); await p.waitForTimeout(300);
    ok("once it knows, it stops asking", n === 3, n);
    await p.close(); }

  // ---------- the student's page ----------
  { const c2 = await mk({ viewport: { width: 390, height: 780 } }), p = await c2.newPage(), heads = []; p.on("request", (q) => { if (q.method() === "HEAD") heads.push(new URL(q.url()).pathname); });
    await p.goto(B + "/s#k=not-a-real-key"); await p.waitForTimeout(1200);
    ok("the student's page notes its own files too", ["/s", "/student.js", "/fresh.js", "/sheet.js"].every((f) => heads.indexOf(f) >= 0) && heads.indexOf("/app.js") < 0, heads);
    ok("nothing changed: no notice there either", (await check(p)) === false && (await bar(p)) === null);
    await label(p, "**/student.js", () => '"a-newer-student"');
    ok("a changed file raises it", (await check(p)) === true && /A new version of kewai is ready/.test(await bar(p) || ""));
    let nav = 0; p.on("framenavigated", (f) => { if (f === p.mainFrame()) nav++; });
    await p.unroute("**/student.js"); await p.click('#fresh [data-fresh="go"]'); for (let i = 0; i < 20 && !nav; i++) await wait(250); await p.waitForTimeout(800);
    ok("Reload reloads it, and the notice is gone", nav > 0 && (await bar(p)) === null);
    await c2.close(); }

  for (const d of await all()) if (before.indexOf(d.id) < 0) await ctx.request.delete(B + "/api/docs?id=" + d.id, { data: {}, headers: H });
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
