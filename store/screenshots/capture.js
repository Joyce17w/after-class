// Capture the demo-space screens for the eight store screenshots at iPhone 16 Pro Max width (440pt @3x), without the status-bar and home-indicator bands.
const { chromium } = require("/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const fs = require("fs"), path = require("path");
const ROOT = "/Users/joyce17w/Developer/after-class", OUT = process.env.RAW || path.join(__dirname, "raw");
fs.mkdirSync(OUT, { recursive: true });
const env = {}; fs.readFileSync(ROOT + "/.env.local", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); });
process.env.SESSION_SECRET = env.SESSION_SECRET;
const code = require(ROOT + "/api/_demo.js").demoCode();
const B = "http://localhost:4188", TOP = 62, BOTTOM = 34, H = 956 - TOP - BOTTOM;
(async () => {
  const browser = await chromium.launch();
  const mk = () => browser.newContext({ viewport: { width: 440, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "en-US", timezoneId: "America/New_York",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const info = {};
  const snap = async (p, n, keep) => {
    await p.addStyleTag({ content: "#demo-pill{display:none!important}*{caret-color:transparent!important}" }).catch(() => {});
    await p.evaluate((keep) => { if (!keep) window.scrollTo(0, 0); if (document.activeElement) document.activeElement.blur(); }, !!keep);
    await p.waitForTimeout(900);
    await p.screenshot({ path: path.join(OUT, n + ".png") });
    info[n] = await p.evaluate(() => { const nav = document.querySelector("nav:not([hidden]), .side"); return { bg: getComputedStyle(document.body).backgroundColor, html: getComputedStyle(document.documentElement).backgroundColor, nav: nav ? getComputedStyle(nav).backgroundColor : null }; });
    console.log("== " + n + ": " + (await p.evaluate(() => document.querySelector("#app, main, body").innerText)).replace(/\n+/g, " | ").slice(0, 500));
  };
  const to = async (p, text) => { await p.evaluate((t) => { const el = [].find.call(document.querySelectorAll("#app .box, #app h2, #app h3, #app p"), (e) => e.textContent.trim().startsWith(t)); if (el) { const box = el.closest(".box") || el; window.scrollTo(0, box.getBoundingClientRect().top + scrollY - 20); } }, text); };
  const sc = await mk(), s = await sc.newPage();
  // 6. The way in: a code from the tutor
  await s.goto(B + "/s"); await s.waitForSelector("input"); await snap(s, "6-code", true);
  await s.fill("input", code); await s.keyboard.press("Enter"); await s.waitForSelector("nav [data-act=tab]");
  // 1. Home: the tutor's reply, today's practice and the next class together
  await snap(s, "1-home");
  // 5. Home, further down: the latest class and its homework
  await to(s, "Latest class"); await snap(s, "5-homework", true);
  // 3. A class sheet
  await s.click('nav [data-act=tab][data-id="sheets"]'); await s.click('[data-act="sheet"][data-id="demo-l1"]'); await snap(s, "3-sheet");
  // 4. Practice, chosen by class
  await s.click('nav [data-act=tab][data-id="practice"]'); await s.evaluate(() => { const sel = [].find.call(document.querySelectorAll("#app select"), (x) => [].some.call(x.options, (o) => /Ordering drinks/.test(o.text))); if (sel) { sel.value = [].find.call(sel.options, (o) => /Ordering drinks/.test(o.text)).value; sel.dispatchEvent(new Event("change", { bubbles: true })); } });
  await s.waitForTimeout(300); await to(s, "Or practise one way"); await snap(s, "4-practice", true);
  // 2. Asking the tutor
  await s.click('nav [data-act=tab][data-id="mine"]'); await to(s, "For class"); await snap(s, "2-ask", true);
  // 7. Their sheets for their own AI assistant
  await s.waitForSelector("#ai .addr"); await s.evaluate(() => { document.querySelector("#ai .addr").textContent = "https://kewai.app/mcp"; });      // the address as it is on the real site, not this Mac's
  await to(s, "Use with your AI"); await snap(s, "7-ai", true);
  // 6. The tutor's side of the same class: the same next class, and the question Ana sent
  const tc = await mk(), t = await tc.newPage();
  await t.goto(B + "/"); await t.fill("#signin input[name=password]", env.DEMO_PASSWORD); await t.click("#signin button[type=submit]");
  await t.waitForSelector("#signin", { state: "detached" }); await snap(t, "6-tutor");
  // 8. The tutor's sheets, one list
  await t.locator('[data-act="nav"][data-id="sheets"]:visible').first().click(); await t.waitForSelector("#sheetrows .srow"); await snap(t, "8-sheets");
  fs.writeFileSync(path.join(OUT, "info.json"), JSON.stringify(info, null, 1)); console.log(JSON.stringify(info));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
