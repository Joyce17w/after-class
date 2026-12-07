// Records the App Store preview clip (886 x 1920, the size App Store Connect takes for 6.1" and 6.3" iPhones) from the demo space.
//   PORT=4188 node tools/dev.js          (in another terminal)
//   node store/preview/clip.js <output folder> student      -> preview.mp4, the student's side
//   node store/preview/clip.js <output folder> own          -> preview.mp4, the student between classes
//   node store/preview/clip.js <output folder> tutor        -> preview.mp4, the tutor's side
// Three clips (the most the store takes), because one of thirty seconds had to hurry through every page.
// The app runs for real inside a moving frame: every tap, card and typed letter is the app itself. Around it this page adds
// the captions, the colour behind them, the zooms and the cuts. Apple allows 30 seconds at most.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "../.."), OUT = process.argv[2] || path.join(__dirname, "out"), FR = path.join(OUT, "frames");
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const env = {}; fs.readFileSync(ROOT + "/.env.local", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); });
process.env.SESSION_SECRET = env.SESSION_SECRET;
const code = require(ROOT + "/api/_demo.js").demoCode();
const B = "http://localhost:4188", W = 443, HT = 960, BAND = 150, QUESTION = "How do I ask for the bill?", PART = ["tutor", "own"].indexOf(process.argv[3]) >= 0 ? process.argv[3] : "student";
const RED = "#DC4733", INK = "#1A1915", CREAM = "#F3EDDF", GREEN = "#1B7560", PAPER = "#FBF7EE";

