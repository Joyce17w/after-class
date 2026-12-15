// A phone whose share sheet refuses the first call: the card appears, and a tap on its button shares the file.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
(async () => { const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 393, height: 800 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.__shares = []; let n = 0; navigator.canShare = () => true; navigator.share = (d) => { n++; if (n === 1) return Promise.reject(new DOMException("no", "NotAllowedError")); window.__shares.push(d.files[0].name + ":" + d.files[0].size); return Promise.resolve(); }; });
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } });
  const p = await ctx.newPage(); await p.goto(B + "/#sheets"); await p.waitForTimeout(1500); await p.click('[data-act="lesson"][data-id="ld0"]'); await p.waitForTimeout(800);
  await p.click("details.menu summary"); await p.click('[data-act="word"]'); await p.waitForSelector('[data-act="share-file"]', { timeout: 20000 });
  console.log("card shown:", (await p.textContent(".card h2")).trim()); await p.click('[data-act="share-file"]'); await p.waitForTimeout(600);
  console.log("shared:", await p.evaluate(() => window.__shares), "card gone:", !(await p.$('[data-act="share-file"]'))); await br.close(); })();
