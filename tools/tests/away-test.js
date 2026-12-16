// Leaving the app while a sheet is being written: the connection drops, the server finishes anyway, and the page
// collects the finished sheet when it is back. Needs the test server started with DRAFT_FAKE (tools/check.sh does).
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process"), path = require("path");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), ROOT = path.join(__dirname, "../..");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
(async () => {
  execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${process.env.DATABASE_URL}" -q`, { stdio: "ignore" });
  const br = await chromium.launch(), H = { Origin: B };
  const open = async () => { const ctx = await br.newContext({ viewport: { width: 420, height: 900 } }); await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
    const p = await ctx.newPage();
    // window.__cut(ms): the draft's connection breaks now, as it does when a phone app is left, and nothing gets through for ms
    await p.addInitScript(() => { const real = window.fetch.bind(window); let down = 0; const live = [];
      window.fetch = (u, o) => { if (Date.now() < down) return Promise.reject(new TypeError("Load failed"));
        if (!/api\/draft/.test(String(u)) || !o || o.method !== "POST") return real(u, o);
        const c = new AbortController(); if (o.signal) o.signal.addEventListener("abort", () => c.abort()); live.push(c); return real(u, Object.assign({}, o, { signal: c.signal })); };
      window.__cut = (ms) => { down = Date.now() + ms; live.splice(0).forEach((c) => c.abort()); }; });
    await p.goto(B + "/#new"); await p.waitForSelector("#box"); await p.fill("#box", "Rich today\nshouji mei dian\nsiji"); return { ctx, p }; };
  const jobs = () => +execSync(`psql "${process.env.DATABASE_URL}" -Atc "select count(*) from docs where owner = 'job'"`).toString().trim();
  const text = (p) => p.evaluate(() => { const h = document.querySelector("#pv"); return document.body.innerText + (h ? "\n" + h.shadowRoot.querySelector(".sheet").innerText : ""); });

  // 1. nothing goes wrong: the sheet arrives and nothing is left behind
  { const { ctx, p } = await open(); await p.click('[data-act="make"]'); await p.waitForSelector("#pv", { timeout: 30000 }).catch(() => {});
    ok("an ordinary draft arrives", /Away test sheet/.test(await text(p)), (await text(p)).slice(0, 200)); await p.waitForTimeout(500); ok("nothing is kept on the server afterwards", jobs() === 0, jobs()); await ctx.close(); }

  // 2. the connection drops part-way and stays down past the end of the draft
  { const { ctx, p } = await open(); await p.click('[data-act="make"]'); await p.waitForTimeout(1500);
    await p.evaluate(() => window.__cut(8000)); await p.waitForTimeout(7000);
    ok("no error is shown while away", !/No connection/.test(await text(p)), (await text(p)).slice(0, 200));
    ok("the server finished and kept the draft", jobs() === 1, jobs());
    await p.waitForSelector("#pv", { timeout: 20000 }).catch(() => {});
    ok("the finished sheet is there on coming back", /Away test sheet/.test(await text(p)) && /sījī|司机/.test(await text(p)), (await text(p)).slice(0, 200));
    await p.waitForTimeout(500); ok("the kept draft is cleared once collected", jobs() === 0, jobs()); await ctx.close(); }

  // 3. pressing Stop while away means the server gives up too
  { const { ctx, p } = await open(); await p.click('[data-act="make"]'); await p.waitForTimeout(1200);
    const stop = await p.$('.working [data-act]'); if (stop) await stop.click(); await p.waitForTimeout(6000);
    ok("a stopped draft is not kept", jobs() === 0, { jobs: jobs(), stop: !!stop }); ok("a stopped draft makes no sheet", !(await p.$("#pv"))); await ctx.close(); }
  // 4. Write again: asks first, then replaces the sheet from the notes
  { const { ctx, p } = await open(); await p.click('[data-act="make"]'); await p.waitForSelector("#pv", { timeout: 30000 });
    await p.waitForTimeout(2500); const all = (await (await ctx.request.get(B + "/api/docs")).json()).docs.map((d) => d.data || d); const l = all.filter((d) => d.kind === "lesson" && /Away test/.test((d.review || {}).title || "")).pop();
    if (!l) { ok("the new sheet was saved", false, all.filter((d) => d.kind === "lesson").map((d) => (d.review || {}).title)); await br.close(); console.log(pass + " passed, " + fail + " failed"); process.exit(1); }
    l.review.title = "Edited by hand"; await ctx.request.put(B + "/api/docs?id=" + l.id, { data: { data: l }, headers: H }); await p.goto(B + "/?again=1#sheets"); await p.click(`[data-act="lesson"][data-id="${l.id}"]`); await p.waitForSelector("#pv");
    ok("the hand edit shows", /Edited by hand/.test(await text(p)));
    await p.click('[data-act="ask"][data-id="rebuild"]'); await p.waitForTimeout(700); ok("Write again asks before replacing", /Edited by hand/.test(await text(p)) && !!(await p.$('.danger[data-act="rebuild"]')));
    await p.click('.danger[data-act="rebuild"]'); await p.waitForFunction(() => { const h = document.querySelector("#pv"); return h && /Away test sheet/.test(h.shadowRoot.querySelector(".sheet").innerText); }, null, { timeout: 30000 }).catch(() => {});
    ok("Write again makes the sheet afresh from the notes", /Away test sheet/.test(await text(p)) && !/Edited by hand/.test(await text(p))); await ctx.close(); }
  // 5. a student's example: a picture is read into a line on their profile, and that line goes into later drafts
  { const ctx = await br.newContext({ viewport: { width: 420, height: 900 } }); await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
    const p = await ctx.newPage(); let sent = ""; p.on("request", (r) => { if (/api\/draft/.test(r.url()) && r.method() === "POST") sent = r.postData() || ""; });
    await p.goto(B + "/#students"); await p.click('[data-act="student"][data-id="md"]'); await p.click('[data-act="profile-toggle"]'); await p.waitForSelector("#like-new");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP8z4AdMOEQHyQSAEYPAQ8Mc1e4AAAAAElFTkSuQmCC", "base64");
    await p.setInputFiles("#lk", { name: "example.png", mimeType: "image/png", buffer: png });
    await p.waitForFunction(() => /labelled parts/.test(document.querySelector("#profile").innerText), null, { timeout: 30000 }).catch(() => {});
    ok("a picture becomes a line on the profile", /A sentence cut into labelled parts/.test(await p.evaluate(() => document.querySelector("#profile").innerText)), await p.evaluate(() => document.querySelector("#profile").innerText.slice(-300)));
    ok("the picture itself was sent to be read", /"type":"image"/.test(sent));
    await p.fill("#like-new", "Short dialogues to read aloud"); await p.click('[data-act="like-add"]'); await p.waitForTimeout(400);
    ok("one can be typed too", /Short dialogues to read aloud/.test(await p.evaluate(() => document.querySelector("#profile").innerText)));
    await p.waitForTimeout(2500); const d = (await (await ctx.request.get(B + "/api/docs")).json()).docs.map((x) => x.data || x).find((x) => x.id === "md");
    ok("both are saved", (d.likes || []).length === 2, d.likes);
    await p.goto(B + "/?l=1#new"); await p.waitForSelector("#box"); await p.fill("#box", "Rich today\nsiji"); sent = ""; await p.click('[data-act="make"]'); await p.waitForSelector("#pv", { timeout: 30000 }).catch(() => {});
    ok("a new draft for them is told what they asked for", /Material this student asked for/.test(sent) && /Short dialogues to read aloud/.test(sent), sent.slice(0, 200));
    const st = await br.newContext(); await st.request.post(B + "/api/student", { data: { token: "monkeytoken_md_abcdefghijklmnop" }, headers: H });
    ok("the student is never sent it", !/Short dialogues|labelled parts, each/.test(await (await st.request.get(B + "/api/student")).text())); await st.close(); await ctx.close(); }
  await br.close(); console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
