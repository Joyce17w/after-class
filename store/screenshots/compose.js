// Build the eight framed App Store screenshots (1320 x 2868) from the raw captures made by capture.js.
//   RAW=<folder of captures> node compose.js <output folder>
// Each panel has its own background, a large brush character behind the phone, and (on some) a card lifted out of the screen.
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/dev/fusial/node_modules/playwright-core");
const fs = require("fs"), path = require("path");
const RAW = process.env.RAW || path.join(__dirname, "raw"), OUT = process.argv[2] || path.join(__dirname, "final");
fs.mkdirSync(OUT, { recursive: true });
const info = JSON.parse(fs.readFileSync(path.join(RAW, "info.json"), "utf8"));
const W = 1320, H = 2868, SCREEN = 992, BEZEL = 26, PH = 956 * (SCREEN / 440) + 2 * BEZEL;
const RED = "#14503F", INK = "#1A1915", CREAM = "#F3EFE6", PAPER = "#FBF9F4", GREEN = "#2F4F47", YELLOW = "#E7DCC3";      // RED is kewai's deep green now; the name stays so the panels below read the same

// the app's own card look, for the pieces lifted out of the screen
const quote = `<div class="card" style="width:900px"><p class="small">You wrote: When do I say 两 and when 二?</p>
  <p class="reply"><b>Your tutor:</b> Yes! 两 is for counting things, 二 is for the number itself, like in a phone number.</p></div>`;
const word = (zh, py, en) => `<div class="card word"><span class="kai">${zh}</span><span class="py">${py}</span><span>${en}</span></div>`;
const mode = (t) => `<div class="card mode">${t}</div>`;
const hw = `<div class="card" style="width:860px"><p class="small">Before next class</p><p class="big">Write directions from your home to the nearest station in three sentences.</p></div>`;

// what a student might say to their AI once it can read the sheets, and what it is allowed to do
const said = (t) => `<div class="card say">${t}</div>`;
const found = `<div class="card" style="width:820px"><p class="small">Search: kafei</p><p class="hit"><span class="kai">咖啡</span><span class="py">kāfēi</span><span>coffee</span></p><p class="small" style="margin:18px 0 0">in Ordering drinks, Ana</p></div>`;

const SHOTS = [
  { id: "1-home", bg: RED, fg: "#fff", tagc: "#BFD8CC", mark: "课外", markc: "#1A5C49", vertical: true,
    zh: "首页", en: "Everything in one place", head: "Your tutor, your sheets,<br>your practice" },
  { id: "2-ask", bg: CREAM, fg: INK, tagc: RED, mark: "问", markc: "#E8E1D2", flip: true,
    zh: "问老师", en: "Ask your tutor", head: "Stuck between classes?<br>Just ask your tutor",
    extra: `<div class="float" style="left:210px;top:1010px;transform:rotate(-2.5deg)">${quote}</div>` },
  { id: "3-sheet", bg: INK, fg: "#FBF7EE", tagc: "#9CC7B5", mark: "讲", markc: "#24231E", dark: true,
    zh: "讲义", en: "Class sheets", head: "Every class,<br>written up for you",
    extra: `<div class="float" style="right:46px;top:1560px;transform:rotate(3deg)">${word("咖啡", "kāfēi", "coffee")}</div>
            <div class="float" style="left:40px;top:1905px;transform:rotate(-3deg)">${word("杯", "bēi", "cup, glass")}</div>` },
  { id: "4-practice", bg: PAPER, fg: INK, tagc: RED, mark: "练", markc: "#EFEADF", flip: true,
    zh: "练习", en: "Practice", head: "Practise straight from<br>your class sheets",
    extra: `<div class="float" style="left:36px;top:1570px;transform:rotate(-4deg)">${mode("Flashcards")}</div>
            <div class="float" style="right:44px;top:1455px;transform:rotate(3deg)">${mode("Pick the answer")}</div>
            <div class="float" style="right:70px;top:1740px;transform:rotate(-2deg)">${mode("Build the sentence")}</div>
            <div class="float" style="left:150px;top:1830px;transform:rotate(2.5deg)">${mode("Type the pinyin")}</div>` },
  { id: "5-homework", bg: GREEN, fg: "#fff", tagc: "#CFE0D8", mark: "作业", markc: "#36584F", vertical: true,
    zh: "作业", en: "Homework", head: "Homework from class,<br>waiting on your page",
    extra: `<div class="float" style="left:230px;top:2030px;transform:rotate(2deg)">${hw}</div>` },
  { id: "6-both", pair: [["1-home", "Student’s page"], ["6-tutor", "Tutor’s desk"]], bg: `linear-gradient(90deg, ${CREAM} 50%, #FFFFFF 50%)`, fg: INK, tagc: RED,
    zh: "师生", en: "Student and tutor", head: "The same class,<br>seen from both sides", foot: "The question Ana sent and tomorrow’s class<br>show up on both phones." },
  { id: "7-ai", bg: YELLOW, fg: INK, tagc: "#14503F", mark: "智", markc: "#DCCFB2",
    zh: "智能", en: "Works with your AI", head: "Your class sheets, in<br>the AI you already use",
    extra: `<div class="float" style="right:36px;top:1870px;transform:rotate(2.5deg)">${said("“Quiz me on Tuesday’s class.”")}</div>
            <div class="float" style="left:44px;top:2230px;transform:rotate(-3deg)">${mode("Read-only. You stay in control.")}</div>` },
];

