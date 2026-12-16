// Drives tools/monkey.js in a phone-sized browser against the scratch server.  node monkey-run.js <who> <steps> <seeds...>
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const fs = require("fs"), { execSync } = require("child_process");
const ROOT = require("path").join(__dirname, "../.."), B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
const env = {}; fs.readFileSync(__dirname + "/../.env.test", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2]; });
if (process.env.DATABASE_URL) env.DATABASE_URL = process.env.DATABASE_URL;      // tools/check.sh may point the run at another scratch database
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
const monkey = fs.readFileSync(ROOT + "/tools/monkey.js", "utf8");
const reseed = () => execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${env.DATABASE_URL}" -q`, { stdio: "ignore" });
const [who, steps, ...seeds] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch(); const all = {};
  for (const seed of seeds) {
    reseed();
    const ctx = await browser.newContext({ bypassCSP: true, viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true, locale: "en-US", timezoneId: "America/New_York" });
    const p = await ctx.newPage(), outer = [];
    p.on("pageerror", (e) => outer.push("pageerror: " + e.message + " " + String(e.stack || "").split("\n")[1]));
    p.on("response", (r) => { if (r.status() >= 500) outer.push("HTTP " + r.status() + " " + r.request().method() + " " + r.url().replace(B, "")); });
    p.on("dialog", (d) => d.accept().catch(() => {}));
    let r;
    if (who === "tutor") r = await ctx.request.post(B + "/api/session", { data: { password: env.TUTOR_PASSWORD }, headers: { Origin: B } });
    else if (who === "demotutor") r = await ctx.request.post(B + "/api/session", { data: { password: env.DEMO_PASSWORD }, headers: { Origin: B } });
    else r = await ctx.request.post(B + "/api/student", { data: { token: "monkeytoken_" + who + "_abcdefghijklmnop" }, headers: { Origin: B } });
    if (r.status() !== 200) { console.log("sign-in failed", r.status(), await r.text()); process.exit(1); }
    await p.goto(B + (/tutor/.test(who) ? "/" : "/s")); await p.waitForTimeout(1500);
    await p.addScriptTag({ content: monkey });
    let res; try { res = await p.evaluate(([n, s]) => window.__monkey(n, s), [Number(steps), Number(seed)]); } catch (e) { res = { errs: ["driver: " + e.message.split("\n")[0]], kinds: 0, blank: 0 }; }
    for (const e of res.errs.concat(outer)) all[e] = (all[e] || 0) + 1;
    console.log(who, "seed", seed, "kinds", res.kinds, "errs", res.errs.length + outer.length, "blank", res.blank, "at", p.url().replace(B, ""));
    await ctx.close();
  }
  await browser.close();
  console.log("---- distinct problems for " + who + ": " + Object.keys(all).length); for (const [e, n] of Object.entries(all)) console.log(n + "x  " + e);
})().catch((e) => { console.error(e); process.exit(1); });