const YELLOW = "#F2B233", SCALE = 352 / 390;
const STAR = Array.from({ length: 40 }, (_, k) => { const r = k % 2 ? 40 : 50, a = Math.PI * k / 20; return (50 + r * Math.cos(a)).toFixed(2) + "% " + (50 + r * Math.sin(a)).toFixed(2) + "%"; }).join(",");
const PHONE = (id, cls) => `<div class="phone ${cls}" id="p${id}"><div class="tilt"><div class="body"><div class="screen"><div class="status"><span>9:41</span><i class="isle"></i><svg width="46" height="12" viewBox="0 0 46 12"><rect x="0" y="7" width="3" height="5" rx="1"/><rect x="5" y="5" width="3" height="7" rx="1"/><rect x="10" y="2.5" width="3" height="9.5" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/><rect x="24.5" y=".5" width="19" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="26" y="2" width="14" height="8" rx="1.5"/><rect x="44.5" y="4" width="1.5" height="4" rx=".7"/></svg></div><iframe id="${id}" src="about:blank"></iframe></div></div></div></div>`;
const SHELL = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;overflow:clip;background:${RED};font-family:-apple-system,"SF Pro Display","Helvetica Neue",sans-serif}
  #root{position:absolute;left:0;top:0;width:${W}px;height:${HT}px;transform:scale(2);transform-origin:0 0;background:${RED};color:#fff;overflow:clip;--sh:${INK}}
  #root.shake{animation:shake .32s linear}@keyframes shake{0%,100%{transform:scale(2)}20%{transform:scale(2) translate(-4px,2px)}45%{transform:scale(2) translate(4px,-2px)}70%{transform:scale(2) translate(-2px,1px)}}
  .zh{font-family:"Kaiti SC","STKaiti",serif}
  /* the shape turning behind the phone */
  #shapeW{position:absolute;left:-88px;top:258px;width:620px;height:620px;z-index:1}
  #shapeW.pop{animation:pop .55s cubic-bezier(.2,1.5,.3,1) both}@keyframes pop{from{transform:scale(.2);opacity:0}to{transform:none;opacity:1}}
  #shape{width:100%;height:100%;animation:spin 22s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
  #shape.burst{background:currentColor;clip-path:polygon(${STAR})}
  #shape.dots{border-radius:50%;background:radial-gradient(currentColor 24%,transparent 26%) 0 0/36px 36px;animation-duration:60s}
  #shape.stripes{border-radius:50%;background:repeating-linear-gradient(-45deg,currentColor 0 20px,transparent 20px 48px);animation-duration:50s}
  #shape.rings{border-radius:50%;background:repeating-radial-gradient(circle,currentColor 0 16px,transparent 16px 46px);animation:breathe 2.4s ease-in-out infinite alternate}@keyframes breathe{from{transform:scale(.92)}to{transform:scale(1.06)}}
  /* the top of the picture: where we are, whose side, and the line */
  #bar{position:absolute;left:24px;right:24px;top:20px;display:flex;gap:5px;z-index:3}
  #bar i{flex:1;height:4px;border-radius:2px;background:currentColor;opacity:.28;transition:opacity .3s}#bar i.on{opacity:1}
  #tags{position:absolute;left:24px;right:24px;top:38px;display:flex;align-items:center;justify-content:space-between;z-index:3}
  #zh{background:${YELLOW};color:${INK};border:1.5px solid ${INK};border-radius:9px;padding:2px 10px 3px;font-size:19px;letter-spacing:.12em;transform:rotate(-3deg);box-shadow:3px 3px 0 var(--sh)}
  #role{font-size:11px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
  #en{position:absolute;left:22px;top:88px;max-width:392px;z-index:3;background:#FFFDF6;color:${INK};border:2px solid ${INK};border-radius:14px;padding:9px 16px 10px;font-size:27px;font-weight:800;line-height:1.1;letter-spacing:-.02em;transform:rotate(-1.6deg);box-shadow:6px 6px 0 var(--sh)}
  .slam{animation:slam .42s cubic-bezier(.2,1.4,.3,1) both}@keyframes slam{from{translate:-120% 0;opacity:0}to{translate:0 0;opacity:1}}
  /* the phone */
  .phone{position:absolute;left:35.5px;top:208px;width:372px;height:722px;z-index:5;transition:transform .62s cubic-bezier(.2,1.25,.3,1)}
  .phone.away{transform:translateY(860px) rotate(9deg)} .phone.solo{transform:none}
  .phone.duoL{transform:translate(-111px,4px) scale(.6) rotate(-5deg)} .phone.duoR{transform:translate(111px,30px) scale(.6) rotate(5deg)}
  .tilt{width:100%;height:100%}.tilt.wob{animation:wob .7s cubic-bezier(.3,.6,.3,1)}@keyframes wob{0%{transform:translateY(16px) rotate(-4.5deg)}35%{transform:translateY(-4px) rotate(2.6deg)}65%{transform:rotate(-1.1deg)}100%{transform:none}}
  .body{width:100%;height:100%;box-sizing:border-box;padding:10px;border-radius:48px;background:#0E0D0B;box-shadow:0 34px 60px -20px rgba(0,0,0,.55),0 0 0 1.5px rgba(255,255,255,.2),inset 0 0 0 1.5px rgba(255,255,255,.12)}
  .screen{position:relative;width:352px;height:702px;border-radius:38px;overflow:hidden;background:${PAPER}}
  .status{position:absolute;left:0;right:0;top:0;height:34px;display:flex;align-items:center;justify-content:space-between;padding:0 24px 0 30px;box-sizing:border-box;font-size:13.5px;font-weight:700;color:${INK};background:${PAPER};z-index:2}
  .status svg{fill:currentColor}.isle{position:absolute;left:50%;top:7px;width:92px;height:23px;margin-left:-46px;border-radius:14px;background:#0E0D0B}
  iframe{position:absolute;left:0;top:34px;border:0;width:390px;height:${Math.round(668 / SCALE)}px;transform:scale(${SCALE});transform-origin:0 0;background:${PAPER}}
  /* stickers and rings laid over the phone */
  #over{position:absolute;inset:0;z-index:6;pointer-events:none}
  .ring{position:absolute;border:3.5px solid ${RED};border-radius:14px;box-shadow:0 0 0 5px rgba(242,178,51,.55);animation:ringin .4s cubic-bezier(.2,1.5,.3,1) both,throb .9s .4s ease-in-out infinite alternate}
  @keyframes ringin{from{transform:scale(1.25);opacity:0}to{transform:none;opacity:1}}@keyframes throb{to{box-shadow:0 0 0 9px rgba(242,178,51,.3)}}
  .chip{position:absolute;background:${YELLOW};color:${INK};border:2px solid ${INK};border-radius:12px;box-shadow:4px 4px 0 ${INK};padding:7px 13px 8px;font-size:16px;font-weight:800;white-space:nowrap;rotate:var(--r);animation:chipin .45s cubic-bezier(.2,1.6,.3,1) both}
  .chip.pale{background:#FFFDF6}.chip .zh{color:${RED};font-weight:400;margin-right:7px;font-size:17px}
  @keyframes chipin{from{transform:translateY(18px) scale(.5);opacity:0}to{transform:none;opacity:1}}
  /* the hand that taps: its fingertip is the point (0,0) of #finger */
  #finger{position:absolute;z-index:7;left:221px;top:900px;width:0;height:0;opacity:0;pointer-events:none;transition:left .32s cubic-bezier(.3,.7,.2,1),top .32s cubic-bezier(.3,.7,.2,1),opacity .22s}
  #finger .hand{position:absolute;left:-18px;top:-2px;width:48px;height:56px;transform-origin:18px 2px;transform:rotate(-12deg);filter:drop-shadow(3px 4px 0 rgba(0,0,0,.34))}
  #finger .zap{position:absolute;left:-28px;top:-34px;width:56px;height:34px;transform-origin:28px 34px;opacity:0}
  #finger.press .hand{animation:press .3s ease-out}#finger.press .zap{animation:zap .42s ease-out}
  @keyframes press{40%{transform:rotate(-12deg) scale(.8)}100%{transform:rotate(-12deg)}}@keyframes zap{0%{opacity:1;transform:scale(.45)}55%{opacity:1}100%{opacity:0;transform:scale(1.25)}}
  /* the cut between scenes: a slanted block crosses the picture, and the scene changes while it covers it */
  #wipe{position:absolute;top:-6%;height:112%;left:0;width:150%;z-index:8;pointer-events:none;background:${YELLOW};transform:translateX(-170%) skewX(-12deg);display:flex;align-items:center;justify-content:center;box-shadow:-46px 0 0 ${INK},-78px 0 0 #FFFDF6,46px 0 0 ${INK}}
  #wipe span{transform:skewX(12deg);font-size:210px;line-height:1;color:${INK};white-space:nowrap}
  #wipe.go{animation:wipe 1.15s linear both}@keyframes wipe{0%{transform:translateX(-170%) skewX(-12deg);animation-timing-function:cubic-bezier(.5,0,.2,1)}32%,68%{transform:translateX(-16.66%) skewX(-12deg);animation-timing-function:cubic-bezier(.7,0,.5,1)}100%{transform:translateX(110%) skewX(-12deg)}}
  /* the ending: both sides side by side */
  #split i{position:absolute;top:0;bottom:0;width:50.2%;z-index:2;transition:transform .34s cubic-bezier(.6,0,.2,1)}
  #split .l{left:0;background:${RED};transform:translateX(-101%)}#split .r{right:0;background:${INK};transform:translateX(101%)}#split.go i{transform:none}
  #spark{position:absolute;left:50%;top:250px;width:150px;height:150px;margin-left:-75px;z-index:4;background:${YELLOW};clip-path:polygon(${STAR});opacity:0}
  #spark.go{animation:spark .9s cubic-bezier(.2,1.5,.3,1) forwards}@keyframes spark{0%{transform:scale(0) rotate(-40deg);opacity:1}100%{transform:scale(1) rotate(12deg);opacity:1}}
  .duo{position:absolute;z-index:7;background:#FFFDF6;color:${INK};border:2px solid ${INK};border-radius:14px;padding:8px 16px 9px;font-size:30px;font-weight:800;letter-spacing:-.02em;box-shadow:6px 6px 0 ${YELLOW};animation:chipin .45s cubic-bezier(.2,1.6,.3,1) both;rotate:var(--r)}
  .lab{position:absolute;z-index:7;top:828px;width:50%;text-align:center;font-size:12px;font-weight:800;letter-spacing:.22em;color:#fff;animation:chipin .4s .5s both}
  /* the title, "for tutors" and closing cards */
  #card{position:absolute;left:0;right:0;top:-60px;bottom:-60px;z-index:9;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#fff;background:${RED};transition:transform .46s cubic-bezier(.7,0,.2,1);overflow:hidden}
  #card.up{transform:translateY(-102%)}#card.left{transform:translateX(-102%)}#card.right{transform:translateX(102%);transition:none}#card.top{transform:translateY(-102%);transition:none}
  #card .star{position:absolute;left:50%;top:50%;width:760px;height:760px;margin:-400px 0 0 -380px;background:rgba(0,0,0,.13);clip-path:polygon(${STAR});animation:spin 16s linear infinite}
  #card .mark{position:relative;font-size:176px;line-height:1;display:flex;gap:6px}
  #card .mark b{font-weight:400;display:inline-block;animation:drop .62s cubic-bezier(.2,1.5,.3,1) both}#card .mark b+b{animation-delay:.13s}
  @keyframes drop{from{transform:translateY(-160%) rotate(-14deg);opacity:0}to{transform:none;opacity:1}}
  #card .name{position:relative;background:#FFFDF6;color:${INK};border:2px solid ${INK};border-radius:14px;padding:5px 22px 8px;font-size:40px;font-weight:800;letter-spacing:-.02em;rotate:-3deg;box-shadow:6px 6px 0 ${INK};animation:slam .42s .34s cubic-bezier(.2,1.4,.3,1) both}
  #card.dark .name{background:${YELLOW};box-shadow:6px 6px 0 ${RED}}#card.dark .star{background:rgba(255,255,255,.06)}
  #card .line{position:relative;font-size:21px;font-weight:700;animation:chipin .4s .56s both;text-align:center;padding:0 40px;margin-top:6px}
</style>
<div id="root">
  <div id="shapeW"><div id="shape"></div></div>
  <div id="bar">${"<i></i>".repeat(PART === "tutor" ? 4 : 3)}</div><div id="tags"><span id="zh" class="zh"></span><span id="role"></span></div><div id="en"></div>
  <div id="split"><i class="l"></i><i class="r"></i></div><div id="spark"></div>
  ${PHONE("a", "away")}${PHONE("b", "away")}
  <div id="over"></div><div id="finger"><svg class="zap" viewBox="0 0 56 34" fill="none" stroke-linecap="round"><g stroke="${INK}" stroke-width="7"><path d="M13 24L5 13M28 18V4M43 24l8-11"/></g><g stroke="${YELLOW}" stroke-width="3.6"><path d="M13 24L5 13M28 18V4M43 24l8-11"/></g></svg><svg class="hand" viewBox="0 0 48 58"><path d="M14 6a4 4 0 0 1 8 0v16a3.5 3.5 0 0 1 7 0v2a3.5 3.5 0 0 1 7 0v2a3.5 3.5 0 0 1 7 0v12c0 9-6 16-15 16h-4c-6 0-9-3-12-8l-7-11c-2-3 2-6 5-4l4 4z" fill="#FFFDF6" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></svg></div><div id="wipe"><span class="zh"></span></div><div id="card"></div>
</div>
<script>
  const $ = (id) => document.getElementById(id), again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }, LIGHT = { "${YELLOW}": 1, "${CREAM}": 1, "${PAPER}": 1 };
  let now = "a";
  window.say = (en) => { $("en").textContent = en; again($("en"), "slam"); };
  window.set = (o) => { const root = $("root"), fg = LIGHT[o.bg] ? "${INK}" : "#fff"; root.style.background = o.bg; root.style.color = fg; root.style.setProperty("--sh", o.bg === "${INK}" ? "${YELLOW}" : "${INK}");
    $("over").innerHTML = ""; $("finger").style.opacity = 0; [].forEach.call($("bar").children, (s, n) => s.classList.toggle("on", n <= o.i)); $("role").textContent = o.role; $("zh").textContent = o.zh; again($("zh"), "slam"); window.say(o.en);
    $("shapeW").style.color = LIGHT[o.bg] ? "rgba(26,25,21,.1)" : "rgba(255,255,255,.15)"; $("shape").className = o.shape; again($("shapeW"), "pop"); again($("p" + now).querySelector(".tilt"), "wob"); };
  window.cut = (o) => { const w = $("wipe"); w.firstChild.textContent = o.zh; w.firstChild.style.fontSize = Math.min(210, Math.floor(410 / o.zh.length)) + "px"; again(w, "go"); setTimeout(() => window.set(o), 540); };
  let rest = 0; const lift = (ms) => { clearTimeout(rest); rest = setTimeout(() => { $("finger").style.opacity = 0; }, ms); };
  window.finger = (x, y) => { const g = $("finger"); if (g.style.opacity !== "1") { g.style.transition = "opacity .22s"; g.style.left = x + "px"; g.style.top = (y + 70) + "px"; void g.offsetWidth; g.style.transition = ""; } g.style.opacity = 1; g.style.left = x + "px"; g.style.top = y + "px"; lift(1500); };
  window.press = () => { again($("finger"), "press"); lift(900); };
  window.clear = () => { $("over").innerHTML = ""; };
  window.chip = (text, x, y, r, zh, pale) => { const c = document.createElement("div"); c.className = "chip" + (pale ? " pale" : ""); c.style.setProperty("--r", r + "deg"); c.style.top = y + "px"; c.style[x < 0 ? "right" : "left"] = Math.abs(x) + "px"; c.innerHTML = (zh ? '<span class="zh">' + zh + "</span>" : "") + text; $("over").appendChild(c); };
  window.ring = (x, y, w, h, label) => { const r = document.createElement("div"); r.className = "ring"; r.style.cssText = "left:" + (x - 6) + "px;top:" + (y - 6) + "px;width:" + (w + 5) + "px;height:" + (h + 5) + "px"; $("over").appendChild(r); if (label) window.chip(label, -Math.max(10, ${W} - x - w + 12), y - (h > 60 ? 26 : 40), 3); };
  window.card = (kind, still) => { const c = $("card"), K = { title: ["课外", "kewai", "Class, continued.", "${RED}", ""], tutor: ["老师", "For tutors", "The other side of the same class.", "${INK}", "dark"], own: ["自学", "On your own", "Between classes, it is still your page.", "${INK}", "dark"], end: ["课外", "kewai", "For tutors and their students.", "${RED}", ""] }[kind];
    c.style.background = K[3]; c.innerHTML = '<div class="star"></div><div class="mark zh">' + K[0].split("").map((ch) => "<b>" + ch + "</b>").join("") + '</div><div class="name">' + K[1] + '</div><div class="line">' + K[2] + "</div>";
    if (kind === "title" || still) { c.className = K[4]; return; } c.className = K[4] + (kind === "end" ? " top" : " right"); void c.offsetWidth; c.className = K[4]; };
  window.cardOut = (dir) => { $("card").classList.add(dir); };
  window.enter = () => { $("p" + now).className = "phone solo"; again($("p" + now).querySelector(".tilt"), "wob"); };
  window.swap = (bg) => { $("pa").className = "phone away"; now = "b"; if (bg) { $("pb").querySelector(".status").style.background = bg; $("pb").querySelector(".screen").style.background = bg; } };
  window.duo = () => { ["bar", "tags", "en", "shapeW"].forEach((id) => { $(id).style.display = "none"; }); $("over").innerHTML = ""; $("split").className = "go"; $("pa").className = "phone duoL"; $("pb").className = "phone duoR";
    setTimeout(() => { again($("root"), "shake"); again($("spark"), "go"); }, 330);
    const t = (text, css, d) => setTimeout(() => { const e = document.createElement("div"); e.className = css.indexOf("top:828") < 0 ? "duo" : "lab"; e.style.cssText = css; e.textContent = text; $("root").appendChild(e); }, d);
    t("Two sides.", "left:30px;top:96px;--r:-4deg;font-size:38px", 420); t("One class.", "right:30px;top:170px;--r:3deg;font-size:38px", 700);
    t("STUDENT", "left:0;top:828px", 500); t("TUTOR", "left:50%;top:828px", 500); };
  window.card("title");
</script>`;
const DOT = `(() => { if (window.__dot) return; window.__dot = 1; const st = document.createElement("style");
  st.textContent = "#demo-pill{display:none!important}*{caret-color:transparent!important}html{scrollbar-width:none}::-webkit-scrollbar{display:none}";
  document.documentElement.appendChild(st);
})()`;

(async () => {
  // the demo space is put back as new first (only ever the demo's own tables), so every take starts from the same page
  Object.keys(env).forEach((k) => { if (process.env[k] === undefined) process.env[k] = env[k]; });
  await require(ROOT + "/api/_demo.js").seedDemo(await require(ROOT + "/api/_lib.js").db(null, "demo"), true);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W * 2, height: HT * 2 }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "America/New_York",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const page = await ctx.newPage();
  await page.route(B + "/__clip", (r) => r.fulfill({ contentType: "text/html", body: SHELL }));
  // the site refuses to be shown inside another page; for this recording only, that refusal is taken off its pages
  await page.route((u) => u.origin === B && u.pathname !== "/__clip", async (r) => { if (r.request().resourceType() !== "document") return r.continue();
    const resp = await r.fetch(), h = Object.assign({}, resp.headers()); delete h["x-frame-options"]; delete h["content-security-policy"]; await r.fulfill({ response: resp, headers: h }); });
  await page.goto(B + "/__clip");
  const frameOf = async (id, url) => { await page.evaluate(([id, u]) => { document.getElementById(id).src = u; }, [id, url]); const el = await page.$("#" + id); let fr = null; for (let i = 0; i < 80 && !(fr && fr.url().indexOf(B) === 0); i++) { await page.waitForTimeout(100); fr = await el.contentFrame(); } return fr; };
  const hold = (ms) => page.waitForTimeout(ms);
  let f = null;
  let cur = "a";
  // where on the picture something inside the phone is: its place on the app's page, carried through the phone's own position and size
  const where = async (el) => { const r = await el.evaluate((e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, innerWidth, innerHeight]; });
    const fr = await page.evaluate((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }, cur); return [fr[0] + r[0] * fr[2] / r[2], fr[1] + r[1] * fr[3] / r[3]]; };
  const point = async (sel) => { const el = typeof sel === "string" ? f.locator(sel).first() : sel; await el.scrollIntoViewIfNeeded().catch(() => {}); await hold(60); const [x, y] = await where(el); await put("finger", x / 2, y / 2); await hold(340); await put("press"); await hold(130); return [x, y]; };
  // a tap: the fingertip travels there and presses, then the app gets the touch at that very spot. `quiet` is for taps made while the picture is covered.
  const tap = async (sel, wait, quiet) => { const el = typeof sel === "string" ? f.locator(sel).first() : sel; let at; if (quiet) { await el.scrollIntoViewIfNeeded().catch(() => {}); await hold(40); at = await where(el); } else at = await point(el); await page.mouse.click(at[0], at[1]); await hold(wait == null ? 380 : wait); };
  const glide = (to, ms) => f.evaluate(([to, ms]) => new Promise((done) => { const from = scrollY, t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; scrollTo(0, from + (to - from) * e); k < 1 ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); }), [to, ms]);
  const topOf = (text) => f.evaluate((t) => { const el = [].find.call(document.querySelectorAll("#app .box, #app h2, #app h3, #app p, .card, section, b"), (e) => e.textContent.trim().startsWith(t)); return el ? Math.max(0, (el.closest(".box") || el).getBoundingClientRect().top + scrollY - 16) : 0; }, text);
  const put = (fn, ...a) => page.evaluate(([fn, a]) => window[fn](...a), [fn, a]);
  const chip = (...a) => put("chip", ...a), clear = () => put("clear");
  // a ring drawn round something on the phone, with a sticker saying what it is
  const ring = async (loc, label) => { await loc.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" })).catch(() => {}); await hold(330); const b = await loc.boundingBox(); if (b) await put("ring", b.x / 2, b.y / 2, b.width / 2, b.height / 2, label || ""); };
  // a cut: the block crosses, and whatever `go` taps happens while the phone is covered
  const cut = async (o, go, at) => { if (at) { const p = await point(at); await page.mouse.click(p[0], p[1]); await hold(260); }      // the tap lands, and the page answers it before the block comes across
    await put("cut", o); await hold(420); if (go) await go(); await hold(700); };

  // ---- before the camera rolls: the student is signed in and waiting behind the title card
  f = await frameOf("a", B + "/s"); await f.waitForSelector("input"); await f.fill("input", code); await f.press("input", "Enter"); await f.waitForSelector("nav [data-act=tab]"); await f.evaluate(DOT); await hold(300);
  // what each word means, read from the page's own data, so the quiz can be answered properly
  const dict = await f.evaluate(async () => { const out = {}, walk = (v) => { if (!v || typeof v !== "object") return; if (typeof v.hanzi === "string" && typeof v.meaning === "string") out[v.hanzi.trim()] = v.meaning.trim(); if (typeof v.h === "string" && typeof v.m === "string") out[v.h.trim()] = v.m.trim(); (Array.isArray(v) ? v : Object.values(v)).forEach(walk); };
    try { walk(await (await fetch("/api/student")).json()); } catch (e) {} return out; });
  // questions left by earlier takes are taken away
  await f.locator('nav [data-act=tab][data-id="mine"]').dispatchEvent("click"); await hold(400);
  for (let i = 0; i < 30; i++) { const x = f.locator('.note:has-text("' + QUESTION + '") [data-act="note-del"]').first(); if (!(await x.count())) break; await x.dispatchEvent("click"); await hold(450); }
  await hold(900); await f.locator('nav [data-act=tab]').first().dispatchEvent("click"); await hold(400); await f.evaluate(() => scrollTo(0, 0));

  const day = (k) => { const d = new Date(Date.now() - k * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  if (PART === "own") {
    // nothing is sent to Duolingo for the recording: the answer to "connect" is a made-up profile
    await page.route("**/api/duolingo", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ duo: { user: "ana_learns", name: "Ana", streak: 42, xp: 5210, zh: 3180, courses: [{ t: "Chinese", lang: "zh", xp: 3180 }], at: new Date().toISOString() } }) }));
    await f.locator('nav [data-act=tab][data-id="mine"]').dispatchEvent("click"); await hold(500); await f.evaluate(() => scrollTo(0, 0));
  }
  if (PART === "tutor") {
    // the student sends the question off camera, so it is waiting on the tutor's Today; the student's phone stays on that page for the ending
    await f.locator('nav [data-act=tab][data-id="mine"]').dispatchEvent("click"); await hold(400); await f.fill("#n-q", QUESTION); await f.locator('[data-act="note"][data-id="q:"]').dispatchEvent("click"); await hold(1200);
    await f.evaluate(() => { const b = [].find.call(document.querySelectorAll("#app .box"), (e) => /^For class/.test(e.textContent.trim())); if (b) scrollTo(0, b.getBoundingClientRect().top + scrollY - 16); });
    // the tutor signs in, and the demo's students are given a rate so that Money has classes to ask for
    const HDR = { Origin: B }; await ctx.clearCookies(); await ctx.request.post(B + "/api/session", { data: { password: env.DEMO_PASSWORD }, headers: HDR });
    for (const d of (await (await ctx.request.get(B + "/api/docs")).json()).docs) if (d.data && d.data.kind === "student" && !(d.data.billed && Object.keys(d.data.billed).length))
      await ctx.request.put(B + "/api/docs?id=" + d.id, { data: { data: Object.assign(d.data, { bill: { rate: d.data.name === "Ana" ? "50" : "60", per: "class", how: "paypal", email: "", since: day(6) } }) }, headers: HDR });
    f = await frameOf("b", B + "/"); cur = "b"; await f.waitForSelector(".navi", { timeout: 20000 }); await f.evaluate(DOT); await put("swap", await f.evaluate(() => getComputedStyle(document.body).backgroundColor)); await hold(400);
  }

  // ---- the camera: Chrome hands over each picture it draws, stamped with its time
  const cdp = await ctx.newCDPSession(page), shots = []; let n = 0;
  cdp.on("Page.screencastFrame", (e) => { const file = path.join(FR, String(++n).padStart(5, "0") + ".jpg"); fs.writeFileSync(file, Buffer.from(e.data, "base64")); shots.push({ file, t: e.metadata.timestamp }); cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
  await put("card", PART === "student" ? "title" : PART, true);      // the opening card plays from its start
  const T0 = Date.now(), mark = [], scene = (name) => mark.push(name + "@" + ((Date.now() - T0) / 1000).toFixed(1));

  scene("title"); await hold(PART === "student" ? 1250 : 1500);
  const leave = async (ms, quiet) => { const st = f.locator('[data-act="stop"]').first(); await tap((await st.count()) ? st : 'nav [data-act=tab][data-id="practice"]', ms, quiet); };
  const type = async (sel, text, delay) => { await tap(sel, 140); await f.locator(sel).pressSequentially(text, { delay }); };
  if (PART === "student") {
    // 1. Home
    scene("home"); await put("set", { i: 0, role: "Student", zh: "首页", en: "Your tutor's page.", bg: RED, shape: "burst" }); await put("cardOut", "up"); await hold(120); await put("enter"); await hold(1300);
    await ring(f.locator(".box").first(), "Your tutor's reply"); await hold(1400);
    // 2. a class sheet
    scene("sheet"); await cut({ i: 1, role: "Student", zh: "讲义", en: "Every class, written up.", bg: INK, shape: "dots" }, async () => { await tap('nav [data-act=tab][data-id="sheets"]', 110, true); await tap('[data-act="sheet"][data-id="demo-l1"]', 0, true); }, 'nav [data-act=tab][data-id="sheets"]');
    await hold(500); await glide(300, 900); await chip("New words", -10, 440, 4, "生词"); await hold(380); await chip("Sentences", 10, 590, -4, "句子"); await hold(380); await chip("Grammar", -10, 730, 3, "语法"); await hold(600); await glide(760, 1400); await hold(500);
    // 3. practice
    scene("practice"); await cut({ i: 2, role: "Student", zh: "练习", en: "Practise your words.", bg: GREEN, shape: "burst" }, () => tap('nav [data-act=tab][data-id="practice"]', 0, true), 'nav [data-act=tab][data-id="practice"]');
    await hold(350); await f.locator("#src").selectOption("all").catch(() => {}); await glide(await topOf("Or practise one way") - 40, 550); await hold(350);
    await tap('.tile:has-text("Flashcards")', 650); await chip("Flashcards", 10, 238, -5); await hold(300); await tap('[data-act="flip"]', 1200); await tap('[data-act="got"]', 500);
    await clear(); await leave(300); await put("say", "Flashcards. Quizzes. Sentences."); await f.locator("#src").selectOption("all").catch(() => {}); await glide(await topOf("Or practise one way") - 40, 350); await hold(250);
    await tap('.tile:has-text("Pick the answer")', 650); await chip("Pick the answer", -10, 238, 4);
    for (let i = 0; i < 2; i++) { const right = await f.evaluate((dict) => { const z = document.querySelector(".q [lang=zh], .q .zh, .q .h"), want = z ? dict[z.textContent.trim()] : "", ask = document.querySelector(".q .front-m");
        const b = [].find.call(document.querySelectorAll('[data-act="pick"]'), (x) => { const t = x.querySelector("span").textContent.trim(); return (want && t === want) || (ask && dict[t] === ask.textContent.trim()); }); return b ? +b.dataset.id : -1; }, dict);
      if (right < 0) { console.log("quiz: no answer known for this card, dict size " + Object.keys(dict).length); break; }
      await hold(300); await tap('[data-act="pick"][data-id="' + right + '"]', 1100); if (i) break; const nx = f.locator('[data-act="next"]').first(); if (await nx.count()) await tap(nx, 450); if (!(await f.locator('[data-act="pick"]').count())) break; }
    await hold(300);
  } else if (PART === "own") {
    // 1. words of your own
    scene("words"); await put("set", { i: 0, role: "Student", zh: "生词", en: "Add your own words.", bg: GREEN, shape: "burst" }); await put("cardOut", "left"); await hold(100); await put("enter"); await hold(1400);
    await type("#c-h", "地图", 280); await type("#c-p", "dìtú", 80); await type("#c-m", "map", 90); await hold(350); await tap('[data-act="card-add"]', 800);
    await ring(f.locator("text=地图").last().locator("xpath=.."), "Joins your practice"); await hold(2000);
    // 2. Duolingo
    scene("duo"); await cut({ i: 1, role: "Student", zh: "连接", en: "Connect your Duolingo.", bg: YELLOW, shape: "rings" }, async () => { const y = await topOf("Duolingo"); await f.evaluate((y) => scrollTo(0, y), y); });
    await hold(500); await type("#du", "ana_learns", 60); await hold(350); await tap('[data-act="duo-connect"]', 1000);
    await ring(f.locator('.box:has(h2:text-is("Duolingo"))').first(), "Your tutor sees it too"); await hold(2200);
    // 3. their sheets for their own AI assistant
    scene("ai"); await cut({ i: 2, role: "Student", zh: "智能", en: "Bring your own AI.", bg: RED, shape: "stripes" }, async () => { const y = await topOf("Use with your AI"); await f.evaluate((y) => scrollTo(0, y), y);
      await f.evaluate(() => { const a = document.querySelector("#ai .addr"); if (a) a.textContent = "https://kewai.app/mcp"; }); });      // the address as it is on the real site, not this Mac's
    await hold(1100); await ring(f.locator("#ai .addr").first(), "Add it in your AI app"); await hold(2300); await put("say", "It reads your sheets. Nothing else."); await hold(2100);
  } else {
    // 1. Today, with a student's question waiting
    scene("today"); await put("set", { i: 0, role: "Tutor", zh: "首页", en: "Questions land on your phone.", bg: CREAM, shape: "rings" }); await put("cardOut", "left"); await hold(100); await put("enter"); await hold(1400);
    const more = f.locator("text=/^Show \\d+ more$/").first(); if (await more.count()) await tap(more, 500);
    const q = f.locator('.need:has-text("' + QUESTION.slice(0, 18) + '")').first(); if (await q.count()) { await ring(q, "From Ana"); await hold(1700); } else await hold(1200);
    // 2. finding a sheet: the word typed as plain pinyin
    scene("find"); await cut({ i: 1, role: "Tutor", zh: "查找", en: "Search in plain pinyin.", bg: RED, shape: "burst" }, () => tap('.navi[data-id="sheets"]', 0, true), '.navi[data-id="sheets"]');
    await hold(600); await type("#q", "kafei", 170); await hold(500); await ring(f.locator("#sheetrows .hit").first(), "No tones needed"); await hold(1300); await clear();
    // 3. the sheet, from notes, and out to a file
    scene("tsheet"); await cut({ i: 2, role: "Tutor", zh: "讲义", en: "Notes in. Review sheet out.", bg: INK, shape: "dots" }, null, '#sheetrows [data-act="lesson"]');
    await hold(500); await chip("Written from your notes", 10, 238, -4); await hold(700); await glide(520, 1100); await hold(450); await clear(); await glide(0, 500); await hold(150);
    await put("say", "Export to PDF, Word or Excel."); await tap("details.menu > summary", 550); await ring(f.locator("details.menu .pop").first(), ""); await hold(2000);
    // 4. Money
    scene("money"); await cut({ i: 3, role: "Tutor", zh: "收款", en: "Ask for payment in one tap.", bg: GREEN, shape: "stripes" }, async () => { await f.evaluate(() => { const d = document.querySelector("details.menu[open]"); if (d) d.open = false; }); await tap('.navi[data-id="money"]', 0, true); }, '.navi[data-id="money"]');
    await hold(600); await ring(f.locator('[data-act="money-ask"]').first(), "One tap"); await hold(1500);
    // both sides together
    scene("duo"); await put("duo"); await hold(2400);
  }
  scene("end"); await put("card", "end"); await hold(1900);
  const total = (Date.now() - T0) / 1000;
  await cdp.send("Page.stopScreencast"); await hold(200); await browser.close();

  // ---- put the pictures together at their real timing, 30 a second, with the silent sound track the store expects
  const list = shots.map((s, i) => "file '" + s.file + "'\nduration " + Math.max(0.001, (shots[i + 1] ? shots[i + 1].t : s.t + 0.2) - s.t).toFixed(4)).join("\n") + "\nfile '" + shots[shots.length - 1].file + "'\n";
  fs.writeFileSync(path.join(OUT, "frames.txt"), list);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(OUT, "frames.txt"), "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
    "-vf", "scale=886:1920:flags=lanczos,fps=30,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-level", "4.0", "-preset", "slow", "-crf", "16", "-maxrate", "12M", "-bufsize", "24M", "-c:a", "aac", "-b:a", "256k", "-t", "29.9", "-shortest", "-movflags", "+faststart", path.join(OUT, "preview.mp4")]);
  const one = shots[0] ? execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", shots[0].file]).toString().trim() : "";
  console.log(JSON.stringify({ seconds: +total.toFixed(1), frames: shots.length, perSecond: +(shots.length / total).toFixed(1), frameSize: one, scenes: mark }));
})().catch((e) => { console.error(e); process.exit(1); });