const ICONS = `<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx=".8"/><rect x="5" y="5.5" width="3" height="6.5" rx=".8"/><rect x="10" y="3" width="3" height="9" rx=".8"/><rect x="15" y="0" width="3" height="12" rx=".8"/></svg>
<svg width="17" height="12" viewBox="0 0 17 12"><path d="M8.5 2.3c2.4 0 4.6.9 6.2 2.5l1.1-1.200C13.900 1.700 11.300.6 8.500.6S3.100 1.700 1.200 3.600l1.100 1.200c1.600-1.600 3.800-2.500 6.200-2.500z"/><path d="M8.500 6.100c1.300 0 2.500.5 3.400 1.400l1.100-1.200c-1.200-1.200-2.800-1.900-4.500-1.900s-3.300.7-4.500 1.900l1.100 1.200c.9-.9 2.100-1.400 3.400-1.400z"/><path d="M8.500 8.200c-.8 0-1.500.3-2 .9l2 2.300 2-2.300c-.5-.6-1.200-.9-2-.9z"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.600" fill="none" stroke="#1A1915" stroke-opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.300"/><path d="M25 4.500v4c.8-.3 1.500-1.100 1.500-2s-.7-1.700-1.500-2z" fill-opacity=".45"/></svg>`;
const navOf = (i) => !i.nav ? i.bg : /^color\(/.test(i.nav) ? "#F8F7F3" : i.nav;
const phone = (id, screen, bezel, pos, dark) => { const i = info[id], k = screen / 440;
  return `<div class="phone${dark ? " rim" : ""}" style="${pos};width:${screen + 2 * bezel}px;height:${956 * k + 2 * bezel}px;border-radius:${62 * k + bezel}px;padding:${bezel}px">
  <div class="screen" style="width:${screen}px;height:${956 * k}px;border-radius:${62 * k}px;background:${i.bg}"><div class="inner" style="transform:scale(${k})">
  <div class="status" style="background:${i.bg}"><span class="time">9:41</span><span class="island"></span><span class="icons">${ICONS}</span></div>
  <img class="shot" src="file://${path.join(RAW, id + ".png")}">
  <div class="home" style="background:${navOf(i)}"><i></i></div>
  </div></div></div>`; };

const page = (s) => {
  const x = (W - SCREEN - 2 * BEZEL) / 2;
  let body, top;          // top: where the headline block sits
  if (s.pair) {
    const sc = 584, bz = 18, w = sc + 2 * bz, h = 956 * (sc / 440) + 2 * bz, y = 1020;
    top = "top:0;height:800px;padding-top:60px";
    body = s.pair.map(([id, name], n) => { const cx = W / 4 + n * W / 2; return `<div class="who" style="left:${cx - w / 2}px;width:${w}px;top:${y - 100}px">${name}</div>` + phone(id, sc, bz, `left:${cx - w / 2}px;top:${y}px`); }).join("") +
      `<p class="foot" style="top:${y + h + 130}px"><span>${s.foot}</span></p>`;
  } else if (s.flip) {     // phone runs off the top, headline underneath
    const y = -230; top = `top:${y + PH}px;height:${H - (y + PH)}px;padding-bottom:40px`;
    body = phone(s.id, SCREEN, BEZEL, `left:${x}px;top:${y}px`);
  } else {                 // headline on top, whole phone underneath
    top = `top:0;height:${H - PH - 84}px;padding-top:36px`;
    body = phone(s.id, SCREEN, BEZEL, `left:${x}px;bottom:84px`, s.dark);
  }
  const mark = !s.mark ? "" : `<div class="mark" style="color:${s.markc};${s.vertical ? "writing-mode:vertical-rl;font-size:1250px;right:-190px;top:330px" : s.flip ? "font-size:1900px;left:-420px;top:820px" : "font-size:1900px;right:-520px;top:420px"}">${s.mark}</div>`;
  return `<!doctype html><meta charset="utf-8"><style>
@import url("https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,600&display=block");
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:${s.bg};font-family:"Source Sans 3","Helvetica Neue",sans-serif;color:${s.fg};position:relative}
.mark{position:absolute;font-family:"Kaiti SC","STKaiti",serif;line-height:1;user-select:none}
.top{position:absolute;left:0;right:0;${top};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;z-index:3}
.tag{display:flex;align-items:baseline;gap:20px;color:${s.tagc};margin-bottom:26px}
.tag .zh{font-family:"Kaiti SC","STKaiti",serif;font-size:76px;line-height:1}
.tag .en{font-size:38px;font-weight:600;letter-spacing:.02em}
h1{font-family:"Source Serif 4",Georgia,serif;font-size:100px;line-height:1.14;font-weight:600;letter-spacing:-.01em}
.who{position:absolute;text-align:center;font-size:44px;font-weight:600;color:#6B665B}
.foot{position:absolute;left:0;right:0;text-align:center;z-index:3}
.foot span{display:inline-block;background:${INK};color:#FBF7EE;font-size:44px;line-height:1.35;font-weight:500;padding:26px 44px;border-radius:28px}
.phone{position:absolute;z-index:1;background:#16150F;box-shadow:0 0 0 3px #3a3830 inset,0 60px 100px -34px rgba(20,12,0,.5),0 20px 40px -18px rgba(20,12,0,.34)}
.phone.rim{box-shadow:0 0 0 3px #5b574b inset,0 0 0 2px rgba(255,255,255,.1),0 60px 100px -34px rgba(0,0,0,.7)}
.screen{overflow:hidden;position:relative}
.inner{width:440px;height:956px;transform-origin:0 0;position:relative}
.status{height:62px;position:relative;font-family:-apple-system,"SF Pro Text",sans-serif;color:#1A1915}
.time{position:absolute;left:52px;top:21px;font-size:17px;font-weight:600}
.island{position:absolute;left:157px;top:11px;width:126px;height:37px;border-radius:19px;background:#000}
.icons{position:absolute;right:34px;top:23px;display:flex;gap:7px;align-items:center}
.shot{display:block;width:440px;height:860px}
.home{height:34px;position:relative}
.home i{position:absolute;left:148px;bottom:8px;width:144px;height:5px;border-radius:3px;background:#1A1915}
.float{position:absolute;z-index:2}
.card{background:#FFFFFF;color:${INK};border:2px solid #DDD7CA;border-radius:24px;padding:40px 46px;box-shadow:0 30px 60px -24px rgba(20,12,0,.28),0 6px 16px -8px rgba(20,12,0,.12);font-size:46px;line-height:1.4}
.card .small{font-size:36px;color:#6B665B;margin-bottom:22px}
.card .reply{background:#F3EDDF;border-left:10px solid ${RED};border-radius:14px;padding:26px 30px}
.card .big{font-size:52px;font-weight:600;line-height:1.3}
.card.word{display:flex;align-items:baseline;gap:30px;padding:30px 44px;font-size:50px}
.card.word .kai{font-family:"Kaiti SC","STKaiti",serif;font-size:110px;line-height:1}
.card.word .py{color:#2F5D8A;font-weight:500}
.card.mode{padding:30px 46px;font-size:54px;font-weight:600;border-radius:20px}
.card.say{padding:34px 46px;font-size:58px;font-weight:600;border-radius:32px 32px 8px 32px}
.card .hit{display:flex;align-items:baseline;gap:28px;font-size:50px}
.card .hit .kai{font-family:"Kaiti SC","STKaiti",serif;font-size:104px;line-height:1}
.card .hit .py{color:#2F5D8A;font-weight:500}
</style>
${mark}
<div class="top"><div class="tag"><span class="zh">${s.zh}</span><span class="en">${s.en}</span></div><h1>${s.head}</h1></div>
${body}
${s.extra || ""}`;
};

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); let n = 0;
  for (const s of SHOTS) {
    const f = path.join(__dirname, "_" + s.id + ".html"); fs.writeFileSync(f, page(s));
    await p.goto("file://" + f); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(OUT, s.id + ".png") }); fs.unlinkSync(f); n++;
  }
  await browser.close(); console.log("done", n);
})().catch((e) => { console.error(e); process.exit(1); });
