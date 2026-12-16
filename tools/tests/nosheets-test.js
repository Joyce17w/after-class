// "No sheets or plans" for a student (a small child, say): their finished classes don't ask for a sheet, upcoming ones
// don't ask for a plan, and they still show for getting paid. Turned on from Needs you or the profile, and back off.
// Starts its own copy of the app on port 4194 (five below KEWAI_TEST_PORT, if set), against the scratch database.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { spawn } = require("child_process"), path = require("path"), ROOT = path.join(__dirname, "../..");
const SIDE = String(Number(process.env.KEWAI_TEST_PORT || 4199) - 5), B = "http://localhost:" + SIDE, H = { Origin: B };
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) pass++; else { fail++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x).slice(0, 400) : "")); } };
const srv = spawn(process.execPath, [path.join(ROOT, "tools/dev.js")], { env: Object.assign({}, process.env, { PORT: SIDE }), stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + "/")).ok) break; } catch (e) {} await wait(250); }
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1100, height: 900 } }), errs = [];
  await ctx.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: H });
  const all = async () => (await (await ctx.request.get(B + "/api/docs")).json()).docs, doc = async (id) => ((await all()).find((d) => d.id === id) || {}).data;
  const put = async (id, data) => { const r = await ctx.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: H }); if (r.status() >= 300) throw new Error("put " + id + " " + r.status()); };
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  // Evelyn, 4: a class yesterday (unbilled, no sheet) and one tomorrow
  await put("ns-ev", { id: "ns-ev", kind: "student", name: "Evelyn Small", level: "hsk1", script: "simplified", pinyin: "all", lang: "English", about: "", memory: [], slots: [], skips: [], billed: {},
    extras: [{ id: "e1", date: day(1), time: "10:00", mins: 30 }, { id: "e2", date: day(-1), time: "10:00", mins: 30 }], bill: { rate: "40", per: "class", how: "cash", since: day(30) } });

  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
  const text = async (sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ""; }, sel);
  const evKey = "ns-ev|" + day(1) + "|e1", evRow = `.ar.wk:has([data-act="class-go"][data-id="${evKey}"])`;      // her class yesterday
  await p.goto(B + "/#today"); await p.waitForTimeout(1200);
  await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1500 }).catch(() => {}); await p.waitForTimeout(200);
  ok("before: Evelyn's class asks for a sheet", /Write the sheet/.test(await p.innerText(evRow).catch(() => "")), await p.innerText(evRow).catch(() => ""));
  // on the class page: "No sheets for Evelyn" (it used to be under More in Needs you)
  await p.click(`[data-act="class-go"][data-id="${evKey}"]`); await p.waitForTimeout(500);
  await p.click('.classpage [data-act="no-sheets"]'); await p.waitForTimeout(500);
  ok("turning it off says so", /won't ask for sheets or plans for Evelyn Small/.test(await text("#toast")), await text("#toast"));
  await p.waitForTimeout(1200);      // saves go 0.7 seconds after a change
  ok("it is saved on her", (await doc("ns-ev")).noSheets === true);
  ok("her class page stops asking for a sheet", !/Write the sheet/.test(await text(".classpage")) && !/Review sheet/.test(await text(".classpage")));
  await p.goto(B + "/#today"); await p.waitForTimeout(900);
  const row = await p.innerText(evRow).catch(() => "");
  ok("after: her class only asks to be paid", /To invoice/.test(row) && /\$40/.test(row) && !/Write the sheet/.test(row), row);
  ok("no 'No plan yet' line for her", !/No plan yet for Evelyn/.test(await text("main")));
  await p.click('[data-act="student"][data-id="ns-ev"]').catch(async () => { await p.goto(B + "/?student=ns-ev"); }); await p.waitForTimeout(600);
  ok("her page says sheets and plans are off, with a way back", /Off for Evelyn Small/.test(await text("main")) && !!(await p.$('[data-act="no-sheets"]')), (await text("main")).slice(0, 300));
  ok("her page doesn't offer to plan the next class", !(await p.$('[data-act="prep"]')));
  await p.click('.card [data-act="no-sheets"]'); await p.waitForTimeout(1600);
  ok("turning it back on works", !(await doc("ns-ev")).noSheets && !!(await p.$('[data-act="prep"]')));
  await p.goto(B + "/#today"); await p.waitForTimeout(900); await p.click('[data-act="need-all"]:has-text("more")', { timeout: 1500 }).catch(() => {}); await p.waitForTimeout(200);
  ok("and Home asks for her sheet again", /Write the sheet/.test(await p.innerText(evRow).catch(() => "")));
  await ctx.request.delete(B + "/api/docs?id=ns-ev", { data: {}, headers: H });
  ok("no page errors", errs.length === 0, errs);
  await br.close(); srv.kill();
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
