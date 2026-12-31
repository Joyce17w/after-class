// kewai 课外: the tutor's side. Loaded by index.html after sheet.js and platform.js.
(function(){
"use strict";

/* ---------- small helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const newId = p => p + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); };
const zhDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? m[1] + "年" + (+m[2]) + "月" + (+m[3]) + "日" : (iso || ""); };
const use = n => (window.claude && window.claude.use) ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
const tgt = ev => (ev.composedPath && ev.composedPath()[0]) || ev.target;
const CE = (() => { const d = document.createElement("div"); try { d.contentEditable = "plaintext-only"; } catch (e) {} return d.contentEditable === "plaintext-only" ? "plaintext-only" : "true"; })();

const LEVELS = {
  new: ["Complete beginner", "Complete beginner. Example sentences of 3 to 7 characters. No grammar jargon at all. Explain everything in the simplest words."],
  hsk1: ["Beginner (HSK 1)", "Beginner, around HSK 1. Example sentences up to about 8 characters, built from very common words. Explanations of one or two plain sentences."],
  hsk2: ["Elementary (HSK 2)", "Elementary, around HSK 2. Example sentences up to about 12 characters. Light grammar terms are fine if explained."],
  hsk3: ["Intermediate (HSK 3)", "Intermediate, around HSK 3. Natural everyday sentences. Short explanations of usage and contrast with similar words."],
  hsk4: ["Upper intermediate (HSK 4)", "Upper intermediate, around HSK 4. Natural, fuller sentences. Notes on register and near-synonyms are useful."],
  hsk5: ["Advanced (HSK 5–6)", "Advanced, HSK 5 to 6. Idiomatic, adult sentences. Notes may be partly in Chinese. Point out register, collocation and nuance."],
  heritage: ["Heritage speaker", "Heritage speaker: understands and speaks at home but reads and writes little. Don't over-explain everyday spoken meaning. Focus on the characters, reading, and where home speech differs from standard Mandarin."]
};
const PINYIN = { all: "Pinyin on everything", words: "Pinyin on new words only", none: "No pinyin", only: "Pinyin only, no characters (sījī)", numbers: "Tone numbers, no characters (si1ji1)" };
const noZh = s => kewaiNoZh(s && s.pinyin);      // this student learns by sound: sheets show pinyin where the characters would be
const PY_DEFAULT = { new: "all", hsk1: "all", hsk2: "all", hsk3: "words", hsk4: "words", hsk5: "none", heritage: "all" };
// A title that starts with its own date ("Tue, Nov 10: 比, 更") is shown without it wherever the date already sits beside it.
const bare = (t) => { const s = String(t || ""), r = s.replace(/^\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}月\d{1,2}[日号])(?:,?\s*\d{4})?\s*[:：\-–—|·,]\s*/i, "").trim(); return r || s.trim(); };
const ACCENTS = { ink: "#1F3A5F", red: "#A8322A", jade: "#1E6B57", plum: "#6B2F5B" };
const accentOf = (k) => (typeof k === "string" && Object.prototype.hasOwnProperty.call(ACCENTS, k) ? ACCENTS[k] : ACCENTS.ink);
const QUICK = { "Shorter": "Make the whole sheet shorter. Keep every word she taught, but cut explanations and sentences down.",
  "Simpler sentences": "Make the example sentences and practice questions simpler and shorter for this student.",
  "Harder": "Make the example sentences and practice questions a step harder for this student.",
  "More practice": "Add four more practice questions of different kinds on today's material.",
  "Warmer note": "Rewrite the opening note so it is warmer and more personal. Keep it short." };
const levelName = s => (s.levelUnset || !Object.prototype.hasOwnProperty.call(LEVELS, s.level) ? "Level not set yet" : LEVELS[s.level][0]);
const emptyReview = () => ({ title: "", note: "", vocab: [], sentences: [], builds: [], grammar: [], practice: [], homework: "" });

/* ---------- example shown until the first real sheet exists (never saved) ---------- */
const EX_STUDENT = { id: "ex-student", kind: "student", example: true, name: "Maya", level: "hsk1", script: "simplified", pinyin: "all", lang: "English",
  about: "Adult learner, travelling to Chengdu in spring. Likes food vocabulary.", memory: ["Forgets measure words", "Says 二 where it should be 两"] };
const EX_LESSON = { id: "ex-lesson", kind: "lesson", example: true, studentId: "ex-student", date: today(),
  rawNotes: "Maya today\n咖啡 杯 yao 热/冰\n多少钱\nwo yao yi bei re kafei\nliang not er!! 两杯",
  review: { title: "Ordering drinks",
    note: "We practised ordering drinks today. You got 两 right every time. 杯 dropped out a few times, so that is the thing to watch this week.",
    vocab: [
      { hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee", note: "" },
      { hanzi: "杯", pinyin: "bēi", meaning: "cup, glass", note: "measure word for drinks" },
      { hanzi: "要", pinyin: "yào", meaning: "to want", note: "" },
      { hanzi: "热", pinyin: "rè", meaning: "hot", note: "" },
      { hanzi: "冰", pinyin: "bīng", meaning: "iced; ice", note: "" },
      { hanzi: "多少钱", pinyin: "duōshao qián", meaning: "how much (money)", note: "" }
    ],
    sentences: [
      { hanzi: "我要一杯热咖啡。", pinyin: "Wǒ yào yì bēi rè kāfēi.", meaning: "I'd like a cup of hot coffee." },
      { hanzi: "一杯冰咖啡多少钱？", pinyin: "Yì bēi bīng kāfēi duōshao qián?", meaning: "How much is an iced coffee?" }
    ],
    grammar: [ { pattern: "number + 杯 + drink", explanation: "Chinese puts a measure word between the number and the thing. For anything in a cup or glass, use 杯. When you count two of something, say 两, not 二.",
      examples: [ { hanzi: "一杯咖啡", pinyin: "yì bēi kāfēi", meaning: "one coffee" }, { hanzi: "两杯茶", pinyin: "liǎng bēi chá", meaning: "two teas" } ] } ],
    practice: [
      { prompt: "Say in Chinese: I want two cups of hot tea.", answer: "我要两杯热茶。Wǒ yào liǎng bēi rè chá." },
      { prompt: "Ask how much one coffee is.", answer: "一杯咖啡多少钱？" },
      { prompt: "Fill in the missing word: 我要一＿＿冰咖啡。", answer: "杯" }
    ],
    homework: "Order your next coffee out loud in Chinese before you order it in English, even if only you can hear it." },
  check: [], nextIdeas: ["Add 大杯 / 小杯 and 加糖 / 不加糖", "Role-play paying: 一共…块"] };

/* ---------- state ---------- */
const docs = {};
const S = { openRow: "", moveAt: "", inbox: {}, calKey: "", move: "", addClass: false, sendPick: false, sent: "", portal: {}, ready: false, loadErr: false, mode: "", view: "today", forDate: "", q: "", fStudent: "", fKind: "", sheetBy: "", open: {}, studentId: null, lessonId: null, box: "", photos: [], forId: null,
  tryIt: false, imp: { text: "", files: [], forId: null, busy: null, result: null, err: "" }, adding: false, justAdded: null, confirm: null, busy: null, err: "", revise: "", prepTopic: "", practiceAsk: "", textOut: "", focusPath: "" };
const settings = () => docs.settings || (docs.settings = { kind: "settings", tutorName: "", brand: "", signoff: "", voice: "", lang: "English", accent: "ink" });
const students = () => Object.values(docs).filter(d => d.kind === "student").sort((a, b) => a.name.localeCompare(b.name));
// The Sheets page remembers how it was left (whose sheets, grouped how) and which sheets were opened last.
const SHEETS_KEY = "kewai-sheets";
const sheetPrefs = () => { try { const o = JSON.parse(localStorage.getItem(SHEETS_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } };
const keepSheetPrefs = patch => { try { localStorage.setItem(SHEETS_KEY, JSON.stringify(Object.assign(sheetPrefs(), patch))); } catch (e) {} };
const sawSheet = id => { const r = (Array.isArray(sheetPrefs().recent) ? sheetPrefs().recent : []).filter(x => x !== id); r.unshift(id); keepSheetPrefs({ recent: r.slice(0, 8) }); };
const showWho = () => requestAnimationFrame(() => { const el = document.querySelector('.whos [data-act="sheet-who"][aria-pressed="true"]:not([data-id=""])'); if (el) el.parentNode.scrollLeft = Math.max(0, el.offsetLeft - el.parentNode.offsetLeft - 60); });      // the chosen name is never off to the side
const allLessons = () => Object.values(docs).filter(d => d.kind === "lesson").sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
const lessonsOf = sid => allLessons().filter(d => d.studentId === sid);
const lastSheet = sid => lessonsOf(sid).find(l => !l.prep && !l.extra) || null;      // the sheet of the student's latest class: never an extra (a practice sheet, something sent between classes)
const studentOf = l => docs[l.studentId] || { id: "", name: "", level: (l.guess && l.guess.level) || "hsk1", script: (l.guess && l.guess.script) || "simplified", pinyin: "all", lang: "", memory: [] };
function tidy(d){
  if (d.kind === "student" && !Array.isArray(d.memory)) d.memory = [];
  // A plan in any saved shape opens, and nothing written in it is lost: every value is turned into text of the right kind
  // (a list is joined, an object gives its words), an item kept as plain text becomes an item, and a plan saved as a
  // list of steps or as plain text keeps them as its steps or its goal.
  if (d.kind === "lesson" && d.prep) {
    const txt = v => v == null || v === false ? "" : typeof v === "string" ? v : typeof v === "number" || v === true ? String(v)
      : Array.isArray(v) ? v.map(txt).filter(Boolean).join(", ") : typeof v === "object" ? Object.keys(v).map(k => txt(v[k])).filter(Boolean).join(" · ") : "";
    const pick = (o, ks) => { for (const k of ks) { const t = txt(o[k]); if (t) return t; } return ""; };
    const list = v => (Array.isArray(v) ? v.flat(4) : [v]).filter(x => x != null && x !== "" && txt(x) !== "");
    if (!isObj(d.plan)) d.plan = Array.isArray(d.plan) ? { goal: (d.review && d.review.note) || "", words: ((d.review && d.review.vocab) || []).map(x => isObj(x) ? Object.assign({}, x) : x), steps: d.plan, homework: (d.review && d.review.homework) || "" }
      : { goal: txt(d.plan) || (d.review && d.review.note) || "", words: ((d.review && d.review.vocab) || []).map(x => isObj(x) ? Object.assign({}, x) : x), homework: (d.review && d.review.homework) || "" };
    const P = d.plan;
    P.goal = txt(P.goal); P.homework = txt(P.homework);
    P.warmup = list(P.warmup).map(txt).filter(Boolean); P.watch = list(P.watch).map(txt).filter(Boolean);
    P.words = list(P.words).map(x => isObj(x) ? Object.assign(x, { hanzi: pick(x, ["hanzi", "word", "text"]) || txt(Object.assign({}, x, { pinyin: null, meaning: null, note: null })), pinyin: txt(x.pinyin), meaning: txt(x.meaning), note: txt(x.note) }) : { hanzi: txt(x), pinyin: "", meaning: "" });
    P.steps = list(P.steps).map(x => isObj(x) ? Object.assign(x, { minutes: Math.max(0, Math.round(+x.minutes) || 0), do: pick(x, ["do", "text", "step"]) || txt(Object.assign({}, x, { minutes: null, say: null })), say: txt(x.say) }) : { minutes: 0, do: txt(x), say: "" });
    P.patterns = list(P.patterns).map(x => isObj(x) ? Object.assign(x, { pattern: pick(x, ["pattern", "text"]) || txt(Object.assign({}, x, { how: null, examples: null })), how: txt(x.how),
      examples: list(x.examples).map(e => isObj(e) ? Object.assign(e, { hanzi: pick(e, ["hanzi", "text"]), pinyin: txt(e.pinyin), meaning: txt(e.meaning) }) : { hanzi: txt(e), pinyin: "", meaning: "" }) }) : { pattern: txt(x), how: "", examples: [] });
    if (d.check != null && !Array.isArray(d.check)) d.check = list(d.check).map(txt).filter(Boolean);
    else if (Array.isArray(d.check)) d.check = list(d.check).map(txt).filter(Boolean);
  }
  if (d.kind === "lesson") { d.review = Object.assign(emptyReview(), d.review); d.review.grammar.forEach(g => { if (!Array.isArray(g.examples)) g.examples = parseExamples(g.examples); }); }
  return d;
}

/* ---------- storage: private to the signed-in person; falls back to this browser ---------- */
let col = null; const q = {};
let savedText = "";
function setSaved(t){ savedText = t; const el = $("#saved"); if (el) el.textContent = t;
  // The line above lives in the desktop sidebar. On a phone a save that hasn't gone through shows as a strip above the tab bar.
  const b = $("#unsaved"); if (b) { const bad = !!t && t !== "Saved" && t !== "Saving…" && t !== "Saved on this device only"; b.hidden = !bad; b.textContent = bad ? t : ""; } }
function persistLocal(){ try { const out = {}; for (const k in docs) if (!docs[k].example) out[k] = docs[k]; localStorage.setItem("kehou", JSON.stringify(out)); } catch (e) {} }
function save(id){
  clsMemo = {};
  const d = docs[id]; if (!d || d.example) return;
  // After a failed load this page holds blanks, not the saved copy: writing them would wipe what is saved.
  if (S.loadErr) { setSaved("Not saved: your sheets haven't loaded. Use Try again first."); return; }
  if (!col) { persistLocal(); setSaved("Saved on this device only"); return; }
  const e = q[id] || (q[id] = {});
  setSaved("Saving…"); clearTimeout(e.t); e.t = setTimeout(() => flush(id), 700);
}
// Leaving the page (for a student's side, say) must not drop a save that was still waiting.
window.addEventListener("pagehide", () => { for (const id in q) if (q[id].t) { clearTimeout(q[id].t); q[id].t = 0; flush(id); } });
// A save still waiting its turn goes now: used before asking the server to act on what was just typed (an email, a rate).
const settle = id => { const e = q[id]; if (e && e.t) { clearTimeout(e.t); return flush(id); } return Promise.resolve(); };
async function flush(id){
  if (q[id]) q[id].t = 0;
  const e = q[id]; if (!docs[id]) return;
  if (e.writing) { e.again = true; return; }
  e.writing = true;
  let failed = false;
  try { await col.doc(id).set(JSON.parse(JSON.stringify(docs[id]))); e.failed = 0; }
  catch (err) { failed = true; e.failed = (e.failed || 0) + 1; e.full = !!(err && err.code === "quota_exceeded"); }
  e.writing = false;
  if (e.again) { e.again = false; flush(id); return; }
  // A save that failed is tried again by itself: soon, then less often, and at once when the connection returns.
  if (failed && !e.full) { clearTimeout(e.rt); e.rt = setTimeout(() => { if (q[id] && q[id].failed && !q[id].t) flush(id); }, Math.min(60000, 4000 * e.failed)); }
  const waiting = Object.keys(q).filter(k => q[k].failed && docs[k]);
  setSaved(e.full ? "Storage is full. Delete old sheets to keep saving." : waiting.length ? "Not saved yet. Check your connection; it will try again." : "Saved");
}
window.addEventListener("online", () => { for (const id in q) if (q[id].failed && !q[id].t && !q[id].writing && docs[id]) flush(id); });
// A newer kewai is live (fresh.js): its Reload sends any save still waiting, waits for it and for a sheet being written,
// and holds off while a save has failed, since a reload would lose that change.
if (window.kewaiFresh) kewaiFresh.hold = () => {
  for (const id in q) if (q[id].t) settle(id);
  if (Object.keys(q).some(k => q[k].failed && docs[k])) return "unsaved";
  return S.busy || Object.keys(q).some(k => q[k].t || q[k].writing) ? "wait" : "";
};
function remove(id){
  const d = docs[id]; delete docs[id]; if (!d || d.example) return;
  if (S.loadErr) return;
  if (!col) { persistLocal(); return; }
  if (q[id]) { clearTimeout(q[id].t); clearTimeout(q[id].rt); q[id].t = 0; q[id].failed = 0; }
  col.doc(id).delete().catch(() => setSaved("Couldn't delete. Check your connection."));
}
function dropExample(){ Object.keys(docs).forEach(k => { if (docs[k].example) delete docs[k]; }); if (S.forId && !docs[S.forId]) S.forId = null; }
// This site's own server, with the page's space (real or demo) attached, so a page never acts in the other one.
const net = (u, o) => (window.kehouLocal && window.kehouLocal.api ? window.kehouLocal.api(u, o) : fetch(u, Object.assign({ credentials: "same-origin", cache: "no-store" }, o)));
// A redraw that something in the background asked for waits while someone is typing, so it never empties the box under them.
const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || "") || a.isContentEditable || !!(a.shadowRoot && a.shadowRoot.activeElement)); };
let renderWaiting = false;
function renderSoon(){ if (typing()) { renderWaiting = true; return; } renderWaiting = false; render(); }
document.addEventListener("focusout", () => { if (renderWaiting) setTimeout(() => { if (renderWaiting && !typing()) { renderWaiting = false; render(); } }, 150); });
// Coming back to the app after a while: fetch what is saved now, so an old copy on this device is never saved over newer
// work done on another one. Skipped while anything here is unsaved, being typed, or being drafted.
let loadedAt = 0;
async function refreshDocs(){
  if (!col || S.mode !== "cloud" || S.loadErr || !S.ready || S.busy || typing() || Date.now() - loadedAt < 60000) return;
  if (Object.keys(q).some(k => q[k].t || q[k].writing || q[k].failed)) return;
  loadedAt = Date.now();
  try {
    const snap = await col.limit(1000).get(), seen = {};
    if (S.busy || typing() || Object.keys(q).some(k => q[k].t || q[k].writing || q[k].failed)) return;
    snap.docs.forEach(d => { seen[d.id] = 1; docs[d.id] = tidy(JSON.parse(JSON.stringify(d.data()))); });
    { const x = draftItems()[draftKey()]; if (S.view === "new" && x && (Number(x.at) || 0) > (S.boxAt || 0) && x.text !== S.box) S.box = x.text; }
    Object.keys(docs).forEach(k => { if (!seen[k] && !docs[k].example && k !== "settings") delete docs[k]; });
    if (S.studentId && !docs[S.studentId]) { S.studentId = null; if (S.view === "student") S.view = "students"; }
    if (S.lessonId && !docs[S.lessonId]) { S.lessonId = null; if (S.view === "lesson") S.view = "today"; }
    clsMemo = {}; aheadSync(); recvLoad(); renderSoon();
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshDocs(); });
async function load(){
  S.loadErr = false;
  try {
    const [db, user] = await Promise.all([use("db"), use("user")]);
    const me = user ? await user.id() : null;
    if (db && me) {
      col = db.collection("data/users/" + me);
      const snap = await Promise.race([col.limit(1000).get(), new Promise((_, rej) => setTimeout(() => rej({ code: "timeout" }), 10000))]);
      snap.docs.forEach(d => { docs[d.id] = tidy(JSON.parse(JSON.stringify(d.data()))); });
      S.mode = "cloud"; loadedAt = Date.now();
    }
  } catch (e) { if (col) S.loadErr = true; }
  if (!col) {
    S.mode = "local";
    try { const o = JSON.parse(localStorage.getItem("kehou") || "{}"); for (const k in o) docs[k] = tidy(o[k]); } catch (e) {}
  }
  if (!S.loadErr && !settings().noSample && !students().length && !allLessons().length) { docs[EX_STUDENT.id] = JSON.parse(JSON.stringify(EX_STUDENT)); docs[EX_LESSON.id] = JSON.parse(JSON.stringify(EX_LESSON)); }
  const back = new URLSearchParams(location.search).get("student");      // coming back from a student's side
  if (back && docs[back] && docs[back].kind === "student") { S.studentId = back; S.view = "student"; }
  if (back) history.replaceState(null, "", location.pathname);
  const tg = /^#talk-(.+)$/.exec(location.hash || ""); let tsid = ""; try { tsid = tg ? decodeURIComponent(tg[1]) : ""; } catch (e) {}
  if (tsid && docs[tsid] && docs[tsid].kind === "student") { S.view = "messages"; S.msgSid = tsid; talkOpen(tsid); }      // the link in "they wrote back" opens that conversation
  draftsFromDevice();
  S.ready = true; aheadSync(); render();
  if (portal()) {
    const get = u => net(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    get("api/bill").then(b => { if (b && (b.on || b.mercury || b.paypal)) { S.mail = !!b.on; S.mailWait = !!b.unverified; S.merc = !!b.mercury; S.pp = !!b.paypal; renderSoon(); recvLoad(); }
      if (b && (b.mercury || b.paypal)) get("api/bill?paid=1").then(p => { if (p && p.paid) { S.bankPaid = p.paid; renderSoon(); } }); });
    get("api/pay").then(p => { if (p && p.on) { S.card = true; S.paid = p.paid || {}; renderSoon(); } });
    get("api/trial").then(p => { if (p) { S.page = { slug: String(p.slug || ""), can: !!p.can, demo: p.why === "demo" }; renderSoon(); } });
    loadTalk();
    Promise.all([get("api/invite?student=_all"), get("api/calendar?link=1")]).then(([a, c]) => { if (a && a.notes) S.inbox = a.notes; if (a && isObj(a.activity)) S.activity = a.activity; if (c && c.k) S.calKey = c.k; renderSoon(); });
  }
}

/* ---------- drafting ---------- */
let sample = null, downloads = null, canPhoto = false;
use("sample").then(x => { sample = x; if (x) x.limits().then(l => { canPhoto = !!(l && l.images); }, () => {}); });
use("downloads").then(x => { downloads = x; });

function scrub(v){
  if (v == null) return "";
  return String(v).replace(/(?<=[A-Za-z0-9.,)]) ?[—–] ?(?=[A-Za-z(])/g, ", ").replace(/\*\*/g, "").trim();
}
function parseExamples(t){
  return String(t || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => { const p = l.split("|").map(x => x.trim()); return { hanzi: p[0] || "", pinyin: p[1] || "", meaning: p[2] || "" }; });
}
function normReview(r){
  r = r && typeof r === "object" ? r : {};
  const A = v => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
  const line = e => ({ hanzi: scrub(e.hanzi), pinyin: scrub(e.pinyin), meaning: scrub(e.meaning) });
  return { title: scrub(r.title), note: scrub(r.note),
    vocab: A(r.vocab).map(v => Object.assign(line(v), { note: scrub(v.note) })),
    sentences: A(r.sentences).map(line),
    builds: A(r.builds).map(b => ({ parts: A(b.parts).map(p => Object.assign(line(p), { label: scrub(p.label) })), meaning: scrub(b.meaning) })).filter(b => b.parts.length),
    grammar: A(r.grammar).map(g => ({ pattern: scrub(g.pattern), explanation: scrub(g.explanation), examples: A(g.examples).map(line) })),
    practice: A(r.practice).map(p => ({ prompt: scrub(p.prompt), answer: scrub(p.answer) })),
    homework: scrub(r.homework) };
}
const strList = v => Array.isArray(v) ? v.map(scrub).filter(Boolean).slice(0, 8) : [];
/* ---------- what a student missed in class ----------
   On a sheet the tutor taps the words, sentences and patterns that didn't stick. They are kept on the sheet as
   missed: { key: when it was marked }, with the keys a student's page gives its words ("w:咖啡") and sentences ("s:我要一杯咖啡。")
   (student.js: deck, sentences). The student's page puts them at the front of practice and brings them back a day later,
   then three, then a week (student.js: applyMissed). The list itself is never shown to the student. */
function missables(l, s){
  const r = l.review || {}, out = [], seen = {}, t = v => String(v || "").trim(), byEar = noZh(s);
  const add = (kind, key, label, title) => { if (key.length < 3 || key.length > 120 || seen[key]) return; seen[key] = 1; out.push({ kind, keys: [key], label, title: title || "" }); };
  (r.vocab || []).forEach(v => { const h = t(v.hanzi) || t(v.pinyin); if (h) add("word", "w:" + h, byEar ? t(v.pinyin) || h : h, t(v.meaning)); });
  // A sentence is practised by putting it back in order, which takes a meaning to show and three to twelve pieces.
  const sen = e => { const zh = t(e && e.hanzi), py = t(e && e.pinyin), h = zh || py, n = zh ? (zh.match(/[\p{L}\p{N}]/gu) || []).length : py.split(/\s+/).length;
    return !h || !t(e.meaning) || n < 3 || n > (zh ? 24 : 12) ? null : { key: "s:" + h, label: byEar ? py || h : h, title: t(e.meaning) }; };
  (r.sentences || []).forEach(e => { const x = sen(e); if (x) add("sentence", x.key, x.label, x.title); });
  (r.builds || []).forEach(b => { const B = kewaiBuild(b, s.pinyin), h = t(B.say || B.hanzi); if (h && B.meaning && B.parts.length >= 3 && B.parts.length <= 12) add("sentence", "s:" + h, t(byEar ? B.pinyin || B.hanzi : B.hanzi) || h, B.meaning); });
  // A pattern stands for its example sentences: marking it marks them all.
  (r.grammar || []).forEach(g => { const ks = (g.examples || []).map(sen).filter(Boolean).map(x => x.key).filter(k => k.length <= 120 && !seen[k]);
    if (t(g.pattern) && ks.length) { ks.forEach(k => { seen[k] = 1; }); out.push({ kind: "pattern", keys: ks, label: t(g.pattern), title: ks.length === 1 ? "Its example sentence" : "Its " + ks.length + " example sentences" }); } });
  return out;
}
const missedMap = l => (isObj(l.missed) ? l.missed : {});
const missedOn = (l, s) => missables(l, s).filter(x => x.keys.every(k => missedMap(l)[k]));
// What was marked on this student's recent sheets, in words, for the prompts that plan a class or write a practice sheet.
function missedLately(s, exceptId){
  const out = [], seen = {};
  lessonsOf(s.id).filter(l => !l.prep && !l.example && l.id !== exceptId).slice(0, 4).forEach(l => missedOn(l, s).forEach(x => { if (!seen[x.label] && out.length < 20) { seen[x.label] = 1; out.push(x.label + (x.kind === "word" && x.title ? " " + x.title : "")); } }));
  return out;
}
function missedCard(l, s){
  if (!portal() || !s.id || l.example || l.practice || l.extra) return "";
  const all = missables(l, s); if (!all.length) return "";
  const m = missedMap(l), name = esc(s.name || "this student"), on = x => x.keys.every(k => m[k]), n = all.filter(on).length;
  const row = (kind, head) => { const xs = all.map((x, i) => [x, i]).filter(p => p[0].kind === kind); return xs.length ? `<div class="chips" role="group" aria-label="${head}"><span class="hint">${head}</span>${xs.map(([x, i]) =>
    `<button class="pick${kind === "word" ? "" : " long"}" data-act="miss" data-id="${i}" aria-pressed="${on(x)}"${x.title ? ` title="${esc(x.title)}"` : ""}${kind === "pattern" ? "" : ` lang="zh"`}>${esc(cut(x.label, kind === "word" ? 14 : 22))}</button>`).join("")}</div>` : ""; };
  return `<div class="card" id="missed"><h2>What ${name} missed in class</h2>
    <p class="hint">Tap anything that didn't stick. It goes to the front of ${name}'s practice, then comes back a day later, then three, then a week, until it holds. ${name} never sees this list.</p>
    ${row("word", "Words")}${row("sentence", "Sentences")}${row("pattern", "Patterns")}
    ${n ? `<p class="hint" id="missed-n">${n} marked. ${l.shared ? `In ${name}'s practice now.` : `They start once this sheet is on ${name}'s side.`}</p>` : ""}</div>`;
}
function knownWords(sid, exceptId){
  const seen = new Set();
  lessonsOf(sid).slice().reverse().forEach(l => { if (l.id !== exceptId && !l.prep) (l.review.vocab || []).forEach(v => v.hanzi && seen.add(v.hanzi)); });
  return [...seen];
}
function tutorBlock(){
  const st = settings(), ref = allLessons().find(l => !l.example && !l.prep && l.review.note);
  return ["THE TUTOR", st.tutorName ? "Name: " + st.tutorName : "",
    st.voice ? "A sample of how she writes to students. Match its tone, sentence length, punctuation and warmth closely:\n\"\"\"\n" + st.voice + "\n\"\"\""
      : ref ? "The opening note on her most recent sheet, after her own edits. Match its tone and length:\n\"\"\"\n" + ref.review.note + "\n\"\"\""
      : "No writing sample yet. Write plainly and warmly, like a busy teacher writing by hand."].filter(Boolean).join("\n");
}
function studentLine(s, words){
  const k = knownWords(s.id, null).slice(-words);
  return ["- " + s.name + " | level " + (s.levelUnset ? "not set yet" : s.level) + " | " + (s.script === "traditional" ? "traditional" : "simplified") + " characters | explain in " + (s.lang || settings().lang || "English")
    + (noZh(s) ? " | DOES NOT READ CHARACTERS: learns by sound from pinyin" + (s.pinyin === "numbers" ? " written with tone numbers (si1ji1, neutral tone 0)" : "") + ". Still fill in every hanzi field (they are kept for the audio and never shown), but anywhere else you write Chinese for this student to read (note, explanations, practice questions and answers, homework) write it in pinyin" + (s.pinyin === "numbers" ? " with a tone number after each syllable, 0 for neutral" : " with tone marks") + ", never in characters. No exercises about reading or writing characters." : ""),
    s.about ? "  About: " + s.about : "",
    (s.likes && s.likes.length) ? "  Material this student asked for, from examples they sent. Include it on every sheet, made from this class's words, in whichever section fits (a sentence cut into labelled parts goes in builds, a kind of question goes in practice): " + s.likes.join(" | ") : "",
    (s.memory && s.memory.length) ? "  Remembered from earlier classes: " + s.memory.join("; ") : "",
    "  Words already taught: " + (k.length ? k.join(" ") : "(none recorded)")].filter(Boolean).join("\n");
}
const SHAPE = `{"student":{"name":"","isNew":false,"level":"one of: new, hsk1, hsk2, hsk3, hsk4, hsk5, heritage","script":"simplified or traditional"},
 "date":"YYYY-MM-DD of the class: today unless the notes say otherwise",
 "notesRead":"if photos were attached, a plain transcription of the language content you read from them, else empty",
 "learned":["0 to 3 short facts about this student worth remembering for future sheets, only what these notes show, such as: mixes up 在 and 再, and nothing already listed under Remembered from earlier classes"],
 "title":"short plain name for this lesson, such as Ordering drinks",
 "note":"1 to 3 sentences from the tutor to the student that open the sheet, mentioning something concrete from this class",
 "vocab":[{"hanzi":"","pinyin":"","meaning":"","note":"optional few words on usage, or empty"}],
 "sentences":[{"hanzi":"","pinyin":"","meaning":""}],
 "builds":[{"parts":[{"hanzi":"","pinyin":"","label":"what this part does in the sentence, one or two words in capitals in the explanation language: WHO, WHEN, WHERE, ACTION, WHAT, HOW MUCH and the like"}],"meaning":"the whole sentence in the explanation language"}],
 "grammar":[{"pattern":"","explanation":"","examples":[{"hanzi":"","pinyin":"","meaning":""}]}],
 "practice":[{"prompt":"","answer":""}],
 "homework":"one or two sentences, or empty",
 "check":["things the tutor should double-check before sending, only where the notes were ambiguous, illegible, or you had to guess"],
 "nextIdeas":["2 or 3 short ideas for the next class that build on this one"]}`;
const RULES = `HOW TO WRITE
- This is the tutor's own sheet. She will send it under her name and wants to change as little as possible. Write every word as she would.
- Short, direct sentences. Say "you". Be specific to this class and this student.
- Never use: em dashes, semicolons, emoji, bullet symbols, markdown, bold, headings inside fields.
- Never use stock praise or filler: no "Great job", "Well done", "Keep up the good work", "Let's dive in", "Remember that", "It's important to note", "feel free", "Happy studying", "journey", "delve", "master".
- At most one exclamation mark in the whole sheet, and only if her own writing uses them.
- Never mention how the sheet was prepared.
- Chinese must be natural, correct, and what a native speaker would actually say.
- Pinyin always has tone marks (nǐ hǎo, never ni3 hao3 or bare letters), with the usual textbook tone changes for 一 and 不. Fill every pinyin field.`;

function capturePrompt(text, chosen, hasPhotos){
  const st = settings(), list = students().filter(s => (!s.example || chosen === s) && !isTutor(s.name));
  const who = chosen ? studentLine(chosen, 300) : (list.length ? list.slice(0, 25).map(s => studentLine(s, list.length > 8 ? 40 : 100)).join("\n") : "(none yet: this is her first)");
  return [
    "A private Mandarin tutor has dumped her notes from one class, however she had them: typed fragments, a chat log pasted from the video call, photos of her handwritten page, or a mix. Work out who the class was with, then write the review sheet she gives that student afterwards.",
    "", "TODAY'S DATE: " + today(), "", tutorBlock(), "",
    "LEVELS", Object.keys(LEVELS).map(k => k + ": " + LEVELS[k][1]).join("\n"), "",
    chosen ? "THE CLASS WAS WITH" : "HER STUDENTS SO FAR", who, "",
    "HER NOTES", '"""', text || "(nothing typed: everything is in the photos)", '"""',
    hasPhotos ? "Photos of her notes are attached. Read all the handwriting, Chinese and otherwise. Where a character is hard to read, give your best reading and say so in check." : "",
    "", "STEP 1: WHO",
    chosen ? "She has said the class was with " + chosen.name + ". Set student.name to exactly that and isNew false. " + (chosen.levelUnset ? "Their level is not set yet: judge it from how hard this material is." : "Keep their level and characters.")
      : "- Look for the student's name in the notes: a heading, 'X today', or the speaker in a chat log who is not the tutor. The tutor is the person supplying the words, corrections and explanations, and the owner of the notes: never treat her as the student. If it is plausibly one of her students above, use that name exactly as listed, isNew false, and their level and characters.\n- A name that is not on the list is a new student: isNew true. Judge their level from how hard the material is and their characters from what the notes use.\n- No name anywhere: set name to \"\" and still write the sheet, judging level from the material.",
    "", "STEP 2: WHAT WAS TAUGHT",
    "- Keep only language content: words, phrases, sentences, patterns, corrections, and remarks about what the student found hard. In a chat log ignore greetings, scheduling, tech trouble, timestamps and links.",
    "- Fix obvious typos and toneless or misspelled pinyin. Where she wrote only pinyin or only a translation, work out the characters.",
    "", "STEP 3: THE SHEET",
    "- Write for this student's level and in their characters. Meanings and explanations go in the language listed for the student, or in " + (st.lang || "English") + " for a new one.",
    "- vocab: every word or phrase she taught, in the order taught, up to 24. Do not add words she did not teach.",
    "- sentences: 3 to 6. Use sentences from the notes first, corrected. Then add sentences that combine today's words with words this student has already been taught. Avoid other new words.",
    "- builds: a sentence cut into its parts in order, each part labelled, to show word order (我 WHO, 昨天 WHEN, 在咖啡店 WHERE, 见到了 ACTION, 她 WHO). Leave this empty unless the notes ask for it, the class was about word order, or what is written about this student says they want sentences broken down like this. Then 1 to 3, made from today's words, 3 to 6 parts each.",
    "- grammar: only patterns that are actually in the notes. 0 to 2, each with 2 examples. Explain the way a tutor would say it out loud.",
    "- practice: 4 to 8 questions on today's material only, mixed: say it in Chinese, say what it means, fill the gap (mark it ＿＿), answer a question about yourself, put words in order. Where it fits, build questions around what is known about this student. Every question has an answer.",
    "- Whatever the student struggled with, in these notes or remembered from earlier classes, gets more practice.",
    "", RULES, "",
    "Reply with only one JSON object in exactly this shape:", SHAPE
  ].filter(x => x !== "").join("\n");
}
const PLAN_SHAPE = `{"title":"short plain name for the class, such as At the pharmacy",
 "goal":"one sentence: what the student should be able to do by the end of this class",
 "warmup":["2 or 3 things to ask or go back over from earlier classes, with the actual words or questions to use"],
 "words":[{"hanzi":"","pinyin":"","meaning":"","note":"a few words on how to introduce it, or what to contrast it with, or empty"}],
 "patterns":[{"pattern":"","how":"how to explain it out loud to this student, in one or two sentences","examples":[{"hanzi":"","pinyin":"","meaning":""}]}],
 "steps":[{"minutes":10,"do":"what to do in this part of the class","say":"an actual question or prompt to use, in Chinese with pinyin, or empty"}],
 "watch":["mistakes this student is likely to make in this class and how to correct each one"],
 "homework":"what to set at the end, one or two sentences, or empty",
 "check":["anything she should decide before class, only if something was unclear"]}`;
const PLAN_RULES = `HOW TO WRITE
- These are her own teaching notes. Nobody else reads them. Write the way a teacher jots a plan for herself: short, concrete, no explaining why.
- Address her as "you" only where needed. No headings inside fields, no markdown, no bold, no em dashes, no semicolons, no emoji.
- No filler and no teaching theory. Every line is something to do, say, or look out for.
- Chinese must be natural, correct, and what a native speaker would actually say.
- Pinyin always has tone marks, with the usual textbook tone changes for 一 and 不. Fill every pinyin field.`;
function planContext(s){
  const past = lessonsOf(s.id).filter(l => !l.prep && !l.example).slice(0, 3);
  const ideas = (lastSheet(s.id) || {}).nextIdeas || [];
  return [tutorBlock(), "",
    "LEVELS", Object.keys(LEVELS).map(k => k + ": " + LEVELS[k][1]).join("\n"), "",
    "THE STUDENT", studentLine(s, 300), "",
    "RECENT CLASSES, NEWEST FIRST", past.length ? past.map(l => "- " + l.date + ": " + l.review.title + (l.extra ? ", extra practice sent between classes" : "") + " (" + l.review.vocab.map(v => v.hanzi).join(" ") + ")").join("\n") : "(none recorded)", "",
    missedLately(s).length ? "WHAT SHE MARKED AS MISSED IN RECENT CLASSES (it did not stick; worth coming back to)\n" + missedLately(s).map(x => "- " + x).join("\n") + "\n" : "",
    ideas.length ? "HER IDEAS FOR THIS CLASS, NOTED LAST TIME\n" + ideas.map(x => "- " + x).join("\n") + "\n" : ""];
}
function planPrompt(s, topic){
  return [
    "A private Mandarin tutor is getting ready for her next class with one student. Write her plan for that class: what to cover and how to run it. It is for her eyes only. The student never sees it.",
    "", "TODAY'S DATE: " + today(), ""].concat(planContext(s), [
    "WHAT SHE WANTS TO COVER", '"""', topic || "(she left this open: follow on from the most recent class and her ideas above, or pick a useful everyday topic that suits this student)", '"""', "",
    "THE PLAN",
    "- Pitch everything at this student's level and use their characters.",
    "- warmup: reuse words from earlier classes, especially what the student struggled with.",
    "- words: 8 to 14 new words or phrases for this topic that the student has not been taught, in the order to teach them.",
    "- patterns: 0 to 2 that this class needs and this level is ready for, each with 2 examples.",
    "- steps: 4 to 7, in order, with rough minutes that add up to about an hour unless she said otherwise. Say what to do. Where it helps, give the exact question or prompt to use.",
    "- Build activities around what is known about this student: their reasons for learning, their interests, their life.",
    "- watch: 2 to 4, specific to this student and this material.",
    "", PLAN_RULES, "",
    "Reply with only one JSON object in exactly this shape:", PLAN_SHAPE]).filter(x => x !== "").join("\n");
}
function replanPrompt(l, s, ask){
  return [
    "A private Mandarin tutor is editing her own plan for an upcoming class. Change the plan as she asks and return the whole plan.",
    ""].concat(planContext(s), [
    "THE PLAN NOW (JSON)", JSON.stringify(Object.assign({ title: l.review.title }, l.plan)), "",
    "WHAT SHE WANTS CHANGED", '"""', ask, '"""', "",
    "Change only what she asked for. Keep everything else word for word.", "", PLAN_RULES, "",
    "Reply with only one JSON object in exactly this shape:", PLAN_SHAPE]).filter(x => x !== "").join("\n");
}
function normPlan(o){
  o = o && typeof o === "object" ? o : {};
  const A = v => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
  const line = e => ({ hanzi: scrub(e.hanzi), pinyin: scrub(e.pinyin), meaning: scrub(e.meaning) });
  return { goal: scrub(o.goal), warmup: strList(o.warmup),
    words: A(o.words).map(v => Object.assign(line(v), { note: scrub(v.note) })).filter(v => v.hanzi),
    patterns: A(o.patterns).map(g => ({ pattern: scrub(g.pattern), how: scrub(g.how), examples: A(g.examples).map(line) })).filter(g => g.pattern),
    steps: A(o.steps).map(x => ({ minutes: Math.max(0, Math.round(+x.minutes) || 0), do: scrub(x.do), say: scrub(x.say) })).filter(x => x.do).slice(0, 10),
    watch: strList(o.watch), homework: scrub(o.homework) };
}
function setPlan(l, out){
  l.plan = normPlan(out);
  const title = scrub(out && out.title) || l.review.title;
  l.review = Object.assign(emptyReview(), { title, vocab: l.plan.words.map(w => Object.assign({}, w)) });
  l.check = strList(out && out.check);
}
async function prep(sid){
  const s = docs[sid]; if (!s) return;
  if (!sample) { S.err = NOAI; render(); return; }
  const topic = S.prepTopic.trim(), ctl = new AbortController(); S.busy = { prep: sid, ctl }; S.err = ""; render();
  try {
    const out = await sample.json(planPrompt(s, topic), { signal: ctl.signal, cache: false, onText: prog }) || {};
    const l = { id: newId("l"), kind: "lesson", prep: true, studentId: s.id, date: today(), rawNotes: topic, review: emptyReview(), nextIdeas: [], created: Date.now() };
    if (S.planFor && S.planFor.split("|")[0] === s.id) l.forClass = S.planFor;
    setPlan(l, out);
    if (!l.review.title) l.review.title = topic.slice(0, 40) || "Next class";
    if (s.example) l.example = true;
    docs[l.id] = l; save(l.id);
    S.prepTopic = ""; S.replanFor = null; S.planFor = ""; S.lessonId = l.id; S.view = "lesson"; S.revise = "";
  } catch (e) { fail(e); }
  S.busy = null; render(); if (S.view === "lesson") window.scrollTo(0, 0);
}
async function replan(l, ask){
  if (!sample) { S.err = NOAI; render(); return; }
  const s = studentOf(l), ctl = new AbortController(); S.busy = { id: l.id, ctl }; S.err = ""; render(); let changed = "";
  try {
    const out = await sample.json(ask ? replanPrompt(l, s, ask) : planPrompt(s, l.rawNotes), { signal: ctl.signal, cache: false, onText: prog });
    changed = JSON.stringify(l); setPlan(l, out); S.revise = ""; save(l.id);
  } catch (e) { changed = ""; fail(e); }
  S.busy = null; render(); rewritten(l, changed, "Plan");
}
function planText(l){
  const P = l.plan, s = studentOf(l), out = [l.review.title, [s.name, fmtDate(l.date)].filter(Boolean).join(", "), ""];
  const sec = (h, rows) => { if (rows.length) out.push(h, ...rows, ""); };
  if (P.goal) out.push("Goal: " + P.goal, "");
  sec("Running order", P.steps.map((x, i) => (i + 1) + ". " + (x.minutes ? x.minutes + " min. " : "") + x.do + (x.say ? "\n   " + x.say : "")));
  sec("Warm-up", P.warmup.map(x => "- " + x));
  sec("New words", P.words.map(w => w.hanzi + "  " + w.pinyin + "  " + w.meaning + (w.note ? "  (" + w.note + ")" : "")));
  sec("Patterns", P.patterns.map(g => g.pattern + "\n   " + g.how + g.examples.map(e => "\n   " + e.hanzi + "  " + e.pinyin + "  " + e.meaning).join("")));
  sec("Watch for", P.watch.map(x => "- " + x));
  if (P.homework) out.push("Homework: " + P.homework);
  return out.join("\n").trim();
}
/* ---------- a practice sheet: no class and no notes, written from what the student has already been taught.
   Something to send between classes, or to a student who has not had one for a while. It is kept as an extra
   (like "Extra practice"), so it never stands in for a class's own sheet, and nothing about it is billed. ---------- */
const PRACTICE_SHAPE = `{"title":"short plain name for what this sheet goes back over, such as Café words again",
 "note":"1 to 3 sentences from the tutor to the student that open the sheet",
 "vocab":[{"hanzi":"","pinyin":"","meaning":"","note":"optional few words on usage, or empty"}],
 "sentences":[{"hanzi":"","pinyin":"","meaning":""}],
 "builds":[{"parts":[{"hanzi":"","pinyin":"","label":"what this part does in the sentence, one or two words in capitals in the explanation language: WHO, WHEN, WHERE, ACTION, WHAT, HOW MUCH and the like"}],"meaning":"the whole sentence in the explanation language"}],
 "grammar":[{"pattern":"","explanation":"","examples":[{"hanzi":"","pinyin":"","meaning":""}]}],
 "practice":[{"prompt":"","answer":""}],
 "homework":"one or two sentences, or empty",
 "check":["things the tutor should double-check before sending: each word on the sheet she has not taught this student, and anything you had to guess"]}`;
// When a student was last taught: their latest class sheet or their latest class on the schedule, whichever is later.
// The schedule is read as far back as Home goes on asking about a quiet student (QUIET_MAX), so the date holds still.
const lastClassOf = s => { const now = new Date(), l = lessonsOf(s.id).find(x => !x.prep && !x.extra && okDay(x.date) && x.date <= today()), c = classesM(-QUIET_MAX, 0).filter(x => x.s.id === s.id && !x.off && x.end <= now).pop();
  return [l ? l.date : "", c ? c.date : ""].sort().pop(); };
const daysSince = iso => (okDay(iso) ? Math.max(0, dayNo(today()) - dayNo(iso)) : null);
const agoWords = n => (n === 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? n + " days ago" : n < 60 ? Math.round(n / 7) + " weeks ago" : Math.round(n / 30) + " months ago");
function practicePrompt(s, ask, exceptId){
  const past = lessonsOf(s.id).filter(l => !l.prep && l.id !== exceptId), known = knownWords(s.id, exceptId || null), last = lastClassOf(s), gap = daysSince(last), nx = nextOf(s), asked = [];
  past.slice(0, 4).forEach(l => (l.review.practice || []).forEach(p => { if (p.prompt && asked.length < 30) asked.push(cut(String(p.prompt).replace(/\s+/g, " "), 90)); }));
  const sheetLine = l => "- " + (l.date || "no date") + ": " + (l.review.title || "Untitled") + (l.extra ? " (extra practice, not a class)" : "")
    + "\n  Words: " + (l.review.vocab.filter(v => v.hanzi).map(v => v.hanzi + (v.meaning ? " " + v.meaning : "")).join(", ") || "(none)")
    + (l.review.grammar.some(g => g.pattern) ? "\n  Patterns: " + l.review.grammar.map(g => g.pattern).filter(Boolean).join(" | ") : "")
    + (l.review.sentences.some(x => x.hanzi) ? "\n  Sentences: " + l.review.sentences.map(x => x.hanzi).filter(Boolean).join(" ") : "");
  return [
    "A private Mandarin tutor wants to give one student a practice sheet between classes. There was no class and she has no notes. Write the sheet from what this student has already been taught, so they keep practising and come back to class without having lost it.",
    "", "TODAY'S DATE: " + today(), "", tutorBlock(), "",
    "LEVELS", Object.keys(LEVELS).map(k => k + ": " + LEVELS[k][1]).join("\n"), "",
    "THE STUDENT", studentLine(s, 300),
    last ? "  Last class: " + last + (gap > 1 ? " (" + gap + " days ago)" : "") : "  No class recorded yet.",
    nx ? "  Next class: " + nx.date + " (" + DAYS[nx.d.getDay()] + ")" : "  No next class booked.", "",
    "THEIR SHEETS SO FAR, NEWEST FIRST", past.length ? past.slice(0, 6).map(sheetLine).join("\n") : "(none yet)", "",
    missedLately(s, exceptId).length ? "WHAT SHE MARKED AS MISSED IN RECENT CLASSES (lean towards these)\n" + missedLately(s, exceptId).map(x => "- " + x).join("\n") + "\n" : "",
    asked.length ? "QUESTIONS ALREADY ASKED ON RECENT SHEETS\n" + asked.map(x => "- " + x).join("\n") + "\n" : "",
    "WHAT SHE ASKED FOR", '"""', ask || "(she left this open: a mix of what this student has learned so far)", '"""', "",
    "THE SHEET",
    "- Write for this student's level and in their characters. Meanings and explanations go in the language listed for the student.",
    known.length
      ? "- vocab: " + (known.length < 8 ? "every word already taught (there are only " + known.length + ")" : "8 to 14 words to go back over, all chosen from the words already taught") + ". Lean towards what the student found hard and towards words from older sheets they have not seen for a while, with a few recent ones. Put words that belong together next to each other. Do not add words she has not taught, unless she asks for new ones above: then at most 6, and name each new word in check."
      : "- vocab: nothing is recorded as taught yet. Choose 8 to 12 everyday words that suit this level and what is known about this student, and build the whole sheet from them. Say in check that these words are new to the student.",
    "- sentences: 4 to 6 new sentences made from words already taught, about things this student would really say. The plainest words anyone at this level knows (我, 你, 是, 不, 有, numbers) may hold them together even if no sheet lists them. Do not copy sentences from earlier sheets.",
    "- builds: a sentence cut into its parts in order, each part labelled, to show word order (我 WHO, 昨天 WHEN, 在咖啡店 WHERE, 见到了 ACTION, 她 WHO). Leave this empty unless she asks for it, or what is written about this student says they want sentences broken down like this. Then 1 to 3, 3 to 6 parts each.",
    "- grammar: 0 to 2 patterns from earlier sheets that are worth going back over, each with 2 new examples. No pattern the student has not met.",
    "- practice: 6 to 10 questions, mixed: say it in Chinese, say what it means, fill the gap (mark it ＿＿), answer a question about yourself, put words in order. Start with easy ones, so the sheet feels doable to someone who has not practised lately. Where it fits, build questions around what is known about this student. Do not repeat a question already asked. Every question has an answer.",
    "- Whatever the student struggled with, as remembered from earlier classes, gets more practice.",
    "- homework: one small thing they can do on their own in a few minutes with these words, or empty.",
    "- note: say what this sheet goes back over, in her voice. Never mention a class that did not happen, never say how long it has been since the last class, and never make the student feel behind." + (nx ? " You may say she will see them at their next class." : ""),
    "- What she asked for comes first. Where it differs from the lines above, do as she says.",
    "", RULES.replace("this class and this student", "this student"), "",
    "Reply with only one JSON object in exactly this shape:", PRACTICE_SHAPE
  ].filter(x => x !== "").join("\n");
}
// A practice sheet whose words are not all ones the student was taught (a first sheet, or new words she asked for)
// heads them plainly as "Words", not as words to go back over.
function markNewWords(l){ const known = new Set(knownWords(l.studentId, l.id)); if (l.review.vocab.some(v => v.hanzi && !known.has(v.hanzi))) l.newWords = true; else delete l.newWords; }
async function practice(sid){
  const s = docs[sid]; if (!s || s.kind !== "student") return;
  if (!sample) { S.err = NOAI; render(); return; }
  // One draft at a time from here: a second would take over Stop and the progress line of the first.
  if (S.busy) { toast("Something else is still being written. Wait for it, or stop it first."); return; }
  let opened = false;
  const ask = S.practiceAsk.trim(), ctl = new AbortController(); S.busy = { practice: sid, ctl }; S.err = ""; render();
  try {
    const out = await sample.json(practicePrompt(s, ask), { signal: ctl.signal, cache: false, onText: prog }) || {};
    const l = { id: newId("l"), kind: "lesson", extra: true, practice: true, shared: false, studentId: s.id, date: today(), rawNotes: "", ask, review: normReview(out), check: strList(out.check), nextIdeas: [], created: Date.now() };
    if (!l.review.title) l.review.title = "Practice";
    if (s.example) l.example = true;
    markNewWords(l);
    docs[l.id] = l; save(l.id); sawSheet(l.id);
    // It opens only if she is still waiting for it here. Gone to another page meanwhile, she is told and left where she is.
    if (S.view === "practice" && S.studentId === sid) { S.practiceAsk = ""; S.lessonId = l.id; S.view = "lesson"; S.tryIt = false; S.revise = ""; opened = true; }
    else toast((s.name ? s.name + "'s" : "The") + " practice sheet is ready. It is with their sheets.");
  } catch (e) { fail(e); }
  S.busy = null; render(); if (opened) window.scrollTo(0, 0);
}
function revisePrompt(lesson, student, ask){
  return [
    "A private Mandarin tutor is editing the review sheet she gives a student after class. Change the sheet as she asks and return the whole sheet.",
    "", tutorBlock(), "", "LEVELS", Object.keys(LEVELS).map(k => k + ": " + LEVELS[k][1]).join("\n"), "",
    "THE STUDENT", student.name ? studentLine(student, 300) : "Level " + student.level + ", " + student.script + " characters.", "",
    "HER NOTES FROM CLASS", '"""', lesson.rawNotes || (lesson.practice ? "(none: this is a practice sheet she sends between classes, made from what the student was already taught" + (lesson.ask ? ". She asked for: " + lesson.ask : "") + ")" : "(none)"), '"""', "",
    "THE SHEET NOW (JSON)", JSON.stringify(lesson.review), "",
    "WHAT SHE WANTS CHANGED", '"""', ask, '"""', "",
    "Change only what she asked for. Keep everything else word for word.", "", RULES, "",
    "Reply with only one JSON object with these keys: title, note, vocab, sentences, grammar, practice, homework. Same shapes as the sheet above."
  ].join("\n");
}
const ERR = { not_granted: "Drafting is turned off for this page. Allow it in the page's Permissions menu.",
  sampling_disabled: "Drafting isn't available on this account.",
  rate_limited: "Too many requests just now. Wait a minute and try again.",
  invalid_json: "The draft came back garbled. Try again.",
  prompt_too_large: "That's too much for one go. Split it into two classes.",
  images_unavailable: "Photos can't be read in this view. Type or paste the notes instead.",
  image_rejected: "That photo couldn't be read. Try a clearer one, or type the notes.",
  refused: "Couldn't draft from these notes. Try rewording them.",
  no_key: "Drafting isn't available right now. Try again later.",
  bad_key: "Anthropic doesn't recognise the saved API key. It may have been deleted or copied incompletely. Paste a new one in Settings, under This device.",
  key_denied: "The saved API key isn't allowed to do this. Check the key at console.anthropic.com.",
  no_credit: "The API account is out of credit. Top it up at console.anthropic.com.",
  offline: "No connection. Drafting needs the internet.",
  unverified: "AI drafting starts once you confirm your email: open the link kewai emailed you, or send it again from the note at the bottom of the page.",
  busy: "Two drafts are already being written. Try again when one is done." };
const prog = u => { const el = $("#prog"); if (el) el.textContent = Math.round(u.text.length / 6) + " words so far"; };
// Signed in, the drafting key lives on the server, so there is nothing for the person to paste or top up.
const ERR_CLOUD = { no_key: 1, bad_key: 1, key_denied: 1, no_credit: 1 };
const fail = e => { if (!e || e.code !== "cancelled") S.err = e && e.code === "daily_limit" ? "That's all the drafting for today. It opens again tomorrow." : e && e.code === "month_limit" ? "That's all the AI drafting for this month. It opens again on the 1st. You can still write sheets yourself." : e && S.mode === "cloud" && ERR_CLOUD[e.code] ? "Drafting isn't available right now. Your notes are still here; try again later." : (e && ERR[e.code]) || "Couldn't finish the draft. Try again."; };
const NOAI = "Drafting isn't available in this view. Reload the page and try again.";

function nameIn(text, name){
  if (!name) return false;
  if (/[^\x00-\x7f]/.test(name)) return text.includes(name);
  return new RegExp("(^|[^A-Za-z])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^A-Za-z])", "i").test(text);
}
function mentions(text, name){
  if (!name) return false;
  const first = String(name).trim().split(/\s+/)[0];
  return nameIn(text, String(name).trim()) || (first.length > 1 && nameIn(text, first));
}
function isTutor(name){
  const t = (settings().tutorName || "").trim().toLowerCase(), n = String(name || "").trim().toLowerCase();
  if (!t || !n) return false;
  return n === t || n.split(/\s+/)[0] === t.split(/\s+/)[0];
}
function sameFact(a, b){
  const cj = s => new Set(String(s).match(/[㐀-鿿]/g) || []);
  const A = cj(a), B = cj(b);
  if (A.size || B.size) {
    if (!A.size || !B.size) return false;
    let n = 0; A.forEach(c => { if (B.has(c)) n++; });
    return n / Math.min(A.size, B.size) >= 0.8;
  }
  const w = s => new Set(String(s).toLowerCase().match(/[a-z]{3,}/g) || []);
  const X = w(a), Y = w(b); if (!X.size || !Y.size) return false;
  let m = 0; X.forEach(t => { if (Y.has(t)) m++; });
  return m / Math.min(X.size, Y.size) >= 0.7;
}
function remember(s, learned){
  if (!Array.isArray(s.memory)) s.memory = [];
  strList(learned).slice(0, 3).forEach(x => { if (!s.memory.some(m => sameFact(m, x))) s.memory.push(x); });
  s.memory = s.memory.slice(-15); save(s.id);
}
/* ---------- class notes: saved as they are typed ---------- */
// Notes for a sheet are kept per class (student and day) in one record, "drafts", saved to the account like everything
// else, and copied on this device at once. Closing the app, a reload, or opening another class never loses them.
// A draft goes when its sheet is made, or when the tutor discards it. Photos are not kept: they stay only while the page is open.
// The copy on this device is kept per account ("kewai-drafts:<account>"), so notes written while one tutor was signed in
// are never put into another tutor's account on the same browser. (Without a server, there is no account: "kewai-drafts".)
const DRAFTS_LOCAL = "kewai-drafts";
const draftsHere = () => { const w = window.kewaiWho ? window.kewaiWho() : ""; return w ? DRAFTS_LOCAL + ":" + w : portal() ? "" : DRAFTS_LOCAL; };
const draftKey = () => (S.forId || "") + "|" + (S.forDate || "");
const draftItems = () => (docs.drafts && isObj(docs.drafts.items) ? docs.drafts.items : {});
function draftsDoc(){ const d = docs.drafts; if (!d || d.kind !== "drafts" || !isObj(d.items)) docs.drafts = { id: "drafts", kind: "drafts", items: d && isObj(d.items) ? d.items : {} }; return docs.drafts; }
const draftList = () => { const it = draftItems(); return Object.keys(it).map(k => Object.assign({ key: k }, it[k])).filter(x => typeof x.text === "string" && x.text.trim()).sort((a, b) => (b.at || 0) - (a.at || 0)); };
const draftMirror = () => { const k = draftsHere(); if (!k) return; try { localStorage.setItem(k, JSON.stringify(draftItems())); } catch (e) {} };
function keepDraft(){
  const d = draftsDoc(), k = draftKey(), text = String(S.box || "");
  if (S.draftFrom && S.draftFrom !== k) delete d.items[S.draftFrom];      // the notes moved to another student or day
  if (text.trim()) d.items[k] = { text: text.slice(0, 100000), forId: S.forId || "", forDate: S.forDate || "", at: Date.now() }; else delete d.items[k];
  S.draftFrom = k; S.boxAt = Date.now(); draftMirror(); save("drafts");
}
function dropDraft(k){ const d = draftsDoc(); if (!d.items[k]) return; delete d.items[k]; draftMirror(); save("drafts"); }
// Opens the notes for one class: what was already written for it, or else the starting lines it was given.
function openNotes(forId, forDate, prefill){
  S.forId = forId || null; S.forDate = forDate || ""; const x = draftItems()[draftKey()];
  S.box = x && x.text ? x.text : (prefill || ""); S.draftFrom = draftKey(); S.view = "new"; S.focusBox = true; window.scrollTo(0, 0);
}
// On opening the app: anything this device wrote that never reached the account (the app closed first) is put back.
function draftsFromDevice(){
  const k = draftsHere(); if (!k) return;
  let mine = {}; try { mine = JSON.parse(localStorage.getItem(k) || "{}"); } catch (e) {} if (!isObj(mine)) mine = {};
  // Notes kept before copies were kept per account were the first tutor's (kewai had one tutor then): theirs alone.
  if (k === DRAFTS_LOCAL + ":tutor") { try { const old = JSON.parse(localStorage.getItem(DRAFTS_LOCAL) || "{}"); if (isObj(old)) Object.keys(old).forEach(x => { if (!mine[x]) mine[x] = old[x]; }); localStorage.removeItem(DRAFTS_LOCAL); } catch (e) {} }
  const it = draftItems(); let changed = false;
  Object.keys(mine).forEach(k => { const x = mine[k]; if (isObj(x) && typeof x.text === "string" && x.text.trim() && (!it[k] || (Number(x.at) || 0) > (Number(it[k].at) || 0))) { draftsDoc().items[k] = x; changed = true; } });
  if (changed) save("drafts");
}
const draftWho = x => { const s = x.forId && docs[x.forId]; return s ? s.name : ""; };
const draftWhen = x => (x.forDate ? (x.forDate === today() ? "today" : fmtDate(x.forDate)) : "");
const draftLine = x => cut(String(x.text).split("\n").map(t => t.trim()).filter(Boolean).slice(0, 2).join(" · "), 70);

async function make(){
  const text = S.box.trim(), photos = S.photos.map(p => p.blob), dk = draftKey();
  if (!text && !photos.length) { S.err = "Put your notes in the box first, or add a photo of them."; render(); return; }
  if (!sample) { S.err = NOAI; render(); return; }
  let chosen = S.forId ? docs[S.forId] : null;
  if (!chosen) { const hits = students().filter(s => !isTutor(s.name) && mentions(text, s.name)); if (hits.length === 1) chosen = hits[0]; }
  const ctl = new AbortController(); S.busy = { home: true, ctl }; S.err = ""; render();
  try {
    const opts = { signal: ctl.signal, cache: false, onText: prog }; if (photos.length) opts.images = photos;
    const out = await sample.json(capturePrompt(text, chosen, photos.length > 0), opts) || {};
    const g = out.student && typeof out.student === "object" ? out.student : {};
    const guess = { level: LEVELS[g.level] ? g.level : "hsk1", script: g.script === "traditional" ? "traditional" : "simplified" };
    const seen = text + "\n" + scrub(out.notesRead);
    let s = chosen, isNew = false, name = scrub(g.name);
    if (name && (isTutor(name) || !mentions(seen, name))) name = "";
    if (!s && name) s = students().find(x => !x.example && x.name.toLowerCase() === name.toLowerCase());
    if (!s && name) { dropExample(); isNew = true;
      s = docs[newId("s")] = usualBill({ kind: "student", name, level: guess.level, script: guess.script, pinyin: PY_DEFAULT[guess.level], lang: settings().lang || "English", about: "", memory: [] });
      s.id = Object.keys(docs).find(k => docs[k] === s); save(s.id); }
    if (!s || !s.example) dropExample();
    if (s && s.levelUnset) { s.level = guess.level; if (!s.pinyinSet) s.pinyin = PY_DEFAULT[s.level]; delete s.levelUnset; save(s.id); }
    const l = { id: newId("l"), kind: "lesson", studentId: s ? s.id : "", date: S.forDate || (/^\d{4}-\d{2}-\d{2}$/.test(out.date) ? out.date : today()),
      rawNotes: [text, scrub(out.notesRead) ? "[From the photo]\n" + scrub(out.notesRead) : ""].filter(Boolean).join("\n\n"),
      review: normReview(out), check: strList(out.check), nextIdeas: strList(out.nextIdeas), guess, isNew, created: Date.now() };
    if (!l.review.title) l.review.title = "Class review";
    if (s && s.example) l.example = true;
    docs[l.id] = l; save(l.id);
    if (s) remember(s, out.learned);
    S.photos.forEach(p => URL.revokeObjectURL(p.url));
    sawSheet(l.id); dropDraft(dk); S.draftFrom = ""; S.box = ""; S.photos = []; S.forId = null; S.forDate = ""; S.lessonId = l.id; S.view = "lesson"; S.tryIt = false;
  } catch (e) { fail(e); }
  S.busy = null; render(); if (S.view === "lesson") window.scrollTo(0, 0);
}
// After a rewrite the page goes back to the top, where the change shows, and the version before it can be had back.
function rewritten(l, before, what){ if (!before || S.lessonId !== l.id || S.view !== "lesson") return; window.scrollTo(0, 0);
  toastUndo(what + " rewritten.", () => { if (docs[l.id] !== l) return; restore(l, before); save(l.id); render(); toast("The earlier version is back."); }, 20000); }
async function redo(lesson, ask){ let changed = "";
  if (!sample) { S.err = NOAI; render(); return; }
  const s = studentOf(lesson), ctl = new AbortController(); S.busy = { id: lesson.id, ctl }; S.err = ""; render();
  try {
    const out = await sample.json(ask ? revisePrompt(lesson, s, ask) : lesson.practice && s.id ? practicePrompt(s, lesson.ask || "", lesson.id) : capturePrompt(lesson.rawNotes, s.id ? s : null, false), { signal: ctl.signal, cache: false, onText: prog });
    const title = lesson.review.title, before = JSON.stringify(lesson); lesson.review = normReview(out); changed = before; if (!lesson.review.title) lesson.review.title = title; if (lesson.practice) markNewWords(lesson);
    if (ask) S.revise = ""; else { lesson.check = strList(out && out.check); lesson.nextIdeas = strList(out && out.nextIdeas); }
    save(lesson.id);
  } catch (e) { fail(e); }
  S.busy = null; render(); rewritten(lesson, changed, "Sheet");
}
const filling = new WeakSet();
async function autofill(path){
  const l = docs[S.lessonId]; if (!sample || !l) return;
  const p = path.split("."); p.pop(); const find = () => p.reduce((t, k) => t && t[k], l); const row = find();
  if (!row || !row.hanzi || row.pinyin || row.meaning || filling.has(row)) return;
  filling.add(row);
  try {
    const out = await sample.json('Mandarin text from a tutor\'s review sheet titled "' + l.review.title + '": "' + row.hanzi + '"\nGive its pinyin with tone marks and a short meaning in ' + (studentOf(l).lang || settings().lang || "English") + ', the way a tutor would gloss it.\nReply with only JSON: {"pinyin":"","meaning":""}', { modelTier: "quick" });
    if (!row.pinyin) row.pinyin = scrub(out && out.pinyin);
    if (!row.meaning) row.meaning = scrub(out && out.meaning);
    save(l.id);
    const root = $("#pv") && $("#pv").shadowRoot;
    if (root && find() === row) ["pinyin", "meaning"].forEach(k => { const el = root.querySelector('[data-e="' + p.join(".") + "." + k + '"]'); if (el && root.activeElement !== el) el.textContent = row[k]; });
  } catch (e) {}
  filling.delete(row);
}
async function shrinkImg(f){
  let blob = null;
  try { const bmp = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)); } catch (e) {}
  if (!blob && /jpeg|png|webp/.test(f.type)) blob = f;
  return blob;
}
// A picture a student sent as "more like this": read once into a short description of the kind of material, which
// is kept on their profile (the picture is not) and goes into every later draft for them.
async function addLike(files){
  const s = docs[S.studentId], f = files.find(x => /^image\//.test(x.type)); if (!s || !f || S.likeBusy) return;
  if (!sample) { S.likeErr = NOAI; render(); return; }
  S.likeErr = ""; S.likeBusy = true; render();
  try {
    const blob = await shrinkImg(f); if (!blob) throw { code: "image_rejected" };
    const out = await sample.json(`A student of Mandarin sent their tutor this picture as an example of the kind of exercise or study material they would like on their review sheets.
In one or two plain sentences, describe the kind of material and how it is laid out, so that more like it can be made from other words: what it shows, how it is arranged, what is labelled.
Describe the format, not this example's own words or sentence. Write in English with no Chinese characters, no dashes, no semicolons.
If the picture is not study material at all, leave kind empty.
Reply with only JSON: {"kind":""}`, { images: [blob], cache: false }) || {};
    const kind = scrub(out.kind).slice(0, 300);
    if (!kind) S.likeErr = "Couldn't tell what kind of material that is. Type it in a few words instead.";
    else { s.likes = (s.likes || []).concat(kind).slice(-8); save(s.id); }
  } catch (e) { S.likeErr = e && e.code === "image_rejected" ? "Couldn't open that picture. Try a JPEG or PNG." : (e && ERR[e.code]) || "Couldn't read that example. Try again."; }
  S.likeBusy = false; render();
}
async function addPhotos(files){
  for (const f of files) {
    if (!/^image\//.test(f.type)) continue;
    const blob = await shrinkImg(f);
    if (!blob) { S.err = "Couldn't open that photo. Try a JPEG or PNG."; continue; }
    if (S.photos.length < 4) S.photos.push({ blob, url: URL.createObjectURL(blob) });
  }
  render();
}

/* ---------- importing students and past lessons ---------- */
// The libraries are served from this site's own vendor/ folder (exact copies of the published files), not from outside networks.
const LIBS = { mammoth: "vendor/mammoth.browser.min.js", pdf: "vendor/pdfjs3/pdf.min.js", pdfWorker: "vendor/pdfjs3/pdf.worker.min.js" };
const loaded = {};
const loadScript = url => loaded[url] || (loaded[url] = new Promise((res, rej) => { const el = document.createElement("script"); el.src = url; el.onload = res; el.onerror = () => { delete loaded[url]; rej(new Error("load")); }; document.head.appendChild(el); }));
async function pdfText(file){
  await loadScript(LIBS.pdf); await loadScript(LIBS.pdfWorker);
  const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise; let out = "";
  for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); out += tc.items.map(it => it.str + (it.hasEOL ? "\n" : "")).join("") + "\n\n"; }
  return out.replace(/[⺀-⿟]/g, c => c.normalize("NFKC"));
}
async function addImportFiles(files){
  const I = S.imp; I.err = "";
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (/^image\//.test(f.type)) { const blob = await shrinkImg(f); if (!blob) throw 0; I.files.push({ name: f.name, blob }); }
      else if (/\.docx$/.test(n)) { await loadScript(LIBS.mammoth); const r = await window.mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() }); I.files.push({ name: f.name, text: r.value }); }
      else if (/\.pdf$/.test(n)) { const t = await pdfText(f); if (t.replace(/\s/g, "").length < 20) throw 0; I.files.push({ name: f.name, text: t }); }
      else if (/\.(txt|md|csv|tsv|text)$/.test(n) || /^text\//.test(f.type)) I.files.push({ name: f.name, text: await f.text() });
      else throw 0;
    } catch (e) { I.err = "Couldn't read " + f.name + ". Open it, copy the text, and paste it in the box instead."; }
  }
  render();
}
const LEVEL_KEYS = Object.keys(LEVELS).map(k => k + " = " + LEVELS[k][0]).join("; ");
function segPrompt(numbered, chosen){
  const names = students().filter(x => !x.example).map(x => x.name);
  return [
    "A private Mandarin tutor is bringing her old records into the app she uses to make review sheets for students. Below is what she pasted or uploaded, with line numbers. It may be a list of her students, material from past lessons (review sheets she wrote, vocabulary lists, class notes, chat logs), or both, for one student or for several.",
    "", "TODAY'S DATE: " + today(),
    "STUDENTS ALREADY IN THE APP: " + (names.length ? names.join(", ") : "(none)"),
    chosen ? "SHE HAS SAID ALL OF THIS BELONGS TO: " + chosen.name + ". Use that name for every lesson." : "",
    "", "FIND TWO THINGS",
    "1. students: every student named anywhere. Never list the tutor herself: she is the person supplying the words, corrections and explanations, and the author of these records. For a student already in the app, use the name exactly as listed. For each give a level key (" + LEVEL_KEYS + ") from what she says about them or from how hard their material is, their characters (simplified or traditional), and about: anything she states about them such as goals, background, age, what they struggle with. Leave about empty if she says nothing.",
    "2. lessons: each separate class's material, as a range of line numbers. A new date, a heading such as Lesson 3 or Week 2, or a clear break starts a new lesson. A line that only lists a student is not a lesson. Ranges must not overlap and together must cover all the lesson material. student is the name it belongs to, or empty if it cannot be told. date is YYYY-MM-DD if a date is given (when the year is missing, take the most recent such date before today), otherwise empty. title is a short plain name for what was taught.",
    "", 'Reply with only one JSON object in this shape:',
    '{"students":[{"name":"","level":"","script":"","about":""}],"lessons":[{"student":"","date":"","title":"","from":1,"to":9}]}',
    "", "THE MATERIAL", numbered
  ].filter(x => x !== "").join("\n");
}
function convertPrompt(text, s){
  return [
    "A private Mandarin tutor is bringing material from one past lesson into the app she uses for student review sheets. Put it into the app's structure. It is a record of what she already taught and wrote, so stay faithful to it.",
    "- Keep her own wording for notes, explanations, sentences and questions wherever she wrote them. Fix only obvious typos.",
    "- vocab: every word or phrase taught, in order, up to 40. Add pinyin with tone marks and a short meaning only where she left them out. Meanings in " + ((s && s.lang) || settings().lang || "English") + ".",
    "- sentences, grammar, practice, homework: only what is in the material. Leave them empty if there is none. Do not invent anything.",
    "- note: her opening remark to the student if there is one, otherwise empty.",
    "- Keep the characters as she wrote them, simplified or traditional.",
    "- learned: 0 to 3 short facts about this student that the material shows and that are worth remembering, such as: mixes up 在 and 再.",
    "", "Reply with only one JSON object in this shape:",
    '{"title":"","note":"","vocab":[{"hanzi":"","pinyin":"","meaning":"","note":""}],"sentences":[{"hanzi":"","pinyin":"","meaning":""}],"builds":[{"parts":[{"hanzi":"","pinyin":"","label":"WHO, WHEN, WHERE, ACTION and the like"}],"meaning":""}],"grammar":[{"pattern":"","explanation":"","examples":[{"hanzi":"","pinyin":"","meaning":""}]}],"practice":[{"prompt":"","answer":""}],"homework":"","learned":[]}',
    "", "THE MATERIAL", '"""', text, '"""'
  ].join("\n");
}
function makeStudent(name, level, script, about, extra){
  const id = newId("s"), known = !!LEVELS[level]; level = known ? level : "hsk1"; extra = extra || {};
  docs[id] = { id, kind: "student", name, level, script: script === "traditional" ? "traditional" : "simplified", pinyin: PINYIN[extra.pinyin] ? extra.pinyin : PY_DEFAULT[level],
    lang: extra.lang || settings().lang || "English", about: about || "", memory: [] }; usualBill(docs[id]);
  if (PINYIN[extra.pinyin]) docs[id].pinyinSet = true;
  if (extra.unsetOk && !known) docs[id].levelUnset = true;
  save(id); return docs[id];
}
async function addStudent(){
  const box = $("#qa-name"), text = ((box && box.value) || "").trim();
  if (!text) { if (box) box.focus(); return; }
  if (S.adding) return;
  const open = st => { dropExample(); S.studentId = st.id; S.justAdded = st.id; S.view = "student"; S.adding = false; render(); window.scrollTo(0, 0); };
  const already = ex => { S.studentId = ex.id; S.view = "student"; S.adding = false; render(); toast(ex.name + " is already here."); };
  const plain = () => { const i = text.search(/[,，;:：\n(（]/), name = (i > 0 ? text.slice(0, i) : text).trim().slice(0, 60), ex = findStudent(name);
    if (ex) { already(ex); return; }
    open(makeStudent(name, "", "", i > 0 ? text.slice(i + 1).trim() : "", { unsetOk: true })); };
  if (!sample || (/^[\p{L}'’.\- ]{1,40}$/u.test(text) && text.split(/\s+/).length <= 3)) { plain(); return; }
  S.adding = true; render();
  try {
    const o = await sample.json([
      "A private Mandarin tutor typed this to add a new student to her records. Pull out what she said and nothing more.",
      '"""', text, '"""',
      "name: the student's name as she wrote it.",
      "level: one key from this list, or empty if she gave no hint. " + LEVEL_KEYS + ". Speaks it at home, ABC, 华裔 and the like mean heritage. Age alone says nothing about level.",
      "script: traditional if she mentions traditional, 繁體, Taiwan or Hong Kong. simplified if she mentions simplified or 简体. Otherwise empty.",
      "pinyin: none if she says the student does not use or need pinyin, words if only on new words, all if on everything, otherwise empty.",
      "lang: the language explanations should be in, if she says. Otherwise empty.",
      "about: everything else she said about them, as short plain notes in her own words. Empty if nothing.",
      'Reply with only JSON: {"name":"","level":"","script":"","pinyin":"","lang":"","about":""}'
    ].join("\n"), { modelTier: "quick", cache: false }) || {};
    const name = scrub(o.name).slice(0, 60); if (!name) { plain(); return; }
    const ex = findStudent(name);
    if (ex) { already(ex); return; }
    open(makeStudent(name, o.level, o.script, scrub(o.about), { pinyin: o.pinyin, lang: scrub(o.lang), unsetOk: true }));
  } catch (e) { plain(); }
}
const findStudent = name => students().find(x => !x.example && x.name.toLowerCase() === String(name || "").trim().toLowerCase());
async function runImport(){
  const I = S.imp; I.err = "";
  const parts = []; if (I.text.trim()) parts.push(I.text.trim());
  I.files.forEach(f => { if (f.text) parts.push("=== " + f.name + " ===\n" + f.text); });
  const imgs = I.files.filter(f => f.blob).map(f => f.blob);
  if (!parts.length && !imgs.length) { I.err = "Paste something in the box or add a file first."; render(); return; }
  if (!sample) { I.err = NOAI; render(); return; }
  const ctl = new AbortController(), label = t => { I.busy.label = t; const el = $("#ilabel"); if (el) el.textContent = t; const p = $("#prog"); if (p) p.textContent = ""; };
  I.busy = { ctl, label: "Reading…" }; I.result = null; render();
  const res = { students: [], lessons: [], rawOnly: 0, stopped: false }, o = { signal: ctl.signal, cache: false, onText: prog };
  try {
    for (let i = 0; i < imgs.length; i += 4) {
      label("Reading your photos…");
      const r = await sample("These are photos or screenshots of a Mandarin tutor's own records: student lists, lesson notes, review sheets. Copy out everything written in them, line by line, exactly, keeping names, dates and headings. Reply with the plain text only.", Object.assign({ images: imgs.slice(i, i + 4) }, o));
      if (r && r.text) parts.push(r.text);
    }
    const lines = parts.join("\n\n").split("\n"), chunks = []; let cur = [], n = 0;
    lines.forEach(l => { if (n + l.length > 50000 && cur.length) { chunks.push(cur); cur = []; n = 0; } cur.push(l); n += l.length + 1; });
    if (cur.length) chunks.push(cur);
    const chosen = I.forId ? docs[I.forId] : null, segs = [], found = [];
    for (let c = 0; c < chunks.length; c++) {
      label(chunks.length > 1 ? "Sorting out who and when, part " + (c + 1) + " of " + chunks.length + "…" : "Sorting out who and when…");
      const out = await sample.json(segPrompt(chunks[c].map((l, i) => (i + 1) + "| " + l).join("\n"), chosen), o) || {};
      (Array.isArray(out.students) ? out.students : []).forEach(x => { if (x && scrub(x.name)) found.push(x); });
      (Array.isArray(out.lessons) ? out.lessons : []).forEach(x => { const a = Math.max(1, +x.from || 1), b = Math.min(chunks[c].length, +x.to || 0);
        if (x && b >= a) segs.push({ student: scrub(x.student), date: /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : "", title: scrub(x.title), text: chunks[c].slice(a - 1, b).join("\n").trim() }); });
    }
    if (!found.length && !segs.length) { I.err = "Couldn't find any students or lessons in that. Try pasting a smaller piece."; I.busy = null; render(); return; }
    dropExample();
    const ensure = (name, x) => { let s = findStudent(name); if (!s) { s = makeStudent(name, x && x.level, x && x.script, x && scrub(x.about)); res.students.push(s.id); } else if (x && scrub(x.about) && !s.about) { s.about = scrub(x.about); save(s.id); } return s; };
    found.forEach(x => { if (!isTutor(scrub(x.name))) ensure(scrub(x.name), x); });
    for (let i = 0; i < segs.length; i++) {
      const g = segs[i], s = chosen || (g.student && !isTutor(g.student) ? ensure(g.student, found.find(x => scrub(x.name).toLowerCase() === g.student.toLowerCase())) : null);
      const l = { id: newId("l"), kind: "lesson", studentId: s ? s.id : "", date: g.date, rawNotes: g.text, review: emptyReview(), check: [], nextIdeas: [], imported: true, created: Date.now() };
      l.review.title = g.title || "Past lesson";
      if (!res.stopped && g.text) {
        label("Lesson " + (i + 1) + " of " + segs.length + (s ? " · " + s.name : "") + "…");
        try { const out = await sample.json(convertPrompt(g.text.slice(0, 40000), s), o); l.review = normReview(out); if (!l.review.title) l.review.title = g.title || "Past lesson"; if (s) remember(s, out && out.learned); }
        catch (e) { res.rawOnly++; if (e && (e.code === "cancelled" || e.code === "rate_limited" || e.code === "not_granted" || e.code === "sampling_disabled")) { res.stopped = true; if (e.code !== "cancelled") I.err = ERR[e.code]; } }
      } else res.rawOnly++;
      docs[l.id] = l; save(l.id); res.lessons.push(l.id);
    }
    I.text = ""; I.files = []; I.forId = null;
  } catch (e) { if (!e || e.code !== "cancelled") I.err = (e && ERR[e.code]) || "Couldn't finish the import. Try again."; }
  I.busy = null; I.result = (res.students.length || res.lessons.length) ? res : null; render();
}

/* ---------- the sheet the student gets ---------- */
/* handoutRuntime and SHEET_CSS live in sheet.js, shared with the students' page */
const EDIT_CSS = `
.sheet [data-e]{outline:none;border-radius:3px;cursor:text;min-width:2.5em}
.sheet span[data-e]{display:inline-block}
.sheet span.wn[data-e]{display:block}
.sheet [data-e]:hover{background:#f4f3ea}
.sheet [data-e]:focus{background:#fff7d6;box-shadow:0 0 0 2px #e6d684}
.sheet [data-e]:empty::before{content:attr(data-ph);color:#b3b3a8;font-style:italic}
.sheet .tools{opacity:.45;pointer-events:none}
.sheet .rm{border:0;background:none;color:#8f8f84;font-size:20px;line-height:1;padding:11px 12px;margin:-9px -8px -9px 0;border-radius:6px}
.sheet .rm:hover{color:#a8322a;background:#f4f3ea}
.sheet .ln>.rm,.sheet li>.rm,.sheet .g>.rm{position:absolute;right:0;top:0}
.sheet .ln,.sheet li,.sheet .g{padding-right:28px}
.sheet td.r{width:28px;padding-right:0;text-align:right}
.sheet .add{border:1px dashed var(--line);background:none;color:var(--mut);border-radius:99px;padding:3px 12px;font-size:13.5px;margin-top:10px}
.sheet .add:hover{border-color:var(--ac);color:var(--ac)}
`;
// A word or sentence written without characters (a student who is learning to speak first) still belongs on the sheet:
// its pinyin stands where the characters would be.
const hasZh = t => /[\u3400-\u9fff\uf900-\ufaff]/.test(String(t || ""));
function handout(lesson, student, edit){
  const st = settings(), r = lesson.review, trad = student.script === "traditional";
  const L = trad ? { w: "生詞", s: "句子", g: "語法", p: "練習", h: "作業" } : { w: "生词", s: "句子", g: "语法", p: "练习", h: "作业" };
  const lineHead = e => kewaiLine(e, student.pinyin);
  const wordPy = (student.pinyin !== "none" && (edit || !noZh(student))) || (edit && r.vocab.some(v => v.pinyin)), linePy = student.pinyin === "all" || (edit && noZh(student));
  const E = (path, ph) => edit ? ` data-e="review.${path}" data-ph="${ph}" contenteditable="${CE}"` : "";
  const M = (path, ph) => edit ? E(path, ph) + " data-multi" : "";
  const X = id => edit ? `<button type="button" class="rm" data-act="del-row" data-id="${id}" aria-label="Remove">×</button>` : "";
  const ADD = (id, label) => edit ? `<button type="button" class="add" data-act="add" data-id="${id}">+ ${label}</button>` : "";
  const say = t => edit || !hasZh(t) ? "" : ` data-say="${esc(t)}"`;
  const keep = (arr, test) => arr.map((v, i) => [edit ? v : lineHead(v), i]).filter(x => edit || test(x[0]));
  const ln = (e, base) => `<div class="ln"><p class="zh"${say(e.say == null ? e.hanzi : e.say)}${E(base + ".hanzi", "汉字")}>${esc(e.hanzi)}</p>${(linePy || (edit && e.pinyin)) && (edit || e.pinyin) ? `<p class="py"${E(base + ".pinyin", "pinyin")}>${esc(e.pinyin)}</p>` : ""}${edit || e.meaning ? `<p class="en"${E(base + ".meaning", "meaning")}>${esc(e.meaning)}</p>` : ""}${X(base)}</div>`;
  const h2 = (zh, en) => `<h2>${noZh(student) ? "" : `<span class="zh">${zh}</span>`}<span>${en}</span></h2>`;      // no Chinese headings for a student who does not read characters
  const vocab = keep(r.vocab, v => v.hanzi || v.meaning), sents = keep(r.sentences, s => s.hanzi || s.meaning), gram = keep(r.grammar, g => g.pattern || g.explanation), prac = keep(r.practice, p => p.prompt);
  let b = `<div class="sheet" style="--ac:${accentOf(st.accent)}" data-voice="${trad ? "zh-TW" : "zh-CN"}"><header class="top">`;
  if (st.brand) b += `<p class="brand">${esc(st.brand)}</p>`;
  b += `<h1${E("title", "Title")}>${esc(r.title)}</h1><p class="meta">${student.name ? `<span>${esc(student.name)}</span>` : ""}<span>${esc(zhDate(lesson.date))}</span></p></header>`;
  b += `<div class="tools">${wordPy ? `<button type="button" data-t="py" data-label="pinyin">Hide pinyin</button>` : ""}<button type="button" data-t="en" data-label="meanings">Hide meanings</button>${vocab.length ? `<button type="button" data-t="cards">Flip through the words</button>` : ""}</div>`;
  if (edit || r.note) b += `<p class="note"${M("note", lesson.practice ? "A line or two to open the sheet" : "A line or two about how class went")}>${esc(r.note)}</p>`;
  if (edit || vocab.length) b += `<section>${h2(...kewaiWordHead(lesson, trad))}<table>${vocab.map(([v, i]) =>
    `<tr data-w="${esc(v.hanzi)}" data-p="${wordPy ? esc(v.pinyin) : ""}" data-m="${esc(v.meaning)}"><td class="w zh"${say(v.say == null ? v.hanzi : v.say)}${E(`vocab.${i}.hanzi`, "汉字")}>${esc(v.hanzi)}</td>${wordPy ? `<td class="p"${E(`vocab.${i}.pinyin`, "pinyin")}>${esc(v.pinyin)}</td>` : ""}<td class="m"><span${E(`vocab.${i}.meaning`, "meaning")}>${esc(v.meaning)}</span>${edit || v.note ? `<span class="wn"${E(`vocab.${i}.note`, "note")}>${esc(v.note)}</span>` : ""}</td>${edit ? `<td class="r">${X("vocab." + i)}</td>` : ""}</tr>`).join("")}</table>${ADD("vocab", "word")}</section>`;
  if (edit || sents.length) b += `<section>${h2(L.s, "Sentences")}<div class="lines">${sents.map(([s, i]) => ln(s, "sentences." + i)).join("")}</div>${ADD("sentences", "sentence")}</section>`;
  const builds = (r.builds || []).map((x, i) => [x, i]).filter(x => edit || kewaiBuild(x[0], student.pinyin).parts.length);
  if (edit || builds.length) b += `<section>${h2("句型", "Build a sentence")}${builds.map(([x, i]) => { const B = kewaiBuild(x, student.pinyin);
    return edit ? `<div class="bd"><div class="bdrow">${(x.parts || []).map((p, j) => `<div class="bp"><p class="zh"${E(`builds.${i}.parts.${j}.hanzi`, "汉字")}>${esc(p.hanzi)}</p><p class="py"${E(`builds.${i}.parts.${j}.pinyin`, "pinyin")}>${esc(p.pinyin)}</p>${X(`builds.${i}.parts.${j}`)}<p class="lb"${E(`builds.${i}.parts.${j}.label`, "WHO, WHEN…")}>${esc(p.label)}</p></div>`).join("")}</div><div class="ln whole"><p class="en"${E(`builds.${i}.meaning`, "What the whole sentence means")}>${esc(x.meaning)}</p>${X("builds." + i)}</div>${ADD(`builds.${i}.parts`, "part")}</div>`
      : `<div class="bd">${B.order ? `<p class="bdorder">${esc(B.order)}</p>` : ""}<div class="bdrow">${B.parts.map(p => `<div class="bp"><p class="zh"${say(p.say)}>${esc(p.hanzi)}</p>${wordPy && p.pinyin ? `<p class="py">${esc(p.pinyin)}</p>` : ""}${p.label ? `<p class="lb">${esc(p.label)}</p>` : ""}</div>`).join("")}</div><div class="ln whole"><p class="zh"${say(B.say)}>${esc(B.hanzi)}</p>${wordPy && B.pinyin ? `<p class="py">${esc(B.pinyin)}</p>` : ""}${B.meaning ? `<p class="en">${esc(B.meaning)}</p>` : ""}</div></div>`; }).join("")}${ADD("builds", "sentence in parts")}</section>`;
  if (edit || gram.length) b += `<section>${h2(L.g, "Grammar")}${gram.map(([g, i]) => `<div class="g"><p class="pat"${E(`grammar.${i}.pattern`, "Pattern")}>${esc(g.pattern)}</p><p class="ex"${M(`grammar.${i}.explanation`, "How you'd explain it")}>${esc(g.explanation)}</p><div class="lines">${keep(g.examples, e => e.hanzi || e.meaning).map(([e, j]) => ln(e, `grammar.${i}.examples.${j}`)).join("")}</div>${ADD(`grammar.${i}.examples`, "example")}${X("grammar." + i)}</div>`).join("")}${ADD("grammar", "grammar point")}</section>`;
  if (edit || prac.length) b += `<section>${h2(L.p, "Practice")}<ol>${prac.map(([p, i]) => `<li><p${E(`practice.${i}.prompt`, "Question")}>${esc(p.prompt)}</p>${edit ? `<p class="ans"${E(`practice.${i}.answer`, "Answer")}>${esc(p.answer)}</p>${X("practice." + i)}` : p.answer ? `<details><summary>Answer</summary><p>${esc(p.answer)}</p></details>` : ""}</li>`).join("")}</ol>${ADD("practice", "question")}</section>`;
  if (edit || r.homework) b += `<section>${h2(L.h, "Before next class")}<p class="hw"${M("homework", "Homework, if any")}>${esc(r.homework)}</p></section>`;
  if (st.signoff) b += `<p class="sign">${esc(st.signoff)}</p>`;
  b += `</div>`;
  return { body: b, title: (r.title || "Class review") + " · " + lesson.date, lang: trad ? "zh-Hant" : "zh-Hans" };
}
function handoutFile(lesson, student){
  const h = handout(lesson, student, false);
  return '<!doctype html><html lang="' + h.lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(h.title) +
    '</title><style>body{margin:0;background:#f1f1ec}@media print{body{background:#fff}}' + SHEET_CSS + '</style></head><body>' + h.body +
    '<script>var kewaiSay = ' + kewaiSay.src + ';(' + handoutRuntime.toString() + ')(document)</' + 'script></body></html>';
}
function handoutText(lesson, student){
  const st = settings(), r = lesson.review, trad = student.script === "traditional", wordPy = student.pinyin !== "none" && !noZh(student), linePy = student.pinyin === "all";
  const lineHead = e => kewaiLine(e, student.pinyin);
  const out = [r.title || "Class review", zhDate(lesson.date), ""];
  const ln = e => [e.hanzi, linePy ? e.pinyin : "", e.meaning].filter(Boolean).join("\n");
  if (r.note) out.push(r.note, "");
  const vocab = r.vocab.map(lineHead).filter(v => v.hanzi || v.meaning), sents = r.sentences.map(lineHead).filter(s => s.hanzi || s.meaning), gram = r.grammar.filter(g => g.pattern || g.explanation), prac = r.practice.filter(p => p.prompt);
  if (vocab.length) out.push(kewaiWordHead(lesson, trad).join(" "), ...vocab.map(v => [v.hanzi, wordPy ? v.pinyin : "", v.meaning + (v.note ? " (" + v.note + ")" : "")].filter(Boolean).join("  ")), "");
  if (sents.length) out.push("句子 Sentences", sents.map(ln).join("\n\n"), "");
  const builds = (r.builds || []).map(x => kewaiBuild(x, student.pinyin)).filter(B => B.parts.length);
  if (builds.length) out.push("句型 Build a sentence", builds.map(B => [B.order, B.parts.map(p => p.hanzi + (wordPy && p.pinyin ? " " + p.pinyin : "") + (p.label ? " (" + p.label + ")" : "")).join("  |  "), B.hanzi, wordPy ? B.pinyin : "", B.meaning].filter(Boolean).join("\n")).join("\n\n"), "");
  if (gram.length) out.push((trad ? "語法" : "语法") + " Grammar", gram.map(g => [g.pattern, g.explanation, ...g.examples.map(lineHead).filter(e => e.hanzi || e.meaning).map(ln)].filter(Boolean).join("\n")).join("\n\n"), "");
  if (prac.length) { out.push((trad ? "練習" : "练习") + " Practice", ...prac.map((p, i) => (i + 1) + ". " + p.prompt), "");
    if (prac.some(p => p.answer)) out.push("Answers", ...prac.map((p, i) => (i + 1) + ". " + (p.answer || "")), ""); }
  if (r.homework) out.push((trad ? "作業" : "作业") + " Before next class", r.homework, "");
  if (st.signoff) out.push(st.signoff);
  if (noZh(student)) return out.map(t => String(t).replace(/^[\u3400-\u9fff]{2} (?=[A-Z])/, "")).join("\n").trim() + "\n";
  return out.join("\n").trim() + "\n";
}

/* ---------- exporting: PDF and Word ---------- */
const XLIB = { pdf: "vendor/html2pdf.bundle.min.js", docx: "vendor/docx.umd.js" };
const fileBase = (l, s) => [s.name, l.date, l.review.title || "review"].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]+/g, " ").trim();
// The sheet as it goes on paper, before it is turned into a picture.
function pdfBox(l, s){
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0;width:710px;background:#fff";
  // Paper is not a phone: leave out the phone layout, and stop iPhones enlarging the small text.
  const css = SHEET_CSS.replace(/@media \(max-width:520px\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  box.innerHTML = "<style>" + css + ".sheet{-webkit-text-size-adjust:100%;text-size-adjust:100%}.sheet .tools{display:none!important}.sheet{max-width:none;padding:4px 2px 8px}.sheet .keep+.lines{margin-top:14px}.sheet .answers{break-before:page;page-break-before:always;margin-top:0}.sheet .ansl{display:flex;gap:8px;margin-top:10px}.sheet .ansl .n{flex:none;min-width:22px;color:var(--mut)}</style>" + handout(l, s, false).body;
  // On paper an answer cannot be folded away, and printed under its question it gives the question away. So the answers
  // leave the questions and go on a last page of their own, each under its question's number, as in the Word file.
  const answers = [];
  box.querySelectorAll(".sheet ol").forEach(ol => [...ol.children].forEach((li, i) => { const d = li.querySelector("details"); if (!d) return;
    const a = d.querySelector("p"); if (a && a.textContent.trim()) answers.push([i + 1, a.textContent]); d.remove(); }));
  if (answers.length) { const sec = document.createElement("section"); sec.className = "answers";
    sec.innerHTML = `<h2>${noZh(s) ? "" : `<span class="zh">答案</span>`}<span>Answers</span></h2>` + answers.map(([n, a]) => `<p class="ansl"><span class="n">${n}.</span><span>${esc(a)}</span></p>`).join("");
    box.querySelector(".sheet").append(sec); }
  // A heading moves to the next page together with the first thing under it.
  box.querySelectorAll("section > h2").forEach(h => {
    const next = h.nextElementSibling, first = next && (next.matches(".lines") ? next.firstElementChild : next.matches(".g, .bd") ? next : null); if (!first) return;
    const keep = document.createElement("div"); keep.className = "keep"; h.before(keep); keep.append(h, first);
    if (next !== first && !next.children.length) next.remove();
  });
  return box;
}
async function buildPdf(l, s){
  await loadScript(XLIB.pdf);
  const box = pdfBox(l, s);
  document.body.appendChild(box);
  try {
    try { await document.fonts.ready; } catch (e) {}
    // scrollX/scrollY: without them the picture starts as far down as the page was scrolled, which made blank pages and cut off the end.
    // The margins (points) make a page exactly 726 by 957 pixels, for the page breaks and for the cut alike. In whole millimetres
    // the two were 1.5 pixels apart, adding up page by page until a long sheet had its headings sliced again.
    return await window.html2pdf().set({ margin: [34, 33.775, 40.0625, 33.775], image: { type: "jpeg", quality: 0.95 },
      html2canvas: { scale: 2, backgroundColor: "#ffffff", scrollX: 0, scrollY: 0 }, jsPDF: { unit: "pt", format: "letter", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"], avoid: ["tr", ".keep", ".ln", "li", ".g", "h2", ".note", ".ansl"] } }).from(box.querySelector(".sheet")).outputPdf("blob");
  } finally { box.remove(); }
}
async function buildDocx(l, s){
  await loadScript(XLIB.docx);
  const D = window.docx, st = settings(), r = l.review, trad = s.script === "traditional", wordPy = s.pinyin !== "none" && !noZh(s), linePy = s.pinyin === "all";
  const lineHead = e => kewaiLine(e, s.pinyin);
  const ac = (accentOf(st.accent)).slice(1), mut = "66665F", NONE = { style: D.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const L = trad ? { w: "生詞", s: "句子", g: "語法", p: "練習", h: "作業" } : { w: "生词", s: "句子", g: "语法", p: "练习", h: "作业" };
  const tr = (text, o) => String(text == null ? "" : text).split("\n").map((t, i) => new D.TextRun(Object.assign({ text: t, break: i ? 1 : 0 }, o)));
  const P = (text, run, para) => new D.Paragraph(Object.assign({ children: tr(text, run) }, para));
  const H = (zh, en) => new D.Paragraph({ keepNext: true, spacing: { before: 360, after: 120 }, children: [...(noZh(s) ? [] : [new D.TextRun({ text: zh + "  ", bold: true, size: 30, color: ac })]), new D.TextRun({ text: en, bold: true, size: noZh(s) ? 26 : 22, color: ac })] });
  const line = (e, big) => [P(e.hanzi, { size: big || 30 }, { keepNext: true, spacing: { before: 140 } }),
    linePy && e.pinyin ? P(e.pinyin, { color: ac, size: 21 }, { keepNext: !!e.meaning }) : null, e.meaning ? P(e.meaning, { color: mut, size: 21 }) : null].filter(Boolean);
  const out = [];
  if (st.brand) out.push(P(st.brand.toUpperCase(), { color: ac, size: 18 }));
  out.push(P(r.title || "Class review", { bold: true, size: 44 }, { spacing: { before: 60, after: 60 } }));
  out.push(P([s.name, zhDate(l.date)].filter(Boolean).join("     "), { color: mut, size: 20 }, { border: { bottom: { style: D.BorderStyle.SINGLE, size: 12, color: ac, space: 8 } }, spacing: { after: 280 } }));
  if (r.note) out.push(P(r.note, { size: 24 }));
  const vocab = r.vocab.map(lineHead).filter(v => v.hanzi || v.meaning), sents = r.sentences.map(lineHead).filter(x => x.hanzi || x.meaning), gram = r.grammar.filter(g => g.pattern || g.explanation), prac = r.practice.filter(p => p.prompt);
  if (vocab.length) {
    out.push(H(...kewaiWordHead(l, trad)));
    const W = wordPy ? [2400, 2300, 5140] : [3000, 6840];
    const cell = (kids, w) => new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, margins: { top: 90, bottom: 90, right: 120 }, children: kids });
    out.push(new D.Table({ width: { size: 9840, type: D.WidthType.DXA }, columnWidths: W, layout: D.TableLayoutType.FIXED,
      borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideVertical: NONE, insideHorizontal: { style: D.BorderStyle.SINGLE, size: 4, color: "DCDCD3" } },
      rows: vocab.map(v => new D.TableRow({ cantSplit: true, children: [
        cell([P(v.hanzi, { size: 32 })], W[0]),
        ...(wordPy ? [cell([P(v.pinyin, { color: ac, size: 22 })], W[1])] : []),
        cell([P(v.meaning, { size: 22 }), ...(v.note ? [P(v.note, { color: mut, size: 19 })] : [])], W[W.length - 1])] })) }));
  }
  if (sents.length) { out.push(H(L.s, "Sentences")); sents.forEach(x => out.push(...line(x))); }
  const builds = (r.builds || []).map(x => kewaiBuild(x, s.pinyin)).filter(B => B.parts.length);
  if (builds.length) { out.push(H("句型", "Build a sentence")); builds.forEach(B => {
    if (B.order) out.push(P(B.order, { color: mut, size: 18, bold: true }, { keepNext: true, spacing: { before: 200, after: 80 } }));
    const n = B.parts.length, w = Math.floor(9840 / n), EDGE = { style: D.BorderStyle.SINGLE, size: 4, color: "DCDCD3" };
    out.push(new D.Table({ width: { size: w * n, type: D.WidthType.DXA }, columnWidths: B.parts.map(() => w), layout: D.TableLayoutType.FIXED,
      borders: { top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, insideVertical: EDGE, insideHorizontal: NONE },
      rows: [new D.TableRow({ cantSplit: true, children: B.parts.map(p => new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, margins: { top: 100, bottom: 60, left: 60, right: 60 }, children: [
        P(p.hanzi, { size: 28 }, { alignment: D.AlignmentType.CENTER }), ...(wordPy && p.pinyin ? [P(p.pinyin, { color: ac, size: 19 }, { alignment: D.AlignmentType.CENTER })] : []),
        P(p.label || "", { color: mut, size: 16, bold: true }, { alignment: D.AlignmentType.CENTER, spacing: { before: 80 } })] })) })] }));
    out.push(...line({ hanzi: B.hanzi, pinyin: wordPy ? B.pinyin : "", meaning: B.meaning }, 26)); }); }
  if (gram.length) { out.push(H(L.g, "Grammar")); gram.forEach(g => {
    if (g.pattern) out.push(P(g.pattern, { bold: true, size: 26 }, { keepNext: true, spacing: { before: 200 } }));
    if (g.explanation) out.push(P(g.explanation, { size: 22 }));
    g.examples.map(lineHead).filter(e => e.hanzi || e.meaning).forEach(e => out.push(...line(e, 26))); }); }
  if (prac.length) { out.push(H(L.p, "Practice")); prac.forEach((p, i) => out.push(P((i + 1) + ".  " + p.prompt, { size: 22 }, { spacing: { before: 140 }, indent: { left: 360, hanging: 360 } }))); }
  if (r.homework) { out.push(H(L.h, "Before next class")); out.push(P(r.homework, { size: 22 })); }
  if (st.signoff) out.push(P(st.signoff, { size: 22 }, { spacing: { before: 480 } }));
  if (prac.some(p => p.answer)) { out.push(new D.Paragraph({ pageBreakBefore: true, children: [new D.TextRun({ text: "Answers", bold: true, size: 26, color: ac })] }));
    prac.forEach((p, i) => out.push(P((i + 1) + ".  " + (p.answer || ""), { size: 22 }, { spacing: { before: 100 }, indent: { left: 360, hanging: 360 } }))); }
  const doc = new D.Document({ creator: st.tutorName || "", title: r.title || "Class review",
    styles: { default: { document: { run: { font: { ascii: "Arial", hAnsi: "Arial", eastAsia: trad ? "PMingLiU" : "SimSun" }, size: 22 } } } },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1200, right: 1200 } } }, children: out }] });
  return D.Packer.toBlob(doc);
}
// An Excel workbook of the sheet: one tab each for the words, the sentences and the practice questions, so a student
// can sort, hide a column to test themselves, or keep one running list. Written here directly: a workbook is a zip of
// a few small XML files, stored uncompressed.
function zipStore(files){
  const enc = new TextEncoder(), T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const out = [], dir = []; let at = 0;
  const head = (sig, name, data, sum, extra) => { const b = new Uint8Array((sig === 0x04034b50 ? 30 : 46) + name.length), v = new DataView(b.buffer); let o = 0;
    const u16 = x => { v.setUint16(o, x, true); o += 2; }, u32 = x => { v.setUint32(o, x, true); o += 4; };
    u32(sig); if (sig !== 0x04034b50) u16(20); u16(20); u16(0x0800); u16(0); u16(0); u16(0x21); u32(sum); u32(data.length); u32(data.length); u16(name.length); u16(0);
    if (sig !== 0x04034b50) { u16(0); u16(0); u16(0); u32(0); u32(extra); } b.set(name, o); return b; };
  files.forEach(([path, text]) => { const name = enc.encode(path), data = enc.encode(text), sum = crc(data);
    const h = head(0x04034b50, name, data, sum); dir.push(head(0x02014b50, name, data, sum, at)); out.push(h, data); at += h.length + data.length; });
  const size = dir.reduce((n, d) => n + d.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, dir.length, true); v.setUint16(10, dir.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return new Blob(out.concat(dir, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function buildXlsx(l, s){
  const r = l.review, mode = s.pinyin, ear = noZh(s), head = e => kewaiLine(e, mode), py = mode !== "none" && !ear;
  const x = t => String(t == null ? "" : t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const first = ear ? "Pinyin" : "Characters", tabs = [];
  const vocab = r.vocab.map(head).filter(v => v.hanzi || v.meaning), sents = r.sentences.map(head).filter(v => v.hanzi || v.meaning), prac = r.practice.filter(p => p.prompt);
  const builds = (r.builds || []).map(b => kewaiBuild(b, mode)).filter(B => B.parts.length);
  tabs.push(["Words", [first].concat(py ? ["Pinyin"] : [], ["Meaning", "Note"]), vocab.map(v => [v.hanzi].concat(py ? [v.pinyin] : [], [v.meaning, v.note || ""])), [18].concat(py ? [20] : [], [36, 36])]);
  if (sents.length) tabs.push(["Sentences", [first].concat(py ? ["Pinyin"] : [], ["Meaning"]), sents.map(v => [v.hanzi].concat(py ? [v.pinyin] : [], [v.meaning])), [44].concat(py ? [44] : [], [50])]);
  if (builds.length) tabs.push(["Build a sentence", ["Sentence", "Part", "What it does"].concat(py ? ["Pinyin"] : [], ["Whole sentence means"]), [].concat(...builds.map((B, n) => B.parts.map((p, i) => [n + 1, p.hanzi, p.label || ""].concat(py ? [p.pinyin] : [], [i ? "" : B.meaning])))), [10, 24, 18].concat(py ? [24] : [], [50])]);
  const rest = [];
  if (r.note) rest.push(["Note", r.note, ""]);
  r.grammar.filter(g => g.pattern || g.explanation).forEach(g => { rest.push(["Grammar", g.pattern, g.explanation]); g.examples.map(head).filter(e => e.hanzi || e.meaning).forEach(e => rest.push(["Example", [e.hanzi, py ? e.pinyin : ""].filter(Boolean).join("  "), e.meaning])); });
  if (r.homework) rest.push(["Before next class", r.homework, ""]);
  if (rest.length) tabs.push(["Notes and grammar", ["", "", ""], rest, [20, 50, 50]]);
  if (prac.length) tabs.push(["Practice", ["Question", "Answer"], prac.map(p => [p.prompt, p.answer || ""]), [60, 40]]);
  const col = n => { let t = ""; for (n++; n > 0; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + (n - 1) % 26) + t; return t; };
  const cell = (v, c, rr, st) => typeof v === "number" ? `<c r="${col(c)}${rr}"${st}><v>${v}</v></c>` : `<c r="${col(c)}${rr}" t="inlineStr"${st}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  const sheet = ([, hd, rows, widths]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData><row r="1">${hd.map((h, c) => cell(h, c, 1, ' s="1"')).join("")}</row>${rows.map((row, i) => `<row r="${i + 2}">${row.map((v, c) => cell(v, c, i + 2, ' s="2"')).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', files = [
    ["[Content_Types].xml", X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + tabs.map((t, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + "</Types>"],
    ["_rels/.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + tabs.map((t, i) => `<sheet name="${x(t[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + tabs.map((t, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + `<Relationship Id="rId${tabs.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>']
  ].concat(tabs.map((t, i) => ["xl/worksheets/sheet" + (i + 1) + ".xml", sheet(t)]));
  return zipStore(files);
}
async function exportAs(kind){
  const l = docs[S.lessonId], s = l && studentOf(l); if (!l) return;
  if (!downloads) { toast("Saving files isn't available in this view. Use Copy text."); return; }
  if (S.exporting) return;
  const label = kind === "pdf" ? "PDF" : kind === "xlsx" ? "Excel file" : "Word file"; S.exporting = kind; toast("Making the " + label + "…");
  let blob = null;
  try { blob = kind === "pdf" ? await buildPdf(l, s) : kind === "xlsx" ? await buildXlsx(l, s) : await buildDocx(l, s); }
  catch (e) { S.exporting = null; toast("Couldn't make the " + label + ". Try again, or use Copy text."); return; }
  S.exporting = null;
  try { await downloads.save({ filename: fileBase(l, s) + "." + kind, data: blob }); toast("Saved. Send that file to " + (s.name || "your student") + "."); }
  catch (e) { if (e && e.code === "needs_tap") { fileReady(e); return; } if (!e || e.code !== "declined") toast(e && (e.code === "rejected_extension" || e.code === "extension_not_enabled") ? "That file type can't be saved here." : "Couldn't save the file here. Use Copy text."); }
}

/* ---------- rendering ---------- */
let toastT;
// A message stays up long enough to be read (longer for longer ones) and goes at a tap.
// toastUndo carries an Undo: one-tap actions that take something away can be taken back for a few seconds.
let undoFn = null;
// The toast springs in and sinks out (ui-motion.js); without it, it simply shows and hides.
function toastShow(el){ el.hidden = false; if (window.kewaiMotion) kewaiMotion.toastIn(el); }
function toastHide(el){ if (window.kewaiMotion) kewaiMotion.toastOut(el); else el.hidden = true; }
function toast(t){ const el = $("#toast"); undoFn = null; el.textContent = t; toastShow(el); clearTimeout(toastT); toastT = setTimeout(() => { toastHide(el); }, Math.min(9000, Math.max(2600, 1200 + 65 * String(t).length))); }
function toastUndo(t, fn, ms){ const el = $("#toast"); undoFn = fn; el.innerHTML = `<span>${esc(t)}</span><button type="button" data-act="undo">Undo</button>`; toastShow(el); clearTimeout(toastT); toastT = setTimeout(() => { toastHide(el); undoFn = null; }, ms || 8000); }
const restore = (doc, before) => { const o = JSON.parse(before); Object.keys(doc).forEach(k => delete doc[k]); Object.assign(doc, o); };
const ICON = { chat: '<path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z" stroke-linejoin="round"/>', gear: '<circle cx="8" cy="8" r="5.3" stroke-width="2" stroke-dasharray="2.08 2.08"/><circle cx="8" cy="8" r="4.1"/><circle cx="8" cy="8" r="1.5"/>', clock: '<circle cx="8" cy="8" r="5.500"/><path d="M8 5v3l2 1.500"/>', pay: '<rect x="2" y="4" width="12" height="8" rx="1.500"/><circle cx="8" cy="8" r="1.800"/>',
  look: '<circle cx="8" cy="8" r="5.500"/><path d="M8 2.500v11M8 5a3 3 0 010 6"/>', user: '<circle cx="8" cy="5.500" r="2.500"/><path d="M3 13.500c.600-2.600 2.600-4 5-4s4.400 1.400 5 4"/>', plus: '<path d="M8 3v10M3 8h10"/>', sheets: '<path d="M4 2h6l3 3v9H4z"/><path d="M10 2v3h3"/>',
  students: '<circle cx="6" cy="5.5" r="2.5"/><path d="M1.5 13.5c.4-2.6 2.2-4 4.5-4s4.100 1.400 4.500 4"/><path d="M11 3.300a2.300 2.300 0 0 1 0 4.400M12.300 9.800c1.300.5 2 1.700 2.200 3.200"/>',
  import: '<path d="M8 2v8M5 7l3 3 3-3M3 13.500h10"/>', style: '<path d="M2.500 5h5M11.500 5h2M2.500 11h2M8.500 11h5"/><circle cx="9.500" cy="5" r="1.800"/><circle cx="6.500" cy="11" r="1.800"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.500 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8z"/><circle cx="8" cy="8" r="2"/>',
  chev: '<path d="M4 6l4 4 4-4"/>',
  back: '<path d="M10 3L5 8l5 5"/>', photo: '<rect x="2" y="4" width="12" height="9" rx="1.500"/><circle cx="8" cy="8.500" r="2.300"/><path d="M6 4l1-1.500h2L10 4"/>',
  app: '<rect x="2.500" y="3" width="11" height="8" rx="1.200"/><path d="M6 13.500h4"/>',
  home: '<path d="M2.500 7.300 8 2.800l5.500 4.500v5.700a.5.5 0 0 1-.5.5H9.700V9.500H6.300v4H3a.5.5 0 0 1-.5-.5z"/>',
  today: '<rect x="2.500" y="3.500" width="11" height="10" rx="1.500"/><path d="M2.500 6.500h11M5.500 2v3M10.500 2v3"/>' };
const ico = n => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${ICON[n]}</svg>`;
/* ---------- schedule: weekly class times and one-off classes, kept on each student ---------- */
const pad2 = n => String(n).padStart(2, "0");
// A time field as a plain list in five-minute steps (a time already set to something else stays in the list), in place of the browser's own clock pop-up.
const timeSel = (attrs, cur) => { const want = /^\d\d:\d\d$/.test(cur || "") ? cur : "", all = []; for (let m = 0; m < 1440; m += 5) all.push(pad2(Math.floor(m / 60)) + ":" + pad2(m % 60));
  if (want && !all.includes(want)) { all.push(want); all.sort(); }
  const say = t => { const h = +t.slice(0, 2); return ((h + 11) % 12 + 1) + ":" + t.slice(3) + (h < 12 ? " AM" : " PM"); };
  return `<select ${attrs}>${want ? "" : `<option value="" selected>Choose</option>`}${all.map(t => `<option value="${t}"${t === want ? " selected" : ""}>${say(t)}</option>`).join("")}</select>`; };
const isoDay = d => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LENGTHS = { 30: "30 min", 45: "45 min", 50: "50 min", 60: "1 hour", 90: "1½ hours", 120: "2 hours" };
const validTime = t => /^\d{2}:\d{2}$/.test(t || "");
const fmtTime = d => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ").toLowerCase();
const dayLabel = (d, n) => n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
const hasSchedule = s => (s.slots || []).some(x => validTime(x.time)) || (s.extras || []).some(x => validTime(x.time) && x.date >= today());
// Every class between two day offsets from today, oldest first.
// Where one class happens. A weekly class can have its own place for a single day (s.spots: date -> place),
// because in-person classes move around; without one it uses the weekly time's place, then the student's usual place.
const placeOf = (s, x, date) => String((!x.date && s.spots && s.spots[date]) || x.place || (x.where === "person" ? s.usual : "") || "").replace(/\s+/g, " ").trim();
// Places already used with this student, newest first, the usual one leading. Offered as one-tap choices.
const knownPlaces = s => { const out = [];
  [s.usual].concat(Object.keys(s.spots || {}).sort().reverse().map(k => s.spots[k]), (s.extras || []).slice().reverse().filter(x => x.where === "person").map(x => x.place), (s.slots || []).filter(x => x.where === "person").map(x => x.place))
    .forEach(v => { v = String(v || "").replace(/\s+/g, " ").trim(); if (v && !/^https?:\/\//i.test(v) && out.indexOf(v) < 0) out.push(v); });
  return out.slice(0, 4); };
const lastLink = s => { const x = (s.slots || []).concat(s.extras || []).filter(x => x.where !== "person" && x.place).slice(-1)[0]; return x ? x.place : ""; };
// An online class can be on FaceTime: the link box holds the word FaceTime, with the student's number or Apple ID after it if the tutor wants a button that starts the call.
const ftOf = p => { const m = /^\s*face\s?time\b[\s:,-]*(.*)$/i.exec(String(p || "")); if (!m) return null; const v = m[1].trim(), ph = v.replace(/[\s().-]/g, "");
  return { to: /^\+?\d{5,16}$/.test(ph) ? ph : /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,80}\.[A-Za-z]{2,}$/.test(v) ? v : "" }; };
const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trim() + "…" : t);
// How a repeating class repeats, the way a calendar event does: every week, every second or fourth week, from its first day (since) to an optional last day (until).
const dayNo = iso => { const p = String(iso).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5); };
const REPEATS = { 0: "Never", 1: "Every week", 2: "Every 2 weeks", 4: "Every 4 weeks" };
const everyOf = x => (+x.every === 2 || +x.every === 4 ? +x.every : 1);
const okDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const firstOn = x => { const a = dayNo(x.since); return a + ((+x.day - new Date(a * 864e5).getUTCDay() + 7) % 7); };
const slotOn = (x, date, wd) => +x.day === wd && (!okDay(x.since) || x.since <= date) && (!okDay(x.until) || date <= x.until) && (everyOf(x) === 1 || !okDay(x.since) || (dayNo(date) - firstOn(x)) % (7 * everyOf(x)) === 0);
function classes(from, to){
  const out = [], n0 = new Date();
  students().filter(s => !s.example).forEach(s => {
    for (let n = from; n <= to; n++) {
      const d = new Date(n0.getFullYear(), n0.getMonth(), n0.getDate() + n), date = isoDay(d);
      const add = (x, later) => { if (!validTime(x.time)) return; const [h, m] = x.time.split(":").map(Number), at2 = later === true ? "@" + pad2(h) + ":" + pad2(m) : "", mins = +x.mins || 60, start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
        out.push({ s, n, d, date, start, end: new Date(+start + mins * 60000), mins, where: x.where === "person" ? "person" : "online", place: placeOf(s, x, date), off: !x.date && (s.skips || []).includes(date), xid: x.date ? x.id : "", at2, key: s.id + "|" + date + (x.date ? "|" + x.id : at2 ? "|" + at2 : "") }); };
      // A second weekly class on the same day gets its time in its key, so the two are told apart (billing above all).
      (s.slots || []).filter(x => slotOn(x, date, d.getDay()) && validTime(x.time)).sort((a, b) => (a.time.padStart(5, "0") < b.time.padStart(5, "0") ? -1 : 1)).forEach((x, i) => add(x, i > 0));
      (s.extras || []).filter(x => x.date === date).forEach(x => add(x));
    }
  });
  return out.sort((a, b) => a.start - b.start);
}
const sheetFor = c => lessonsOf(c.s.id).some(l => !l.prep && !l.extra && l.date === c.date);
const openPlan = s => { const l = lessonsOf(s.id).find(x => !x.extra); return l && l.prep ? l : null; };
/* ---------- one class, from plan to paid. A class is found by its key: "<student>|<date>" (and "|<id>" for a one-off,
   "|@hh:mm" for a second weekly class that day). Its plan is the one made for it; for the student's next class, also the
   plan made for "the next class". Its sheet is the student's sheet of that day. */
// classes() is worked out from every student's schedule; within one render it is asked the same thing many times, so
// answers are kept until the next render or save (either can change a schedule).
let clsMemo = {};
const classesM = (from, to) => clsMemo[from + ":" + to] || (clsMemo[from + ":" + to] = classes(from, to));
const findClass = key => { const sid = String(key || "").split("|")[0]; if (!docs[sid]) return null; return classesM(-60, 120).find(c => c.key === key) || null; };
const nextOf = s => classesM(0, 60).find(x => x.s.id === s.id && !x.off && x.end > new Date()) || null;
const prevOf = c => classesM(-60, 0).filter(x => x.s.id === c.s.id && !x.off && x.start < c.start).pop() || null;
const sheetOf = c => lessonsOf(c.s.id).find(l => !l.prep && !l.extra && l.date === c.date) || null;
// The plan for "the next class": the newest plan not tied to a class, made since the student's last sheet.
// A sheet whose date is not a real day is not that last sheet: it sorts above every real date, and would hide every plan.
const nextPlan = s => { const ls = lessonsOf(s.id), last = ls.find(l => !l.prep && !l.extra && okDay(l.date)); return ls.find(l => l.prep && !l.forClass && (!last || l.date >= last.date)) || null; };
const studentPlan = s => { const nx = nextOf(s); return nx ? planOf(nx) : nextPlan(s); };
const planOf = c => { const ls = lessonsOf(c.s.id).filter(l => l.prep), tied = ls.find(l => l.forClass === c.key); if (tied) return tied;
  if (c.end > new Date()) { const nx = nextOf(c.s); return nx && nx.key === c.key ? nextPlan(c.s) : null; }
  // a past class: a plan not tied to a class, made after the class before it and by this one's day
  const pv = prevOf(c); return ls.find(l => !l.forClass && l.date <= c.date && (!pv || l.date > pv.date)) || null; };
const billsOn = c => !!(rateOf(c.s) && billOf(c.s).since && c.date >= billOf(c.s).since);
// Billing looks back 45 days (billable()); an unbilled class older than that is left alone here too.
const payOf = c => { if (!billsOn(c) || c.off) return null; const k = bkey(c), r = billedOf(c.s)[k];
  if (isObj(r) && r.ahead === true && !r.skip) return { state: "ahead", amt: +r.amt || 0 };
  if (!r && fromBalance(c)) return c.end >= new Date() ? { state: "later", amt: amountFor(c) } : billable(c.s.id).some(x => x.key === c.key) ? { state: "ahead", amt: amountFor(c) } : null;
  if (!r) return c.end >= new Date() ? { state: "later", amt: amountFor(c) } : c.date >= isoDay(new Date(Date.now() - 45 * 864e5)) && billable(c.s.id).some(x => x.key === c.key) ? { state: "due", amt: amountFor(c) } : null;
  if (r.skip) return { state: "skip" };
  const amt = +r.amt || amountFor(c), how = own(HOWS, r.how) ? r.how : howOf(c.s), on = paidOn(c.s, k, r);
  return on ? { state: "paid", on, amt, how } : { state: "sent", on: String(r.on || ""), amt, how }; };
// Where a class is, and the one thing to do next about it.
const stepOf = c => { const now = new Date(), live = c.start <= now && c.end > now, over = c.end <= now, sheets = !noSheets(c.s), pay = payOf(c);
  if (c.off) return { label: "Cancelled", act: ["class-skip", c.key, "Put it back"] };
  if (live) return { label: "On now", pen: true, act: sheets ? ["class-sheet", c.key, "Write the sheet"] : null };
  if (!over) { const p = sheets ? planOf(c) : null; return p ? { label: "Plan ready", act: ["lesson", p.id, "Open the plan"] } : sheets ? { label: "No plan yet", act: ["class-plan-for", c.key, "Plan it"] } : { label: "" }; }
  // a past class can owe both: the sheet first, and the invoice next to it (invoicing never waits for the sheet)
  if (sheets && !sheetOf(c) && c.end > new Date(Date.now() - 7 * 864e5)) return { label: "Write the sheet", pen: true, act: ["class-sheet", c.key, "Write the sheet"], act2: pay && pay.state === "due" ? ["class-bill", c.key, HOW_DO[howOf(c.s)] + " " + money(pay.amt)] : null };
  if (pay && pay.state === "due") return { label: "To invoice", pen: true, act: ["class-bill", c.key, HOW_DO[howOf(c.s)] + " " + money(pay.amt)] };
  if (pay && pay.state === "sent") return { label: "Waiting to be paid" };
  if (pay && pay.state === "paid") return { label: "Paid" };
  if (pay && pay.state === "ahead") return { label: "From balance" };
  return { label: sheets ? "Done" : "" }; };
const stepBtn = (st, cls) => (st.act ? `<button class="btn sm${cls || ""}" data-act="${st.act[0]}" data-id="${esc(st.act[1])}">${esc(st.act[2])}</button>` : "") + (st.act2 ? `<button class="btn sm" data-act="${st.act2[0]}" data-id="${esc(st.act2[1])}">${esc(st.act2[2])}</button>` : "");
// A student the tutor writes no sheets or plans for (a small child, say): their classes are on the schedule and billed, never asked about.
const noSheets = s => !!(s && s.noSheets === true);
const toWrite = () => classes(-7, 0).filter(c => !c.off && c.end < new Date() && !sheetFor(c) && !noSheets(c.s));
// A student who has gone quiet: taught before, no class for three weeks, none booked in the coming week, and nothing extra
// sent to them in that time. Home offers a practice sheet for them, once per gap: "No need" keeps it quiet until they have
// had another class. After three months without a class kewai stops asking.
const QUIET_DAYS = 21, QUIET_MAX = 90;
const quietGap = s => { if (!s || s.example || noSheets(s) || isTutor(s.name)) return 0;
  const last = lastClassOf(s), gap = daysSince(last); if (gap === null || gap < QUIET_DAYS || gap > QUIET_MAX || s.quietSkip === last) return 0;
  const nx = nextOf(s); if (nx && nx.n <= 7) return 0;
  const sent = lessonsOf(s.id).find(l => l.extra && !l.prep && okDay(l.date)); return sent && daysSince(sent.date) < QUIET_DAYS ? 0 : gap; };
/* ---------- invoices: kewai keeps who to bill, how much, and which classes are done. It sends nothing and holds no bank key:
   the tutor sends each invoice from their own invoicing page, whatever that is, with the details handed over ready to paste. ---------- */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const billOf = s => (isObj(s.bill) ? s.bill : {});
const billedOf = s => (isObj(s.billed) ? s.billed : {});
// A typed amount: "45", "45.50", "45,50" (a comma keypad) and "1,200" all mean what they look like. The server reads it the same way.
const amountOf = v => { const t = String(v == null ? "" : v).replace(/[^0-9.,]/g, ""), i = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (i < 0) return parseFloat(t);
  const whole = t.slice(0, i).replace(/[.,]/g, ""), frac = t.slice(i + 1);
  return parseFloat(t[i] === "," && frac.length === 3 ? whole + frac : whole + "." + frac); };
const rateOf = s => { const n = amountOf(billOf(s).rate); return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0; };
const amountFor = c => { const r = rateOf(c.s); return Math.round((billOf(c.s).per === "hour" ? r * c.mins / 60 : r) * 100) / 100; };
const money = n => { const cur = String(settings().cur || "$").trim().slice(0, 4) || "$"; return /^[A-Za-z]{2,}$/.test(cur) ? n.toFixed(2) + " " + cur.toUpperCase() : cur + n.toFixed(2); };
const bkey = c => c.date + (c.xid ? "|" + c.xid : c.at2 || "");
const invUrl = () => { const u = String(settings().invUrl || "").trim(); return u.length <= 500 && /^https:\/\/[^\s"'<>\\]+$/.test(u) ? u : ""; };
const invHost = () => { try { return new URL(invUrl()).hostname.replace(/^(www|app)\./, ""); } catch (e) { return ""; } };
const billLine = c => (String(settings().billWhat || "").trim() || "Mandarin class") + ", " + DAYS[c.d.getDay()] + " " + c.d.getDate() + " " + MONTHS[c.d.getMonth()] + " " + c.d.getFullYear() + ", " + (LENGTHS[c.mins] || c.mins + " min");
// Finished classes since billing was switched on for that student. Only the last 45 days are looked at.
const billable = sid => classes(-45, 0).filter(c => (!sid || c.s.id === sid) && !c.off && c.end < new Date() && rateOf(c.s) && billOf(c.s).since && c.date >= billOf(c.s).since);
const toBill = () => billable().filter(c => !fromBalance(c) && !own(billedOf(c.s), bkey(c)));
/* ---------- paying ahead: a student sends money now and then, and each class comes off what is left.
   Money in is kept on the student as topups; a class that came off is a mark in billed, like any other, with ahead: true.
   A class that has just finished counts at once; its mark is written the next time the saved data is fresh (aheadSync),
   so the amount stays what it was on the day even if the rate changes later. ---------- */
const isAhead = s => billOf(s).ahead === true && !s.example && !!rateOf(s);
const aheadSince = s => (okDay(billOf(s).aheadFrom) ? billOf(s).aheadFrom : billOf(s).since || "");
const fromBalance = c => isAhead(c.s) && !!aheadSince(c.s) && c.date >= aheadSince(c.s);
const topupsOf = s => (Array.isArray(s.topups) ? s.topups : []).filter(t => isObj(t) && +t.amt > 0 && okDay(t.on));
const cents = n => Math.round((+n || 0) * 100);
// A class that was cancelled, moved or removed after it came off the balance: its money goes back.
const aheadGone = (s, k) => { const date = k.slice(0, 10), xid = k[10] === "|" ? k.slice(11) : ""; if (date < isoDay(new Date(Date.now() - 45 * 864e5))) return false;
  return xid ? !(s.extras || []).some(x => x.id === xid && x.date === date) : (s.skips || []).includes(date); };
const aheadMarks = s => Object.keys(billedOf(s)).filter(k => isObj(s.billed[k]) && s.billed[k].ahead === true && !s.billed[k].skip && !aheadGone(s, k));
const aheadOpen = s => (isAhead(s) ? billable(s.id).filter(c => fromBalance(c) && !own(billedOf(s), bkey(c))) : []);
const aheadMark = c => ({ on: c.date, amt: amountFor(c), how: "ahead", ahead: true });
const balanceOf = s => (topupsOf(s).reduce((n, t) => n + cents(t.amt), 0) - aheadMarks(s).reduce((n, k) => n + cents(s.billed[k].amt), 0) - aheadOpen(s).reduce((n, c) => n + cents(amountFor(c)), 0)) / 100;
// What the student's next class costs, and so how many more the balance covers.
const nextPrice = s => { const nx = nextOf(s); return nx ? amountFor(nx) : billOf(s).per === "hour" ? Math.round(rateOf(s) * ((s.slots || [])[0] && +s.slots[0].mins || 60) / 60 * 100) / 100 : rateOf(s); };
const coversOf = s => { const p = cents(nextPrice(s)), b = cents(balanceOf(s)); return p > 0 && b > 0 ? Math.floor(b / p) : 0; };
const balanceLow = s => isAhead(s) && topupsOf(s).length > 0 && coversOf(s) < 1;
const balanceLine = s => { const b = balanceOf(s), n = coversOf(s), last = topupsOf(s).sort((a, b) => a.on.localeCompare(b.on)).pop();
  return (!last ? "No money in yet. Add what " + s.name + " has sent you." : b < 0 ? "The last class went over what was paid ahead." : n ? "Enough for " + n + " more " + (n === 1 ? "class." : "classes.") : b > 0 ? "Less than one class." : "Nothing left.") + (last ? " Last payment " + money(+last.amt) + ", " + shortDay(last.on) + "." : ""); };
const balanceWord = s => { const b = balanceOf(s); return b < 0 ? "owes " + money(-b) : money(b) + " left"; };
// Writes down the classes that have come off, and takes back marks of classes that didn't happen. Run only on data just
// fetched, or just before something here changes the rate, so an old copy on this device is never saved over newer work.
function aheadSync(only){
  if (S.loadErr) return;
  students().forEach(s => { if (s.example || (only && s.id !== only)) return;
    const gone = Object.keys(billedOf(s)).filter(k => isObj(s.billed[k]) && s.billed[k].ahead === true && aheadGone(s, k)), due = aheadOpen(s); if (!gone.length && !due.length) return;
    const m = Object.assign({}, billedOf(s)); gone.forEach(k => { delete m[k]; }); due.forEach(c => { m[bkey(c)] = aheadMark(c); }); s.billed = m; save(s.id); });
}
// Payments PayPal says came in (api/bill?received=1). One from a student who pays ahead goes on their balance by itself when
// it comes from the PayPal account or email kewai knows as theirs; any other is only offered in the form, for one tap.
const recvDay = t => { const d = new Date(t.at); return isNaN(d) ? "" : isoDay(d); };
const recvUsed = id => students().some(s => (Array.isArray(s.topups) ? s.topups : []).some(t => t && t.pp === id));
const sameMail = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const recvIs = (s, t) => { const b = billOf(s); return (!!b.ppPayer && b.ppPayer === t.payer) || sameMail(b.email, t.email); };
const recvFor = s => (S.recv || []).filter(t => !recvUsed(t.id) && !(s.topupsOff || []).includes(t.id) && !students().some(o => o.id !== s.id && isAhead(o) && recvIs(o, t)));
function recvTake(s, t, by){
  const on = recvDay(t); if (!on || recvUsed(t.id)) return false;
  const list = Array.isArray(s.topups) ? s.topups.slice() : [];
  // The same payment typed in by hand earlier is that payment, not a second one.
  const i = list.findIndex(x => x && !x.pp && x.via === "paypal" && cents(x.amt) === cents(t.amt) && Math.abs(Date.parse(x.on) - Date.parse(on)) <= 3 * 864e5);
  if (i >= 0) list[i] = Object.assign({}, list[i], { pp: t.id }); else list.push({ id: "pp-" + t.id, on, amt: t.amt, via: "paypal", pp: t.id });
  s.topups = list; s.topupsOff = (s.topupsOff || []).filter(x => x !== t.id);
  if (by && t.payer) s.bill = Object.assign({}, billOf(s), { ppPayer: t.payer });
  if (i < 0) aheadFromBy(s, on); save(s.id); return i < 0;
}
const aheadFromBy = (s, on) => { const b = billOf(s); if (!okDay(b.aheadFrom) || on < b.aheadFrom) s.bill = Object.assign({}, b, { aheadFrom: on, since: b.since && b.since < on ? b.since : on }); };
function recvApply(){
  if (!cardUsd()) return; const added = [];
  students().filter(isAhead).forEach(s => recvFor(s).forEach(t => { if (recvIs(s, t) && recvDay(t) >= aheadSince(s) && recvTake(s, t)) added.push(money(t.amt) + " from " + s.name); }));
  if (added.length) toast("PayPal: " + added.join(", ") + (added.length === 1 ? " is on their balance." : " are on their balances."));
}
const recvLoad = () => { if (!S.pp || !students().some(isAhead)) return Promise.resolve();
  return net("api/bill?received=1").then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (!j) return; S.recvNeed = String(j.need || ""); if (Array.isArray(j.received)) { S.recv = j.received.filter(t => isObj(t) && t.id && +t.amt > 0); recvApply(); } renderSoon(); }); };
const VIAS = { paypal: "PayPal", cash: "Cash", bank: "Bank transfer, Zelle or Venmo", other: "Another way", start: "Was already on their balance" };
function topForm(s){
  const f = S.top || {}, pays = recvFor(s).slice(0, 4);
  return `<div class="addc topform"><div class="row"><label class="f">Amount<input id="tu-amt" data-top="amt" inputmode="decimal" value="${esc(f.amt || "")}" placeholder="80" maxlength="10" autocomplete="off"></label>
      <label class="f">Date it came in<input id="tu-date" type="date" data-top="on" value="${esc(f.on || today())}" max="${today()}"></label>
      <label class="f">How<select id="tu-via" data-top="via">${opts(VIAS, f.via || (howOf(s) === "cash" ? "cash" : "paypal"))}</select></label></div>
    ${pays.length ? `<p class="hint">Or pick one PayPal shows you received. kewai then knows that account is ${esc(s.name)}'s, and adds the next ones by itself.</p><div class="needs">${pays.map(t => `<div class="need"><span><b>${money(+t.amt)}</b> from ${esc(t.name || t.email || "someone")}<br><span class="hint">${esc(shortDay(recvDay(t)))}</span></span><span class="acts"><button class="btn sm" data-act="topup-pp" data-id="${esc(s.id + " " + t.id)}">Add this</button></span></div>`).join("")}</div>` : ""}
    <div class="actions"><button class="btn sm primary" data-act="topup-save" data-id="${s.id}">Add to balance</button><button class="btn sm quiet" data-act="topup-open" data-id="${s.id}">Close</button></div></div>`;
}
// Everything in and out, newest first.
function balanceRows(s){
  const rows = topupsOf(s).map(t => ({ on: t.on, o: 1, html: `<span><b>+${money(+t.amt)}</b><br><span class="hint">${t.via === "start" ? "Already on the balance" : "Paid" + (t.via === "cash" ? " in cash" : VIAS[t.via] && t.via !== "other" ? " by " + (t.via === "paypal" ? "PayPal" : VIAS[t.via].toLowerCase().replace("zelle or venmo", "Zelle or Venmo")) : "")}, ${shortDay(t.on)}</span></span><span class="acts"><button class="btn sm quiet" data-act="topup-del" data-id="${esc(s.id + " " + t.id)}" aria-label="Remove the ${money(+t.amt)} from ${esc(shortDay(t.on))}">Remove</button></span>` }))
    .concat(aheadMarks(s).map(k => ({ on: k.slice(0, 10), k, amt: +s.billed[k].amt || 0 })), aheadOpen(s).map(c => ({ on: c.date, k: bkey(c), amt: amountFor(c) })), Object.keys(billedOf(s)).filter(k => isObj(s.billed[k]) && s.billed[k].skip && isAhead(s) && k.slice(0, 10) >= aheadSince(s)).map(k => ({ on: k.slice(0, 10), k, skip: true })))
    .sort((a, b) => b.on.localeCompare(a.on) || (b.o ? -1 : 0) - (a.o ? -1 : 0));
  const recent = new Set(billable(s.id).map(bkey)), all = S.balAll === s.id, show = all ? rows : rows.slice(0, 8);
  return `<div class="needs balrows">${show.map(r => `<div class="need">${r.html || `<span><b>${r.skip ? money(0) : "−" + money(r.amt)}</b><br><span class="hint">Class on ${shortDay(r.on)}${r.skip ? ", no charge" : ""}</span></span>${recent.has(r.k) ? `<span class="acts"><button class="btn sm quiet" data-act="${r.skip ? "bill-undo" : "bill-skip"}" data-id="${esc(s.id + "|" + (r.k[10] === "@" ? r.k.slice(0, 10) + "|" + r.k.slice(10) : r.k))}">${r.skip ? "Charge it" : "No charge"}</button></span>` : ""}`}</div>`).join("")}</div>${rows.length > 8 ? `<div class="actions"><button class="btn sm quiet" data-act="balance-all" data-id="${s.id}">${all ? "Show the latest" : "Show all " + rows.length}</button></div>` : ""}`;
}
function balanceRow(s, named){
  const b = balanceOf(s), low = balanceLow(s), open = S.topFor === s.id, hist = S.balFor === s.id, a = s.topAsk, asked = isObj(a) && a.n === topupsOf(s).length && okDay(a.on) ? a.on : "";
  return `<div class="need balance"><span>${named ? `<b>${esc(s.name)}</b>, ` : ""}<b class="balnum${b < 0 ? " over" : ""}">${esc(balanceWord(s))}</b><br><span class="hint">${esc(balanceLine(s))}${asked ? " Asked " + daysAgo(asked) + "." : ""}</span></span>
    <span class="acts"><button class="btn sm${low && !asked ? "" : " primary"}" data-act="topup-open" data-id="${s.id}" aria-expanded="${open}">Add money</button>${topupsOf(s).length ? `<button class="btn sm${low && !asked ? " primary" : ""}" data-act="topup-ask" data-id="${s.id}">Ask for a top-up</button>` : ""}<button class="btn sm quiet" data-act="balance-open" data-id="${s.id}" aria-expanded="${hist}">${hist ? "Hide" : "Details"}</button></span></div>${open ? topForm(s) : ""}${hist ? balanceRows(s) : ""}`;
}
const recvHint = () => (S.pp && S.recvNeed === "permission" ? `<p class="hint">PayPal isn't showing kewai the payments you receive yet. At developer.paypal.com, open kewai's app, tick Transaction Search and save. Until then, add money by hand.</p>` : S.pp && S.recv ? `<p class="hint">Payments from PayPal go on by themselves once kewai knows whose account it is. PayPal can take up to three hours to show one.</p>` : "");
const topNote = s => { const b = balanceOf(s), n = coversOf(s), first = String(s.name || "").trim().split(/\s+/)[0], pp = howOf(s) === "paypal" ? paypalName() : "";
  return "Hi" + (first ? " " + first : "") + ", " + (b < 0 ? "our lessons have gone " + money(-b) + " over what you've paid ahead." : b > 0 ? "you have " + money(b) + " left for lessons, " + (n ? "enough for " + n + " more " + (n === 1 ? "class" : "classes") + "." : "which is less than one class.") : "what you paid ahead for lessons is used up.") + (pp ? " You can top up here: https://paypal.me/" + pp : " Could you top up when you have a moment?") + " Thank you!"; };
// How each student pays: an emailed invoice, PayPal, cash, or something else. It decides what the tutor is handed after a class.
const HOWS = { invoice: "Invoice I send (Mercury, etc.)", card: "Apple Pay or card", paypal: "PayPal", cash: "Cash", other: "Another way" };
const howOf = s => (own(HOWS, billOf(s).how) ? billOf(s).how : "invoice");
const HOW_DO = { invoice: "Invoice", card: "Pay link", paypal: "PayPal", cash: "Cash", other: "Payment" };
const HOW_DONE = { invoice: "Invoiced", card: "Pay link sent", paypal: "Requested", cash: "Paid", other: "Paid" };
const HOW_MARK = { invoice: "Mark as invoiced", card: "Mark as sent", paypal: "Mark as requested", cash: "Mark as paid", other: "Mark as paid" };
// Apple Pay and card: kewai's server makes a link to Stripe's payment page, and Stripe pays out to the bank set there (Mercury).
// It is in dollars only. S.paid holds what Stripe has confirmed, by "<student>|<class>".
const cardUsd = () => { const c = String(settings().cur || "").trim(); return !c || c === "$" || /^usd$/i.test(c); };
const paidBy = (s, c) => (S.paid || {})[s.id + "|" + bkey(c)] || null;
const paypalName = () => { const m = /^(?:(?:https?:\/\/)?(?:www\.)?paypal\.me\/)?@?([A-Za-z0-9]{1,20})\/?$/i.exec(String(settings().paypal || "").trim()); return m ? m[1] : ""; };
// The message a student gets when the tutor asks for payment: short, with the PayPal link when there is one.
const billNote = c => { const pp = paypalName(), amt = amountFor(c), first = String(c.s.name || "").trim().split(/\s+/)[0];
  return "Hi" + (first ? " " + first : "") + ", for our class on " + DAYS[c.d.getDay()] + " " + c.d.getDate() + " " + MONTHS[c.d.getMonth()] + ": " + money(amt) + "." + (pp ? " You can pay here: https://paypal.me/" + pp + "/" + amt : "") + " Thank you!"; };
function billForm(c){
  const b = billOf(c.s), how = howOf(c.s), u = how === "invoice" ? invUrl() : "", email = String(b.email || "").trim(), amt = amountFor(c), pp = how === "paypal" ? paypalName() : "";
  const line = (label, val, can) => `<div class="bl"><span class="hint">${label}</span><b>${esc(val)}</b>${can ? `<button class="btn sm quiet" data-act="bill-copy" data-id="${esc(val)}">Copy</button>` : ""}</div>`;
  // kewai can email the request itself when the server is set up for it, the student has an email, and replies have somewhere to go.
  const card = how === "card", cardOk = card && S.card && cardUsd();
  const bankOk = bankFor(c.s), ppOk = ppFor(c.s), byMail = S.mail && (how === "paypal" || how === "other" || cardOk), canMail = bankOk || ppOk || (byMail && !!email && !!String(settings().replyTo || "").trim());
  return `<div class="addc">${how === "invoice" || ((how === "paypal" || byMail) && email) ? line("Send to", email || "No email yet", !!email) : ""}${how === "invoice" && S.merc ? `<label class="f">Name on the invoice<input id="bf-name" data-bill="name" data-sid="${c.s.id}" value="${esc(b.name || "")}" placeholder="${esc(c.s.name)}" maxlength="200" autocomplete="off"></label>` : ""}${line("Amount", money(amt), how !== "cash")}${how === "cash" ? "" : line("For", billLine(c), true)}${pp && !ppOk ? line("Link", "https://paypal.me/" + pp + "/" + amt, true) : ""}
    ${how === "invoice" && !email ? `<label class="f">${esc(c.s.name)}'s email, for the invoice<input type="email" data-bill="email" data-sid="${c.s.id}" placeholder="name@example.com" autocomplete="off" autocapitalize="off"></label>` : ""}
    ${how === "invoice" && !u && !S.merc ? `<p class="hint">Add the address of your invoicing page in Settings, and a button here opens it.</p>` : ""}
    ${byMail && !canMail ? `<p class="hint">To have kewai email this for you: ${email ? "" : "add " + esc(c.s.name) + "'s email on their page"}${email || String(settings().replyTo || "").trim() ? "" : ", and "}${String(settings().replyTo || "").trim() ? "" : "add your own email in Settings, so replies reach you"}.</p>` : ""}
    ${card && !S.card ? `<p class="hint">Apple Pay and card payments aren't switched on for kewai yet, so there's no link to send. Mark it by hand for now.</p>` : card && !cardUsd() ? `<p class="hint">Card links are in US dollars, and your currency in Settings isn't $.</p>` : ""}
    ${bankOk ? `<p class="hint">Mercury emails ${esc(email)} an invoice for ${money(amt)}, from your Mercury account. When it's paid, it shows as paid here.</p>` : ppOk ? `<p class="hint">PayPal sends ${esc(c.s.name)} a payment request for ${money(amt)} from your PayPal account, to ${esc(email)}. It waits in their PayPal and they pay it there; when they do, it shows as paid here.</p>` : canMail ? `<p class="hint">Email it sends ${esc(c.s.name)} the amount${pp ? " and the PayPal link" : cardOk ? " and a link to pay with Apple Pay or a card" : ""} from kewai, with replies going to you.${cardOk ? " When they pay, the class shows as paid here." : ""}</p>` : cardOk ? `<p class="hint">Send writes the message with a link to pay with Apple Pay or a card. When they pay, the class shows as paid here and the money goes to your bank.</p>` : how === "paypal" ? `<p class="hint">${pp ? "Send writes the message with that link for you; you choose where it goes. The link opens PayPal with the amount filled in." : "Add your PayPal.me name in Settings and the message carries a ready-made payment link."}</p>` : ""}
    <div class="actions">${u && !bankOk ? `<a class="btn sm primary" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open ${esc(invHost() || "invoicing")}</a>` : ""}${canMail ? `<button class="btn sm primary" data-act="bill-mail" data-id="${c.key}"${S.mailing === c.key ? " disabled" : ""}>${S.mailing === c.key ? "Sending…" : bankOk ? "Send invoice from Mercury" : ppOk ? "Send PayPal request" : "Email it to " + esc(c.s.name)}</button>` : ""}${how === "paypal" ? `<button class="btn sm${canMail ? "" : " primary"}" data-act="bill-send" data-id="${c.key}">${canMail ? "Send another way" : "Send to " + esc(c.s.name)}</button>` : ""}${cardOk ? `<button class="btn sm${canMail ? "" : " primary"}" data-act="card-send" data-id="${c.key}"${S.linking === c.key ? " disabled" : ""}>${S.linking === c.key ? "Making the link…" : canMail ? "Send another way" : "Send pay link to " + esc(c.s.name)}</button>` : ""}<button class="btn sm${u || how === "paypal" || canMail || cardOk ? "" : " primary"}" data-act="bill-done" data-id="${c.key}">${HOW_MARK[how]}</button><button class="btn sm quiet" data-act="bill-skip" data-id="${c.key}">No charge for this class</button><button class="btn sm quiet" data-act="ahead-on" data-id="${c.key}">${esc(c.s.name)} pays ahead</button><button class="btn sm quiet" data-act="bill-open" data-id="${c.key}">Close</button></div></div>`;
}
function billCard(s){
  const b = billOf(s), how = howOf(s), d = `data-sid="${s.id}"`, ahead = isAhead(s), cs = billable(s.id).filter(c => !fromBalance(c)).reverse();
  const state = c => { const r = billedOf(s)[bkey(c)]; return !r ? `<button class="btn sm${S.bill === c.key ? "" : " primary"}" data-act="bill-open" data-id="${c.key}">${S.bill === c.key ? "Close" : HOW_DO[how]}</button>`
    : paidBy(s, c) && !r.skip ? `<span class="hint">Paid by card ${esc(fmtDate(paidBy(s, c).at))}</span>`
    : `<span class="hint">${r.skip ? "No charge" : (HOW_DONE[r.how] || "Invoiced") + " " + esc(fmtDate(r.on))}</span><button class="btn sm quiet" data-act="bill-undo" data-id="${c.key}"${S.undoing === bkey(c) ? " disabled" : ""}>${S.undoing === bkey(c) ? "Cancelling…" : "Undo"}</button>`; };
  // Set once, then out of the way: with a rate in place the settings fold to one line, and the classes to charge stay in view.
  const openSet = S.billEdit === s.id || !rateOf(s);
  const sum = [money(+String(b.rate || "").replace(",", ".") || 0) + (b.per === "hour" ? " an hour" : " a class"), ahead ? "paid ahead" : "", ({ invoice: "by invoice", card: "by Apple Pay or card", paypal: "by PayPal", cash: "in cash" })[how] || "", (how === "invoice" || how === "paypal" || how === "card") && b.email ? b.email : "", how === "invoice" && b.name ? "invoices to " + b.name : ""].filter(Boolean).map(esc).join(" · ");
  return `<div class="card" id="billing"><div style="display:flex;align-items:center;gap:10px"><h2 class="grow">Getting paid</h2>${rateOf(s) ? `<button class="btn sm quiet" data-act="bill-edit" data-id="${s.id}" aria-expanded="${openSet}">${openSet ? "Done" : "Change"}</button>` : ""}</div>
    ${openSet ? `    <div class="row"><label class="f">How ${esc(s.name)} pays<select id="b-how" data-bill="how" ${d}>${opts(HOWS, how)}</select></label>
      <label class="f">Rate<input id="b-rate" data-bill="rate" ${d} inputmode="decimal" value="${esc(b.rate || "")}" placeholder="50" maxlength="10" autocomplete="off"></label>
      <label class="f">Charged<select id="b-per" data-bill="per" ${d}><option value="class"${b.per === "hour" ? "" : " selected"}>Per class</option><option value="hour"${b.per === "hour" ? " selected" : ""}>Per hour</option></select></label>
      <label class="f">When<select id="b-ahead" data-bill="ahead" ${d}><option value="">After each class</option><option value="1"${b.ahead === true ? " selected" : ""}>Ahead, and classes come off it</option></select></label>
      ${b.ahead === true ? `<label class="f">Classes come off from<input id="b-from" type="date" data-bill="aheadFrom" ${d} value="${esc(aheadSince(s))}" max="${today()}"></label>` : ""}
      ${how === "invoice" || how === "paypal" || how === "card" || (how === "other" && S.mail) ? `<label class="f">${how === "invoice" ? "Email for invoices" : how === "paypal" && S.pp ? "Their PayPal email" : S.mail || how === "card" ? "Their email, for payment requests" : "Their PayPal email, if you want it handy"}<input type="email" id="b-email" data-bill="email" ${d} value="${esc(b.email || "")}" placeholder="name@example.com" maxlength="200" autocomplete="off"></label>` : ""}
      ${how === "invoice" ? `<label class="f">Name on invoices<input id="b-name" data-bill="name" ${d} value="${esc(b.name || "")}" placeholder="${esc(s.name)}" maxlength="200" autocomplete="off"></label>` : ""}</div>
    ${how === "invoice" && S.merc ? `<p class="hint">Mercury makes the invoice out to this name: a full name, or a company if one pays. Left empty, it is made out to ${esc(s.name)}. A change applies from the next invoice.</p>` : ""}` : `<p>${sum}</p>${(how === "invoice" || ((how === "paypal" || how === "card") && S.mail)) && !b.email && !ahead ? `<p class="hint">No email yet, so nothing can be sent to ${esc(s.name)}. Tap Change to add it.</p>` : ""}`}
    ${ahead ? `<div class="needs" style="margin-top:12px">${balanceRow(s)}</div>${recvHint()}` : ""}
    ${cs.length ? `${ahead ? `<p class="hint">Classes from before they paid ahead:</p>` : ""}<div class="needs" style="margin-top:12px">${cs.map(c => `<div class="need"><span><b>${DAYS[c.d.getDay()]} ${c.d.getDate()} ${MONTHS[c.d.getMonth()]}</b>, ${LENGTHS[c.mins] || c.mins + " min"}${(billedOf(s)[bkey(c)] || {}).skip ? "" : ", " + money(+(billedOf(s)[bkey(c)] || {}).amt || amountFor(c))}</span><span class="acts">${state(c)}</span></div>${S.bill === c.key && !own(billedOf(s), bkey(c)) ? billForm(c) : ""}`).join("")}</div>` : ""}
    <p class="hint">${rateOf(s) ? "" : "Leave the rate empty and kewai stays out of it for " + esc(s.name) + ". "}Only you see this. ${ahead ? "Each class comes off the balance once it's over, and nothing is asked for while there's money left." : "With a rate set, each class from today on is lined up here and on Home once it's over."} ${how === "card" ? "Card payments go through Stripe straight to your bank; kewai never holds the money." : "kewai takes no payment itself."}</p></div>`;
}
/* ---------- Money: what to ask for, what is still owed, and what has come in, all in one place ---------- */
// A new student starts with the tutor's usual rate and way of being paid, when those are set.
const usualBill = s => { const st = settings(), r = amountOf(st.rate); if (s && !s.bill && Number.isFinite(r) && r > 0) s.bill = { rate: String(st.rate).replace(/[^0-9.,]/g, "").slice(0, 10), per: "class", how: own(HOWS, st.how) ? st.how : "paypal", since: today() }; return s; };
// Whether kewai's server can email this student's request itself.
const bankFor = s => !!S.merc && howOf(s) === "invoice" && cardUsd() && !!String(billOf(s).email || "").trim();
// Whether PayPal itself sends this student the request, from the tutor's PayPal business account.
const ppFor = s => !!S.pp && howOf(s) === "paypal" && cardUsd() && !!String(billOf(s).email || "").trim();
// Taking back a request PayPal sent, or an invoice Mercury wrote, cancels it there first, so it can't be paid by mistake; only then does it come off the list.
// If PayPal or Mercury says it was paid meanwhile, it is kept, as paid.
function invGo(send){
  invKeep(); const f = S.inv || {}, s = docs[f.who]; if (!s || S.invBusy) return "norender";
  const email = String(f.email || "").trim(), amt = Math.round(amountOf(f.amt) * 100) / 100, what = String(f.what || "").trim().slice(0, 200), date = /^\d{4}-\d{2}-\d{2}$/.test(f.date || "") && f.date <= today() ? f.date : "";
  const bad = !(amt > 0) ? "Put in the amount." : amt > 5000 ? "That's more than kewai sends in one invoice ($5,000)." : !what ? "Say what it's for." : !date ? "Pick a date, today or earlier." : send && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Put in the email it goes to." : "";
  if (bad) { toast(bad); return; }
  const ch = { id: newId("c"), date, amt, what }, k = date + "|" + ch.id;
  s.bill = Object.assign({}, billOf(s), email ? { email } : {}, { name: String(f.name || "").trim() });
  s.charges = (Array.isArray(s.charges) ? s.charges : []).concat([ch]);
  const done = msg => { S.inv = null; S.invBusy = false; S.view = "money"; toast(msg); render(); };
  if (!send) { s.billed = Object.assign({}, billedOf(s), { [k]: { on: today(), amt, how: "invoice" } }); save(s.id); done("Marked as invoiced. It's under Waiting in Money."); return; }
  save(s.id); S.invBusy = true; render();
  const fail = msg => { S.invBusy = false; s.charges = s.charges.filter(x => x.id !== ch.id); save(s.id); toast(msg); render(); };
  settle(s.id).then(() => net("api/bill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: s.id, date, time: "00:00", xid: ch.id, day: today() }) }))
    .then(r => r.json().then(j => ({ r, j }), () => ({ r, j: {} })))
    .then(({ r, j }) => { if (r.ok && j.ok && j.mark) { s.billed = Object.assign({}, billedOf(s), { [k]: j.mark }); save(s.id); done("Invoice sent to " + j.to + " from Mercury."); }
      else fail(j.error === "mercury" ? "Mercury didn't take the invoice" + (j.why ? ": " + String(j.why).replace(/[.\s]+$/, "") : "") + ". Nothing was sent." : j.error === "no_email" ? "Put in the email it goes to." : j.error === "not_usd" ? "Mercury invoices are in US dollars, and your currency in Settings isn't $." : "Couldn't send it. Nothing was sent; try again."); },
      () => fail("Couldn't reach kewai. Nothing was sent; try again."));
  return "norender";
}
const takeBack = (s, k) => { const ch = chargeOf(s, k), c = ch ? { date: ch.date, start: new Date(0, 0, 1, 0, 0), at2: "", xid: ch.id } : billable(s.id).find(c => bkey(c) === k), r0 = billedOf(s)[k], where = isObj(r0) && r0.bank ? "Mercury" : "PayPal", thing = where === "Mercury" ? "invoice" : "request";
  if (!c) { toast("That class is too old to cancel from here. Cancel the " + thing + " in " + where + "."); return "norender"; }
  if (S.undoing) return "norender"; S.undoing = k; render();
  const fin = (msg, change) => { S.undoing = ""; if (change) { const m = Object.assign({}, s.billed); change(m); s.billed = m; save(s.id); } toast(msg); render(); };
  net("api/bill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: s.id, date: c.date, time: pad2(c.start.getHours()) + ":" + pad2(c.start.getMinutes()), second: !!c.at2, xid: c.xid || "", day: today(), cancel: true }) })
    .then(r => r.json().then(j => ({ r, j }), () => ({ r, j: {} })))
    .then(({ r, j }) => { const w = j.via === "mercury" ? "Mercury" : j.via === "paypal" ? "PayPal" : where;
      return !(r.ok && j.ok) ? fin(j.error === "paypal" || j.error === "mercury" ? (j.error === "mercury" ? "Mercury" : "PayPal") + " didn't cancel it" + (j.why ? ": " + String(j.why).replace(/[.\s]+$/, "") : "") + ". Nothing changed." : "Couldn't cancel it. Nothing changed; try again.")
      : j.paid ? fin(w + " says that one is already paid, so it stays, as paid.", m => { m[k] = Object.assign({}, m[k], { paid: today() }); })
      : j.processing ? fin(w + " says their payment is already on its way, so it can't be cancelled. Nothing changed.")
      : fin(j.none ? "Taken off the list." : "Cancelled in " + w + " and taken off the list. " + String(s.name || "").split(" ")[0] + " can't pay it now.", m => { delete m[k]; }); },
      () => fin("Couldn't reach kewai. Nothing changed; try again."));
  return "norender"; };
const canMailFor = s => { const how = howOf(s); if (bankFor(s) || ppFor(s)) return true; return !!S.mail && how !== "cash" && (how !== "card" || (S.card && cardUsd())) && !(how === "invoice" && invUrl()) && !!String(billOf(s).email || "").trim() && !!String(settings().replyTo || "").trim(); };
// The day a billed class was paid, or "" while it is still owed. Cash counts as paid when it is marked; a card payment when Stripe says so.
const paidOn = (s, k, r) => { if (!isObj(r) || r.skip) return ""; const card = (S.paid || {})[s.id + "|" + k] || (S.bankPaid || {})[s.id + "|" + k]; return card ? String(card.at || r.on || "") : r.paid ? String(r.paid) : r.how === "cash" || (r.how === "other" && !r.mail) ? String(r.on || "") : ""; };
const ledger = () => { const out = []; students().filter(s => !s.example).forEach(s => Object.keys(billedOf(s)).forEach(k => { const r = s.billed[k]; if (!isObj(r) || r.skip || r.ahead === true) return; out.push({ s, k, r, id: s.id + " " + k, date: k.slice(0, 10), amt: +r.amt || 0, paid: paidOn(s, k, r) }); }));
  // Money paid ahead counts on the day it came in, not again as each class uses it.
  students().filter(s => !s.example).forEach(s => topupsOf(s).forEach(t => { if (t.via !== "start") out.push({ s, k: "", r: {}, top: t, id: s.id + " " + t.id, date: t.on, amt: +t.amt, paid: t.on }); })); return out; };
const askWord = c => { const s = c.s, how = howOf(s), a = money(amountFor(c)); return how === "cash" ? "Got " + a + " in cash" : bankFor(s) ? "Send invoice for " + a : ppFor(s) ? "Send PayPal request for " + a : canMailFor(s) ? "Email request for " + a : how === "card" && S.card && cardUsd() ? "Send pay link for " + a : how === "paypal" ? "Send request for " + a : how === "invoice" ? (invUrl() ? "Invoice " + a + " in " + (invHost() || "your invoicing page") : "Invoice " + a) : "Mark " + a + " paid"; };
const daysAgo = iso => { const n = Math.round((Date.parse(today() + "T00:00:00Z") - Date.parse(iso + "T00:00:00Z")) / 864e5); return !(n >= 0) ? "" : n === 0 ? "today" : n === 1 ? "yesterday" : n + " days ago"; };
const shortDay = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? DAYS[new Date(+m[1], +m[2] - 1, +m[3]).getDay()].slice(0, 3) + " " + (+m[3]) + " " + MONTHS[+m[2] - 1].slice(0, 3) : ""; };
// A one-off invoice: an amount and what it's for, to one student, on its own rather than for a class. It is kept on the
// student as a charge ("c-…") and billed like a class, so Waiting, History, Undo and Mercury's paid check all work the same.
const chargeOf = (s, k) => { const m = /^(\d{4}-\d{2}-\d{2})\|(c-[A-Za-z0-9-]+)$/.exec(k || ""); return m ? (Array.isArray(s.charges) ? s.charges : []).find(x => x && x.id === m[2]) || null : null; };
const invKeep = () => { S.inv = S.inv || {}; [["email", "inv-email"], ["name", "inv-name"], ["amt", "inv-amt"], ["what", "inv-what"], ["date", "inv-date"]].forEach(([k, id]) => { const e = $("#" + id); if (e) S.inv[k] = e.value; }); };
function viewInvoice(){
  const ss = students().filter(s => !s.example), f = S.inv || {}, s = docs[f.who] && docs[f.who].kind === "student" ? docs[f.who] : null, b = s ? billOf(s) : {};
  const email = f.email !== undefined ? f.email : String(b.email || ""), name = f.name !== undefined ? f.name : String(b.name || ""), busy = !!S.invBusy;
  const what = f.what !== undefined ? f.what : String(settings().billWhat || "").trim() || "Mandarin lessons";
  return `<div class="page narrow"><div class="ph"><div class="grow"><h1>New invoice</h1><p>For anything that isn't a single class: a package of lessons, materials, a makeup fee. It goes on the student's account like any other charge.</p></div></div>
    <div class="card invform">
      <label class="f">Who it's for<select id="inv-who"><option value="">Choose a student…</option>${ss.map(x => `<option value="${x.id}"${s && s.id === x.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      ${s ? `<label class="f">Email it goes to<input id="inv-email" type="email" value="${esc(email)}" placeholder="name@example.com" autocomplete="off" autocapitalize="off"></label>
      <label class="f">Name on the invoice<input id="inv-name" value="${esc(name)}" placeholder="${esc(s.name)}" maxlength="200" autocomplete="off"></label>
      <div class="frow"><label class="f">Amount<input id="inv-amt" inputmode="decimal" value="${esc(f.amt || "")}" placeholder="${esc(money(0).replace(/0\.00.*/, "") || "$")}0.00" autocomplete="off"></label>
      <label class="f">Date<input id="inv-date" type="date" value="${esc(f.date || today())}" max="${today()}"></label></div>
      <label class="f">What it's for<input id="inv-what" value="${esc(what)}" maxlength="200" autocomplete="off"></label>
      ${S.merc ? `<p class="hint">Mercury emails the invoice from your Mercury account. When it's paid, it shows as paid in Money.</p>` : `<p class="hint">Mercury isn't connected, so kewai can't send it for you. Send it however you usually do, then mark it here so it shows under Waiting in Money.</p>`}
      <div class="actions">${S.merc ? `<button class="btn primary" data-act="inv-send"${busy ? " disabled" : ""}>${busy ? "Sending…" : "Send invoice from Mercury"}</button>` : ""}<button class="btn${S.merc ? " quiet" : " primary"}" data-act="inv-mark"${busy ? " disabled" : ""}>Mark as invoiced, sent by hand</button></div>` : `<p class="hint">Pick who it's for, and their email and name fill in.</p>`}
    </div></div>`;
}
function viewMoney(){
  const ss = students().filter(s => !s.example), st = settings(), ask = toBill().sort((a, b) => a.start - b.start), all = ledger();
  const waiting = all.filter(x => !x.paid).sort((a, b) => String(a.r.on).localeCompare(String(b.r.on))), got = all.filter(x => x.paid).sort((a, b) => b.paid.localeCompare(a.paid) || b.date.localeCompare(a.date));
  const sum = xs => xs.reduce((n, x) => n + x.amt, 0), ym = today().slice(0, 7), anyRate = ss.some(rateOf);
  const needMe = (S.mail && !String(st.replyTo || "").trim()) || (ss.some(s => rateOf(s) && howOf(s) === "paypal") && !paypalName());
  const setOpen = S.mSetup === undefined ? !anyRate || needMe : S.mSetup;
  const stat = (n, label, sub) => `<div class="stat"><b>${n}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const lack = s => { const how = howOf(s); return how === "cash" || String(billOf(s).email || "").trim() || !(S.mail || how === "invoice") ? "" : "Add " + esc(s.name) + "'s email below and kewai emails this for you."; };
  const askRow = c => { const busy = S.mailing === c.key || S.linking === c.key, open = S.bill === c.key;
    return `<div class="need"><span><b>${esc(c.s.name)}</b><br><span class="hint">${shortDay(c.date)}, ${LENGTHS[c.mins] || c.mins + " min"}</span></span><span class="acts"><button class="btn sm primary" data-act="money-ask" data-id="${c.key}"${busy ? " disabled" : ""}>${busy ? "Sending…" : esc(askWord(c))}</button><button class="btn sm quiet" data-act="bill-open" data-id="${c.key}" aria-expanded="${open}">${open ? "Close" : "More"}</button></span></div>${!open && lack(c.s) ? `<p class="hint" style="margin:-4px 0 8px">${lack(c.s)}</p>` : ""}${open ? billForm(c) : ""}`; };
  const waitRow = x => `<div class="need"><span><b>${esc(x.s.name)}</b>, ${money(x.amt)}<br><span class="hint">${chargeOf(x.s, x.k) ? esc(chargeOf(x.s, x.k).what) + ", " + shortDay(x.date) : "Class on " + shortDay(x.date)}. ${x.r.pp ? "PayPal request sent" : x.r.bank ? "Invoice sent" : x.r.mail ? "Emailed" : x.r.how === "invoice" ? "Invoiced" : x.r.how === "card" ? "Pay link sent" : "Requested"} ${daysAgo(String(x.r.on || ""))}${x.r.reminded ? ", reminded " + daysAgo(String(x.r.reminded)) : ""}.</span></span><span class="acts"><button class="btn sm primary" data-act="money-paid" data-id="${esc(x.id)}">Paid</button><button class="btn sm" data-act="money-remind" data-id="${esc(x.id)}"${S.reminding === x.id || x.r.reminded === today() ? " disabled" : ""}>${S.reminding === x.id ? "Sending…" : "Remind"}</button><button class="btn sm quiet" data-act="money-undo" data-id="${esc(x.id)}"${S.undoing === x.k ? " disabled" : ""}>${S.undoing === x.k ? "Cancelling…" : "Undo"}</button></span></div>`;
  const who = S.mWho && docs[S.mWho] ? S.mWho : "", shown = got.filter(x => !who || x.s.id === who), months = [...new Set(shown.map(x => x.paid.slice(0, 7)))], cap = S.mAll ? months : months.slice(0, 3);
  const HOW_BY = { invoice: "invoice", card: "card", paypal: "PayPal", cash: "cash", other: "" };
  const gotRow = x => x.top ? `<div class="need"><span><b>${esc(x.s.name)}</b>, ${money(x.amt)}<br><span class="hint">Paid ahead ${shortDay(x.paid)}${x.top.via === "paypal" ? " by PayPal" : x.top.via === "cash" ? " in cash" : x.top.via === "bank" ? " by transfer" : ""}.</span></span><span class="acts"><button class="btn sm quiet" data-act="topup-del" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.s.name)}'s payment">Remove</button></span></div>` : `<div class="need"><span><b>${esc(x.s.name)}</b>, ${money(x.amt)}<br><span class="hint">Paid ${shortDay(x.paid)}${HOW_BY[x.r.how] ? " by " + HOW_BY[x.r.how] : ""}, ${chargeOf(x.s, x.k) ? "for " + esc(chargeOf(x.s, x.k).what) : "for the class on " + shortDay(x.date)}.</span></span>${(S.paid || {})[x.s.id + "|" + x.k] || (S.bankPaid || {})[x.s.id + "|" + x.k] ? "" : `<span class="acts"><button class="btn sm quiet" data-act="money-unpaid" data-id="${esc(x.id)}" aria-label="Mark ${esc(x.s.name)}'s payment as not paid">Mark unpaid</button></span>`}</div>`;
  const people = [...new Set(got.map(x => x.s.id))];
  const setRowFor = s => { const b = billOf(s), how = howOf(s), d = `data-sid="${s.id}"`;
    return `<div class="mrow"><b>${esc(s.name)}</b><select data-bill="how" ${d} aria-label="How ${esc(s.name)} pays">${opts(HOWS, how)}</select><input data-bill="rate" ${d} inputmode="decimal" value="${esc(b.rate || "")}" placeholder="${esc(String(st.rate || "Rate"))}" maxlength="10" autocomplete="off" aria-label="${esc(s.name)}'s rate"><input type="email" data-bill="email" ${d} value="${esc(b.email || "")}" placeholder="Their email" maxlength="200" autocomplete="off" aria-label="${esc(s.name)}'s email"></div>`; };
  return `<div class="page narrow"><div class="ph"><div class="grow"><h1>Money</h1></div><button class="btn sm quiet show-m" data-act="nav" data-id="style" aria-label="Settings" title="Settings">${ico("gear")}</button></div>
    <div class="stats">${stat(money(sum(ask.map(c => ({ amt: amountFor(c) })))), "to request", ask.length ? ask.length + (ask.length === 1 ? " class" : " classes") : "")}${stat(money(sum(waiting)), "waiting", waiting.length ? waiting.length + (waiting.length === 1 ? " request" : " requests") : "")}${stat(money(sum(got.filter(x => x.paid.slice(0, 7) === ym))), "in " + MONTHS[+ym.slice(5) - 1], "")}</div>
    <div class="card" id="m-ask"><h2>To request</h2>${ask.length ? `<div class="needs">${ask.map(askRow).join("")}</div>` : `<p class="hint">${anyRate ? "Nothing to ask for. A class shows up here as soon as it's over." : "Give a student a rate below, and each class shows up here as soon as it's over."}</p>`}</div>
    ${ss.some(isAhead) ? `<div class="card" id="m-ahead"><h2>Paid ahead</h2><div class="needs">${ss.filter(isAhead).map(s => balanceRow(s, true)).join("")}</div>${recvHint()}</div>` : ""}
    ${waiting.length ? `<div class="card" id="m-wait"><div style="display:flex;align-items:center;gap:10px"><h2 class="grow">Waiting</h2>${waiting.length > 2 ? sureBtn("allpaid", "money-allpaid", "", "All paid", "Yes, mark all " + waiting.length + " paid") : ""}</div><div class="needs">${waiting.map(waitRow).join("")}</div><p class="hint">Tap Paid when the money arrives${S.card || S.merc || S.pp ? "; " + [S.merc ? "Mercury invoices" : "", S.pp ? "PayPal requests" : "", S.card && !S.merc ? "card payments" : ""].filter(Boolean).join(" and ") + " mark themselves" : ""}.</p></div>` : ""}
    <div class="card" id="m-got"><h2>History</h2>${people.length > 1 ? `<div class="whos" role="group" aria-label="Whose payments">${[["", "All"]].concat(people.map(id => [id, docs[id].name])).map(p => `<button class="pick" data-act="money-who" data-id="${p[0]}" aria-pressed="${who === p[0]}">${esc(p[1])}</button>`).join("")}</div>` : ""}
      ${shown.length ? cap.map(m => { const xs = shown.filter(x => x.paid.slice(0, 7) === m); return `<div class="mhead"><b>${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}</b><span>${money(sum(xs))}</span></div><div class="needs">${xs.map(gotRow).join("")}</div>`; }).join("") + (months.length > cap.length ? `<div class="actions"><button class="btn sm quiet" data-act="money-all">Show ${months.length - cap.length} earlier ${months.length - cap.length === 1 ? "month" : "months"}</button></div>` : "") : `<p class="hint">Nothing paid yet. Payments are listed here by month once they're marked paid.</p>`}</div>
    <div class="card" id="m-set"><button class="arh" data-act="money-setup" data-id="${setOpen ? 1 : 0}" aria-expanded="${setOpen}" style="padding:0"><span class="m"><b>Rates and how they pay</b><span>${anyRate ? ss.filter(rateOf).length + " of " + ss.length + " students have a rate" : "Set this once"}</span></span>${ico("chev")}</button>
      ${setOpen ? `<div class="row">${S.mail ? `<label class="f">Your email, for their replies<input type="email" data-set="replyTo" value="${esc(st.replyTo || "")}" placeholder="you@example.com" maxlength="200" autocomplete="email"></label>` : ""}<label class="f">Your PayPal.me name<input data-set="paypal" value="${esc(st.paypal || "")}" placeholder="paypal.me/yourname" maxlength="60" autocomplete="off"></label><label class="f">Your usual rate<input data-set="rate" inputmode="decimal" value="${esc(st.rate || "")}" placeholder="50" maxlength="10" autocomplete="off"></label><label class="f">Usually paid by<select data-set="how">${opts(HOWS, own(HOWS, st.how) ? st.how : "paypal")}</select></label>${S.merc || S.pp ? `<label class="f">${S.merc ? "Invoices" : "PayPal requests"} due after<select data-set="invDays">${opts({ 0: "On receipt", 7: "7 days", 14: "14 days", 30: "30 days" }, String(st.invDays == null || st.invDays === "" ? 7 : st.invDays))}</select></label>` : ss.some(s => howOf(s) === "invoice" && rateOf(s)) || st.invUrl ? `<label class="f">Where you write invoices<input type="url" data-set="invUrl" value="${esc(st.invUrl || "")}" placeholder="https://app.mercury.com/…" maxlength="500" autocomplete="off"></label>` : ""}</div>
        ${ss.length ? `<div class="mset"><div class="mrow mh"><span>Student</span><span>Pays by</span><span>Rate</span><span>Their email</span></div>${ss.map(setRowFor).join("")}</div>` : `<p class="hint">Add a student first.</p>`}
        ${S.mail ? `<button class="arh" data-act="money-words" data-id="${S.mWords ? 1 : 0}" aria-expanded="${!!S.mWords}" style="padding:0"><span class="m"><b>Wording of the emails</b><span class="hint">${settings().askMsg || settings().remindMsg || settings().askSubj ? "Your own words" : "The usual wording"}</span></span>${ico("chev")}</button>${S.mWords ? mailWords() : ""}` : ""}
        <p class="hint">A new student starts with your usual rate and way of being paid. Leave a rate empty and kewai stays out of it for that student. Changes save as you type; only you see this.</p>` : ""}</div></div>`;
}
// The words of a payment email, as the student will get them. api/_words.js has the same few lines for the real thing: change both together.
const MAILW = { ask: "Hi {name},\n\nFor our class on {date} ({minutes} minutes): {amount}.\n\n{button}\n\nThank you!\n{me}",
  remind: "Hi {name},\n\nA quick reminder about our class on {date} ({minutes} minutes): {amount}.\n\n{button}\n\nThank you!\n{me}", subj: "{class}, {date}: {amount}" };
function mailPreview(remind){
  const st = settings(), s = students().find(x => rateOf(x) && /^(paypal|card)$/.test(howOf(x))) || students().find(x => rateOf(x)) || students()[0], d = new Date(Date.now() - 864e5);
  const me = String(st.tutorName || "").trim() || "Your tutor", how = s ? howOf(s) : "paypal", amt = money(s && +rateOf(s) ? +rateOf(s) : 50);
  const v = { name: s ? String(s.name || "").trim().split(" ")[0] : "Sam", date: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()] + " " + d.getDate() + " " + ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getMonth()],
    minutes: 50, amount: amt, class: String(st.billWhat || "").trim() || "Mandarin class", me };
  const fill = t => (v.name ? t : t.replace(/[ \t]*\{name\}/g, "")).replace(/\{(name|date|minutes|amount|class|me)\}/g, (m, k) => v[k]);
  const word = how === "card" ? "Pay " + amt + " with Apple Pay or a card" : how === "invoice" ? (remind && S.merc ? "Open the invoice for " + amt : "") : how === "cash" || how === "other" ? "" : "Pay " + amt + " with PayPal";
  const tpl = String((remind ? st.remindMsg : st.askMsg) || "").replace(/\r\n?/g, "\n").trim() || (remind ? MAILW.remind : MAILW.ask);
  let parts = tpl.split(/\n[ \t]*\n+/).map(p => p.trim()).filter(Boolean);
  if (word && !parts.some(p => p.indexOf("{button}") >= 0)) parts.push("{button}");
  const body = parts.map(p => { const b = p.indexOf("{button}") >= 0, rest = p.replace(/\{button\}/g, "").trim();
    return (rest ? `<p>${esc(fill(rest)).replace(/\n/g, "<br>")}</p>` : "") + (b && word ? `<p><span class="mwbtn">${esc(word)}</span></p>` : ""); }).join("");
  const subj = (remind ? "Reminder: " : "") + fill(String(st.askSubj || "").replace(/\s+/g, " ").trim() || MAILW.subj);
  return `<div class="mwsub"><span class="hint">Subject</span> ${esc(subj)}</div>${body}${portal() ? `<p>Questions about this? Write back to ${esc(me)}: <u>Write back</u></p><p class="mwfoot">Sent for ${esc(me)} by kewai.</p>` : `<p class="mwfoot">Sent for ${esc(me)} by kewai. Reply to this email and it goes straight to ${esc(me)}.</p>`}`;
}
function mailWords(){
  const st = settings(), r = S.mWordsFor === "remind", key = r ? "remindMsg" : "askMsg";
  return `<div class="mwords"><div class="whos"><button class="pick" data-act="money-words-for" data-id="ask" aria-pressed="${!r}">The request</button><button class="pick" data-act="money-words-for" data-id="remind" aria-pressed="${r}">The reminder</button></div>
    <div class="mwgrid"><div><label class="f">Subject<input data-set="askSubj" value="${esc(st.askSubj || "")}" placeholder="${esc(MAILW.subj)}" maxlength="150" autocomplete="off"></label>
      <label class="f">${r ? "Reminder message" : "Message"}<textarea data-set="${key}" rows="9" maxlength="1500">${esc(String(st[key] || "").trim() ? st[key] : r ? MAILW.remind : MAILW.ask)}</textarea></label>
      <p class="hint">kewai fills these in for each class: <code>{name}</code> <code>{date}</code> <code>{minutes}</code> <code>{amount}</code> <code>{class}</code> <code>{me}</code>. Put <code>{button}</code> on its own line where the pay button should go.</p><p><button class="btn sm quiet" data-act="money-words-reset">Back to the usual wording</button></p></div>
    <div><span class="hint">What they'll get</span><div class="mwprev" id="mw-prev" data-for="${r ? "remind" : "ask"}">${mailPreview(r)}</div></div></div>
    <p class="hint">A Mercury invoice is written and emailed by Mercury in its own words; this wording is for emails kewai sends, and for reminders.</p></div>`;
}
function inWords(ms){ const m = Math.round(ms / 60000), h = Math.round(m / 60); return m < 1 ? "now" : m < 60 ? "in " + m + " min" : h < 24 ? "in " + h + (h === 1 ? " hour" : " hours") : ""; }
function icsText(){
  const E = t => String(t).replace(/([\;,])/g, "\\$1").replace(/\n/g, "\\n"), BY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const dt = d => d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "T" + pad2(d.getHours()) + pad2(d.getMinutes()) + "00";
  const at = (date, time) => { const [y, mo, da] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number); return new Date(y, mo - 1, da, h, mi); };
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z", n0 = new Date(), out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//After-Class//EN", "CALSCALE:GREGORIAN"];
  const ev = (uid, start, mins, name, extra) => out.push("BEGIN:VEVENT", "UID:" + uid + "@after-class", "DTSTAMP:" + stamp, "DTSTART:" + dt(start), "DTEND:" + dt(new Date(+start + mins * 60000)), ...extra,
    "SUMMARY:" + E("Mandarin with " + name), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + E("Mandarin with " + name), "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT");
  const L = (s, x) => { const p = String(x.place || (x.where === "person" ? s.usual : "") || "").replace(/\s+/g, " ").trim().slice(0, 300); return p ? ["LOCATION:" + E(p)] : x.where === "person" ? [] : ["LOCATION:Online"]; };
  let n = 0;
  students().filter(s => !s.example).forEach(s => {
    (s.slots || []).filter(x => validTime(x.time)).forEach(x => {
      let d = new Date(n0.getFullYear(), n0.getMonth(), n0.getDate()); for (let i = 0; i < 400 && !slotOn(x, isoDay(d), d.getDay()); i++) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      if (!slotOn(x, isoDay(d), d.getDay())) return;
      const skips = (s.skips || []).filter(k => k >= today() && at(k, x.time).getDay() === +x.day).map(k => "EXDATE:" + dt(at(k, x.time)));
      ev(x.id, at(isoDay(d), x.time), +x.mins || 60, s.name, ["RRULE:FREQ=WEEKLY" + (everyOf(x) > 1 ? ";INTERVAL=" + everyOf(x) : "") + ";BYDAY=" + BY[+x.day] + (okDay(x.until) ? ";UNTIL=" + x.until.replace(/-/g, "") + "T235959" : ""), ...skips, ...L(s, x)]); n++;
      Object.keys(s.spots || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= today() && at(k, x.time).getDay() === +x.day && !(s.skips || []).includes(k) && (!x.since || x.since <= k))
        .forEach(k => ev(x.id, at(k, x.time), +x.mins || 60, s.name, ["RECURRENCE-ID:" + dt(at(k, x.time)), ...L(s, { where: x.where, place: s.spots[k] })]));
    });
    (s.extras || []).filter(x => validTime(x.time) && x.date >= today()).forEach(x => { ev(x.id, at(x.date, x.time), +x.mins || 60, s.name, L(s, x)); n++; });
  });
  out.push("END:VCALENDAR");
  return n ? out.join("\r\n") + "\r\n" : "";
}

const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? (+m[3]) + " " + MONTHS[+m[2] - 1] + " " + m[1] : "No date"; };
// A one-way action asks once more in the same place: the first tap changes the button, the second does it.
const sureBtn = (key, act, id, label, yes, cls) => S.confirm === key
  ? `<button class="btn sm danger" data-act="${act}" data-id="${id}">${yes}</button>`
  : `<button class="btn sm${cls ? " " + cls : ""}" data-act="ask" data-id="${key}">${label}</button>`;
const delBtn = (key, act, label) => S.confirm === key
  ? `<button class="btn sm danger" data-act="${act}" data-id="${key}">Delete for good</button>`
  : `<button class="btn sm quiet" data-act="ask" data-id="${key}">${label || "Delete"}</button>`;
const opts = (map, cur) => Object.keys(map).map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(Array.isArray(map[k]) ? map[k][0] : map[k])}</option>`).join("");
const SCRIPTS = { simplified: "Simplified 简体", traditional: "Traditional 繁體" };
const working = label => `<div class="working"><span class="dot"></span><span class="grow"><span id="ilabel">${esc(label)}</span> <span id="prog" class="hint"></span></span><button class="btn sm" data-act="stop">Stop</button></div>`;
const hue = n => { let h = 7; for (const c of String(n || "")) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
const ini = s => `<span class="ini" style="--h:${hue(s.name)}" aria-hidden="true">${esc([...(s.name || "?")][0].toUpperCase())}</span>`;
const lessonRow = l => `<div class="trow"><button class="tmain" data-act="lesson" data-id="${l.id}"><b>${esc(bare(l.review.title) || "Untitled")}${l.example ? `<span class="tag pen">Sample</span>` : ""}${l.imported ? `<span class="tag">Imported</span>` : ""}${l.prep ? `<span class="tag">Class plan</span>` : ""}${l.practice ? `<span class="tag">Practice</span>` : ""}</b><span>${esc(studentOf(l).name || "No student yet")}</span><span>${fmtDate(l.date)}</span><span class="c4">${l.review.vocab.length}</span></button><div class="tend">${delBtn(l.id, l.example ? "del-sample" : "del-lesson")}</div></div>`;
const sheetTable = (ls, empty) => `<div class="tbl">${ls.length ? `<div class="thead"><span>Sheet</span><span>Student</span><span>Class date</span><span>Words</span></div>${ls.map(lessonRow).join("")}` : `<div class="empty">${empty}</div>`}</div>`;

function shell(main){
  const v = S.view, cur = k => k === v || (k === "students" && (v === "lesson" || v === "sheets" || v === "student" || (v === "plan" && S.planFrom === "student") || (v === "practice" && S.practiceFrom === "student") || (v === "class" && S.classFrom === "student"))) || (k === "today" && ((v === "practice" && S.practiceFrom === "today") || (v === "plan" && S.planFrom !== "student") || (v === "class" && S.classFrom !== "student"))), due = S.ready ? toWrite().length : 0;
  const nav = (k, label, icon, n, dot) => `<button class="navi" data-act="nav" data-id="${k}"${cur(k) ? ' aria-current="page"' : ""}>${ico(icon)}<span>${label}</span>${dot ? `<span class="dot" role="img" aria-label="${dot} new from students"></span>` : ""}${n ? `<span class="n">${n}</span>` : ""}</button>`;
  return `<div class="app"><aside class="side"><button class="brand" data-act="nav" data-id="today" aria-label="kewai, go to Home"><img class="logo-img" data-logo src="${window.kewaiAccent ? kewaiAccent.icon(192) : "icons/icon-192.png?v=4"}" alt="" width="28" height="28"><div><b>kewai</b><small>课外 · review sheets</small></div></button>
      <button class="newbtn" data-act="new-menu" aria-haspopup="menu" aria-expanded="${!!S.newMenu}"${v === "new" || v === "import" || v === "invoice" || v === "practicepick" || (v === "practice" && S.practiceFrom !== "student" && S.practiceFrom !== "today") ? ' aria-current="page"' : ""}>${ico("plus")}<span>New</span><kbd>N</kbd></button>
      <nav class="nav" aria-label="Main"><span class="navpill" aria-hidden="true"></span>${nav("today", "Home", "home", due, unreadAll())}${nav("students", "Students", "students", students().filter(s => !s.example).length, notesUnreadAll())}${portal() ? nav("messages", "Messages", "chat", 0, talkUnreadAll()) : ""}${nav("money", "Money", "pay", S.ready ? toBill().length : 0)}</nav>
      <div class="foot">${nav("style", "Settings", "style")}<span id="inst" class="inst"></span><span class="saved" id="saved">${esc(savedText)}</span></div></aside>
    <main class="main">${main}</main>${S.newMenu ? `<button class="newshade" data-act="new-menu" aria-label="Close"></button><div class="newmenu" role="menu"><button role="menuitem" data-act="nav" data-id="planpick">${ico("today")}<span><b>Plan a class</b><small>What to cover, for one of your students</small></span></button><button role="menuitem" data-act="nav" data-id="new">${ico("sheets")}<span><b>Write a sheet</b><small>From today's class notes</small></span><kbd>N</kbd></button><button role="menuitem" data-act="nav" data-id="practicepick">${ico("plus")}<span><b>Practice sheet</b><small>No class needed, from what they've learned</small></span></button><button role="menuitem" data-act="nav" data-id="import">${ico("import")}<span><b>Import</b><small>Sheets you already have, or a list of students</small></span></button><button role="menuitem" data-act="nav" data-id="invoice">${ico("pay")}<span><b>Invoice</b><small>A one-off charge, not tied to a class</small></span></button></div>` : ""}</div>`;
}
function paintInstall(){ const el = $("#inst"); if (el) el.innerHTML = canInstall ? `<button class="navi" data-act="install" style="width:100%">${ico("app")}<span>Install as app</span></button>` : ""; }

function viewNew(){
  const ss = students().filter(s => !isTutor(s.name)), busy = S.busy && S.busy.home, recent = allLessons().slice(0, 5);
  return `<div class="page narrow"><div class="ph"><div><h1>What did you teach today?</h1><p>Write it the way you jotted it down. The student, their level and the sheet are worked out from this.</p></div></div>
    ${(() => { const other = draftList().filter(x => x.key !== draftKey()); return other.length ? `<div class="card"><h2>Unfinished notes</h2><div class="needs">${other.map(x => `<div class="need"><span><b>${esc(draftWho(x) || "Not sure who yet")}</b>${draftWhen(x) ? ", " + esc(draftWhen(x)) : ""}<br><span class="hint">${esc(draftLine(x))}</span></span><span class="acts"><button class="btn sm" data-act="draft-open" data-id="${esc(x.key)}">Continue</button><button class="btn sm quiet" data-act="draft-del" data-id="${esc(x.key)}">Discard</button></span></div>`).join("")}</div></div>` : ""; })()}
    <div class="pad"><div class="padpaper"><textarea id="box" data-box aria-label="Class notes" placeholder="Maya today&#10;咖啡 杯 多少钱&#10;wo yao yi bei re kafei&#10;she kept dropping 杯&#10;&#10;Or paste the chat from your call, or add a photo of your page.">${esc(S.box)}</textarea></div>
      ${S.photos.length || S.err ? `<div class="padx">${S.photos.length ? `<div class="thumbs">${S.photos.map((p, i) => `<div class="thumb"><img src="${p.url}" alt="Photo of notes ${i + 1}"><button data-act="del-photo" data-id="${i}" aria-label="Remove photo">×</button></div>`).join("")}</div>` : ""}${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}</div>` : ""}
      <div class="padbar">${busy ? working("Reading your notes and writing the sheet…") : `<label class="btn sm" for="ph">${ico("photo")}Add photo</label><input id="ph" type="file" accept="image/*" multiple hidden>
        ${ss.length ? `<span class="hint">For</span><button class="pick" data-act="for" data-id="" aria-pressed="${!S.forId}">Work it out</button>${ss.slice(0, 10).map(s => `<button class="pick" data-act="for" data-id="${s.id}" aria-pressed="${S.forId === s.id}">${esc(s.name)}</button>`).join("")}` : ""}
        <span class="grow"></span><span class="hint" title="Kept on this device and in your account until the sheet is made">Saved as you type</span><span class="kbd">⌘ Enter</span><button class="btn primary" data-act="make">Make the sheet</button>`}</div></div>
    ${busy || !ss.some(s => !s.example) ? "" : `<div class="card"><div class="need nonotes"><span><b>No class to write up?</b><br><span class="hint">A practice sheet needs no notes. It is made from what the student has already learned.</span></span><span class="acts"><button class="btn sm" data-act="practice-go">Practice sheet${S.forId && docs[S.forId] && !docs[S.forId].example ? " for " + esc(String(docs[S.forId].name || "").trim().split(/\s+/)[0]) : ""}</button></span></div></div>`}
    ${recent.length ? `<div class="sec"><div class="sh"><h2>Recent sheets</h2></div>${sheetTable(recent, "")}</div>` : ""}</div>`;
}
// Searching ignores tone marks, capitals and the spaces inside pinyin, so "kafei" finds kā fēi.
const plainText = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ü/g, "u");
function sheetRows(){
  const q = plainText(S.q.trim()), q0 = q.replace(/\s+/g, ""), all = allLessons();
  const has = t => { const x = plainText(t); return x.includes(q) || (q0 && x.replace(/\s+/g, "").includes(q0)); };
  const wordHit = l => l.review.vocab.find(v => has(v.hanzi) || has(v.pinyin) || has(v.meaning));
  const ls = all.filter(l => (!S.fStudent || l.studentId === S.fStudent) && (S.fKind === "plans" ? l.prep : S.fKind === "sheets" ? !l.prep : true) && (!q || has(l.review.title) || has(studentOf(l).name) || wordHit(l)));
  if (!ls.length) return `<div class="tbl"><div class="empty">${all.length ? `<p>Nothing matches that.</p>` : `<p>No sheets yet. Put in your notes from a class and the first one appears here.</p><button class="btn primary" data-act="nav" data-id="new">Make your first sheet</button>`}</div></div>`;
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], yr = new Date().getFullYear();
  const D = l => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(l.date || ""); return m ? { y: +m[1], mo: +m[2] - 1, d: +m[3] } : null; };
  const row = (l, recent) => { const x = D(l), n = l.review.vocab.length, name = studentOf(l).name;
    const when = !x ? "" : recent !== true ? WD[new Date(x.y, x.mo, x.d).getDay()] + " " + x.d : x.d + " " + MONTHS[x.mo] + (x.y !== yr ? " " + String(x.y).slice(2) : "");
    // when it was a word inside the sheet that matched, the row says which, so it is clear why the sheet is listed
    const hit = q && !has(l.review.title) && !has(name) ? wordHit(l) : null;
    // whose sheet it is: a coloured initial and the name, in its own column on a wide screen and leading the second line on a phone
    const st = docs[l.studentId], show = !S.fStudent || recent === true;
    const sub = n ? n + (n === 1 ? " word" : " words") : "";
    return `<button class="srow${show ? " withwho" : ""}" data-act="lesson" data-id="${l.id}">${show ? (st ? ini(st) : `<span class="ini none" aria-hidden="true">?</span>`) : ""}<span class="m"><b>${esc(bare(l.review.title) || "Untitled")}</b><span>${show ? `<span class="who">${esc(name || "No student yet")}</span>` : ""}<span class="sub">${sub}</span>${hit ? `<span class="hit"><span class="zh">${esc(hit.hanzi)}</span> ${esc(hit.pinyin || "")} ${esc(hit.meaning || "")}</span>` : ""}${l.prep ? `<span class="tag">Class plan</span>` : ""}${l.practice ? `<span class="tag">Practice</span>` : ""}${l.example ? `<span class="tag pen">Sample</span>` : ""}${l.imported ? `<span class="tag">Imported</span>` : ""}</span></span><span class="d">${when}</span></button>`; };
  // the sheets opened or made last, so the one wanted is usually at the top without scrolling
  const rec = S.fStudent || q || S.fKind || all.length < 7 ? [] : (Array.isArray(sheetPrefs().recent) ? sheetPrefs().recent : []).map(id => docs[id]).filter(l => l && l.kind === "lesson").slice(0, 3);
  const recent = rec.length ? `<section class="grp"><div class="gh"><h2>Recent</h2></div><div class="tbl">${rec.map(l => row(l, true)).join("")}</div></section>` : "";
  // one list, newest first, under its months; sheets with no date come last, in the order of their titles (Lesson 1, 2, 3)
  const groups = new Map(), put = (k, l) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }, undated = [];
  ls.forEach(l => { const x = D(l); if (x) put(MONTHS_LONG[x.mo] + (x.y !== yr ? " " + x.y : ""), l); else undated.push(l); });
  if (undated.length) groups.set("No date", undated.sort((a, b) => (studentOf(a).name || "").localeCompare(studentOf(b).name || "") || bare(a.review.title).localeCompare(bare(b.review.title), undefined, { numeric: true })));
  return (q ? `<p class="found">${ls.length} ${ls.length === 1 ? "sheet" : "sheets"} found</p>` : "") + recent + [...groups].map(([k, g]) => `<section class="grp"><div class="gh"><h2>${k}</h2><span class="gmeta">${g.length}</span></div><div class="tbl">${g.map(l => row(l)).join("")}</div></section>`).join("");
}
function viewSheets(){
  if (!S.sheetsLoaded) { S.sheetsLoaded = true; const p = sheetPrefs(); if (typeof p.who === "string") S.fStudent = p.who; }
  const all = allLessons(), plans = all.some(l => l.prep), seen = {}, who = [];
  all.forEach(l => { const s = docs[l.studentId]; if (s) { if (!seen[s.id]) who.push(s); seen[s.id] = (seen[s.id] || 0) + 1; } });      // whoever had a sheet most recently comes first
  if (S.fStudent && !seen[S.fStudent]) S.fStudent = "";
  const n = k => `<small>${k}</small>`;
  // one row does all the narrowing: whose sheets, and (when there are class plans) which kind
  return `<div class="page narrow"><div class="ph"><div class="grow"><h1>Sheets</h1></div><button class="btn primary" data-act="nav" data-id="new">${ico("plus")}New sheet</button><button class="btn sm quiet show-m" data-act="nav" data-id="style" aria-label="Settings" title="Settings">${ico("gear")}</button></div>
    <input id="q" data-q type="search" placeholder="Search titles, students, words or pinyin" aria-label="Search sheets" value="${esc(S.q)}">
    ${who.length > 1 || plans ? `<div class="whos" role="group" aria-label="Which sheets">${plans ? `<button class="pick" data-act="sheet-kind" data-id="sheets" aria-pressed="${S.fKind === "sheets"}">Review sheets</button><button class="pick" data-act="sheet-kind" data-id="plans" aria-pressed="${S.fKind === "plans"}">Class plans</button>${who.length > 1 ? `<span class="vsep" aria-hidden="true"></span>` : ""}` : ""}
      ${who.length > 1 ? `<button class="pick" data-act="sheet-who" data-id="" aria-pressed="${!S.fStudent}">All${n(all.length)}</button>${who.map(s => `<button class="pick" data-act="sheet-who" data-id="${s.id}" aria-pressed="${S.fStudent === s.id}"><span class="nm">${esc(s.name)}</span>${n(seen[s.id])}</button>`).join("")}` : ""}</div>` : ""}
    <div id="sheetrows">${sheetRows()}</div></div>`;
}
// Notes students sent (answers, questions for class) that the tutor hasn't marked as read.
const unreadNotes = sid => { const l = (S.inbox || {})[sid]; return (Array.isArray(l) ? l : []).filter(n => isObj(n) && (settings().seenNotes || []).indexOf(String(n.id).slice(0, 40)) < 0); };
// What the tutor has said back to a student's note: a short reply, or just "seen".
const replyOf = (s, n) => { const k = String(n.id).slice(0, 40); return isObj(s.replies) && Object.prototype.hasOwnProperty.call(s.replies, k) && isObj(s.replies[k]) ? s.replies[k] : null; };
// Each reply box is tied to its note by the note's place in one merged list (the notes loaded with the student's card,
// plus any that arrived since), and to where it is drawn ("b" for the banner, "l" for the list), so two boxes never share an id.
const notesOf = sid => { const p = S.portal[sid], a = p && p.own && p.own.notes ? p.own.notes.items : [], b = (S.inbox || {})[sid], seen = {}, out = [];
  (Array.isArray(b) ? b : []).concat(Array.isArray(a) ? a : []).forEach(n => { if (isObj(n) && typeof n.id === "string" && n.id && !seen[n.id]) { seen[n.id] = 1; out.push(n); } });
  return out.sort((x, y) => (String(x.date) < String(y.date) ? 1 : -1)); };
function noteReplyUi(s, n, where){
  const r = replyOf(s, n), i = notesOf(s.id).findIndex(x => x.id === n.id); if (i < 0) return "";
  return `${r && r.text ? `<p class="hint" style="white-space:pre-line">You replied: ${esc(r.text)}</p>` : r && r.seen ? `<p class="hint">You marked it seen.</p>` : ""}
    <div class="slot" style="margin-top:4px"><input id="rp-${where}-${i}" placeholder="${r && r.text ? "Change your reply" : "Reply to " + esc(s.name || "them")}" aria-label="Reply to this note" style="flex:1 1 180px" autocomplete="off"><button class="btn sm" data-act="note-reply" data-id="${where}-${i}">Send</button>${r ? "" : `<button class="btn sm quiet" data-act="note-seen" data-id="${where}-${i}">Seen</button>`}</div>`;
}
function setReply(ref, patchIt){
  const s = docs[S.studentId], n = notesOf(S.studentId)[+String(ref).split("-")[1]]; if (!s || !n) return false;
  const k = String(n.id).slice(0, 40); if (!/^[A-Za-z0-9-]+$/.test(k)) return false;
  s.replies = isObj(s.replies) ? s.replies : {};
  s.replies[k] = Object.assign({ text: "", seen: false }, isObj(s.replies[k]) ? s.replies[k] : null, patchIt, { at: Date.now() });
  const keys = Object.keys(s.replies); keys.slice(0, Math.max(0, keys.length - 80)).forEach(x => { delete s.replies[x]; });
  const st = settings(); if ((st.seenNotes || []).indexOf(k) < 0) { st.seenNotes = (st.seenNotes || []).concat(k).slice(-400); save("settings"); }
  save(s.id); return true;
}
function noteZone(){ try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone, st = settings(); if (z && st.tz !== z) { st.tz = z; save("settings"); } } catch (e) {} }
const unreadAll = () => students().reduce((n, s) => n + unreadNotes(s.id).length + (talkUnread(s.id) ? 1 : 0), 0);
const notesUnreadAll = () => students().reduce((n, s) => n + unreadNotes(s.id).length, 0);
const talkUnreadAll = () => students().reduce((n, s) => n + (talkUnread(s.id) ? 1 : 0), 0);
// Messages with each student, or whoever pays for them, kept in kewai (api/_talk.js). S.threads has a line per thread;
// S.talk holds the one open on a student's page.
const talkUnread = sid => { const t = (S.threads || {})[sid]; return t && t.unread > 0 && !(S.talk && S.talk.sid === sid && ((S.view === "student" && S.talkOpen === sid) || S.view === "messages")) ? t.unread : 0; };
function loadTalk(){
  if (!portal()) return; S.talkAt = Date.now();
  net("api/talk?all=1").then(r => (r.ok ? r.json() : null)).then(a => { if (!a || !a.threads) return; const was = JSON.stringify(S.threads || {}); S.threads = a.threads;
    const t = S.talk, on = t && ((S.view === "student" && S.studentId === t.sid && S.talkOpen === t.sid) || (S.view === "messages" && S.msgSid === t.sid)) && a.threads[t.sid];
    if (on && t.items && (on.n !== t.items.length || on.unread)) talkOpen(t.sid);      // a reply came in while the page is open
    if (JSON.stringify(a.threads) !== was) renderSoon(); }, () => {});
}
function talkOpen(sid){
  if (!portal()) return;
  if (!S.talk || S.talk.sid !== sid) S.talk = { sid, items: null, to: "", mail: false };
  net("api/talk?student=" + encodeURIComponent(sid)).then(r => (r.ok ? r.json() : null)).then(j => { if (!j || !S.talk || S.talk.sid !== sid) return;
    S.talk = { sid, items: Array.isArray(j.items) ? j.items : [], to: j.to || "", mail: !!j.mail, page: !!j.page }; if (S.threads && S.threads[sid]) S.threads[sid].unread = 0; renderSoon(); talkEnd();
    if (S.talkScroll) { S.talkScroll = false; setTimeout(() => { const e = document.getElementById("talk"); if (e) e.scrollIntoView({ block: "start" }); }, 60); } }, () => {});
}
const talkEnd = () => setTimeout(() => { const l = document.querySelector("#talk .talk"); if (l) l.scrollTop = l.scrollHeight; }, 30);      // newest in view
function talkWhen(at){ const d = new Date(at); if (!at || isNaN(d)) return ""; return (d.toDateString() === new Date().toDateString() ? "Today" : d.getDate() + " " + MONTHS[d.getMonth()]) + ", " + fmtTime(d); }
function talkCard(s, open, extra){
  if (!portal() || s.example || !s.id) return "";
  // On a student's page Messages is one folded line (the last message, and whether it's new) until it's opened.
  if (!open && S.talkOpen !== s.id) { const th = (S.threads || {})[s.id], last = th && th.last, n = talkUnread(s.id);
    return `<div class="card" id="talk"><button class="fold" data-act="talk-open" data-id="${s.id}" aria-expanded="false"><span class="grow"><b>Messages${n ? ` <span class="tag">${n} new</span>` : ""}</b><span class="hint">${last ? esc((last.by === "me" ? "You: " : "") + cut(String(last.text || "").replace(/\s+/g, " "), 100)) : "Nothing yet. Write to " + esc(s.name || "them") + " here."}</span></span>${ico("chev")}</button></div>`; }
  const t = S.talk && S.talk.sid === s.id ? S.talk : null, name = esc(s.name || "them"), items = t && t.items, to = t ? t.to : "";
  const shown = items ? (S.talkAll === s.id ? items : items.slice(-20)) : [];
  const list = !items ? `<p class="hint">Loading…</p>` : !items.length ? `<p class="hint">Write to ${name} here.${t && !t.to && t.page ? " It shows on their page." : t && t.to ? " It goes to them by email with a Write back button" + (t.page ? ", and shows on their page" : "") + "." : ""} Their answer comes back to this page and to Home.</p>`
    : `${items.length > shown.length ? `<div class="actions" style="margin-top:0"><button class="btn sm quiet" data-act="talk-all" data-id="${s.id}">Show ${items.length - shown.length} earlier</button></div>` : ""}<div class="talk">${shown.map(x => `<div class="tm ${x.by === "me" ? "me" : "them"}"><div class="tb">${esc(x.text)}</div><div class="tw">${x.by === "me" ? "You" : name}${talkWhen(x.at) ? ", " + talkWhen(x.at) : ""}</div></div>`).join("")}</div>`;
  const off = !!(t && items && !to && !t.page);      // nowhere to reach them yet
  const where = !t || !items ? "" : off ? `<p class="hint">To write to ${name} here, add their email under Getting paid, or make their page under ${name}'s side.</p>`
    : to && t.mail ? `<p class="hint">Goes to ${esc(to)} by email, with a Write back button${t.page ? ", and shows on their page" : ""}. Their answer comes back here.</p>`
    : t.page ? `<p class="hint">Shows on ${name}'s page${to ? " (email isn't set up here)" : ", since there's no email for them"}. They see it when they open it, and their answer comes back here.</p>`
    : `<p class="hint">Email isn't set up here, so messages are kept but not sent.</p>`;
  return `<div class="card" id="talk"><div class="chead"><h2>${open ? name : "Messages"}</h2>${extra || ""}</div>${list}
    <textarea id="tk-text" rows="3" maxlength="4000" aria-label="Message to ${name}" placeholder="Write to ${name}"${off ? " disabled" : ""}></textarea>
    <div class="actions"><button class="btn primary" data-act="talk-send" data-id="${s.id}"${S.talking || off ? " disabled" : ""}>${S.talking ? "Sending…" : "Send"}</button></div>${where}</div>`;
}
// Every conversation in one place, newest first; the one picked opens beside the list (below it on a phone).
function viewMessages(){
  const th = S.threads || {}, ss = students().filter(s => !s.example && !isTutor(s.name));
  const rows = ss.filter(s => th[s.id] && th[s.id].n).sort((a, b) => (Number((th[b.id].last || {}).at) || 0) - (Number((th[a.id].last || {}).at) || 0));
  const rest = ss.filter(s => !(th[s.id] && th[s.id].n));
  const sel = S.msgSid && docs[S.msgSid] ? docs[S.msgSid] : null;
  const row = s => { const t = th[s.id], last = t.last || {}, n = talkUnread(s.id);
    return `<button class="mthread${sel && sel.id === s.id ? " on" : ""}" data-act="msg-pick" data-id="${s.id}"${sel && sel.id === s.id ? ' aria-current="true"' : ""}>${ini(s)}<span class="m"><b>${esc(s.name)}${n ? ` <span class="tag">${n} new</span>` : ""}</b><span class="hint">${esc((last.by === "me" ? "You: " : "") + cut(String(last.text || "").replace(/\s+/g, " "), 80))}</span></span><span class="hint">${esc(talkWhen(last.at))}</span></button>`; };
  const start = rest.length ? `<select id="msg-new" aria-label="New message to"><option value="">New message to…</option>${rest.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select>` : "";
  const page = sel ? `<button class="btn sm" data-act="student" data-id="${sel.id}">${ico("user")}Open their page</button>` : "";
  return `<div class="page wide"><div class="ph"><div class="grow"><h1>Messages</h1><p>With your students, or whoever pays for them. Their answers come back here.</p></div></div>
    <div class="mlayout${sel ? " picked" : ""}"><div class="mlist">${start ? `<div class="mnew">${start}</div>` : ""}<div class="mrows">${rows.length ? rows.map(row).join("") : `<p class="hint" style="padding:12px">No messages yet.</p>`}</div></div>
    <div class="mopen">${sel ? talkCard(sel, true, page) : `<div class="mempty"><p class="hint">${rows.length ? "Pick a conversation on the left." : "Pick a student above to write to them."}</p></div>`}</div></div></div>`;
}
function loadInbox(){
  if (!portal()) return;
  loadTalk();
  net("api/invite?student=_all").then(r => (r.ok ? r.json() : null)).then(a => {
    if (!a || !a.notes) return; const was = unreadAll(), act = JSON.stringify(S.activity || {}); S.inbox = a.notes; S.activity = isObj(a.activity) ? a.activity : {};
    if (unreadAll() !== was || (S.view === "students" && JSON.stringify(S.activity) !== act)) renderSoon();
  }, () => {});
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.ready) loadInbox(); });
setInterval(() => { if (!document.hidden && S.ready) loadInbox(); }, 5 * 60000);
const placeChips = (s, act, cur) => { const ps = knownPlaces(s); return ps.length ? `<div class="chips"><span class="hint">Places you've used</span>${ps.map((v, i) => `<button class="pick" data-act="${act}" data-id="${i}" aria-pressed="${cur === v}" title="${esc(v)}">${esc(cut(v, 34))}${v === String(s.usual || "").replace(/\s+/g, " ").trim() ? " (usual)" : ""}</button>`).join("")}</div>` : ""; };
// A student's schedule is about what's ahead: the next class, the repeating times, and one-off classes still to come.
// Classes that have happened are counted in one quiet line, not listed as things to edit.
function scheduleCard(s){
  const now = new Date(), endOf = x => { const [y, m, d] = String(x.date).split("-").map(Number), [h, mi] = validTime(x.time) ? x.time.split(":").map(Number) : [23, 59]; return new Date(y, m - 1, d, h, mi + (+x.mins || 60)); };
  const next = classes(0, 90).find(c => c.s.id === s.id && !c.off && c.end > now), past = classes(-45, 0).filter(c => c.s.id === s.id && !c.off && c.end <= now), last = past[past.length - 1];
  const weekly = (s.slots || []).map((x, i) => (okDay(x.until) && x.until < today() ? "" : S.slotOpen !== "slots." + i ? slotLine(x, "slots", i) : slotEdit(s, x, "slots", i))).join("");
  const ones = (s.extras || []).map((x, i) => (!okDay(x.date) || endOf(x) <= now ? "" : S.slotOpen !== "extras." + i ? slotLine(x, "extras", i) : slotEdit(s, x, "extras", i))).join("");
  const person = !!s.usual || (s.slots || []).concat(s.extras || []).some(x => x.where === "person");
  const day = c => (c.n === 0 ? "Today" : c.n === 1 ? "Tomorrow" : c.n === -1 ? "Yesterday" : DAYS[c.d.getDay()] + " " + c.d.getDate() + " " + MONTHS[c.d.getMonth()]);
  return `<div class="card" id="times"><h2>Schedule</h2>
      <p>${next ? `<b>Next class:</b> ${day(next)} at ${fmtTime(next.start)}, ${next.where === "person" ? "in person" + (next.place ? " at " + esc(cut(next.place.split(",")[0], 28)) : "") : ftOf(next.place) ? "on FaceTime" : "online"}` : "No class booked."}</p>
      ${weekly || ones ? `<div class="needs">${weekly}${ones}</div>` : ""}
      ${S.addClass ? classForm([s], s.id) : `<div class="actions"><button class="btn sm" data-act="class-add-for" data-id="${s.id}">${ico("plus")}Add a class</button></div>`}
      ${person ? `<label class="f" style="margin-top:4px">Usual place for in-person classes<input id="s-usual" data-sbind="usual" data-sid="${s.id}" data-addr value="${esc(s.usual || "")}" placeholder="Start typing an address or a place" maxlength="300" autocomplete="off"></label>` : ""}
      ${last ? `<p class="hint">${past.length} ${past.length === 1 ? "class" : "classes"} in the last six weeks, the latest on ${day(last)}. ${esc(s.name)} sees the next class on their side.</p>` : `<p class="hint">${esc(s.name)} sees the next class on their side, with the link or the place.</p>`}</div>`;
}
// A class on a student's page, said in one line; Change opens its controls.
function slotLine(x, list, i){
  const t = validTime(x.time) ? fmtTime(new Date(2000, 0, 1, +x.time.slice(0, 2), +x.time.slice(3))) : "no time yet", e = everyOf(x);
  const when = list === "slots" ? (e === 1 ? "Every " : e === 2 ? "Every 2nd " : "Every 4th ") + DAYS[+x.day || 0] : fmtDate(x.date);
  return `<div class="need"><span><b>${esc(when)}</b>, ${esc(t)}, ${LENGTHS[x.mins] || (+x.mins || 60) + " min"}, ${x.where === "person" ? "in person" : ftOf(x.place) ? "FaceTime" : "online"}${list === "slots" && okDay(x.until) ? ", until " + esc(fmtDate(x.until)) : ""}</span>
    <span class="acts"><button class="btn sm quiet" data-act="slot-open" data-id="${list}.${i}">Change</button></span></div>`;
}
// The same class opened up to change: every field named, and removing it is a plain button at the foot, away from the fields.
function slotEdit(s, x, list, i){
  const d = f => `data-slot="${list}" data-i="${i}" data-f="${f}"`, P = x.where === "person", weekly = list === "slots";
  return `<div class="addc"><div class="g">
      ${weekly ? `<label class="f">Day<select ${d("day")}>${DAYS.map((n, k) => `<option value="${k}"${+x.day === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>` : `<label class="f">Day<input type="date" ${d("date")} value="${esc(x.date)}"></label>`}
      <label class="f">Time${timeSel(d("time"), x.time)}</label>
      <label class="f">Length<select ${d("mins")}>${opts(LENGTHS, String(x.mins))}</select></label>
      <label class="f">How<select ${d("where")}><option value="online"${P ? "" : " selected"}>Online</option><option value="person"${P ? " selected" : ""}>In person</option></select></label>
      ${weekly ? `<label class="f">Repeats<select ${d("every")}>${opts({ 1: "Every week", 2: "Every 2 weeks", 4: "Every 4 weeks" }, String(everyOf(x)))}</select></label><label class="f">Ends<input type="date" ${d("until")} value="${esc(x.until || "")}"></label>` : ""}</div>
    <label class="f">${P ? "Where" : "Meeting link"}<input ${d("place")}${P ? " data-addr" : ""} value="${esc(x.place || "")}" placeholder="${P ? esc(s.usual || "Street address") : "Paste the link, or type FaceTime"}" maxlength="300" autocomplete="off"></label>
    ${weekly ? `<p class="hint">Leave Ends empty and it keeps repeating. Changes save as you make them.</p>` : `<p class="hint">Changes save as you make them.</p>`}
    <div class="actions"><button class="btn sm primary" data-act="slot-open" data-id="">Done</button><span class="grow"></span>${sureBtn("slot:" + list + "." + i, "slot-del", list + "." + i, "Remove this class", list === "slots" ? "Remove every week, for good" : "Remove it for good", "warn")}</div></div>`;
}
// One form for any new class, like a calendar event: when, how long, where, whether it repeats and until when.
function classForm(ss, lock){
  const ac = S.ac || (S.ac = { who: lock || (ss[0] ? ss[0].id : ""), mins: "50", where: "online", date: today(), time: "16:00", place: ss[0] ? lastLink(ss[0]) : "", usual: false, rep: lock ? "1" : "0", until: "" });
  if (lock) ac.who = lock;
  const acS = docs[ac.who] || ss[0] || {}, acP = ac.where === "person";
  return `<div class="addc"><div class="g">${lock ? `<input type="hidden" id="ac-who" value="${esc(lock)}">` : `<label class="f">Student<select id="ac-who" data-ac="who">${ss.map(s => `<option value="${s.id}"${s.id === ac.who ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>`}<label class="f">Length<select id="ac-mins" data-ac="mins">${opts(LENGTHS, String(ac.mins))}</select></label><label class="f">How<select id="ac-where" data-ac="where"><option value="online"${acP ? "" : " selected"}>Online</option><option value="person"${acP ? " selected" : ""}>In person</option></select></label><label class="f">${+ac.rep ? "First class" : "Day"}<input type="date" id="ac-date" data-ac="date" min="${today()}" value="${esc(ac.date)}"></label><label class="f">Time${timeSel('id="ac-time" data-ac="time"', ac.time)}</label><label class="f">Repeats<select id="ac-rep" data-ac="rep">${opts(REPEATS, String(ac.rep || "0"))}</select></label>${+ac.rep ? `<label class="f">Ends<input type="date" id="ac-until" data-ac="until" min="${esc(ac.date)}" value="${esc(ac.until || "")}"></label>` : ""}</div>
    ${+ac.rep ? `<p class="hint">Leave Ends empty and it keeps repeating until you remove it.</p>` : ""}
    <label class="f">${acP ? "Where" : "Meeting link"}<input id="ac-place" data-ac="place"${acP ? " data-addr" : ""} value="${esc(ac.place || "")}" placeholder="${acP ? (acS.usual ? "Usual place: " + esc(acS.usual) : "Address or name of the place") : "Paste the link, or type FaceTime"}" maxlength="300" autocomplete="off"></label>
    ${acP ? placeChips(acS, "ac-place", ac.place || "") : ""}
    ${acP ? `<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="ac-usual" data-ac="usual"${ac.usual ? " checked" : ""} style="width:18px;height:18px;flex:none">Make this ${esc(acS.name || "their")}${acS.name ? "'s" : ""} usual place from now on</label>${acS.usual ? `<p class="hint">Leave Where empty to meet at the usual place.</p>` : ""}` : ""}
    <div class="actions"><button class="btn sm primary" data-act="class-add-save">Add it</button><button class="btn sm quiet" data-act="class-add">Never mind</button></div></div>`;
}
// One class: when and where, then plan -> teach -> sheet -> paid, and changing it. Reached from Home, This week and a
// student's Classes.
function viewClass(){
  const c = findClass(S.classKey), from = S.classFrom === "student" && c && docs[c.s.id] ? "student" : "today";
  const back = from === "student" ? `<button class="btn sm quiet" data-act="student" data-id="${c.s.id}">${ico("back")}${esc(c.s.name)}</button>` : `<button class="btn sm quiet" data-act="nav" data-id="today">${ico("back")}Home</button>`;
  if (!c) return `<div class="page narrow"><div class="toprow"><button class="btn sm quiet" data-act="nav" data-id="today">${ico("back")}Home</button></div><div class="card"><h2>This class isn't on the schedule any more</h2><p class="hint">It may have been removed or moved. Your week is on Home.</p>${S.undo && String(S.classKey || "").startsWith(S.undo.sid + "|") ? `<div class="actions"><button class="btn" data-act="class-undo">Put it back</button></div>` : ""}</div></div>`;
  const now = new Date(), live = c.start <= now && c.end > now, over = c.end <= now, sheets = !noSheets(c.s), plan = sheets ? planOf(c) : null, sheet = sheetOf(c), pay = payOf(c), st = stepOf(c);
  const when = `${DAYS[c.d.getDay()]} ${c.d.getDate()} ${MONTHS[c.d.getMonth()]}${c.d.getFullYear() !== now.getFullYear() ? " " + c.d.getFullYear() : ""}, ${fmtTime(c.start)}–${fmtTime(c.end)}`;
  const where = c.where === "person" ? "In person" + (c.place ? " at " + esc(c.place) : ", no place yet") : ftOf(c.place) ? "On FaceTime" : "Online" + (c.place ? "" : ", no link yet");
  const join = c.where !== "person" && /^https:\/\/\S+$/.test(c.place) ? `<a class="btn" href="${esc(c.place)}" target="_blank" rel="noopener noreferrer">Join</a>` : c.where !== "person" && ftOf(c.place) && ftOf(c.place).to ? `<a class="btn" href="facetime://${esc(ftOf(c.place).to)}">Start FaceTime</a>` : c.where === "person" && c.place ? `<button class="btn" data-act="map" data-id="${esc(c.place)}">Map</button>` : "";
  // the steps across the top: done, now, or still to come
  const steps = [["Plan", !sheets ? "skip" : plan ? "done" : over || live ? "later" : "now"], ["Teach", c.off ? "skip" : over ? "done" : live ? "now" : "later"],
    ["Sheet", !sheets ? "skip" : sheet ? "done" : over || live ? "now" : "later"]].concat(pay && pay.state !== "skip" ? [["Paid", pay.state === "paid" || pay.state === "ahead" ? "done" : pay.state === "due" || pay.state === "sent" ? "now" : "later"]] : []);
  const bar = c.off ? "" : `<ol class="stepbar" aria-label="Where this class is">${steps.filter(x => x[1] !== "skip").map(x => `<li class="${x[1]}"${x[1] === "now" ? ' aria-current="step"' : ""}><span aria-hidden="true">${x[1] === "done" ? "✓" : ""}</span>${x[0]}</li>`).join("")}</ol>`;
  const planCard = !sheets ? "" : `<div class="card"><h2>Plan</h2>${plan ? `<button class="planrow" data-act="lesson" data-id="${plan.id}"><span class="m"><b>${esc(bare(plan.review.title) || "Class plan")}</b><span>Your plan, made ${esc(fmtDate(plan.date))}${plan.plan && plan.plan.words && plan.plan.words.length ? " · " + plan.plan.words.length + (plan.plan.words.length === 1 ? " word" : " words") : ""}</span></span>${ico("chev")}</button>`
    : over ? `<p class="hint">No plan was made for this class.</p>` : `<p class="hint">A plan only you see: what to cover, in what order, and what to watch for.</p><div class="actions"><button class="btn${st.act && st.act[0] === "class-plan-for" ? " primary" : ""}" data-act="class-plan-for" data-id="${esc(c.key)}">Plan this class</button></div>`}</div>`;
  const sheetCard = !sheets ? "" : `<div class="card"><h2>Review sheet</h2>${sheet ? `<button class="planrow" data-act="lesson" data-id="${sheet.id}"><span class="m"><b>${esc(bare(sheet.review.title) || "Review sheet")}</b><span>${sheet.shared ? "On " + esc(c.s.name) + "'s side" : "Only you see it so far"}</span></span>${ico("chev")}</button>`
    : over || live ? `<p class="hint">Put in your notes from the class and the sheet is written for you to check.</p><div class="actions"><button class="btn primary" data-act="class-sheet" data-id="${esc(c.key)}">Write the sheet</button><button class="btn quiet" data-act="no-sheets" data-id="${c.s.id}">No sheets for ${esc(c.s.name)}</button></div>` : `<p class="hint">After the class, write the review sheet here.</p>`}</div>`;
  const payCard = !pay || pay.state === "later" ? "" : `<div class="card" id="pay"><h2>Payment</h2>${pay.state === "due" ? billForm(c)
    : pay.state === "sent" ? `<p>${esc(money(pay.amt))}, ${esc(HOW_DONE[pay.how] || "Invoiced").toLowerCase()}${pay.on ? " " + esc(shortDay(pay.on)) : ""}. Waiting to be paid.</p><div class="actions"><button class="btn sm" data-act="nav" data-id="money">Open Money</button></div>`
    : pay.state === "ahead" ? `<p>${esc(money(pay.amt))} came off ${esc(c.s.name)}'s balance: ${esc(balanceWord(c.s))}.</p><div class="actions"><button class="btn sm" data-act="nav" data-id="money">Open Money</button>${billable(c.s.id).some(x => x.key === c.key) ? `<button class="btn sm quiet" data-act="bill-skip" data-id="${esc(c.key)}">No charge for this class</button>` : ""}</div>`
    : pay.state === "paid" ? `<p>${esc(money(pay.amt))}, paid ${esc(shortDay(pay.on))}.</p>` : `<p class="hint">Not billed.</p>`}</div>`;
  const change = c.off ? `<div class="card"><h2>Cancelled</h2><p class="hint">This class was cancelled${c.end <= now ? ", or didn't happen. It isn't charged" : ""}.</p><div class="actions"><button class="btn" data-act="class-skip" data-id="${esc(c.key)}">Put it back</button></div></div>` : `<div class="card"><h2>This class</h2><p>${where}</p>
    <div class="actions">${over && sheet ? "" : `<button class="btn sm" data-act="class-move" data-id="${esc(c.key)}">Move</button>`}${over ? "" : placeBtn(c)}${live ? "" : over ? (sheet ? "" : `<button class="btn sm" data-act="class-skip" data-id="${esc(c.key)}">Didn't happen</button>`) : `<button class="btn sm" data-act="class-skip" data-id="${esc(c.key)}">${c.xid ? "Remove" : "Cancel"}</button>`}</div>
    ${S.move === c.key && !(over && sheet) ? moveForm(c) : ""}${S.placeFor === c.key && !over ? placeForm(c) : ""}</div>`;
  return `<div class="page narrow classpage"><div class="toprow">${back}</div>
    <div class="planhead">${ini(c.s)}<div class="grow"><h1>${esc(c.s.name)}</h1><p>${when}${live ? " · on now" : ""}</p><p class="hint">${where}</p></div></div>
    ${bar}
    ${st.act && !c.off && st.act[0] !== "class-bill" ? `<div class="actions">${stepBtn(Object.assign({}, st, { act2: null }), " primary").replace("btn sm primary", "btn primary")}${join}</div>` : join ? `<div class="actions">${join}</div>` : ""}
    ${planCard}${sheetCard}${payCard}${change}
    <div class="actions"><button class="btn quiet" data-act="student" data-id="${c.s.id}">${esc(c.s.name)}'s page</button></div></div>`;
}
// The forms for moving a class and for its place or link, on Home and on the class page.
const moveForm = (c, inline) => { const now = new Date(); return inline ? `<div class="mv"><label class="f">Day<input type="date" id="mvi-date" min="${today()}" value="${c.date >= today() ? c.date : today()}"></label><label class="f">Time${timeSel('id="mvi-time"', `${pad2(c.start.getHours())}:${pad2(c.start.getMinutes())}`)}</label>
    <button class="btn sm" data-act="class-move-row" data-id="${c.key}">Save new time</button></div>` : `<div class="mv"><label class="f">New day<input type="date" id="mv-date" min="${today()}" value="${c.end > now && c.date >= today() ? c.date : isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))}"></label><label class="f">Time${timeSel('id="mv-time"', `${pad2(c.start.getHours())}:${pad2(c.start.getMinutes())}`)}</label>
    <button class="btn sm primary" data-act="class-move-save" data-id="${c.key}">Move it</button><button class="btn sm quiet" data-act="class-move" data-id="">Never mind</button></div>`; };
const placeForm = c => { const person = c.where === "person";
    return `<div class="addc"><label class="f">${person ? "Where you're meeting " + esc(c.s.name) + " this time" : "Meeting link for this class"}<input id="pl-in" data-pl${person ? " data-addr" : ""} value="${esc(S.placeVal || "")}" placeholder="${person ? (c.s.usual ? "Usual place: " + esc(c.s.usual) : "Address or name of the place") : "Paste the link, or type FaceTime"}" maxlength="300" autocomplete="off"></label>
      ${person ? placeChips(c.s, "pl-pick", S.placeVal || "") : ""}
      ${c.xid ? "" : `<p class="hint">Only this class changes. ${person && c.s.usual ? "Leave it empty to meet at the usual place." : "Your weekly time stays as it is."}</p>`}
      <div class="actions"><button class="btn sm primary" data-act="class-place-save" data-id="${c.key}">Save</button><button class="btn sm quiet" data-act="class-place" data-id="">Never mind</button></div></div>`; };
const placeBtn = (c, hero) => `<button class="btn${hero ? "" : " sm"}" data-act="class-place${hero ? "-hero" : ""}" data-id="${c.key}">${c.where === "person" ? (c.place ? "Change place" : "Add a place") : (c.place ? "Change link" : "Add a link")}</button>`;
function viewToday(){
  if (S.ready && portal() && Date.now() - (S.talkAt || 0) > 5000) setTimeout(loadTalk);      // Home always shows who wrote back
  const now = new Date(), ss = students().filter(s => !s.example),
    // a weekly class that was moved shows once, at its new time, not also as a cancelled row at the old one
    all = classes(0, 7).filter(c => !(c.off && (c.s.extras || []).some(x => x.from === c.date))), due = toWrite();
  const head = `<div class="ph"><div class="grow"><p class="eyebrow">Today</p><h1>${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}</h1></div><button class="btn sm quiet show-m" data-act="nav" data-id="style" aria-label="Settings" title="Settings">${ico("gear")}</button>${portal() && ss.length ? `<button class="btn" data-act="send-pick">Send something</button>` : ""}</div>`;
  if (!ss.length) return `<div class="page narrow">${head}<div class="card"><h2>Three steps to get going</h2>
      <ol class="steps3"><li><span>Add your students. A name is enough.</span></li><li><span>Give each one their class time, and this page shows your week.</span></li><li><span>After a class, put in your notes and the review sheet is written for you to check.</span></li></ol>
      <div class="actions"><button class="btn primary" data-act="nav" data-id="students">Add a student</button><button class="btn" data-act="nav" data-id="import">Bring in a list</button></div></div></div>`;
  const who = c => `<button class="w" data-act="student" data-id="${c.s.id}">${ini(c.s)}<span><b>${esc(c.s.name)}</b><span>${LENGTHS[c.mins] || c.mins + " min"}${c.xid ? ((c.s.extras || []).some(x => x.id === c.xid && x.from) ? ", moved, this time only" : ", one-off") : ""}</span></span></button>`;
  const nx = all.find(c => !c.off && c.end > now);
  // A class in This week: when, who, where it is (plan ready, write the sheet, to invoice...), and the one next step.
  // Tapping the row opens the class.
  const row = (c, i, list) => {
    const live = c.start <= now && c.end > now, st = stepOf(c), same = i > 0 && list[i - 1].date === c.date;
    return `<div class="ar wk${live ? " now" : ""}${c.off ? " off" : ""}"><div class="art"><button class="arh" data-act="class-go" data-id="${esc(c.key)}" aria-label="${esc(c.s.name)}, ${DAYS[c.d.getDay()]} ${c.d.getDate()} ${MONTHS[c.d.getMonth()]} at ${fmtTime(c.start)}${st.label ? ": " + esc(st.label) : ""}">
        <span class="chip${c.n === 0 ? " today" : ""}${same ? " same" : ""}" aria-hidden="${same}"><small>${DAYS[c.d.getDay()].slice(0, 3)}</small><b>${c.d.getDate()}</b></span>
        <span class="m"><b>${esc(c.s.name)}</b><span>${c.n === 0 ? "Today, " : c.n === 1 ? "Tomorrow, " : c.n === -1 ? "Yesterday, " : c.n > 7 ? MONTHS[c.d.getMonth()] + ", " : ""}${fmtTime(c.start)}, ${LENGTHS[c.mins] || c.mins + " min"}${c.where === "person" ? ", in person" : ""}</span></span>
        ${st.label ? `<span class="tag${st.pen ? " pen" : ""}">${esc(st.label)}</span>` : ""}</button>${stepBtn(st, st.pen && !c.off ? " primary" : "")}</div></div>`;
  };
  // The next class leads the page: who, when, and the one thing to do about it.
  const live = nx && nx.start <= now, nxSt = nx ? stepOf(nx) : null, when = !nx ? "" : live ? "Until " + fmtTime(nx.end) : (nx.n === 0 ? "Today" : dayLabel(nx.d, nx.n)) + " at " + fmtTime(nx.start);
  const hero = !nx ? "" : `<div class="heroT${live ? " live" : ""}"><button class="hgo" data-act="class-go" data-id="${esc(nx.key)}" aria-label="Open ${esc(nx.s.name)}'s class"><span class="lab">${live ? "On now" : "Next class"}</span>
      <span class="hw">${ini(nx.s)}<span class="grow"><b>${esc(nx.s.name)}</b><span>${when}${!live && inWords(nx.start - now) ? ", " + inWords(nx.start - now) : ""}</span><span>${nx.where === "person" ? "In person" + (nx.place ? " at " + esc(nx.place) : "") : ftOf(nx.place) ? "On FaceTime" : "Online"}${nxSt.label ? " · " + esc(nxSt.label) : ""}</span></span>${ico("chev")}</span></button>
      <div class="actions">${nxSt.act ? stepBtn(nxSt, " primary").replace("btn sm primary", "btn primary") : ""}
        ${nx.where !== "person" && /^https:\/\/\S+$/.test(nx.place) ? `<a class="btn" href="${esc(nx.place)}" target="_blank" rel="noopener noreferrer">Join</a>` : nx.where !== "person" && ftOf(nx.place) && ftOf(nx.place).to ? `<a class="btn" href="facetime://${esc(ftOf(nx.place).to)}">Start FaceTime</a>` : nx.where === "person" && nx.place ? `<button class="btn" data-act="map" data-id="${esc(nx.place)}">Map</button>` : ""}
        <button class="btn quiet" data-act="class-go" data-id="${esc(nx.key)}">Class details</button></div></div>`;
  const anyTimes = ss.some(hasSchedule), unset = ss.filter(s => !hasSchedule(s));
  // What needs doing, one line each: classes to write up, a class within a day with no plan, notes students sent.
  const needs = [];
  ss.forEach(s => { const ns = unreadNotes(s.id); if (!ns.length) return;
    needs.push(`<div class="need"><span><b>${esc(s.name)} sent ${ns.length > 1 ? ns.length + " notes" : ns[0].kind === "hw" ? "an answer" : "a question"}</b>: ${esc(String(ns[0].text || "").slice(0, 90))}${String(ns[0].text || "").length > 90 ? "…" : ""}</span><span class="acts"><button class="btn sm primary" data-act="inbox-open" data-id="${s.id}">Read</button></span></div>`); });
  draftList().slice().reverse().forEach(x => { const who = draftWho(x), when = draftWhen(x);
    needs.unshift(`<div class="need"><span><b>Unfinished notes${who ? " for " + esc(who) : ""}</b>${when ? ", " + esc(when) : ""}<br><span class="hint">${esc(draftLine(x))}</span></span><span class="acts"><button class="btn sm primary" data-act="draft-open" data-id="${esc(x.key)}">Continue</button><button class="btn sm quiet" data-act="draft-del" data-id="${esc(x.key)}">Discard</button></span></div>`); });
  ss.forEach(s => { const t = (S.threads || {})[s.id]; if (!talkUnread(s.id)) return; const last = t.last && t.last.by === "them" ? String(t.last.text || "") : "";
    needs.unshift(`<div class="need"><span><b>${esc(s.name)} wrote back</b>${last ? ": " + esc(cut(last.replace(/\s+/g, " "), 90)) : ""}</span><span class="acts"><button class="btn sm primary" data-act="talk-go" data-id="${s.id}">Read</button></span></div>`); });
  leads().slice().reverse().forEach(d => { const note = String(d.note || "").replace(/\s+/g, " ");
    needs.unshift(`<div class="need"><span><b>${esc(String(d.name || "Someone"))} asked about classes</b>${note ? ": " + esc(cut(note, 90)) : ""}<br><span class="hint">From your page for new students${leadWhen(d) ? ", " + esc(leadWhen(d)) : ""}.</span></span><span class="acts"><button class="btn sm primary" data-act="lead-go">See</button></span></div>`); });
  ss.filter(balanceLow).forEach(s => { const a = s.topAsk; if (isObj(a) && a.n === topupsOf(s).length) return;
    needs.push(`<div class="need"><span><b>${esc(s.name)} ${esc(balanceOf(s) < 0 ? balanceWord(s) : "has " + balanceWord(s))}</b><br><span class="hint">${balanceOf(s) < 0 ? "The last class went over what was paid ahead." : "Not enough for the next class."}</span></span><span class="acts"><button class="btn sm primary" data-act="topup-ask" data-id="${s.id}">Ask for a top-up</button><button class="btn sm quiet" data-act="topup-go" data-id="${s.id}">Add money</button></span></div>`); });
  ss.map(s => ({ s, gap: quietGap(s) })).filter(x => x.gap).sort((a, b) => b.gap - a.gap).forEach(({ s, gap }) =>
    needs.push(`<div class="need"><span><b>${esc(s.name)} hasn't had a class in ${esc(agoWords(gap).replace(" ago", ""))}</b><br><span class="hint">A practice sheet from what they already know keeps them going. No notes needed.</span></span><span class="acts"><button class="btn sm primary" data-act="practice-for" data-id="${s.id}">Practice sheet</button><button class="btn sm quiet" data-act="quiet-skip" data-id="${s.id}">No need</button></span></div>`));
  // This week: what is still owed from before (a sheet within a week, an invoice within 45 days), then today and the
  // next seven days.
  const back7 = classesM(-45, -1).filter(c => !c.off && stepOf(c).act);
  const weekList = back7.concat(all), week = weekList.map(row).join(""), far = classes(8, 90).filter(c => c.xid), later = far.map(row).join("");
  const addForm = S.addClass ? classForm(ss) : "";
  return `<div class="page narrow">${head}
    ${S.sendPick ? `<div class="card"><h2>Send something to</h2><div class="chips">${ss.map(s => `<button class="pick" data-act="send-to" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div></div>` : ""}
    ${hero}
    ${needs.length ? `<div class="card"><h2>Needs you</h2><div class="needs">${(S.needAll ? needs : needs.slice(0, 3)).join("")}</div>${needs.length > 3 ? `<div class="actions"><button class="btn sm quiet" data-act="need-all">${S.needAll ? "Show fewer" : "Show " + (needs.length - 3) + " more"}</button></div>` : ""}</div>` : ""}
    ${anyTimes || weekList.length || far.length ? `<div class="card"><div style="display:flex;align-items:center;gap:10px"><h2 class="grow">This week</h2>${S.addClass ? "" : `<button class="btn sm" data-act="class-add">${ico("plus")}Add a class</button>`}</div>${S.addClass ? addForm : ""}${S.undo ? `<div class="need"><span>Removed ${esc((docs[S.undo.sid] || {}).name || "the")}${docs[S.undo.sid] ? "'s" : ""} class on ${esc(S.undo.label)}.</span><span class="acts"><button class="btn sm" data-act="class-undo">Put it back</button></span></div>` : ""}${week ? `<p class="hint" style="margin:2px 0 4px">Each class shows what's next for it. Tap one to see its plan, sheet and payment, or to move it.</p><div class="al">${week}</div>` : `<p class="hint">Nothing booked in the next seven days.</p>`}
      ${later ? `<p class="hint" style="margin-top:10px">Further ahead</p><div class="al">${later}</div>` : ""}
</div>` : ""}
    ${!anyTimes && !weekList.length && !far.length ? `<div class="card"><h2>When do you teach them?</h2><p class="hint">Give each student their usual time and this page shows your week: who is next, what is planned, and which classes still need a review sheet.</p>
      <div class="chips">${unset.map(s => `<button class="pick" data-act="student-times" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div></div>` : `${unset.length ? `<div class="card"><h2>No class time yet</h2><p class="hint">Give them a time and their classes show here.</p><div class="chips">${unset.map(s => `<button class="pick" data-act="student-times" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div></div>` : ""}`}</div>`;
}
// A student's classes, newest first: what happened in each (plan, sheet, payment), each opening its class page.
// New -> Plan a class: whose class, soonest first.
function viewPlanPick(){
  const now = new Date(), ss = students().filter(s => !s.example && !noSheets(s)).map(s => ({ s, nx: nextOf(s) })).sort((a, b) => (a.nx ? +a.nx.start : Infinity) - (b.nx ? +b.nx.start : Infinity) || String(a.s.name).localeCompare(String(b.s.name)));
  return `<div class="page narrow"><div class="ph"><div class="grow"><h1>Plan a class</h1><p>Whose class are you planning?</p></div></div>
    ${ss.length ? `<div class="card"><div class="al">${ss.map(({ s, nx }) => { const p = nx && planOf(nx);
      return `<div class="ar wk"><div class="art"><button class="arh" data-act="${nx ? "class-plan-for" : "class-plan"}" data-id="${esc(nx ? nx.key : s.id)}">${ini(s)}<span class="m"><b>${esc(s.name)}</b><span>${nx ? (nx.n === 0 ? "Today" : dayLabel(nx.d, nx.n)) + " at " + fmtTime(nx.start) : "No class booked"}</span></span>${p ? `<span class="tag">Plan ready</span>` : ""}${ico("chev")}</button></div></div>`; }).join("")}</div></div>`
      : `<div class="card"><p class="hint">Add a student first, then plan their class here.</p><div class="actions"><button class="btn primary" data-act="nav" data-id="students">Add a student</button></div></div>`}</div>`;
}
// New -> Practice sheet: for whom. Whoever has gone longest without a class comes first.
const PRACTICE_IDEAS = ["Words from their oldest sheets", "The things they found hard", "A short text to read, with questions", "Questions about their own life"];
function viewPracticePick(){
  const ss = students().filter(s => !s.example && !isTutor(s.name)).map(s => ({ s, last: lastClassOf(s) })).sort((a, b) => (a.last ? 0 : 1) - (b.last ? 0 : 1) || a.last.localeCompare(b.last) || String(a.s.name).localeCompare(String(b.s.name)));
  return `<div class="page narrow"><div class="ph"><div class="grow"><h1>Practice sheet</h1><p>No class and no notes needed. It is written from what the student has already learned. Who is it for?</p></div></div>
    ${ss.length ? `<div class="card"><div class="al">${ss.map(({ s, last }) => { const n = knownWords(s.id, null).length, gap = daysSince(last);
      return `<div class="ar wk"><div class="art"><button class="arh" data-act="practice-for" data-id="${s.id}">${ini(s)}<span class="m"><b>${esc(s.name)}</b><span>${last ? "Last class " + agoWords(gap) : "No class yet"}${n ? ", " + n + (n === 1 ? " word" : " words") + " taught" : ""}</span></span>${gap !== null && gap >= 14 ? `<span class="tag pen">${esc(agoWords(gap).replace(" ago", ""))}</span>` : ""}${ico("chev")}</button></div></div>`; }).join("")}</div></div>`
      : `<div class="card"><p class="hint">Add a student first, then make a practice sheet for them here.</p><div class="actions"><button class="btn primary" data-act="nav" data-id="students">Add a student</button></div></div>`}</div>`;
}
function viewPractice(){
  const s = docs[S.studentId]; if (!s || s.kind !== "student") return viewPracticePick();
  const busy = S.busy && S.busy.practice === s.id, first = esc(String(s.name || "").trim().split(/\s+/)[0] || "the student"), last = lastClassOf(s), gap = daysSince(last), n = knownWords(s.id, null).length, nx = nextOf(s);
  return `<div class="page narrow planpage"><div class="toprow">${S.practiceFrom === "student" ? `<button class="btn sm quiet" data-act="student" data-id="${s.id}">${ico("back")}${esc(s.name)}</button>` : S.practiceFrom === "new" ? `<button class="btn sm quiet" data-act="nav" data-id="new">${ico("back")}New sheet</button>` : S.practiceFrom === "today" ? `<button class="btn sm quiet" data-act="nav" data-id="today">${ico("back")}Home</button>` : `<button class="btn sm quiet" data-act="nav" data-id="practicepick">${ico("back")}Practice sheet</button>`}</div>
    <div class="planhead">${ini(s)}<div><h1>A practice sheet for ${first}</h1><p>${last ? "Last class " + agoWords(gap) : "No class yet"}${n ? " · " + n + (n === 1 ? " word" : " words") + " taught" : ""}${nx ? " · next class " + (nx.n === 0 ? "today" : esc(dayLabel(nx.d, nx.n))) : ""}</p></div></div>
    <div class="card">${busy ? `${working("Writing the practice sheet…")}<p class="hint">This takes about half a minute. The sheet opens here for you to check.</p>` : `
      <label class="f" for="pa">Anything it should be about?</label>
      <textarea id="pa" data-practice rows="3" placeholder="Food words from October, or a short story about a weekend" aria-label="What the practice sheet should be about">${esc(S.practiceAsk)}</textarea>
      <div class="chips">${PRACTICE_IDEAS.map((x, i) => `<button class="pick idea" data-act="practice-idea" data-id="${i}">${esc(x)}</button>`).join("")}</div>
      <div class="actions"><button class="btn primary" data-act="practice" data-id="${s.id}">Write the practice sheet</button></div>
      <p class="hint">${n ? `No class and no notes needed: it is made from the ${n === 1 ? "word" : n + " words"} ${first} has already been taught. Leave the box empty for a mix.` : `Nothing is recorded as taught to ${first} yet, so this will be a first sheet at their level. Say what it should be about if you can.`} You check it before ${first} sees it, and it never counts as a class.</p>${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}`}</div></div>`;
}
function classesCard(s){
  if (s.example || !s.id) return "";
  const now = new Date(), past = classes(-60, 0).filter(c => c.s.id === s.id && c.end <= now).reverse(), SHOW = 5, all = S.fold && S.fold["cl:" + s.id];
  if (!past.length) return "";
  const line = c => { const st = stepOf(c), p = !noSheets(c.s) && planOf(c), sh = sheetOf(c), pay = payOf(c);
    const bits = c.off ? ["Cancelled"] : [p ? "Plan" : "", sh ? "Sheet" : "", pay && pay.state === "paid" ? "Paid" : pay && pay.state === "ahead" ? "From balance" : pay && pay.state === "sent" ? "Invoiced" : ""].filter(Boolean);
    return `<div class="ar wk${c.off ? " off" : ""}"><div class="art"><button class="arh" data-act="class-go" data-id="${esc(c.key)}"><span class="chip" aria-hidden="true"><small>${DAYS[c.d.getDay()].slice(0, 3)}</small><b>${c.d.getDate()}</b></span>
      <span class="m"><b>${MONTHS[c.d.getMonth()]} ${c.d.getDate()}, ${fmtTime(c.start)}</b><span>${esc(bits.join(" · ") || "Nothing kept for this class")}</span></span>${st.pen ? `<span class="tag pen">${esc(st.label)}</span>` : ""}${ico("chev")}</button></div></div>`; };
  return `<div class="card"><h2>Classes</h2><p class="hint">The last two months. Open one to see its plan, sheet and payment.</p><div class="al">${(all ? past : past.slice(0, SHOW)).map(line).join("")}</div>
    ${past.length > SHOW ? `<div class="actions"><button class="btn sm quiet" data-act="fold-sec" data-id="cl:${s.id}">${all ? "Show the latest " + SHOW : "Show all " + past.length}</button></div>` : ""}</div>`;
}
function sendCard(s, ls){
  if (!portal() || s.example || !s.id) return "";
  const name = esc(s.name || "this student"), sheets = ls.filter(l => !l.prep && !l.example), unsent = sheets.filter(l => !l.shared), st = S.portal[s.id] || {};
  // Folded like Messages, so there is one place to write to a student, and this one is plainly for things they keep.
  if ((S.fold || {})["sn:" + s.id] !== true) return `<div class="card" id="send"><button class="fold" data-act="fold-sec" data-id="sn:${s.id}" aria-expanded="false"><span class="grow"><b>Extra practice${unsent.length ? ` <span class="tag">${unsent.length} not sent</span>` : ""}</b><span class="hint">Words, a link or reading, kept with ${name}'s sheets.</span></span>${ico("chev")}</button></div>`;
  return `<div class="card" id="send"><button class="fold" data-act="fold-sec" data-id="sn:${s.id}" aria-expanded="true"><span class="grow"><b>Extra practice</b></span>${ico("chev")}</button>
    <p class="hint">Words, a link or reading for ${name} to keep. It goes on their Home and under Sheets straight away. To say something to them, use Messages.</p>
    <label class="f">Title<input id="sx-title" placeholder="Extra reading, a video, words for the trip" autocomplete="off"></label>
    <textarea id="sx-text" rows="4" aria-label="What to send" placeholder="Paste a link or some reading. Words go one per line: 苹果, píngguǒ, apple"></textarea>
    <div class="actions"><button class="btn primary" data-act="send-note">Add to their sheets</button>${S.sent === s.id && st.token ? `<button class="btn" data-act="send-msg">Copy a message for ${name}</button>` : ""}</div>
    ${sheets.length ? `<h2 style="margin-top:8px">More practice from a past sheet</h2><div class="slot"><select id="sx-from" aria-label="Which sheet">${sheets.map(l => `<option value="${l.id}">${esc(fmtDate(l.date))}: ${esc(bare(l.review.title) || "Class review")}</option>`).join("")}</select><button class="btn sm" data-act="send-more">Make a practice set</button></div>
      <p class="hint">Starts a copy of that sheet for you to change. Nothing is sent until you tick it onto their side.</p>` : ""}
    ${unsent.length ? `<h2 style="margin-top:8px">Not on their side yet</h2><div class="needs">${unsent.map(l => `<div class="need"><span><b>${esc(bare(l.review.title) || "Class review")}</b>, ${esc(fmtDate(l.date))}</span><span class="acts"><button class="btn sm" data-act="lesson" data-id="${l.id}">Open</button><button class="btn sm" data-act="send-share" data-id="${l.id}">Send</button></span></div>`).join("")}</div>` : ""}</div>`;
}
/* ---------- finding students: the tutor's public page, and the people who asked for a trial class on it ---------- */
// A request is kept among the tutor's own records (kind "lead"), written there by the page. Here it is only read,
// turned into a student, or removed.
const leads = () => Object.values(docs).filter(d => d.kind === "lead").sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
const pageUrl = () => (S.page && S.page.slug ? location.origin + "/t/" + S.page.slug : "");
const pageOpen = () => settings().pageOn === true && !!pageUrl();
const LEAD_WHO = { child: "For their child", other: "For someone else" };
const LEAD_LEVEL = { new: "New to Chinese", some: "Knows a little", home: "Speaks it at home, wants to read and write" };
const LEAD_HOW = { online: "Online", person: "In person", either: "Online or in person" };
const leadFacts = d => [own(LEAD_WHO, d.who) ? LEAD_WHO[d.who] + (d.learner ? ": " + d.learner : "") : "", own(LEAD_LEVEL, d.level) ? LEAD_LEVEL[d.level] : "", own(LEAD_HOW, d.how) ? LEAD_HOW[d.how] : ""].filter(Boolean);
const leadWhen = d => { const n = Math.floor((Date.now() - (Number(d.at) || 0)) / 864e5); return Number(d.at) ? agoWords(Math.max(0, n)) : ""; };
function leadCard(){
  const ls = leads(); if (!ls.length) return "";
  return `<div class="card" id="leads"><h2>Asking about classes</h2><p class="hint">From your page for new students. kewai has not written to them: answer by email, then add them once they book.</p><div class="needs">${ls.map(d => {
    const name = String(d.name || "Someone"), email = String(d.email || ""), facts = leadFacts(d), note = String(d.note || "");
    return `<div class="need"><span><b>${esc(name)}</b>${leadWhen(d) ? `<span class="hint">, ${esc(leadWhen(d))}</span>` : ""}${facts.length ? `<br><span class="hint">${esc(facts.join(" · "))}</span>` : ""}${note ? `<br>${esc(note)}` : ""}${email ? `<br><span class="hint">${esc(email)}</span>` : ""}</span>
      <span class="acts">${email ? `<a class="btn sm primary" href="mailto:${esc(encodeURIComponent(email).replace(/%40/g, "@"))}?subject=${encodeURIComponent("Your trial class")}">Email them</a>` : ""}<button class="btn sm" data-act="lead-add" data-id="${esc(d.id)}">Add as a student</button><button class="btn sm quiet" data-act="lead-drop" data-id="${esc(d.id)}">Remove</button></span></div>`; }).join("")}</div></div>`;
}
// Settings, Finding students: opening the page, what it says, and its address.
function pageBody(){
  const pg = S.page, st = settings(); if (!portal() || !pg || pg.demo) return "";
  const what = "A page anyone can open, with a short form to ask you for a trial class. Requests show on Home and under Students.";
  if (!pg.can) return setRow("Your page for new students", what + " To open one, confirm your own email first: use the link kewai emailed you.", "");
  if (!pageOpen()) return setRow("Your page for new students", what + " Only you are told, and kewai emails nobody else.",
    `<div class="actions"><button class="btn primary" data-act="page-on"${S.pageBusy ? " disabled" : ""}>${S.pageBusy ? "Opening…" : pg.slug ? "Open my page again" : "Open my page"}</button></div>`);
  const url = pageUrl();
  return setRow("Your page for new students", "Open. Put this link wherever people find you: a profile, a message, a flyer.",
      `<input id="page-url" readonly aria-label="Your page's link" value="${esc(url)}"><div class="actions"><button class="btn" data-act="page-copy">Copy the link</button><a class="btn quiet" href="${esc(url)}" target="_blank" rel="noopener">See it</a><button class="btn quiet" data-act="page-off">Close the page</button></div>`)
    + setRow("What it says", `The heading is ${st.brand ? "“" + esc(st.brand) + "”, your line above the title" : st.tutorName ? "“Mandarin with " + esc(st.tutorName) + "”" : "“Mandarin classes”"}. Change it under Sheets and drafts. Anyone with the link can read this, so leave out anything private.`,
      `<label class="f">About you and your classes<textarea id="st-pageIntro" data-set="pageIntro" rows="5" maxlength="1200" placeholder="Who you teach, how a class with you goes, and what students leave with.">${esc(st.pageIntro || "")}</textarea></label>
       <label class="f">Good to know<textarea id="st-pageMore" data-set="pageMore" rows="3" maxlength="600" placeholder="What a class costs, where and when you teach, how the first class works.">${esc(st.pageMore || "")}</textarea></label>`)
    + setRow("Its address", "Changing it stops the old link working.", `<div class="actions"><input id="page-slug" aria-label="Your page's address" value="${esc(pg.slug)}" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:160px;width:auto"><button class="btn" data-act="page-slug">Change</button></div><p class="hint">${esc(location.host)}/t/ and then this. Small letters, numbers and dashes.</p>`);
}
// One line for the Students list: the last day they practised, or how far they have got towards it.
const agoDays = n => (n <= 0 ? "today" : n === 1 ? "yesterday" : n + " days ago");
function practisedLine(s){
  const a = isObj(S.activity) && S.activity[s.id]; if (!isObj(a) || !a.link) return "";
  if (a.practised) return "Practised " + agoDays(daysSince(a.practised) || 0);
  return a.opened ? "Opened, not practised" : "Not opened yet";
}
function viewStudents(){
  const ss = students();
  return `<div class="page"><div class="ph"><div class="grow"><h1>Students</h1></div>${S.page && !S.page.demo && portal() ? `<button class="btn quiet" data-act="page-go">${pageOpen() ? "Your public page" : "Find new students"}</button>` : ""}<button class="btn" data-act="nav" data-id="import">${ico("import")}Import a list</button><button class="btn sm quiet show-m" data-act="nav" data-id="style" aria-label="Settings" title="Settings">${ico("gear")}</button></div>
    ${leadCard()}
    <div class="card"><div class="actions"><input id="qa-name" style="flex:1;min-width:220px;width:auto" placeholder="A name, or a line about them" aria-label="New student"${S.adding ? " disabled" : ""}>
      <button class="btn primary" data-act="quick-add"${S.adding ? " disabled" : ""}>${S.adding ? "Adding…" : "Add student"}</button></div>
      <p class="hint">A name is enough, or add what you know: Tom, 12, speaks Cantonese at home, traditional, loves basketball. Leave the level out and it's set from their first class.</p></div>
    <div class="tbl people${portal() ? " eyes acts" : ""}">${ss.length ? `<div class="thead"><span>Student</span><span>Level</span>${portal() ? "<span>Their practice</span>" : ""}<span>Sheets</span><span>Words</span></div>${ss.map(s =>
      `<div class="trow"><button class="tmain" data-act="student" data-id="${s.id}"><b>${ini(s)}${esc(s.name)}${s.example ? `<span class="tag pen">Sample</span>` : ""}${unreadNotes(s.id).length ? `<span class="tag pen">New note</span>` : ""}</b><span>${esc(levelName(s))}</span>${portal() ? `<span class="pr${practisedLine(s) && !/^Practised/.test(practisedLine(s)) ? " none" : ""}">${esc(practisedLine(s))}</span>` : ""}<span class="c4">${lessonsOf(s.id).length}</span><span class="c4">${knownWords(s.id, null).length}</span></button>${portal() && !s.example ? `<a class="eye" href="s?as=${encodeURIComponent(s.id)}" aria-label="See what ${esc(s.name)} sees" title="See what ${esc(s.name)} sees">${ico("eye")}</a>` : portal() ? `<span class="eye none"></span>` : ""}</div>`).join("")}`
      : `<div class="empty"><p>No students yet. Add one above, or just make a sheet and name them in your notes.</p></div>`}</div>
    ${(() => { const loose = allLessons().filter(l => !l.example && !(docs[l.studentId] && docs[l.studentId].kind === "student")); return loose.length ? `<div class="sec"><div class="sh"><h2>Not assigned to anyone</h2></div><p class="hint">Open a sheet to say who it's for, and it moves under that student.</p>${sheetTable(loose, "")}</div>` : ""; })()}</div>`;
}
function viewPlan(l){
  const P = l.plan, s = studentOf(l), busy = S.busy && S.busy.id === l.id;
  const ln = e => `<div class="pl"><b>${esc(e.hanzi)}</b><span class="py">${esc(e.pinyin)}</span><span>${esc(e.meaning)}</span></div>`;
  const list = (h, rows) => rows.length ? `<div class="card"><h2>${h}</h2><ul class="plist">${rows.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
  return `<div class="page narrow"><div><button class="btn sm quiet" data-act="student" data-id="${s.id}">${ico("back")}${esc(s.name || "Students")}</button></div>
    <div class="ph"><div class="grow"><h1>${esc(l.review.title || "Next class")}</h1><p>Class plan for ${esc(s.name || "this student")}, ${esc(levelName(s))}. Only you see this.</p></div></div>
    ${(l.check && l.check.length) ? `<div class="card check"><h2>Decide before class</h2><ul class="plist">${l.check.map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
    ${P.goal ? `<div class="card"><h2>Goal</h2><p>${esc(P.goal)}</p></div>` : ""}
    ${P.steps.length ? `<div class="card"><h2>Running order</h2><ol class="steps">${P.steps.map(x => `<li>${x.minutes ? `<span class="min">${x.minutes} min</span>` : ""}<div><p>${esc(x.do)}</p>${x.say ? `<p class="say">${esc(x.say)}</p>` : ""}</div></li>`).join("")}</ol></div>` : ""}
    ${list("Warm-up", P.warmup)}
    ${P.words.length ? `<div class="card"><h2>New words</h2>${P.words.map(w => ln(w) + (w.note ? `<p class="hint pn">${esc(w.note)}</p>` : "")).join("")}</div>` : ""}
    ${P.patterns.length ? `<div class="card"><h2>Patterns</h2>${P.patterns.map(g => `<div class="pat"><p class="pp">${esc(g.pattern)}</p><p>${esc(g.how)}</p>${g.examples.map(ln).join("")}</div>`).join("")}</div>` : ""}
    ${list("Watch for", P.watch)}
    ${P.homework ? `<div class="card"><h2>Homework to set</h2><p>${esc(P.homework)}</p></div>` : ""}
    ${S.textOut ? `<div class="card"><h2>Copy this</h2><textarea id="tout" rows="10" readonly>${esc(S.textOut)}</textarea><div class="actions"><button class="btn" data-act="close-text">Close</button></div></div>` : ""}
    <div class="card"><h2>Change the plan</h2>${busy ? working("Rewriting…") : `
      <textarea id="rv" rows="2" data-revise placeholder="Make it 45 minutes, more speaking, skip the grammar" aria-label="What to change">${esc(S.revise)}</textarea>
      <div class="actions"><button class="btn sm" data-act="replan">Change it</button>${sureBtn("replan-all", "replan-all", "", "Write it again", "Yes, replace this plan")}</div>${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}`}</div>
    <div class="actions"><button class="btn primary" data-act="plan-done">Class done, write the review sheet</button><button class="btn" data-act="plan-copy">Copy as text</button>${l.example ? "" : delBtn(l.id, "del-lesson", "Delete this plan")}</div></div>`;
}
function viewLesson(){
  const l = docs[S.lessonId]; if (!l) return viewSheets();
  if (l.prep) return viewPlan(l);
  const s = studentOf(l), busy = S.busy && S.busy.id === l.id, ss = students().filter(x => !x.example && !isTutor(x.name));
  const sel = (f, map) => `<select class="mini" id="ls-${f}" data-sbind="${f}" data-sid="${s.id}" aria-label="${f}">${opts(map, s[f])}</select>`;
  return `<div class="topbar">${docs[l.studentId] && docs[l.studentId].kind === "student" ? `<button class="btn sm quiet" data-act="student" data-id="${l.studentId}" aria-label="Back to ${esc(docs[l.studentId].name)}">${ico("back")}<span class="lbl">${esc(docs[l.studentId].name)}</span></button>` : `<button class="btn sm quiet" data-act="nav" data-id="students" aria-label="Back to students">${ico("back")}<span class="lbl">Students</span></button>`}
      ${s.id ? `<button class="name" data-act="student" data-id="${s.id}">${esc(s.name)}</button>${l.example ? `<span class="tag pen">Sample, not saved</span>` : ""}<div class="tmeta">${l.example ? "" : `<button class="btn sm quiet" data-act="unassign">Change student</button>`}${sel("level", LEVELS)}${sel("script", SCRIPTS)}${sel("pinyin", PINYIN)}<input class="mini" id="f-date" type="date" data-lbind="date" value="${esc(l.date)}" aria-label="Class date"></div>`
        : `<span class="hint">Who was this class with?</span>${ss.map(x => `<button class="pick" data-act="assign" data-id="${x.id}">${esc(x.name)}</button>`).join("")}<input class="mini" id="newname" placeholder="New student's name" aria-label="New student's name"><button class="btn sm" data-act="assign-new">Add</button>`}
      <span class="grow"></span>
      <div class="seg"><button data-act="try" data-id="edit" aria-pressed="${!S.tryIt}">Edit</button><button data-act="try" data-id="view" aria-pressed="${S.tryIt}">Student view</button></div>
      <details class="menu"><summary class="btn sm primary">Send or export<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></summary><div class="pop" role="menu"><button data-act="pdf" role="menuitem">PDF<small>Print-ready</small></button><button data-act="word" role="menuitem">Word document<small>.docx</small></button><button data-act="excel" role="menuitem">Excel<small>Words and sentences</small></button>${portal() && s.id && !l.example ? `<button data-act="to-side" role="menuitem">${l.shared ? "Copy their link" : "Send to their page"}<small>With audio</small></button>` : `<button data-act="download" role="menuitem">Web page<small>Audio and flashcards</small></button>`}<hr><button data-act="copy" role="menuitem">Copy as text<small>For messages</small></button>${inApp ? `<button data-act="print" role="menuitem">Print…</button>` : ""}</div></details></div>
    <div class="editor"><div style="min-width:0;display:flex;flex-direction:column;gap:12px">
        ${S.fileReady ? `<div class="card"><h2>Your file is ready</h2><p class="hint">${esc(S.fileReady.name)}</p><div class="actions"><button class="btn primary" data-act="share-file">Send or save it</button><button class="btn" data-act="close-file">Close</button></div></div>` : ""}
        ${S.textOut ? `<div class="card"><h2>Copy this</h2><textarea id="tout" rows="10" readonly>${esc(S.textOut)}</textarea><div class="actions"><button class="btn" data-act="close-text">Close</button></div></div>` : ""}
        ${l.isNew && s.id ? `<p class="hint">${esc(s.name)} is new, so the level is a guess. Change it in the bar above if it's off.</p>` : ""}
        <div class="paper" id="pv"></div>
        <p class="hint">${S.tryIt ? "This is exactly what your student gets. The buttons work." : "Click any text to change it. Add a word and its pinyin and meaning fill in on their own."}</p></div>
      <aside class="rail" aria-label="Only you see this">
        ${(l.check && l.check.length) ? `<div class="card check"><h2>Check before sending</h2><ul>${l.check.map(c => `<li>${esc(c)}</li>`).join("")}</ul><div><button class="btn sm" data-act="clear-check">Done checking</button></div></div>` : ""}
        <div class="card"><h2>Change the sheet</h2>${busy ? working("Rewriting…") : `<div class="chips">${Object.keys(QUICK).map(k => `<button class="pick" data-act="quick" data-id="${k}">${k}</button>`).join("")}</div>
          <textarea id="rv" rows="2" data-revise placeholder="Or say it: drop the grammar part, add three gap-fill questions" aria-label="What to change">${esc(S.revise)}</textarea>
          <div class="actions"><button class="btn sm" data-act="revise">Change it</button>${(l.rawNotes || "").trim() ? sureBtn("rebuild", "rebuild", "", "Write again from my notes", "Yes, replace this sheet") : ""}</div>${S.confirm === "rebuild" ? `<p class="hint">This writes a fresh sheet from your class notes. Edits you made by hand are replaced.</p>` : ""}${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}`}</div>
        ${(l.nextIdeas && l.nextIdeas.length) ? `<div class="card"><h2>Ideas for next class</h2><ul>${l.nextIdeas.map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
        ${l.practice ? `<div class="card"><h2>Practice sheet</h2><p class="hint">Written without class notes, from what ${esc(s.name || "this student")} has already been taught. It doesn't count as a class.</p>${l.ask ? `<p><span class="hint">You asked for</span><br>${esc(l.ask)}</p>` : ""}
          ${busy || !s.id ? "" : `<div>${sureBtn("rebuild2", "rebuild", "", "Write a different one", "Yes, replace this sheet")}</div>`}</div>` : `<div class="card"><details><summary>Your notes from this class</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:8px"><textarea id="f-raw" data-lbind="rawNotes" rows="7" aria-label="Class notes">${esc(l.rawNotes)}</textarea>
          <div>${busy ? "" : sureBtn("rebuild2", "rebuild", "", "Write the sheet again", "Yes, replace this sheet")}</div></div></details></div>`}
        <p class="hint">Nothing in this column goes to your student.</p>
        ${portal() && s.id && !l.example ? `<div class="card"><label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" id="f-share" data-share${l.shared ? " checked" : ""} style="width:18px;height:18px;flex:none">On ${esc(s.name)}'s side</label>
          <p class="hint">When ticked, ${esc(s.name)} sees this sheet on their own page, as it is now and with any later edits. </p>${S.portal[s.id] && S.portal[s.id].token !== undefined && !S.portal[s.id].token ? `<p class="hint">${esc(s.name)} has no link yet, so they can't open it.</p><div class="actions"><button class="btn sm" data-act="to-side">Make ${esc(s.name)}'s link and copy it</button></div>` : ""}</div>` : ""}
        ${missedCard(l, s)}
        ${l.example ? "" : `<div>${delBtn(l.id, "del-lesson", "Delete this sheet")}</div>`}</aside></div>`;
}
/* ---------- a student's own page (account mode): their link, what they see, what they've done ---------- */
const portal = () => (window.kehouLocal && window.kehouLocal.portal && window.kehouLocal.portal.on()) ? window.kehouLocal.portal : null;
function portalLoad(sid){
  const P = portal(); if (!P) return;
  S.portal[sid] = Object.assign(S.portal[sid] || {}, { loading: true, err: "" });
  // A student added a moment ago may not be saved yet: their save goes first, or the server knows nobody by that id.
  settle(sid).then(() => P.get(sid)).then(r => { S.portal[sid] = { token: r.token, code: r.code, slug: r.slug, own: tidyOwn(r.own), opened: Number(r.opened) || 0 }; }, () => { S.portal[sid] = { err: "Couldn't load this just now." }; }).then(() => { if (S.view === "student" && S.studentId === sid) renderSoon(); });
}
// Whatever a student's records contain, this card must still draw, and the controls for their link must stay reachable.
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
function tidyOwn(own){
  own = isObj(own) ? own : {}; const o = k => (isObj(own[k]) ? own[k] : {}), arr = v => (Array.isArray(v) ? v.filter(isObj) : []);
  return { cards: { items: arr(o("cards").items) }, notes: { items: arr(o("notes").items) }, duo: { entries: arr(o("duo").entries) },
    progress: { box: isObj(o("progress").box) ? o("progress").box : {}, days: isObj(o("progress").days) ? o("progress").days : {} },
    duolink: isObj(own.duolink) && typeof own.duolink.user === "string" ? Object.assign({}, own.duolink, { days: isObj(own.duolink.days) ? own.duolink.days : {}, courses: arr(own.duolink.courses) }) : null };
}
// Sending a sheet also emails the student that something is waiting (api/_talk.js: sheetReady). The email is the one
// saved under Getting paid, which may be whoever pays, so the row shows where it goes and lets the tutor stop it.
function sheetMailRow(s, name){
  if (!S.mail) return "";
  const em = String(billOf(s).email || "").trim(), ok = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(em), off = s.sheetMail === false;
  return `<div class="way" id="sheet-mail"><b>An email when you send a sheet</b>${!ok
    ? `<span class="hint">${name} isn't told by email yet. Add an email and they get a short note whenever you put a sheet on their side.</span>
      <label class="f">${name}'s email<input type="email" data-bill="email" data-sid="${s.id}" value="${esc(em)}" placeholder="name@example.com" maxlength="200" autocomplete="off" autocapitalize="off"></label>`
    : off ? `<span class="hint">Off. Nothing is emailed to ${esc(em)} when you send ${name} a sheet.</span>
      <div class="actions"><button class="btn sm" data-act="sheet-mail" data-id="${s.id}">Email them when I send a sheet</button></div>`
    : S.mailWait ? `<span class="hint">Waiting. Emails to ${esc(em)} start once you confirm your own email: open the link kewai emailed you.</span>
      <div class="actions"><button class="btn sm quiet" data-act="sheet-mail" data-id="${s.id}">Stop these emails</button></div>`
    : `<span class="hint">On. ${esc(em)} gets a short email saying something new is on ${name}'s side, with a button to open it. It never includes the sheet or their link, and goes at most once in ten minutes. This is the email under Getting paid.</span>
      <div class="actions"><button class="btn sm quiet" data-act="sheet-mail" data-id="${s.id}">Stop these emails</button></div>`}</div>`;
}
function portalCard(s, ls){
  try { return portalCardInner(s, ls); }
  catch (e) { return `<div class="card" id="portal"><h2>${esc(s.name || "This student")}'s side</h2><p class="err">Their activity can't be shown right now.</p>
    <div class="actions"><button class="btn sm" data-act="portal-load">Try again</button>${sureBtn("portal-make", "portal-make", "", "Replace their link", "Yes, replace it")}${sureBtn("portal-off", "portal-off", "", "Turn off their side", "Yes, turn it off")}</div></div>`; }
}
function portalCardInner(s, ls){
  if (!portal() || s.example) return "";
  const p = S.portal[s.id]; if (!p) { portalLoad(s.id); }
  const st = S.portal[s.id], name = esc(s.name || "this student"), sheets = ls.filter(l => !l.prep), on = sheets.filter(l => l.shared).length;
  const side = s.id ? `<p class="hint" style="margin-bottom:6px">Open ${name}'s side exactly as they see it. You stay signed in as yourself; no code is needed. Jump straight to:</p><div class="actions">${[["today", "首页 Home"], ["sheets", "讲义 Sheets"], ["practice", "练习 Practice"], ["mine", "自学 On my own"]].map(t => `<a class="btn sm" href="s?as=${encodeURIComponent(s.id)}&tab=${t[0]}">${t[1]}</a>`).join("")}</div>` : "";
  let h = `<div class="card" id="portal"><h2>${name}'s side</h2>${side}`;
  if (st.loading && st.token === undefined) return h + `<p class="hint">Loading…</p></div>`;
  if (st.err) return h + `<p class="err">${esc(st.err)}</p><div class="actions"><button class="btn sm" data-act="portal-load">Try again</button>${sureBtn("portal-make", "portal-make", "", "Replace their link", "Yes, replace it")}${sureBtn("portal-off", "portal-off", "", "Turn off their side", "Yes, turn it off")}</div></div>`;
  if (!st.token) return h + `<p class="hint">${name} can't open it yet. Their side is a private page: the sheets you choose to share, six kinds of practice built from them, a list for their own words, and their Duolingo streak if they connect it. They open it with a link, or with a short code at the front door. There is nothing to install.</p>
    <div class="actions"><button class="btn" data-act="portal-make">Create ${name}'s link</button></div></div>`;
  const own = st.own || {}, pr = own.progress || {}, box = pr.box || {}, days = Object.keys(pr.days || {}).sort(), cards = (own.cards || {}).items || [], duo = ((own.duo || {}).entries || [])[0], dl = own.duolink;
  const dlDays = dl ? Object.keys(dl.days || {}).sort() : [], dlFrom = dlDays.find(d => d >= new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10));
  const dlGain = dl && dlFrom && dlFrom !== dlDays[dlDays.length - 1] ? Math.max(0, dl.xp - dl.days[dlFrom]) : null, n0 = x => Number(x || 0).toLocaleString("en");
  const notes = notesOf(s.id);
  const keys = Object.keys(box).filter(k => k.slice(0, 2) === "w:"), knownN = keys.filter(k => box[k] && box[k].b >= 3).length, last = days[days.length - 1];
  // What was marked as missed on the sheets they have, and whether it has held since: three right answers, days apart.
  const marked = [], mseen = {}; ls.filter(l => !l.prep && l.shared).forEach(l => missedOn(l, s).forEach(x => { if (!mseen[x.label]) { mseen[x.label] = 1; marked.push(x); } }));
  const holds = x => x.keys.every(k => box[k] && box[k].b >= 3), shaky = marked.filter(x => !holds(x));
  const openGap = st.opened ? Math.max(0, Math.round((new Date(today() + "T00:00") - new Date(new Date(st.opened).setHours(0, 0, 0, 0))) / 864e5)) : -1;
  const gap = last ? Math.round((new Date(today() + "T00:00") - new Date(last + "T00:00")) / 864e5) : -1;
  const pic = duo && typeof duo.img === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(duo.img) ? duo.img : "";
  const codeTxt = st.code ? esc(String(st.code).slice(0, 4)) + "-" + esc(String(st.code).slice(4)) : "";
  const ways = S.waysOpen === s.id || S.slugEdit === s.id || S.confirm === "portal-make" || S.confirm === "portal-off";
  h += `<h2 style="margin-top:8px">How ${name} gets in</h2>
    <div class="way"><b>Send them a link</b><span class="hint">The easy way. One tap opens their side, with nothing to type.</span>
      <input id="plink" readonly value="${esc(portal().link(st.token, st.slug))}" aria-label="Their link">
      <div class="actions"><button class="btn sm primary" data-act="portal-copy">Copy link</button><button class="btn sm quiet" data-act="ways-toggle" data-id="${s.id}" aria-expanded="${ways}">${ways ? "Fewer ways in" : "A code, the iPhone app, or a new link"}</button></div></div>
    ${!ways ? "" : `    ${st.slug && st.code ? `<div class="way"><b>Or tell them an address and a code</b><span class="hint">For saying out loud or writing on paper. They type the code once and the page remembers them.</span>
      ${S.slugEdit === s.id ? `<div class="slot"><label class="f">Address: ${esc(location.host)}/<input id="slug-in" value="${esc(st.slug)}" autocapitalize="off" autocomplete="off" spellcheck="false" style="width:12em"></label><button class="btn sm primary" data-act="slug-save">Save</button><button class="btn sm quiet" data-act="slug-edit">Never mind</button></div><span class="hint">Small letters, numbers and dashes, at least two characters.</span>`
      : `<p class="kv"><span>Address</span><b>${esc(portal().address(st.slug))}</b></p><p class="kv"><span>Code</span><b style="letter-spacing:.08em">${codeTxt}</b></p>
        <div class="actions"><button class="btn sm" data-act="slug-copy">Copy address</button><button class="btn sm quiet" data-act="slug-edit">Change address</button></div>`}</div>` : ""}
    ${st.code ? `<div class="way"><b>Or they use the iPhone app</b><span class="hint">A link opens in the browser, not in the app. In the app they tap “I’m a student” and type the code once.</span>
      <div class="actions"><button class="btn sm" data-act="app-copy">Copy a message for ${name}</button></div></div>` : ""}
    <p class="hint">All of these open the same page. Anyone who has the link or the code can open ${name}'s side, so send them only to ${name}.</p>
    <div class="actions">${sureBtn("portal-make", "portal-make", "", "Replace the link and code", "Yes, the old link stops working")}${sureBtn("portal-off", "portal-off", "", `Turn off ${name}'s side`, "Yes, turn it off")}</div>
    <p class="hint">Replacing stops the old link and code working, on every device.</p>`}
    ${sheetMailRow(s, name)}
    <p>${sheets.length ? `${on} of ${sheets.length} ${on === 1 ? "is" : "are"} on their side.` : "No sheets yet."} ${on < sheets.length ? `<button class="btn sm" data-act="portal-share-all">Share all ${sheets.length}</button>` : ""}</p>
    <p class="hint">To share one sheet, open it and tick “On their side” at the bottom. Class plans and your notes are never shown.</p>
    <h2 style="margin-top:6px">What ${name} has done</h2>
    <ul class="mem" style="display:block">
      <li><span>${openGap < 0 ? "Hasn't opened their page yet" : "Last opened their page " + agoDays(openGap)}</span></li>
      <li><span>${last ? `Last practised ${gap === 0 ? "today" : gap === 1 ? "yesterday" : gap + " days ago"}, on ${days.length} ${days.length === 1 ? "day" : "days"} in all` : "Hasn't practised yet"}</span></li>
      ${marked.length ? `<li id="missed-how"><span>Missed in class: ${marked.length - shaky.length} of ${marked.length} now ${marked.length - shaky.length === 1 ? "holds" : "hold"}${shaky.length ? `. Still coming back: <span lang="zh">${shaky.slice(0, 10).map(x => esc(cut(x.label, 14))).join("、")}</span>${shaky.length > 10 ? "…" : ""}` : ""}</span></li>` : ""}
      ${keys.length ? `<li><span>${keys.length} ${keys.length === 1 ? "word" : "words"} practised, ${knownN} known well</span></li>` : ""}
      ${cards.length ? `<li><span>Added ${cards.length} of their own: ${cards.slice(0, 12).map(c => esc(c.h)).join("、")}${cards.length > 12 ? "…" : ""}</span></li>` : ""}
      ${dl ? `<li><span>Duolingo (${esc(String(dl.user))}): ${n0(dl.streak)}-day streak, ${dl.zh != null ? n0(dl.zh) + " XP in Chinese" : n0(dl.xp) + " XP in total"}${dlGain != null ? ", +" + n0(dlGain) + " this week" : ""}. Checked ${esc(new Date(dl.at || 0).toLocaleDateString("en", { day: "numeric", month: "short" }))}.</span></li>` : ""}
      ${duo ? `<li><span>Duolingo, logged by hand: ${esc(String(duo.streak))}-day streak${duo.xp ? ", " + esc(String(duo.xp)) + " XP" : ""} (${esc(String(duo.date))})</span></li>` : ""}
    </ul>${notes.length ? `<h2 style="margin-top:6px">Notes from ${name}</h2><ul class="mem" style="display:block">${notes.slice(0, 8).map((n, i) => `<li style="display:block"><span><b>${n.kind === "hw" ? "Answer" + (n.title ? " for " + esc(n.title) : "") : "Question"}</b>, ${esc(String(n.date))}<br><span style="white-space:pre-line">${esc(String(n.text))}</span></span>${noteReplyUi(s, n, "l")}</li>`).join("")}</ul>` : ""}${pic ? `<details><summary class="hint">Their latest Duolingo screenshot</summary><img src="${pic}" alt="Duolingo screenshot" style="max-width:100%;border-radius:8px;margin-top:8px"></details>` : ""}</div>`;
  return h;
}
// Planning a class has its own page: who and when at the top, one box for the topic, one button. Reached from "Plan it" on Today.
function viewPlanClass(){
  const s = docs[S.studentId]; if (!s) return viewStudents();
  const last = lastSheet(s.id), ideas = ((last || {}).nextIdeas || []).slice(0, 3), now = new Date();
  const forC = S.planFor ? findClass(S.planFor) : null, next = forC && forC.s.id === s.id ? forC : classes(0, 90).find(c => c.s.id === s.id && !c.off && c.end > now), busy = S.busy && S.busy.prep === s.id, first = esc(String(s.name || "").trim().split(/\s+/)[0] || "the student");
  return `<div class="page narrow planpage"><div class="toprow">${S.planFrom === "class" && forC ? `<button class="btn sm quiet" data-act="class-go" data-id="${esc(forC.key)}">${ico("back")}The class</button>` : S.planFrom === "student" ? `<button class="btn sm quiet" data-act="student" data-id="${s.id}">${ico("back")}${esc(s.name)}</button>` : `<button class="btn sm quiet" data-act="nav" data-id="${S.planFrom === "sheets" ? "sheets" : "today"}">${ico("back")}${S.planFrom === "sheets" ? "Sheets" : "Home"}</button>`}</div>
    <div class="planhead">${ini(s)}<div><h1>Plan ${first}'s class</h1><p>${next ? `${dayLabel(next.d, next.n)} at ${fmtTime(next.start)}, ${LENGTHS[next.mins] || next.mins + " min"}` : "No class booked yet"}${s.levelUnset ? "" : " · " + esc(levelName(s))}</p></div></div>
    <div class="card">${busy ? `${working("Planning the class…")}<p class="hint">This takes about half a minute. The plan opens here as soon as it's ready.</p>` : `
      <label class="f" for="pt">What do you want to cover?</label>
      <textarea id="pt" data-prep rows="3" placeholder="A topic: at the pharmacy, review of 了" aria-label="What to cover next class">${esc(S.prepTopic)}</textarea>
      ${ideas.length ? `<p class="hint planideas">Ideas from the last sheet</p><div class="chips">${ideas.map((x, i) => `<button class="pick idea" data-act="prep-idea" data-id="${i}">${esc(x)}</button>`).join("")}</div>` : ""}
      <div class="actions"><button class="btn primary" data-act="prep" data-id="${s.id}">Plan the class</button></div>
      <p class="hint">${last ? `Leave the box empty to follow on from the last class, <b>${esc(bare(last.review.title) || "Untitled")}</b>.` : "Leave the box empty for a first class at their level."} Only you see the plan: what to cover, in what order, and what to watch for.</p>${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}`}</div></div>`;
}
function viewStudent(){
  const s = docs[S.studentId]; if (!s) return viewStudents();
  if (portal() && !s.example && s.id && S.talkOpen === s.id && (!S.talk || S.talk.sid !== s.id)) setTimeout(() => talkOpen(s.id));      // opening a thread marks it read, so only once it's unfolded
  const ls = lessonsOf(s.id), bank = knownWords(s.id, null), ideas = ((lastSheet(s.id) || {}).nextIdeas || []).slice(0, 3);
  const b = f => `id="s-${f}" data-sbind="${f}" data-sid="${s.id}"`;
  return `<div class="page narrow"><div class="toprow"><button class="btn sm quiet" data-act="nav" data-id="students">${ico("back")}Students</button></div>
    ${S.justAdded === s.id ? `<div class="banner"><p>${esc(s.name)} is added. This is what was understood. Change anything that's off.</p></div>` : ""}
    ${unreadNotes(s.id).length ? `<div class="banner newnotes"><div><b>New from ${esc(s.name)}</b>${unreadNotes(s.id).map(n => `<div><p><span class="hint">${n.kind === "hw" ? "Answer" + (n.title ? " for " + esc(n.title) : "") : "Question for class"}, ${esc(fmtDate(n.date))}</span><br>${esc(String(n.text))}</p>${noteReplyUi(s, n, "b")}</div>`).join("")}</div>
      <div class="actions"><button class="btn sm" data-act="notes-topic">Add to next class</button><button class="btn sm primary" data-act="notes-read">Mark as read</button></div></div>` : ""}
    <div class="ph"><div class="who grow">${ini(s)}<div><h1>${esc(s.name)}${portal() && !s.example && s.id ? `<a class="peek" href="s?as=${encodeURIComponent(s.id)}" aria-label="See what ${esc(s.name)} sees" title="See what ${esc(s.name)} sees">${ico("eye")}</a>` : ""}</h1><p>${esc(levelName(s))}${s.example ? ", sample student" : ""}</p></div></div>
      <button class="btn" data-act="profile-toggle" aria-expanded="${!!(S.profileOpen || S.justAdded === s.id)}">${S.profileOpen || S.justAdded === s.id ? "Close profile" : "Edit profile"}</button><button class="btn" data-act="import-for" data-id="${s.id}">Import past lessons</button>${isTutor(s.name) ? "" : `<button class="btn" data-act="practice-for" data-id="${s.id}" title="No class or notes needed: written from what ${esc(s.name)} has already learned">Practice sheet</button>`}<button class="btn primary" data-act="sheet-for" data-id="${s.id}">${ico("plus")}New sheet</button></div>
    ${!(S.profileOpen || S.justAdded === s.id) ? "" : `<div class="card" id="profile"><h2>${esc(s.name)}'s profile</h2><div class="row"><label class="f">Name<input ${b("name")} value="${esc(s.name)}"></label>
        <label class="f">Level<select ${b("level")}>${s.levelUnset ? `<option value="" selected>Set it from the first class</option>` : ""}${opts(LEVELS, s.levelUnset ? "" : s.level)}</select></label>
        <label class="f">Characters<select ${b("script")}>${opts(SCRIPTS, s.script)}</select></label><label class="f">Pinyin on sheets<select ${b("pinyin")}>${opts(PINYIN, s.pinyin)}</select></label>
        <label class="f">Explain in<input ${b("lang")} value="${esc(s.lang)}" placeholder="English"></label></div>
      <label class="f">Notes about them<textarea ${b("about")} rows="2" placeholder="Why they're learning, what they like to talk about.">${esc(s.about)}</textarea></label>
      ${s.memory.length ? `<div class="f">Picked up from your class notes<ul class="mem">${s.memory.map((m, i) => `<li><span>${esc(m)}</span><button class="x" data-act="forget" data-id="${i}" aria-label="Forget this">×</button></li>`).join("")}</ul></div>` : ""}
      <div class="f">Material they've asked for${(s.likes || []).length ? `<ul class="mem">${s.likes.map((m, i) => `<li><span>${esc(m)}</span><button class="x" data-act="unlike" data-id="${i}" aria-label="Remove this">×</button></li>`).join("")}</ul>` : ""}
        ${S.likeBusy ? working("Reading the example…") : `<div class="likeadd"><input id="like-new" maxlength="300" placeholder="Such as: sentences broken into labelled parts" aria-label="A kind of material they asked for"><button class="btn primary" data-act="like-add">Add</button></div>${canPhoto ? `<label class="btn sm quiet likeph" for="lk">${ico("photo")}Or add a photo of an example</label><input id="lk" type="file" accept="image/*" hidden>` : ""}`}
        ${S.likeErr ? `<p class="err">${esc(S.likeErr)}</p>` : ""}<p class="hint">Every new sheet for ${esc(s.name)} makes room for these. Only you see this.</p></div>
      <div class="f">Sheets and plans<div class="actions" style="margin-top:4px"><button class="btn sm" data-act="no-sheets" data-id="${s.id}" aria-pressed="${noSheets(s)}">${noSheets(s) ? "Turn sheets and plans back on" : "Don't ask me for sheets or plans for " + esc(s.name)}</button></div><p class="hint">For a young child, or anyone you teach without a write-up. Their classes stay on Home and in Money.</p></div>
      <p class="hint">Changes save as you type.</p></div>`}
    ${s.example ? "" : scheduleCard(s)}
    ${noSheets(s) ? `<div class="card"><h2>Sheets and plans</h2><p class="hint">Off for ${esc(s.name)}. kewai won't ask you to write a sheet or plan a class for them; their classes still show on Home and for getting paid. You can still make a sheet any time with New sheet.</p><div class="actions"><button class="btn sm" data-act="no-sheets" data-id="${s.id}">Turn back on</button></div></div>` : `<div class="card"><h2>Next class</h2>${studentPlan(s) && !(S.busy && S.busy.prep === s.id) && S.replanFor !== s.id ? (pl => `<button class="planrow" data-act="lesson" data-id="${pl.id}"><span class="m"><b>${esc(bare(pl.review.title) || "Class plan")}</b><span>Your plan, made ${esc(fmtDate(pl.date))}${pl.plan && pl.plan.words && pl.plan.words.length ? " · " + pl.plan.words.length + (pl.plan.words.length === 1 ? " word" : " words") : ""}</span></span>${ico("chev")}</button>
      <div class="actions"><button class="btn primary" data-act="lesson" data-id="${pl.id}">Open the plan</button><button class="btn quiet" data-act="replan-new" data-id="${s.id}">Plan a different class</button></div>
      <p class="hint">After the class, open the plan and tap “Class done” to write the review sheet from it.</p>`)(studentPlan(s)) : S.busy && S.busy.prep === s.id ? working("Planning the class…") : `
      ${ideas.length ? `<div class="chips">${ideas.map((x, i) => `<button class="pick idea" data-act="prep-idea" data-id="${i}">${esc(x)}</button>`).join("")}</div>` : ""}
      <textarea id="pt" data-prep rows="2" placeholder="A topic: at the pharmacy, review of 了" aria-label="What to cover next class">${esc(S.prepTopic)}</textarea>
      <div class="actions"><button class="btn primary" data-act="prep" data-id="${s.id}">Plan the class</button>${S.replanFor === s.id && studentPlan(s) ? `<button class="btn quiet" data-act="replan-back">Keep the plan I have</button>` : ""}</div>
      <p class="hint">A plan only you see: what to cover, in what order, and what to watch for. Leave the box empty to follow on from the last class.</p>${S.err ? `<p class="err">${esc(S.err)}</p>` : ""}`}</div>`}
    ${classesCard(s)}
    ${talkCard(s)}
    ${sendCard(s, ls)}
    ${portalCard(s, ls)}
    ${s.example ? "" : billCard(s)}
    ${(() => { const f = S.fold || {}, shut = f["sh:" + s.id] === true, all = f["sa:" + s.id] === true, SHOW = 5, cut = !all && ls.length > SHOW;
      return `<div class="sec fold-sec"><div class="sh"><button class="foldh" data-act="fold-sec" data-id="sh:${s.id}" aria-expanded="${!shut}"><h2>Sheets</h2>${ls.length ? `<span class="tag">${ls.length}</span>` : ""}${ico("chev")}</button></div>
        ${shut ? "" : sheetTable(cut ? ls.slice(0, SHOW) : ls, `<p>No sheets for ${esc(s.name)} yet.</p>`) + (ls.length > SHOW ? `<div class="actions"><button class="btn sm quiet" data-act="fold-sec" data-id="sa:${s.id}">${all ? "Show the latest " + SHOW : "Show all " + ls.length + " sheets"}</button></div>` : "")}</div>`; })()}
    ${bank.length ? (() => { const open = (S.fold || {})["wd:" + s.id] === true;      // words start folded: the list only grows
      return `<div class="sec fold-sec"><div class="sh"><button class="foldh" data-act="fold-sec" data-id="wd:${s.id}" aria-expanded="${open}"><h2>Words taught</h2><span class="tag">${bank.length}</span>${ico("chev")}</button></div>${open ? `<div class="bank">${bank.map(w => `<span>${esc(w)}</span>`).join("")}</div>` : ""}</div>`; })() : ""}
    <div class="actions">${s.example ? delBtn(s.id, "del-sample", "Remove the sample student") : delBtn(s.id, "del-student", "Delete this student and their sheets")}</div></div>`;
}
function viewImport(){
  const I = S.imp, ss = students().filter(x => !x.example), R = I.result;
  return `<div class="page narrow"><div class="ph"><div><h1>Bring in what you already have</h1><p>Student lists, old review sheets, months of class notes. It gets sorted into students and dated lessons.</p></div></div>
    <div class="pad"><div class="padpaper"><textarea id="ibox" data-ibox aria-label="Material to import" placeholder="Paste it as it is.&#10;&#10;From Google Docs, Notes or WeChat, copy and paste here.&#10;Word, PDF, text files and photos go in with Add files.">${esc(I.text)}</textarea></div>
      ${I.files.length || I.err ? `<div class="padx">${I.files.length ? `<div class="actions">${I.files.map((f, i) => `<span class="filechip">${esc(f.name)}<button class="x" data-act="del-file" data-id="${i}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join("")}</div>` : ""}${I.err ? `<p class="err">${esc(I.err)}</p>` : ""}</div>` : ""}
      <div class="padbar">${I.busy ? working(I.busy.label) : `<label class="btn sm" for="iph">${ico("import")}Add files</label><input id="iph" type="file" multiple hidden accept=".docx,.pdf,.txt,.md,.csv,.tsv,image/*">
        ${ss.length ? `<span class="hint">Whose</span><button class="pick" data-act="ifor" data-id="" aria-pressed="${!I.forId}">Work it out</button>${ss.slice(0, 10).map(s => `<button class="pick" data-act="ifor" data-id="${s.id}" aria-pressed="${I.forId === s.id}">All ${esc(s.name)}'s</button>`).join("")}` : ""}
        <span class="grow"></span><button class="btn primary" data-act="run-import">Import</button>`}</div></div>
    <p class="hint">A long history takes a minute or two, because each lesson is filed one at a time. Your wording is kept as you wrote it.</p>
    ${R ? `<div class="sec"><div class="sh"><h2>Imported ${R.lessons.length} ${R.lessons.length === 1 ? "lesson" : "lessons"}${R.students.length ? " and " + R.students.length + " new " + (R.students.length === 1 ? "student" : "students") : ""}</h2></div>
      ${R.rawOnly ? `<p class="hint">${R.rawOnly} ${R.rawOnly === 1 ? "lesson was" : "lessons were"} saved as plain notes only. Open one and choose "Write the sheet again" to finish it.</p>` : ""}
      ${R.students.length ? `<div class="actions">${R.students.filter(id => docs[id]).map(id => `<button class="pick" data-act="student" data-id="${id}">${esc(docs[id].name)}, ${esc(levelName(docs[id]))}</button>`).join("")}</div><p class="hint">Levels are a best guess from the material. Open a student to correct one.</p>` : ""}
      ${R.lessons.length ? sheetTable(R.lessons.filter(id => docs[id]).map(id => docs[id]), "") : ""}</div>` : ""}</div>`;
}
// One setting inside a section of Settings: a name, a line about it if it needs one, then its control.
const setRow = (title, desc, control) => `<div class="sr"><div class="st"><b>${title}</b>${desc ? `<span>${desc}</span>` : ""}</div>${control}</div>`;
function calBody(){
  if (!students().some(s => !s.example && hasSchedule(s))) return "";
  const feed = S.calKey ? "webcal://" + location.host + "/api/calendar?k=" + S.calKey : "";
  return feed ? setRow("Calendar", "Subscribe once and your phone's calendar follows your classes on its own, moved and cancelled ones included.",
      `<div class="actions"><a class="btn" href="${esc(feed)}">Subscribe in Apple Calendar</a><button class="btn quiet" data-act="cal-copy">Copy the address</button><button class="btn quiet" data-act="cal-reset">Reset the address</button></div>
       <p class="hint">When the phone asks, switch off Remove Alerts to keep the reminder 15 minutes before. A change can take an hour or so to show. If you added classes from a file before, delete those from your calendar first or they will show twice.</p>`)
    : setRow("Calendar", "Puts every class into your calendar with an alert 15 minutes before. Do it again after you change a time.", `<div class="actions"><button class="btn" data-act="cal-export">Add my classes to Calendar</button></div>`);
}
function viewStyle(){
  const st = settings(), N = window.kewaiNative && kewaiNative.reminders ? kewaiNative : null;
  const f = (k, label, ph) => `<label class="f">${label}<input id="st-${k}" data-set="${k}" value="${esc(st[k])}" placeholder="${esc(ph)}"></label>`;
  const picks = (act, list, on) => `<div class="actions">${list.map(t => `<button class="pick" data-act="${act}" data-id="${t[0]}" aria-pressed="${on(t[0])}">${t[1]}</button>`).join("")}</div>`;
  const cal = calBody();
  // Each part of Settings is one line that opens; only one is open at a time, so the page stays a short list.
  const parts = [
    ["sheets", "Sheets and drafts", "sheets", 215,
      setRow("On every sheet", "", `<div class="row">${f("tutorName", "Your name", "Joyce")}${f("brand", "Line above the title", "Mandarin with Joyce")}${f("lang", "Usually explain in", "English")}</div>
        <label class="f">Sign-off at the bottom<textarea id="st-signoff" data-set="signoff" rows="2" placeholder="下次见！&#10;Joyce">${esc(st.signoff)}</textarea></label>
        <div class="f">Colour<div class="swatches">${Object.keys(ACCENTS).map(k => `<button class="sw" data-act="accent" data-id="${k}" aria-pressed="${st.accent === k}" aria-label="${k}" style="background:${ACCENTS[k]}"></button>`).join("")}</div></div>`)
      + setRow("How you write to students", "Paste two or three real messages you've sent. Drafts copy your sentence length, punctuation and warmth. Without it, drafts follow sheets you've already edited.",
        `<textarea id="st-voice" data-set="voice" rows="6" aria-label="How you write to students" placeholder="Hi Bill! Great work today…">${esc(st.voice)}</textarea>`)],
    ["classes", "Classes", "clock", 18,
      (N ? setRow("Remind me before a class", "", picks("remind", [[0, "Off"], [15, "15 minutes"], [30, "30 minutes"], [60, "An hour"]], v => N.prefs().lead === v))
        + (N.canNews ? setRow("Tell me when a student sends something", "Notifications are set on each device separately.", picks("remind-news", [["0", "Off"], ["1", "On"]], v => N.prefs().news === (v === "1"))) : "") : "")
      + cal + (window.kewaiMaps ? setRow("Open addresses in", "", picks("app-maps", kewaiMaps.list, v => kewaiMaps.get() === v)) : "")],
    ["pay", "Getting paid", "pay", 150,
      setRow("Invoices", "For students you invoice: the page where you write a new invoice. A button after class opens it.", `<input id="st-invUrl" data-set="invUrl" type="url" aria-label="Your invoicing page" value="${esc(st.invUrl || "")}" placeholder="https://…" maxlength="500" autocomplete="off">${st.invUrl && !invUrl() ? `<p class="err">That address needs to start with https://</p>` : ""}`)
      + setRow("Apple Pay and cards", S.card ? "On. For students set to Apple Pay or card, requests carry a link to a secure Stripe payment page. Stripe pays out to your bank, after its fee." : "Not set up for your account yet.", "")
      + setRow("PayPal", "For students who pay by PayPal: your PayPal.me name, so requests carry a ready-made link.", `<input id="st-paypal" data-set="paypal" aria-label="Your PayPal.me name" value="${esc(st.paypal || "")}" placeholder="paypal.me/yourname" maxlength="60" autocomplete="off">${st.paypal && !paypalName() ? `<p class="err">That should look like paypal.me/yourname</p>` : ""}`)
      + (S.mail ? setRow("Your email", "So a student's reply to a payment request reaches you.", `<input id="st-replyTo" data-set="replyTo" type="email" aria-label="Your email" value="${esc(st.replyTo || "")}" placeholder="you@example.com" maxlength="200" autocomplete="off">`) : "")
      + setRow("What invoices say", "Each student's rate, and how they pay, are set on Money or on that student's page.", `<div class="row"><label class="f">What the charge is for<input id="st-billWhat" data-set="billWhat" value="${esc(st.billWhat || "")}" placeholder="Mandarin class" maxlength="80"></label><label class="f">Currency symbol, if not $<input id="st-cur" data-set="cur" value="${esc(st.cur || "")}" placeholder="$" maxlength="4"></label></div>`)],
    ["page", "Finding students", "students", 95, pageBody()],
    ["look", "Appearance", "look", 285, window.kewaiAccent ?
      setRow("Colour", window.kewaiNative ? "The logo and your widgets follow it. Students pick their own." : "The logo and the home-screen icon follow it. Students pick their own.", `<div class="actions">${kewaiAccent.list.map(a => `<button class="asw" data-act="app-accent" data-id="${a[0]}" aria-pressed="${kewaiAccent.get() === a[0]}" aria-label="${a[1]}" title="${a[1]}" style="--c:${a[2]}"></button>`).join("")}</div>`)
      + setRow("Light or dark", "", picks("app-theme", [["auto", "Match my device"], ["light", "Light"], ["dark", "Dark"]], v => kewaiAccent.theme() === v)) : ""],
    ["device", portal() ? "Account and backup" : "This device and backup", "user", 40, window.kehouLocal ? window.kehouLocal.card() : ""]
  ].filter(p => p[4] && p[4].trim());
  const one = parts.find(p => p[0] === S.setOpen);
  // A part opens as its own page with a way back, the way a phone's own settings do.
  if (one) return `<div class="page narrow"><div class="toprow"><button class="btn sm quiet" data-act="set-open" data-id="">${ico("back")}Settings</button></div>
    <div class="ph"><div><h1>${one[1]}</h1></div></div>${one[0] === "device" ? one[4] : `<div class="card setp">${one[4]}</div>`}</div>`;
  const line = p => `<button class="arh" data-act="set-open" data-id="${p[0]}"><span class="ini" style="--h:${p[3]}" aria-hidden="true">${ico(p[2])}</span><span class="m"><b>${p[1]}</b></span>${ico("chev")}</button>`;
  const main = parts.filter(p => p[0] !== "device"), dev = parts.filter(p => p[0] === "device");
  return `<div class="page narrow"><div class="ph"><div><h1>Settings</h1></div></div>
    <div class="card set">${main.map(line).join("")}</div>${dev.length ? `<div class="card set">${dev.map(line).join("")}</div>` : ""}</div>`;
}
const VIEWS = { planpick: viewPlanPick, practicepick: viewPracticePick, practice: viewPractice, class: viewClass, today: viewToday, messages: viewMessages, new: viewNew, sheets: viewSheets, students: viewStudents, student: viewStudent, plan: viewPlanClass, money: viewMoney, invoice: viewInvoice, lesson: viewLesson, import: viewImport, style: viewStyle };
// Drawing is guarded: if one view ever fails, the tutor is taken back to Today, never left on a blank page.
// On the phone app, a reminder before each class in the next two weeks. Follows the class times as they change.
function syncReminders(){
  if (!window.kewaiNative || !kewaiNative.reminders) return;
  if (kewaiNative.news) kewaiNative.news("tutor");
  kewaiNative.sync(classes(0, 14).filter(c => !c.off).sort((a, b) => a.start - b.start).map(c => ({ at: c.start, title: c.s.name + " at " + fmtTime(c.start), body: c.where === "person" ? "In person" + (c.place ? " at " + c.place : "") : "Online" })));
}
// The home-screen widget on the phone app: who is next, when and where, and how many classes still need a sheet.
function syncWidget(){
  if (!window.kewaiNative || !kewaiNative.widget) return;
  const now = Date.now();
  kewaiNative.widget({ side: "tutor", write: S.ready ? toWrite().length : 0, classes: classes(0, 14).filter(c => !c.off && +c.end > now).sort((a, b) => a.start - b.start).slice(0, 12)
    .map(c => ({ at: +c.start, end: +c.end, title: c.s.name, sub: c.where === "person" ? (c.place || "In person") : "Online" })) });
}
// Half-typed text in the boxes that aren't saved as you type (a note to send, a reply) survives a redraw of the same page.
// An action that sends the text empties its box first, so nothing sent comes back.
// The browser's Back goes to the screen before, not out of the app: each screen is a step in its history.
// A sheet, a student or a plan keeps its own mark in the address, one the tab links below don't react to.
let navKey = null;
const navNow = () => S.view + ":" + (S.view === "lesson" ? S.lessonId || "" : S.view === "student" || S.view === "plan" || S.view === "practice" ? S.studentId || "" : S.view === "messages" ? S.msgSid || "" : S.view === "class" ? S.classKey || "" : "");
function navMark(){ const k = navNow(); if (k === navKey) return;
  const hash = "#" + ({ lesson: "sheet", student: "student", plan: "plan" }[S.view] || S.view);
  try { if (navKey === null || S.navReplace) history.replaceState({ k }, "", hash); else history.pushState({ k }, "", hash); } catch (e) {}
  S.navReplace = false;
  navKey = k; }
window.addEventListener("popstate", ev => { const k = ev.state && ev.state.k; if (!k || !S.ready) return;
  const i = k.indexOf(":"), v = k.slice(0, i), id = k.slice(i + 1); if (!VIEWS[v]) return;
  if (v === "lesson") { if (!docs[id]) return; S.lessonId = id; }
  if (v === "student" || v === "plan" || v === "practice") { if (!docs[id]) return; S.studentId = id; }
  if (v === "messages") { S.msgSid = docs[id] ? id : ""; if (S.msgSid) talkOpen(S.msgSid); }
  if (v === "class") { if (!findClass(id)) return; S.classKey = id; S.move = ""; S.placeFor = ""; }
  if (v !== "plan") S.planFor = "";
  S.view = v; S.confirm = null; S.undo = null; navKey = k; render(); window.scrollTo(0, 0); });
const HELD = '#sx-title,#sx-text,#like-new,#tk-text,input[id^="rp-"]'; let heldAt = "";
function render(){
  clsMemo = {};
  try { syncReminders(); } catch (e) {}
  try { syncWidget(); } catch (e) {}
  const held = {}, at = S.view + "|" + (S.studentId || ""), rps = document.querySelectorAll('input[id^="rp-"]').length;
  if (heldAt === at) [].forEach.call(document.querySelectorAll(HELD), el => { if (el.value) held[el.id] = el.value; });
  heldAt = at;
  try { draw(); const same = document.querySelectorAll('input[id^="rp-"]').length === rps;
    Object.keys(held).forEach(id => { const el = document.getElementById(id); if (el && !el.value && (same || !/^rp-/.test(id))) el.value = held[id]; });
    if (S.ready) navMark(); }
  catch (e) { try { console.error(e); } catch (x) {}
    const was = S.view; S.view = "today"; S.confirm = null; S.move = ""; S.addClass = false; S.sendPick = false;
    try { if (was === "today") throw e; draw(); toast("That page had a problem, so you're back on Home. Nothing was lost."); }
    catch (e2) { $("#app").innerHTML = `<div style="max-width:520px;margin:12vh auto;padding:24px;font:16px/1.5 system-ui,sans-serif"><h1 style="font-size:24px;margin:0 0 8px">Something went wrong</h1><p>Your students and sheets are saved. Reload the page to carry on.</p><p><a href="./" style="display:inline-block;font:inherit;padding:10px 16px;border-radius:8px;border:1px solid #999;background:#fff;color:#111;text-decoration:none">Reload</a></p></div>`; } }
}
// Which page is showing. Motion plays only when this changes, never when the same page is redrawn (typing, a toggle).
let drawnKey = "";
function draw(){
  const app = $("#app"), km = window.kewaiMotion;
  const key = S.view + "|" + (S.view === "lesson" ? S.lessonId : S.view === "student" ? S.studentId : "") + "|" + S.ready;
  const moved = key !== drawnKey, navAt = km ? km.navTop() : null, segs = km ? km.segSnap() : null, menuWas = !!document.querySelector(".newmenu");
  drawnKey = key;
  try { paint(app); } finally {
    if (km) { try { km.navPill(moved ? navAt : "same");
      if (moved && S.ready) km.enterView(app.querySelector(".editor") || app.querySelector(".main > .page:last-child") || app.querySelector(".page")); else km.segThumb(segs);
      if (!menuWas) km.pop(app.querySelector(".newmenu")); } catch (e) {} } }
}
function paint(app){
  if (S.view !== "new" && !S.busy && !String(S.box || "").trim()) S.forDate = "";
  if (!S.ready) { app.innerHTML = shell(`<div class="page narrow"><div class="skel" style="width:45%;height:28px"></div><div class="skel" style="height:220px"></div><div class="skel" style="width:70%"></div></div>`); return; }
  app.innerHTML = shell((S.loadErr ? `<div class="page narrow" style="padding-bottom:0"><div class="banner"><p>Your saved sheets can't be reached right now, so lists may be incomplete.</p><button class="btn" data-act="retry">Try again</button></div></div>` : "") + (VIEWS[S.view] || viewNew)());
  paintInstall();
  if (S.view === "lesson" && $("#pv")) mountSheet();
  if (S.focusBox) { S.focusBox = false; const b = $("#box"); if (b) b.focus(); }
  if (S.textOut) { const t = $("#tout"); if (t) { t.focus(); t.select(); } }
}
function mountSheet(){
  const host = $("#pv"), l = docs[S.lessonId]; if (!host || !l) return;
  const root = host.shadowRoot || host.attachShadow({ mode: "open" }), edit = !S.tryIt;
  root.innerHTML = "<style>" + SHEET_CSS + (edit ? EDIT_CSS : "") + "</style>" + handout(l, studentOf(l), edit).body;
  if (!edit) { try { handoutRuntime(root); } catch (e) {} }
  if (S.focusPath) { const el = root.querySelector('[data-e="' + S.focusPath + '"]'); S.focusPath = ""; if (el) el.focus(); }
}

/* ---------- running as an installed desktop app ---------- */
const APP_STORE = "https://apps.apple.com/app/id6842789892";
let desktop = null, canInstall = false, inApp = false;
function drawIcon(){
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  x.fillStyle = "#143A31"; x.beginPath(); x.roundRect(8, 8, 240, 240, 54); x.fill();
  x.fillStyle = "#FBFCFA"; x.fillRect(58, 58, 140, 140); x.strokeStyle = "#BF3A2C"; x.lineWidth = 5; x.strokeRect(58, 58, 140, 140);
  x.setLineDash([7, 7]); x.lineWidth = 2; x.globalAlpha = .5; x.beginPath(); x.moveTo(58, 128); x.lineTo(198, 128); x.moveTo(128, 58); x.lineTo(128, 198); x.stroke(); x.globalAlpha = 1;
  x.fillStyle = "#14201B"; x.font = '600 104px "Noto Serif SC","Songti SC",serif'; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("课", 128, 134);
  return c.toDataURL("image/png");
}
use("desktop").then(async d => {
  desktop = d; if (!d) return;
  try {
    inApp = !!d.window;
    if (inApp && d.app && d.app.dock) { try { await document.fonts.load('600 104px "Noto Serif SC"', "课"); } catch (e) {} d.app.dock.setIcon(drawIcon()).catch(() => {}); }
    canInstall = (await d.install.state()) === "available"; paintInstall();
    if (inApp && S.view === "lesson" && S.ready) render();
  } catch (e) {}
});

/* ---------- actions ---------- */
const ACT = {
  undo(){ const f = undoFn; undoFn = null; $("#toast").hidden = true; if (f) f(); },
  nav(id){ S.planFor = ""; S.bill = ""; S.newMenu = false; S.fileReady = null; S.undo = null; S.setOpen = ""; S.view = VIEWS[id] ? id : "new"; if (id === "students" && S.ready) loadInbox(); if (!String(S.box || "").trim()) S.forDate = ""; S.err = ""; S.textOut = ""; S.justAdded = null;
    // back from a sheet to the list: to the place it was left, not the top
    if (S.view === "sheets") showWho();
    if (S.view === "sheets" && S.sheetBack) { const y = S.sheetY || 0; S.sheetBack = false; window.scrollTo(0, 0); requestAnimationFrame(() => window.scrollTo(0, y)); } else { S.sheetBack = false; window.scrollTo(0, 0); } },
  install(){ if (desktop) desktop.install.request().then(r => { if (r === "installed") { canInstall = false; paintInstall(); } }, () => {}); return "norender"; },
  print(){ S.tryIt = true; render(); desktop.window.print().catch(() => toast("Couldn't open the print dialog. Click the window and try again.")); return "norender"; },
  "run-import"(){ runImport(); return "norender"; },
  pdf(){ exportAs("pdf"); return "norender"; },
  word(){ exportAs("docx"); return "norender"; },
  excel(){ exportAs("xlsx"); return "norender"; },
  "del-file"(i){ S.imp.files.splice(+i, 1); },
  ifor(id){ S.imp.forId = id || null; },
  "quick-add"(){ addStudent(); return "norender"; },
  "lead-go"(){ ACT.nav("students"); window.scrollTo(0, 0); },
  "page-go"(){ ACT.nav("style"); S.setOpen = "page"; window.scrollTo(0, 0); },
  // The person who asked becomes a student: their answers start the notes about them, and their email is the one kewai
  // holds for them (under Getting paid), so it is in plain sight on their page before anything is sent to it.
  "lead-add"(id){ const d = docs[id]; if (!d || d.kind !== "lead") return;
    const asker = String(d.name || "").trim(), other = own(LEAD_WHO, d.who), name = ((other && String(d.learner || "").trim()) || asker || "New student").slice(0, 60);
    const about = ["Asked for a trial class" + (other && asker && asker !== name ? " (" + asker + " asked for them)" : "") + ".", own(LEAD_LEVEL, d.level) ? LEAD_LEVEL[d.level] + "." : "", own(LEAD_HOW, d.how) ? "Wants classes " + LEAD_HOW[d.how].toLowerCase() + "." : "", d.note ? "They wrote: “" + scrub(d.note) + "”" : ""].filter(Boolean).join(" ");
    const st = makeStudent(name, d.level === "new" ? "hsk1" : "", "simplified", about, { unsetOk: true });
    if (d.email) { st.bill = Object.assign({}, billOf(st), { email: String(d.email) }); save(st.id); }
    remove(id); dropExample(); S.studentId = st.id; S.justAdded = st.id; S.view = "student"; window.scrollTo(0, 0);
    toast(name + " is now a student. Give them a class time next."); },
  "lead-drop"(id){ const d = docs[id]; if (!d || d.kind !== "lead") return; remove(id); render();
    toastUndo("Removed " + String(d.name || "the request") + ".", () => { docs[id] = d; save(id); render(); }); return "norender"; },
  "page-on"(){ if (S.pageBusy) return "norender"; S.pageBusy = true;
    const done = t => { S.pageBusy = false; if (t) toast(t); render(); };
    net("api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(r => r.json().catch(() => ({})).then(j => {
      if (!r.ok || !j.slug) return done(j.error === "unverified" ? "Confirm your own email first: use the link kewai emailed you." : "Couldn't open your page. Try again in a minute.");
      S.page = Object.assign({}, S.page, { slug: String(j.slug) }); settings().pageOn = true; save("settings"); done("Your page is open."); }), () => done("Couldn't open your page. Check your connection.")); },
  "page-off"(){ settings().pageOn = false; save("settings"); toast("Your page is closed. The link shows nothing until you open it again."); },
  "page-copy"(){ const t = pageUrl();
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Link copied."), () => { const el = $("#page-url"); if (el) { el.focus(); el.select(); } toast("Select the link and copy it."); }); return "norender"; },
  "page-slug"(){ const el = $("#page-slug"), want = String((el && el.value) || "").trim().toLowerCase();
    if (!S.page || want === S.page.slug) return "norender";
    if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(want)) { toast("Use 2 to 30 small letters, numbers or dashes, starting with a letter or number."); return "norender"; }
    net("api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: want }) }).then(r => r.json().catch(() => ({})).then(j => {
      if (r.ok && j.slug) { S.page = Object.assign({}, S.page, { slug: String(j.slug) }); toast("Your page is now at " + location.host + "/t/" + j.slug + ". The old link has stopped working."); return render(); }
      toast(r.status === 409 ? "Someone else has that address. Try another." : r.status === 400 ? "That address can't be used. Try another." : "Couldn't change it. Try again in a minute."); }), () => toast("Couldn't change it. Check your connection.")); return "norender"; },
  prep(id){ prep(id); return "norender"; },
  practice(id){ practice(id); return "norender"; },
  "practice-for"(id){ const s = docs[id]; if (!s || s.kind !== "student") return; S.practiceFrom = S.view === "student" ? "student" : S.view === "new" ? "new" : S.view === "today" ? "today" : "pick";
    if (S.studentId !== id || S.view !== "practice") S.practiceAsk = ""; S.justAdded = null; S.newMenu = false; S.studentId = id; S.view = "practice"; S.err = ""; window.scrollTo(0, 0); },
  "practice-go"(){ const s = S.forId && docs[S.forId]; if (s && !s.example) return ACT["practice-for"](s.id); return ACT.nav("practicepick"); },
  "practice-idea"(i){ const x = PRACTICE_IDEAS[+i]; if (x) S.practiceAsk = x; },
  "quiet-skip"(id){ const s = docs[id]; if (!s || s.kind !== "student") return; const was = s.quietSkip; s.quietSkip = lastClassOf(s); save(id);
    toastUndo(`Won't ask again until ${s.name || "they"} ${s.name ? "has" : "have"} had another class.`, () => { if (docs[id] !== s) return; if (was) s.quietSkip = was; else delete s.quietSkip; save(id); render(); }); },
  "replan-new"(id){ S.replanFor = id; S.prepTopic = ""; },
  "replan-back"(){ S.replanFor = null; S.prepTopic = ""; },
  replan(){ const ask = S.revise.trim(); if (!ask) { S.err = "Say what should change first."; return; } replan(docs[S.lessonId], ask); return "norender"; },
  "replan-all"(){ S.confirm = null; replan(docs[S.lessonId], ""); return "norender"; },
  "plan-copy"(){ const text = planText(docs[S.lessonId]);
    try { navigator.clipboard.writeText(text).then(() => toast("Copied."), () => { S.textOut = text; render(); }); } catch (e) { S.textOut = text; return; }
    return "norender"; },
  "plan-done"(){ const l = docs[S.lessonId], s = studentOf(l);
    openNotes(s.id && !s.example ? s.id : null, "", [s.name ? s.name + " today" : "", l.review.title].concat(l.plan.words.map(w => w.hanzi)).filter(Boolean).join("\n") + "\n"); },
  "prep-idea"(i){ const s = docs[S.studentId], l = s && lastSheet(s.id), x = l && (l.nextIdeas || [])[+i]; if (x) S.prepTopic = x; },
  "sheet-for"(id){ S.justAdded = null; if (String(S.box || "").trim() && !S.forId) { ACT.for(id); S.view = "new"; S.focusBox = true; return; } openNotes(id, "", ""); },
  "import-for"(id){ S.imp.forId = docs[id] && docs[id].example ? null : id; S.view = "import"; S.justAdded = null; },
  student(id){ S.replanFor = null; S.planFor = ""; S.bill = ""; S.studentId = id; S.view = "student"; S.profileOpen = false; S.billEdit = ""; S.waysOpen = ""; window.scrollTo(0, 0); },
  "bill-edit"(id){ S.billEdit = S.billEdit === id ? "" : id; if (!S.billEdit && !rateOf(docs[id] || {})) S.billEdit = ""; },
  "ways-toggle"(id){ S.waysOpen = S.waysOpen === id ? "" : id; },
  "profile-toggle"(){ if (S.justAdded === S.studentId) { S.justAdded = null; S.profileOpen = false; } else S.profileOpen = !S.profileOpen; },
  for(id){ const was = String(S.box || ""); S.forId = id || null; const there = draftItems()[draftKey()];
    if (there && there.text && there.text.trim() && draftKey() !== S.draftFrom) S.box = there.text.trim() === was.trim() || !was.trim() ? there.text : there.text.replace(/\s+$/, "") + "\n\n" + was;
    if (String(S.box || "").trim()) keepDraft(); else S.draftFrom = draftKey(); },
  "draft-open"(k){ const x = draftItems()[k]; if (!x) return; S.forId = x.forId && docs[x.forId] ? x.forId : null; S.forDate = x.forDate || ""; S.box = x.text; S.draftFrom = draftKey(); S.view = "new"; S.focusBox = true; window.scrollTo(0, 0); },
  "draft-del"(k){ const x = draftItems()[k]; if (!x) return; dropDraft(k); if (S.draftFrom === k) { S.box = ""; S.draftFrom = ""; }
    toastUndo("Notes discarded.", () => { draftsDoc().items[k] = x; draftMirror(); save("drafts"); toast("Notes are back."); render(); }); },
  make(){ make(); return "norender"; },
  "del-photo"(i){ const p = S.photos.splice(+i, 1)[0]; if (p) URL.revokeObjectURL(p.url); },
  ask(id){ S.confirm = id; S.confirmAt = Date.now(); return "keep"; },
  "del-student"(id){ lessonsOf(id).forEach(l => remove(l.id)); remove(id); S.view = "students"; },
  "portal-load"(){ portalLoad(S.studentId); },
  "portal-make"(){ const sid = S.studentId, P = portal(); if (!P) return;
    P.make(sid).then(r => { S.portal[sid] = Object.assign(S.portal[sid] || {}, { token: r.token, code: r.code, slug: r.slug, err: "" }); toast("Link ready. Copy it and send it to them."); }, () => toast("Couldn't make the link. Check your connection.")).then(render); return "norender"; },
  "portal-off"(){ const sid = S.studentId, P = portal(); if (!P) return;
    P.off(sid).then(() => { S.portal[sid] = Object.assign(S.portal[sid] || {}, { token: null }); toast("Their side is off. The link no longer works."); }, () => toast("Couldn't turn it off. Check your connection.")).then(render); return "norender"; },
  "portal-copy"(){ const el = $("#plink"); if (!el) return "norender";
    (navigator.clipboard ? navigator.clipboard.writeText(el.value) : Promise.reject()).then(() => toast("Link copied."), () => { el.focus(); el.select(); toast("Select the link and copy it."); }); return "norender"; },
  "portal-share-all"(){ lessonsOf(S.studentId).forEach(l => { if (!l.prep && !l.shared && !l.example) { l.shared = true; save(l.id); } }); toast("All of their sheets are on their side."); },
  "del-lesson"(id){ const sid = docs[id] && docs[id].studentId; remove(id); if (S.view === "lesson" && S.lessonId === id) { if (sid && docs[sid]) { S.studentId = sid; S.view = "student"; } else S.view = "students"; } },
  "sheet-kind"(id){ S.fKind = S.fKind === id ? "" : id; },
  "sheet-who"(id){ S.fStudent = docs[id] ? id : ""; keepSheetPrefs({ who: S.fStudent }); window.scrollTo(0, 0); showWho(); },
  grp(id){ S.open[id] = !S.open[id]; },
  "student-times"(id){ S.studentId = id; S.view = "student"; const s = docs[id]; if (s && !(s.slots || []).length) { S.addClass = true; S.ac = null; } setTimeout(() => { const el = $("#times"); if (el) el.scrollIntoView({ block: "start" }); }, 0); },
  "slot-open"(id){ S.slotOpen = id || ""; },
  "slot-add"(list){ const s = docs[S.studentId]; if (!s || s.example) return; const n = new Date(), last = (s[list] || []).slice(-1)[0] || (s.slots || []).slice(-1)[0] || {};
    (s[list] = s[list] || []).push(list === "slots" ? { id: newId("k"), day: n.getDay(), time: last.time || "16:00", mins: +last.mins || 50, since: today() } : { id: newId("k"), date: today(), time: last.time || "16:00", mins: +last.mins || 50 }); save(s.id); },
  "slot-del"(id){ const s = docs[S.studentId], [list, i] = id.split("."); if (!s || !s[list]) return; s[list].splice(+i, 1); S.slotOpen = ""; save(s.id); },
  "need-all"(){ S.needAll = !S.needAll; },
  "set-open"(id){ S.setOpen = id || ""; window.scrollTo(0, 0); },
  "need-more"(key){ S.needMore = S.needMore === key ? "" : key; },
  "class-place"(key, at){ if (!key || (S.placeFor === key && (S.placeAt || "") === (at || ""))) { S.placeFor = ""; S.placeAt = ""; return; }
    const c = classes(0, 90).find(x => x.key === key), usual = c ? String(c.s.usual || "").replace(/\s+/g, " ").trim() : "";
    S.placeFor = key; S.placeAt = at || ""; S.placeVal = c && c.place !== usual ? c.place : ""; S.move = ""; S.moveAt = ""; S.addClass = false; },
  "class-place-hero"(key){ ACT["class-place"](key, "hero"); },
  "pl-pick"(i){ const s = docs[String(S.placeFor).split("|")[0]]; if (s) S.placeVal = knownPlaces(s)[+i] || ""; },
  "class-place-save"(key){
    const [sid, date, x3] = key.split("|"), xid = x3 && x3[0] !== "@" ? x3 : "", s = docs[sid]; if (!s) return;
    const v = String(($("#pl-in") || {}).value || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (xid) { const one = (s.extras || []).find(x => x.id === xid); if (one) one.place = v; }
    else { const sp = s.spots = s.spots || {}; if (v) sp[date] = v; else delete sp[date];
      const old = isoDay(new Date(Date.now() - 14 * 864e5)); Object.keys(sp).forEach(k => { if (k < old) delete sp[k]; }); }
    save(sid); noteZone(); S.placeFor = ""; S.placeAt = ""; toast(v ? "Saved for this class." : "Back to the usual.");
  },
  "ac-place"(i){ const a = S.ac, s = a && docs[a.who]; if (s) a.place = knownPlaces(s)[+i] || ""; },
  "class-open"(key){ S.placeFor = ""; S.placeAt = ""; S.openRow = S.openRow === key ? "" : key; if (S.move !== key || S.moveAt === "hero") S.move = ""; S.moveAt = ""; },
  "class-move"(key){ S.placeFor = ""; S.move = S.move === key && S.moveAt !== "hero" ? "" : key; S.moveAt = ""; S.addClass = false; },
  "class-move-hero"(key){ S.placeFor = ""; const on = S.move === key && S.moveAt === "hero"; S.move = on ? "" : key; S.moveAt = on ? "" : "hero"; S.addClass = false; },
  "class-move-save"(key, row){
    const [sid, date, x3] = key.split("|"), xid = x3 && x3[0] !== "@" ? x3 : "", s = docs[sid], nd = ($(row ? "#mvi-date" : "#mv-date") || {}).value, nt = ($(row ? "#mvi-time" : "#mv-time") || {}).value;
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(nd || "") || !validTime(nt)) { toast("Pick the new day and time."); return "norender"; }
    if (nd < today()) { toast("That day has already passed."); return "norender"; }
    const one = xid ? (s.extras || []).find(x => x.id === xid) : null;
    let movedTo = "";
    if (one) { one.date = nd; one.time = nt; movedTo = sid + "|" + nd + "|" + one.id; }
    else {
      const [y, m, d] = date.split("-").map(Number), slot = (s.slots || []).find(x => +x.day === new Date(y, m - 1, d).getDay() && validTime(x.time)) || {};
      if (!(s.skips = s.skips || []).includes(date)) s.skips.push(date);
      const nid = newId("k"); movedTo = sid + "|" + nd + "|" + nid;
      (s.extras = s.extras || []).push({ id: nid, date: nd, time: nt, mins: +slot.mins || 50, from: date, where: slot.where === "person" ? "person" : "online", place: (s.spots && s.spots[date]) || slot.place || "" });
    }
    save(sid); S.move = ""; S.moveAt = ""; S.openRow = ""; if (S.view === "class" && S.classKey === key) { S.classKey = movedTo; S.navReplace = true;
      // the plan made for this class goes with it
      lessonsOf(sid).filter(l => l.prep && l.forClass === key).forEach(l => { l.forClass = movedTo; save(l.id); }); }
    const [y2, m2, d2] = nd.split("-").map(Number);
    toast(`Moved to ${DAYS[new Date(y2, m2 - 1, d2).getDay()].slice(0, 3)} ${d2} ${MONTHS[m2 - 1]}, ${fmtTime(new Date(y2, m2 - 1, d2, +nt.slice(0, 2), +nt.slice(3, 5)))}. Other weeks are unchanged.`);
  },
  "class-add-for"(sid){ S.addClass = true; S.ac = null; S.move = ""; S.placeFor = ""; },
  "class-add"(){ S.addClass = !S.addClass; S.move = ""; S.placeFor = ""; S.ac = null; },
  "class-add-save"(){
    const s = docs[($("#ac-who") || {}).value], nd = ($("#ac-date") || {}).value, nt = ($("#ac-time") || {}).value, mins = +($("#ac-mins") || {}).value || 50;
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(nd || "") || !validTime(nt) || nd < today()) { toast("Pick the student, day and time."); return "norender"; }
    const wh = ($("#ac-where") || {}).value === "person" ? "person" : "online", place = String(($("#ac-place") || {}).value || "").replace(/\s+/g, " ").trim().slice(0, 300);
    const every = +(($("#ac-rep") || {}).value || 0), until = ($("#ac-until") || {}).value || "";
    if (every && okDay(until) && until < nd) { toast("The end date is before the first class."); return "norender"; }
    if (every) { const [y, mo, da] = nd.split("-").map(Number); (s.slots = s.slots || []).push({ id: newId("k"), day: new Date(y, mo - 1, da).getDay(), time: nt, mins, where: wh, place, since: nd, every: every === 2 || every === 4 ? every : 1, until: okDay(until) ? until : "" }); }
    else (s.extras = s.extras || []).push({ id: newId("k"), date: nd, time: nt, mins, where: wh, place });
    if (wh === "person" && place && ($("#ac-usual") || {}).checked) s.usual = place;
    save(s.id); noteZone(); S.addClass = false; S.ac = null; toast(wh === "person" && !place && !s.usual ? "Class added, with no place yet. Open it below to add one." : "Class added.");
  },
  "cal-reset"(){ net("api/calendar", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { S.calKey = j.k; toast("New address made. The old one has stopped working, so subscribe again on your phone."); render(); }, () => toast("Couldn't reset it. Check your connection.")); return "norender"; },
  "cal-copy"(){ const t = "webcal://" + location.host + "/api/calendar?k=" + S.calKey;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Address copied."), () => toast("Couldn't copy. Use the Subscribe button instead.")); return "norender"; },
  // ---- Paid ahead
  "topup-open"(sid){ const on = S.topFor !== sid; S.topFor = on ? sid : ""; S.top = {}; },
  "topup-go"(sid){ S.view = "money"; S.topFor = sid; S.top = {}; window.scrollTo(0, 0); },
  "topup-save"(sid){ const s = docs[sid], f = S.top || {}; if (!s) return "norender"; const amt = Math.round(amountOf(f.amt) * 100) / 100, on = f.on || today(), via = own(VIAS, f.via) ? f.via : howOf(s) === "cash" ? "cash" : "paypal";
    const bad = !(amt > 0) ? "Put in the amount." : amt > 20000 ? "That looks too big. Check the amount." : !okDay(on) || on > today() ? "Pick a date, today or earlier." : ""; if (bad) { toast(bad); return "norender"; }
    s.topups = (Array.isArray(s.topups) ? s.topups : []).concat([{ id: newId("t"), on, amt, via }]); aheadFromBy(s, on); save(sid); S.topFor = ""; S.top = {}; toast(money(amt) + " added. " + s.name + " " + (balanceOf(s) < 0 ? "" : "has ") + balanceWord(s) + "."); },
  "topup-pp"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], t = (S.recv || []).find(x => x.id === id.slice(i + 1)); if (!s || !t) return; const added = recvTake(s, t, true); S.topFor = ""; toast((added ? money(+t.amt) + " added. " + s.name + " " + (balanceOf(s) < 0 ? "" : "has ") + balanceWord(s) + "." : "That's the " + money(+t.amt) + " you already put in, so nothing was added twice.") + " " + s.name + "'s next PayPal payments go on by themselves."); },
  "topup-del"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], t = s && (s.topups || []).find(x => x && x.id === id.slice(i + 1)); if (!t) return; const off = (s.topupsOff || []).slice();
    s.topups = s.topups.filter(x => x !== t); if (t.pp) s.topupsOff = off.filter(x => x !== t.pp).concat([t.pp]).slice(-60); save(s.id);
    toastUndo(money(+t.amt) + " taken off " + s.name + "'s balance.", () => { s.topups = (s.topups || []).concat([t]); s.topupsOff = off; save(s.id); toast("Put back."); }); },
  "topup-ask"(sid){ const s = docs[sid]; if (!s) return "norender"; const text = topNote(s), done = msg => { s.topAsk = { on: today(), n: topupsOf(s).length }; save(sid); if (msg) toast(msg); render(); };
    if (navigator.share) { navigator.share({ text }).then(() => done(""), e => { if (!e || e.name !== "AbortError") toast("Couldn't open sharing. Try again."); }); return "norender"; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => done("Message copied. Paste it wherever you text " + s.name + "."), () => toast("Couldn't copy the message.")); return "norender"; },
  "balance-open"(sid){ S.balFor = S.balFor === sid ? "" : sid; S.balAll = ""; },
  "balance-all"(sid){ S.balAll = S.balAll === sid ? "" : sid; },
  "ahead-on"(key){ const c = billable().find(c => c.key === key); if (!c) return; const s = c.s, b = billOf(s); s.bill = Object.assign({}, b, { ahead: true, aheadFrom: okDay(b.aheadFrom) && b.aheadFrom < c.date ? b.aheadFrom : c.date }); save(s.id); S.bill = ""; S.view = "money"; S.topFor = s.id; S.top = {}; window.scrollTo(0, 0); recvLoad(); toast("Put in what " + s.name + " has paid, and classes come off it."); },
  // ---- Money
  "money-ask"(key){ const c = toBill().find(c => c.key === key); if (!c) return; const s = c.s, how = howOf(s);
    if (how === "cash") return ACT["bill-done"](key);
    if (canMailFor(s)) return ACT["bill-mail"](key);
    if (how === "card" && S.card && cardUsd()) return ACT["card-send"](key);
    if (how === "paypal") return ACT["bill-send"](key);
    if (how === "other") return ACT["bill-done"](key);
    if (how === "invoice" && invUrl()) { try { window.open(invUrl(), "_blank", "noopener"); } catch (e) {} }      // their invoicing page opens; the details to paste are shown here
    S.bill = key; },
  "money-paid"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], k = id.slice(i + 1), r = s && billedOf(s)[k]; if (!isObj(r) || r.skip) return; const m = Object.assign({}, s.billed); m[k] = Object.assign({}, r, { paid: today() }); s.billed = m; save(s.id); toast("Paid. It's under History."); },
  "money-unpaid"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], k = id.slice(i + 1), r = s && billedOf(s)[k]; if (!isObj(r)) return; const m = Object.assign({}, s.billed);
    if (r.paid) { const o = Object.assign({}, r); delete o.paid; m[k] = o; toast("Back under Waiting."); } else { delete m[k]; toast("Taken off. If the class was in the last six weeks it's back under To request."); } s.billed = m; save(s.id); },
  "money-undo"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], k = id.slice(i + 1); if (!s || !own(billedOf(s), k)) return;
    if (isObj(billedOf(s)[k]) && ((billedOf(s)[k].pp && S.pp) || (billedOf(s)[k].bank && S.merc))) return takeBack(s, k);
    const m = Object.assign({}, s.billed); const r = billedOf(s)[k]; delete m[k]; s.billed = m; save(s.id);
    toast(isObj(r) && r.bank ? "Taken off the list. The Mercury invoice is still open: cancel it in Mercury too, or they can still pay it." : isObj(r) && r.mail ? "Taken off the list. The email already sent can't be taken back." : "Taken off the waiting list."); },
  "money-allpaid"(){ S.confirm = null; let n = 0; ledger().filter(x => !x.paid).forEach(x => { const m = Object.assign({}, x.s.billed); m[x.k] = Object.assign({}, x.r, { paid: today() }); x.s.billed = m; n++; }); students().forEach(s => { if (!s.example && isObj(s.billed)) save(s.id); }); toast(n + " marked paid."); },
  // a one-off invoice: checked, kept on the student, then sent through Mercury or marked as sent by hand
  "inv-send"(){ return invGo(true); },
  "inv-mark"(){ return invGo(false); },
  "fold-sec"(id){ S.fold = Object.assign({}, S.fold); S.fold[id] = !S.fold[id]; },
  "money-who"(id){ S.mWho = id || ""; },
  "money-all"(){ S.mAll = true; },
  "money-setup"(was){ S.mSetup = was !== "1"; },
  "money-words"(was){ S.mWords = was !== "1"; },
  "money-words-for"(id){ S.mWordsFor = id; },
  "money-words-reset"(){ const st = settings(); delete st.askMsg; delete st.remindMsg; delete st.askSubj; save("settings"); toast("Back to the usual wording."); },
  // A reminder goes by email from kewai when it can; otherwise the message is handed over ready to send.
  "money-remind"(id){ const i = id.indexOf(" "), s = docs[id.slice(0, i)], k = id.slice(i + 1), r = s && billedOf(s)[k]; if (!isObj(r) || S.reminding) return "norender";
    const c = billable(s.id).find(c => bkey(c) === k), amt = +r.amt || 0, first = String(s.name || "").trim().split(/\s+/)[0], pp = r.how === "paypal" ? paypalName() : "";
    const keep = () => { const m = Object.assign({}, s.billed); m[k] = Object.assign({}, m[k], { reminded: today() }); s.billed = m; save(s.id); };
    const byHand = () => { const text = "Hi" + (first ? " " + first : "") + ", a quick reminder about our class on " + shortDay(k.slice(0, 10)) + ": " + money(amt) + "." + (pp ? " You can pay here: https://paypal.me/" + pp + "/" + amt : "") + " Thank you!", email = String(billOf(s).email || "").trim();
      if (navigator.share) { navigator.share({ text }).then(() => { keep(); render(); }, () => {}); return; }
      if (/^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/.test(email)) { location.href = "mailto:" + email + "?subject=" + encodeURIComponent("Reminder: " + (String(settings().billWhat || "").trim() || "Mandarin class") + ", " + money(amt)) + "&body=" + encodeURIComponent(text); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Reminder copied. Paste it wherever you text them."), () => toast("Couldn't copy the reminder.")); };
    const viaPP = !!(r.pp && S.pp);
    if (!c || (!viaPP && (!S.mail || howOf(s) === "cash" || !String(billOf(s).email || "").trim() || !String(settings().replyTo || "").trim()))) { byHand(); return "norender"; }
    S.reminding = id; render();
    const fin = msg => { S.reminding = ""; toast(msg); render(); };
    net("api/bill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: s.id, date: c.date, time: pad2(c.start.getHours()) + ":" + pad2(c.start.getMinutes()), second: !!c.at2, xid: c.xid || "", day: today(), remind: true }) })
      .then(r => r.json().then(j => ({ r, j }), () => ({ r, j: {} })))
      .then(({ r, j }) => { if (r.ok && j.ok) { keep(); fin(j.via === "paypal" ? "PayPal sent " + j.to + " a reminder." : "Reminder emailed to " + j.to + "."); } else if (j.error === "paypal") fin("PayPal didn't send the reminder" + (j.why ? ": " + String(j.why).replace(/[.\s]+$/, "") : "") + "."); else if (j.error === "reminded") { keep(); fin("A reminder already went today."); } else fin(j.error === "too_many" ? "That's the daily limit for emails. Try again tomorrow." : "The reminder didn't go. Try again."); },
        () => fin("Couldn't reach kewai. Nothing was sent; try again."));
    return "norender"; },
  "bill-open"(key){ S.bill = S.bill === key ? "" : key; },
  "bill-copy"(v){ (navigator.clipboard ? navigator.clipboard.writeText(String(v || "")) : Promise.reject()).then(() => toast("Copied."), () => toast("Couldn't copy. Select it and copy by hand.")); return "norender"; },
  "bill-done"(key, skip){ const c = billable().find(c => c.key === key); if (!c) return; const s = c.s, old = isoDay(new Date(Date.now() - 400 * 864e5)), m = {};
    Object.keys(billedOf(s)).forEach(k => { if (k.slice(0, 10) >= old || s.billed[k].ahead === true) m[k] = s.billed[k]; });   // a year or so of history is plenty
    if (skip === true && isObj(m[bkey(c)]) && m[bkey(c)].ahead === true) delete m[bkey(c)];      // already off the balance: its money goes back
    if (own(m, bkey(c))) { S.bill = ""; return; }                                             // already dealt with: a second tap changes nothing
    m[bkey(c)] = skip === true ? { on: today(), skip: true } : { on: today(), amt: amountFor(c), how: howOf(s) }; s.billed = m; save(s.id); S.bill = "";
    toast(skip === true && fromBalance(c) ? "No charge. " + s.name + " " + (balanceOf(s) < 0 ? "" : "has ") + balanceWord(s) + "." : skip === true ? "No charge. Undo it on " + s.name + "'s page." : HOW_DONE[howOf(s)] + ". Undo it on " + s.name + "'s page."); },
  // Hands a ready-written message to the phone's own share sheet (Messages, Mail, WeChat…); kewai itself sends nothing. Once it has gone, the class is marked as requested.
  "bill-send"(key){ const c = billable().find(c => c.key === key); if (!c) return; const text = billNote(c), email = String(billOf(c.s).email || "").trim(), ok = /^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/.test(email);
    const done = () => { ACT["bill-done"](key); render(); };
    if (navigator.share) { navigator.share({ text }).then(done, e => { if (!e || e.name !== "AbortError") toast("Couldn't open sharing. Copy the link instead."); }); return "norender"; }
    if (ok) { location.href = "mailto:" + email + "?subject=" + encodeURIComponent((String(settings().billWhat || "").trim() || "Mandarin class") + ", " + money(amountFor(c))) + "&body=" + encodeURIComponent(text); toast("Your email is open with the message written. Mark it as requested once it's sent."); return "norender"; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Message copied. Paste it wherever you text them."), () => toast("Couldn't copy the message.")); return "norender"; },
  // kewai's server sends the email. It decides the recipient and the amount from what is saved, and refuses a class already sent.
  "bill-mail"(key){ const c = billable().find(c => c.key === key); if (!c || S.mailing) return "norender"; S.mailing = key; render();
    const WHY = { paid: "That class is already paid by card.", no_card: "Card payments aren't switched on for kewai.", not_usd: "Card links are in US dollars only.", no_email: "Add their email first.", no_reply: "Add your own email in Settings first.", too_many: "That's the daily limit for emails. Try again tomorrow.", not_sent: "The email didn't go. Nothing was marked; try again.", no_class: "Save the class first, then try again.", no_rate: "Set their rate first.", unverified: "Confirm your email first: open the link kewai emailed you (or send it again from the note at the bottom of the page). Nothing was sent.", signed_out: "You've been signed out. Sign in and try again." };
    const fin = (msg, mark) => { S.mailing = ""; if (mark) { const m = Object.assign({}, billedOf(c.s)); m[bkey(c)] = mark; c.s.billed = m; save(c.s.id); S.bill = ""; } toast(msg); render(); };
    settle(c.s.id).then(() => net("api/bill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: c.s.id, date: c.date, time: pad2(c.start.getHours()) + ":" + pad2(c.start.getMinutes()), second: !!c.at2, xid: c.xid || "", day: today() }) }))
      .then(r => r.json().then(j => ({ r, j }), () => ({ r, j: {} })))
      .then(({ r, j }) => r.ok && j.ok ? fin(j.via === "mercury" ? "Invoice sent to " + j.to + " from Mercury." : j.via === "paypal" ? "PayPal sent the request to " + j.to + ". It's waiting in their PayPal." : "Emailed to " + j.to + ".", j.mark ? Object.assign({}, j.mark, { on: today() }) : { on: today(), amt: amountFor(c), how: howOf(c.s), mail: true })
        : r.status === 409 ? fin("That one was already sent.", { on: today(), amt: amountFor(c), how: howOf(c.s), mail: true }) : fin(j.error === "mercury" ? "Mercury didn't take the invoice" + (j.why ? ": " + String(j.why).replace(/[.\s]+$/, "") : "") + ". Nothing was marked." : j.error === "paypal" ? "PayPal didn't take the request" + (j.why ? ": " + String(j.why).replace(/[.\s]+$/, "") : "") + ". Nothing was marked." : WHY[j.error] || "Couldn't send it. Nothing was marked; try again."),
        () => fin("Couldn't reach kewai. Nothing was sent; try again."));
    return "norender"; },
  // Asks kewai's server for the Apple Pay / card link for this class, then hands a ready-written message to the phone's share sheet.
  "card-send"(key){ const c = billable().find(c => c.key === key); if (!c || S.linking) return "norender"; S.linking = key; render();
    const WHY = { paid: "That class is already paid by card.", not_card: "Set how they pay to Apple Pay or card first.", not_usd: "Card links are in US dollars only.", no_class: "Save the class first, then try again.", no_rate: "Set their rate first.", not_set_up: "Card payments aren't switched on for kewai.", signed_out: "You've been signed out. Sign in and try again." };
    const stop = msg => { S.linking = ""; if (msg) toast(msg); render(); };
    net("api/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: c.s.id, date: c.date, time: pad2(c.start.getHours()) + ":" + pad2(c.start.getMinutes()), second: !!c.at2, xid: c.xid || "", day: today() }) })
      .then(r => r.json().then(j => ({ r, j }), () => ({ r, j: {} })))
      .then(({ r, j }) => {
        if (!r.ok || !j.url) return stop(WHY[j.error] || "Couldn't make the link. Try again.");
        stop();
        const first = String(c.s.name || "").trim().split(/\s+/)[0];
        const text = "Hi" + (first ? " " + first : "") + ", for our class on " + DAYS[c.d.getDay()] + " " + c.d.getDate() + " " + MONTHS[c.d.getMonth()] + ": " + money(amountFor(c)) + ". You can pay here with Apple Pay or a card: " + j.url + " Thank you!";
        const done = () => { ACT["bill-done"](key); render(); };
        if (navigator.share) { navigator.share({ text }).then(done, e => { if (!e || e.name !== "AbortError") toast("Couldn't open sharing. Try again."); }); return; }
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { toast("Message with the link copied. Paste it wherever you text them, then mark it as sent."); }, () => toast("Couldn't copy the message."));
      }, () => stop("Couldn't reach kewai. Try again."));
    return "norender"; },
  "bill-skip"(key){ return ACT["bill-done"](key, true); },
  "bill-undo"(key){ const c = billable().find(c => c.key === key); if (!c || !own(billedOf(c.s), bkey(c))) return;
    { const r = billedOf(c.s)[bkey(c)]; if (isObj(r) && ((r.pp && S.pp) || (r.bank && S.merc))) return takeBack(c.s, bkey(c)); }
    const m = Object.assign({}, c.s.billed); delete m[bkey(c)]; c.s.billed = m; save(c.s.id); toast(fromBalance(c) ? "It comes off the balance again." : "Back on the list."); },
  "no-sheets"(sid){ const s = docs[sid]; if (!s || s.kind !== "student") return "norender";
    if (noSheets(s)) { delete s.noSheets; toast("Sheets and plans are back on for " + (s.name || "them") + "."); }
    else { s.noSheets = true; S.needMore = ""; toast("Done. kewai won't ask for sheets or plans for " + (s.name || "them") + "."); }
    save(s.id); },
  "talk-go"(sid){ if (!docs[sid]) return; S.view = "messages"; S.msgSid = sid; talkOpen(sid); window.scrollTo(0, 0); },
  "talk-open"(sid){ if (!docs[sid]) return; S.talkOpen = sid; talkOpen(sid); setTimeout(() => { const t = document.getElementById("tk-text"); if (t) t.focus({ preventScroll: true }); talkEnd(); }, 60); },
  "msg-pick"(sid){ if (!docs[sid]) return; S.msgSid = sid; talkOpen(sid); setTimeout(() => { const e = document.querySelector(".mopen"); if (e && window.innerWidth <= 820) e.scrollIntoView({ block: "start" }); }, 80); },
  "new-menu"(){ S.newMenu = !S.newMenu; },
  "talk-all"(sid){ S.talkAll = sid; },
  "talk-send"(sid){ const el = document.getElementById("tk-text"), text = ((el && el.value) || "").trim().slice(0, 4000);
    if (!text) { toast("Write your message first."); return "norender"; } if (S.talking) return "norender";
    S.talking = true; render();
    net("api/talk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student: sid, text }) })
      .then(r => r.json().catch(() => ({})).then(j => ({ r, j }))).then(({ r, j }) => { S.talking = false;
        if (!r.ok || !j.ok) { toast(r.status === 429 ? "That's the most messages for one day. Try again tomorrow." : r.status === 401 ? "You're signed out. Sign in and send it again." : "It didn't send. Try again."); render(); return; }
        const e2 = document.getElementById("tk-text"); if (e2) e2.value = "";
        if (S.talk && S.talk.sid === sid && S.talk.items) S.talk.items.push(j.item);
        if (S.threads) S.threads[sid] = Object.assign({}, S.threads[sid], { n: ((S.threads[sid] || {}).n || 0) + 1, last: j.item, unread: 0 });
        talkEnd(); toast(j.mailed ? "Sent to " + j.to + "." : j.page && j.why !== "demo" ? "Sent. It's on " + ((docs[sid] || {}).name || "their") + "'s page." : j.why === "demo" ? "Saved. The demo doesn't send email." : j.why === "no_email" ? "Saved here. Add their email to send it." : j.why === "unverified" ? "Saved here. It will be emailed once you confirm your email: open the link kewai emailed you." : "Saved here, but the email didn't go. Try again in a minute.");
        render(); }, () => { S.talking = false; toast("It didn't send. Check your connection and try again."); render(); });
    return "norender"; },
  "inbox-open"(sid){ S.studentId = sid; S.view = "student"; window.scrollTo(0, 0); },
  "note-reply"(i){ const el = document.getElementById("rp-" + i), text = ((el && el.value) || "").trim().slice(0, 1000); if (!text) { toast("Write your reply first."); return "norender"; } el.value = "";
    if (setReply(i, { text, seen: true }) === false) return "norender"; toast("Reply sent. They'll see it on their side."); },
  "note-seen"(i){ if (setReply(i, { seen: true }) === false) return "norender"; toast("Marked as seen. They'll see that you read it."); },
  "notes-read"(){ const st = settings(), ids = unreadNotes(S.studentId).map(n => String(n.id).slice(0, 40));
    st.seenNotes = (st.seenNotes || []).concat(ids).slice(-400); save("settings"); toast("Marked as read. They stay on this page under Notes."); },
  "notes-topic"(){ const ns = unreadNotes(S.studentId); if (!ns.length) return;
    S.prepTopic = [S.prepTopic.trim(), "They asked to go over: " + ns.map(n => String(n.text).trim()).join("; ")].filter(Boolean).join("\n");
    setTimeout(() => { const el = $("#pt"); if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); } }, 0); toast("Added to the Next class box."); },
  "slug-edit"(){ S.slugEdit = S.slugEdit === S.studentId ? "" : S.studentId; },
  "slug-copy"(){ const st = S.portal[S.studentId] || {}; if (!st.slug) return "norender";
    (navigator.clipboard ? navigator.clipboard.writeText("https://" + portal().address(st.slug)) : Promise.reject()).then(() => toast("Address copied."), () => toast("Couldn't copy the address.")); return "norender"; },
  "app-copy"(){ const st = S.portal[S.studentId] || {}; if (!st.code) return "norender";
    const c = String(st.code), msg = "Download kewai 课外 from the App Store: " + APP_STORE + "\nOpen it, tap “I’m a student”, and type this code: " + c.slice(0, 4) + "-" + c.slice(4);
    (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(() => toast("Message copied. Paste it wherever you message them."), () => toast("Couldn't copy the message.")); return "norender"; },
  "slug-save"(){ const sid = S.studentId, P = portal(), v = ($("#slug-in").value || "").trim().toLowerCase(); if (!P) return "norender";
    P.rename(sid, v).then(r => { S.portal[sid].slug = r.slug; S.slugEdit = ""; toast("Address changed. The old one no longer works."); },
      e => toast(e && e.code === "taken" ? "Another student already has that address." : e && e.code === "bad_slug" ? "Use small letters, numbers and dashes, at least two characters." : "Couldn't change it. Check your connection.")).then(render); return "norender"; },
  "app-accent"(id){ kewaiAccent.set(id); },
  map(place){ if (window.kewaiMaps) kewaiMaps.open(place); return "norender"; },
  "app-maps"(id){ if (window.kewaiMaps) kewaiMaps.set(id); },
  "addr-pick"(i){ const it = ADDR.items[+i], el = ADDR.el; addrClose(); if (!it || !el || !el.isConnected) return "norender";
    el.value = it.label; if (it.lat != null) { try { localStorage.setItem("kewai-near", it.lat + "," + it.lon); } catch (e) {} }
    ADDR.skip = it.label; el.dispatchEvent(new Event("input", { bubbles: true })); el.focus(); return "norender"; },
  "remind-news"(id){ kewaiNative.set("news", id === "1").then(ok => { if (!ok && id === "1") toast("Notifications are off for kewai. Turn them on in the Settings app, then try again."); render(); }); },
  remind(id){ kewaiNative.set("lead", +id).then(ok => { if (!ok && +id) toast("Notifications are off for kewai. Turn them on in the Settings app, then try again."); render(); }); },
  "app-theme"(id){ kewaiAccent.setTheme(id); },
  // The sheet goes on the student's own side, and their address is copied ready to send.
  "to-side"(){ const l = docs[S.lessonId], s = l && docs[l.studentId], P = portal(); if (!l || !s || !P) return "norender";
    const was = l.shared; if (!was) { l.shared = true; save(l.id); }
    const lead = was ? "" : `It's on ${s.name}'s side now. `;
    // No link yet: it is made here, so sending a first sheet doesn't mean a trip to the student's page.
    const copy = (info, made) => { if (!info || !info.token) { if (made) { toast(lead + `Their link couldn't be made just now. Try from ${s.name}'s page under Students.`); return; }
        P.make(s.id).then(r => { S.portal[s.id] = Object.assign(S.portal[s.id] || {}, { token: r.token, code: r.code, slug: r.slug, err: "" }); copy(S.portal[s.id], true); render(); }, () => copy(null, true)); return; }
      const url = P.link(info.token, info.slug), shown = "their link";
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast(lead + (made ? `${s.name}'s link is made and copied. Paste it wherever you message them.` : `Copied ${shown}. Paste it wherever you message them.`)), () => toast(lead + (made ? "Their link is made. " : "") + `Copy their link from ${s.name}'s page under Students.`)); };
    const st = S.portal[s.id];
    if (st && st.token !== undefined && !st.err) copy(st);
    else P.get(s.id).then(r => { S.portal[s.id] = { token: r.token, code: r.code, slug: r.slug, own: tidyOwn(r.own), opened: Number(r.opened) || 0 }; copy(S.portal[s.id]); }, () => toast(lead + "Their link couldn't be fetched just now."));
  },
  "send-pick"(){ S.sendPick = !S.sendPick; },
  "send-to"(sid){ S.sendPick = false; S.fold = Object.assign({}, S.fold, { ["sn:" + sid]: true }); S.studentId = sid; S.view = "student"; setTimeout(() => { const el = $("#send"); if (el) el.scrollIntoView({ block: "start" }); const t = $("#sx-text"); if (t) t.focus({ preventScroll: true }); }, 0); },
  "send-note"(){
    const s = docs[S.studentId], text = ($("#sx-text").value || "").trim(), title = ($("#sx-title").value || "").trim(); if (!s) return "norender";
    if (!text) { toast("Write or paste what to send first."); return "norender"; }
    const vocab = [], note = [];
    text.split("\n").forEach(line => { const p = line.split(/\t|[,，;；]/).map(x => x.trim()).filter(Boolean);
      if (p.length >= 2 && /^[\u3400-\u9fff\uf900-\ufaff]+$/.test(p[0])) vocab.push({ hanzi: p[0], pinyin: p.length > 2 ? p[1] : "", meaning: p.slice(p.length > 2 ? 2 : 1).join(", "), note: "" }); else note.push(line); });
    const id = newId("l");
    docs[id] = { id, kind: "lesson", extra: true, shared: true, studentId: s.id, date: today(), rawNotes: "", review: Object.assign(emptyReview(), { title: title || "Something extra", note: note.join("\n").trim(), vocab }), check: [], nextIdeas: [], created: Date.now() };
    $("#sx-text").value = ""; $("#sx-title").value = "";
    save(id); S.sent = s.id; toast(`Added. It's on ${s.name || "their"}${s.name ? "'s" : ""} side now.`);
  },
  "send-more"(){
    const s = docs[S.studentId], src = docs[($("#sx-from") || {}).value]; if (!s || !src) return "norender";
    const id = newId("l");
    docs[id] = { id, kind: "lesson", extra: true, shared: false, studentId: s.id, date: today(), rawNotes: src.rawNotes || "", review: Object.assign(JSON.parse(JSON.stringify(src.review)), { title: "More practice: " + (src.review.title || "class review") }), check: [], nextIdeas: [], created: Date.now() };
    save(id); ACT.lesson(id); S.revise = "Add six more practice questions of different kinds on this material, and a few new example sentences using the same words."; toast("A copy to work on. Change it, then tick it onto their side.");
  },
  "sheet-mail"(id){ const s = docs[id]; if (!s || s.kind !== "student" || s.example) return; if (s.sheetMail === false) delete s.sheetMail; else s.sheetMail = false; save(id);
    toast(s.sheetMail === false ? "No email when you send " + (s.name || "them") + " a sheet." : (s.name || "They") + " will get an email when you send a sheet."); },
  "send-share"(id){ const l = docs[id]; if (!l) return; l.shared = true; save(id); S.sent = l.studentId; toast("Sent. It's on their side now."); },
  "send-msg"(){ const st = S.portal[S.studentId] || {}, P = portal(); if (!P || !st.token) return "norender";
    const t = "I've put something new on your page: " + P.link(st.token, st.slug);
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Message copied. Paste it wherever you text them."), () => toast("Couldn't copy the message.")); return "norender"; },
  "class-undo"(){ const u = S.undo, s = u && docs[u.sid]; S.undo = null; if (!s) return; (s.extras = s.extras || []).push(u.x); save(s.id); toast("It's back."); },
  "class-move-row"(key){ return ACT["class-move-save"](key, true); },
  "class-skip"(key){ const [sid, date, x3] = key.split("|"), xid = x3 && x3[0] !== "@" ? x3 : "", s = docs[sid]; if (!s) return; S.placeFor = ""; S.move = "";
    if (xid) { const x = (s.extras || []).find(x => x.id === xid); s.extras = (s.extras || []).filter(x => x.id !== xid); save(sid); S.openRow = "";
      if (x) { const [y, m, d] = String(x.date).split("-").map(Number); S.undo = { sid, x, label: DAYS[new Date(y, m - 1, d).getDay()] + " " + d + " " + MONTHS[m - 1] }; } toast("Class removed."); return; }
    const k = s.skips || [], i = k.indexOf(date); if (i < 0) k.push(date); else k.splice(i, 1);
    if (i < 0) lessonsOf(sid).filter(l => l.prep && l.forClass === key && !(lessonsOf(sid).some(x => !x.prep && x.date === date))).forEach(l => { delete l.forClass; save(l.id); });
    if (i < 0) toastUndo(date < isoDay(new Date()) ? "Marked as not happened. It won't be charged." : "Cancelled for that day only. Other weeks are unchanged.", () => { s.skips = (s.skips || []).filter(d => d !== date); save(sid); toast("It's back on."); });
    else toast("It's back on."); const old = isoDay(new Date(Date.now() - 70 * 864e5)); s.skips = k.filter(d => d >= old); save(sid); },      // kept longer than billing looks back (45 days), so a cancelled class never comes back as one to charge
  "class-plan"(sid){ S.planFrom = S.view; S.planFor = ""; S.studentId = sid; S.view = "plan"; S.prepTopic = ""; S.err = ""; window.scrollTo(0, 0); },
  // planning one class in particular: the plan is tied to it
  "class-plan-for"(key){ const c = findClass(key); if (!c) return; S.planFrom = S.view === "class" ? "class" : S.view; S.planFor = key; S.studentId = c.s.id; S.view = "plan"; S.prepTopic = ""; S.err = ""; window.scrollTo(0, 0); },
  "class-go"(key){ if (!findClass(key)) return; if (!(S.view === "plan" && S.classKey === key)) S.classFrom = S.view === "student" ? "student" : "today";
    S.classKey = key; S.view = "class"; S.planFor = ""; S.move = ""; S.placeFor = ""; S.bill = ""; S.err = ""; window.scrollTo(0, 0); },
  "class-bill"(key){ if (!findClass(key)) return; S.classFrom = S.view === "student" ? "student" : "today"; S.classKey = key; S.view = "class"; S.planFor = ""; S.move = ""; S.placeFor = ""; S.bill = "";
    setTimeout(() => { const el = document.getElementById("pay"); if (el) el.scrollIntoView({ block: "start" }); }, 0); },
  "class-sheet"(key){ const [sid, date] = key.split("|"), s = docs[sid]; if (!s) return; const c = findClass(key), p = c ? planOf(c) : openPlan(s);
    openNotes(sid, date, p ? [s.name + (date === today() ? " today" : ""), p.review.title].concat(p.plan.words.map(w => w.hanzi)).filter(Boolean).join("\n") + "\n" : ""); },
  "cal-export"(){ const t = icsText(); if (!t) { toast("Add a class time first."); return "norender"; }
    if (!downloads) { toast("Saving files isn't available here."); return "norender"; }
    downloads.save({ filename: "My classes.ics", data: t }).then(() => toast("Open the file and choose Add All."), e => { if (!e || e.code !== "declined") toast("Couldn't hand the file to your phone."); }); return "norender"; },
  "del-sample"(){ dropExample(); settings().noSample = true; save("settings"); if (S.view === "student" && !docs[S.studentId]) S.view = "students"; if (S.view === "lesson" && !docs[S.lessonId]) S.view = "students"; },
  lesson(id){ S.sheetBack = S.view === "sheets"; S.sheetY = window.scrollY; sawSheet(id); S.fileReady = null; S.lessonId = id; S.view = "lesson"; S.tryIt = false; S.err = ""; S.textOut = ""; S.revise = ""; window.scrollTo(0, 0); },
  try(id){ S.tryIt = id === "view"; },
  assign(id){ const l = docs[S.lessonId]; l.studentId = id; save(l.id); },
  // Mark, or unmark, something this student missed in class. Marks for things no longer on the sheet are dropped.
  miss(i){ const l = docs[S.lessonId]; if (!l) return; const all = missables(l, studentOf(l)), it = all[+i]; if (!it) return;
    const old = missedMap(l), m = {}, was = it.keys.every(k => old[k]);
    all.forEach(x => x.keys.forEach(k => { if (old[k]) m[k] = old[k]; }));
    it.keys.forEach(k => { if (was) delete m[k]; else if (!m[k]) m[k] = Date.now(); });
    l.missed = m; save(l.id); },
  unassign(){ const l = docs[S.lessonId]; l.studentId = ""; l.isNew = false; save(l.id); },
  "assign-new"(){
    const l = docs[S.lessonId], name = ($("#newname").value || "").trim(); if (!name) return "norender";
    const id = newId("s"), g = l.guess || { level: "hsk1", script: "simplified" };
    docs[id] = usualBill({ id, kind: "student", name, level: g.level, script: g.script, pinyin: PY_DEFAULT[g.level], lang: settings().lang || "English", about: "", memory: [] });
    save(id); l.studentId = id; l.isNew = true; save(l.id);
  },
  quick(k){ redo(docs[S.lessonId], QUICK[k]); return "norender"; },
  revise(){ const ask = S.revise.trim(); if (!ask) { S.err = "Say what should change first."; return; } redo(docs[S.lessonId], ask); return "norender"; },
  rebuild(){ S.confirm = null; redo(docs[S.lessonId], ""); return "norender"; },
  stop(){ if (S.busy) S.busy.ctl.abort(); if (S.imp.busy) S.imp.busy.ctl.abort(); return "norender"; },
  add(id){
    const l = docs[S.lessonId], p = id.split("."), k = p[p.length - 1]; if (k === "builds" && !Array.isArray(l.review.builds)) l.review.builds = [];
    const arr = p.reduce((t, x) => t[x], l.review), part = () => ({ hanzi: "", pinyin: "", label: "" });
    if (k === "builds") { arr.push({ parts: [part(), part(), part()], meaning: "" }); S.focusPath = "review.builds." + (arr.length - 1) + ".parts.0.hanzi"; save(l.id); mountSheet(); return "norender"; }
    if (k === "parts") { arr.push(part()); S.focusPath = "review." + id + "." + (arr.length - 1) + ".hanzi"; save(l.id); mountSheet(); return "norender"; }
    arr.push(k === "vocab" ? { hanzi: "", pinyin: "", meaning: "", note: "" } : k === "grammar" ? { pattern: "", explanation: "", examples: [] } : k === "practice" ? { prompt: "", answer: "" } : { hanzi: "", pinyin: "", meaning: "" });
    S.focusPath = "review." + id + "." + (arr.length - 1) + "." + (k === "grammar" ? "pattern" : k === "practice" ? "prompt" : "hanzi");
    save(l.id); mountSheet(); return "norender";
  },
  "del-row"(id){ const l = docs[S.lessonId], p = id.split("."), i = +p.pop(), list = p.reduce((t, x) => t[x], l.review), was = list.splice(i, 1)[0]; save(l.id); mountSheet();
    toastUndo("Removed" + (was && (was.hanzi || was.pattern) ? " " + String(was.hanzi || was.pattern).slice(0, 24) : "") + ".", () => { if (docs[l.id] !== l) return; list.splice(Math.min(i, list.length), 0, was); save(l.id); if (S.lessonId === l.id && $("#pv")) mountSheet(); }); return "norender"; },
  "clear-check"(){ const l = docs[S.lessonId]; l.check = []; save(l.id); },
  unlike(i){ const s = docs[S.studentId]; (s.likes || []).splice(+i, 1); save(s.id); },
  "like-add"(){ const s = docs[S.studentId], el = document.getElementById("like-new"), v = scrub(el && el.value).slice(0, 300); if (!v) return "norender"; el.value = ""; s.likes = (s.likes || []).concat(v).slice(-8); S.likeErr = ""; save(s.id); },
  forget(i){ const s = docs[S.studentId]; s.memory.splice(+i, 1); save(s.id); },
  accent(id){ settings().accent = id; save("settings"); },
  "close-text"(){ S.textOut = ""; },
  retry(){ S.ready = false; render(); load(); return "norender"; },
  copy(){
    const l = docs[S.lessonId], text = handoutText(l, studentOf(l));
    try { navigator.clipboard.writeText(text).then(() => toast("Copied. Paste it into a message or email."), () => { S.textOut = text; render(); }); }
    catch (e) { S.textOut = text; return; }
    return "norender";
  },
  download(){
    const l = docs[S.lessonId], s = studentOf(l);
    if (!downloads) { toast("Saving files isn't available in this view. Use Copy as text."); return "norender"; }
    const name = [s.name, l.date, l.review.title || "review"].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]+/g, " ").trim() + ".html";
    downloads.save({ filename: name, data: handoutFile(l, s) }).then(() => toast("Saved. Send that file to " + (s.name || "your student") + "."),
      e => { if (e && e.code === "needs_tap") { fileReady(e); return; } if (!e || e.code !== "declined") toast("Couldn't save the file here. Use Copy as text."); });
    return "norender";
  },
  // The tap on this button is what lets the phone open its share sheet.
  "share-file"(){ const f = S.fileReady; if (!f) return;
    let p; try { p = f.share(); } catch (e) { p = Promise.reject(e); }
    p.then(() => { S.fileReady = null; render(); }, e => { if (!e || e.name !== "AbortError") toast("Couldn't open sharing for that file. Use Copy as text."); });
    return "norender"; },
  "close-file"(){ S.fileReady = null; }
};
function fileReady(e){ S.fileReady = { name: e.filename, share: e.share }; render(); window.scrollTo(0, 0); }
document.addEventListener("click", ev => {
  if (ev.target.id === "toast" || (ev.target.parentNode && ev.target.parentNode.id === "toast" && ev.target.tagName !== "BUTTON")) { $("#toast").hidden = true; undoFn = null; return; }
  const t = tgt(ev), el = t && t.closest ? t.closest("[data-act]") : null;
  if (!(t && t.closest && t.closest("details.menu > summary"))) document.querySelectorAll("details.menu[open]").forEach(d => { d.open = false; });
  if (!el) { if (S.confirm) { S.confirm = null; render(); } return; }
  if (S.confirm && el.classList.contains("danger") && Date.now() - (S.confirmAt || 0) < 600) return;      // a double tap must not run straight through the "are you sure"
  let res; try { res = ACT[el.getAttribute("data-act")] && ACT[el.getAttribute("data-act")](el.getAttribute("data-id")); }
  catch (e) { try { console.error(e); } catch (x) {} toast("That didn't work. Try again; nothing was lost."); res = undefined; }
  if (res !== "keep") S.confirm = null;
  if (res !== "norender") render();
});
// A rate or an email typed on Money or Home changes what the rows above it say; they catch up once the field is left.
document.addEventListener("change", ev => { const t = ev.target; if (t && t.hasAttribute && t.hasAttribute("data-bill") && (S.view === "money" || S.view === "today")) setTimeout(() => { if (!typing() && (S.view === "money" || S.view === "today")) render(); }, 350); });
// An email typed into "An email when you send a sheet" on a student's page: once they leave the box, the row says where it now goes.
document.addEventListener("change", ev => { const t = ev.target; if (t && t.closest && t.closest("#sheet-mail") && S.view === "student") setTimeout(() => { if (!typing() && S.view === "student") render(); }, 350); });
document.addEventListener("focusin", ev => { if (ev.target && ev.target.id === "plink") { try { ev.target.select(); } catch (e) {} } });   // the link is selected ready to copy
document.addEventListener("change", ev => { if (ev.target.id === "msg-new" && ev.target.value) { ACT["msg-pick"](ev.target.value); render(); return; } if (ev.target.id === "inv-who") { invKeep(); S.inv.who = ev.target.value; S.inv.email = S.inv.name = undefined; render(); return; } if (ev.target.id === "ph") addPhotos([...ev.target.files]); if (ev.target.id === "lk") addLike([...ev.target.files]); if (ev.target.id === "iph") addImportFiles([...ev.target.files]); });
document.addEventListener("paste", ev => {
  const t = tgt(ev), files = ev.clipboardData ? [...ev.clipboardData.files].filter(f => /^image\//.test(f.type)) : [];
  if (t.id === "box" && files.length) { ev.preventDefault(); addPhotos(files); return; }
  if (CE === "true" && t.closest && t.closest("[data-e]")) { ev.preventDefault(); document.execCommand("insertText", false, ev.clipboardData.getData("text/plain")); }
});
document.addEventListener("keydown", ev => {
  const t = tgt(ev);
  if (ev.key === "Escape") { document.querySelectorAll("details.menu[open]").forEach(d => { d.open = false; }); if (S.newMenu) { S.newMenu = false; render(); } }
  if (ev.isComposing || ev.keyCode === 229) return;      // Return that only confirms characters from a Chinese keyboard is not "send"
  if ((ev.key === "n" || ev.key === "N") && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || "") && !t.isContentEditable) { ev.preventDefault(); ACT.nav("new"); S.focusBox = true; render(); return; }
  if (ev.key === "Enter" && t.hasAttribute && t.hasAttribute("data-e") && !t.hasAttribute("data-multi")) { ev.preventDefault(); t.blur(); }
  if (ev.key === "Enter" && t.id === "like-new") { ev.preventDefault(); ACT["like-add"](); render(); return; }
  if (ev.key === "Enter" && !ev.shiftKey && t.id === "rv") { ev.preventDefault(); if (S.busy) return; S.revise = t.value; if ((document.querySelector('[data-act="replan"]') ? ACT.replan : ACT.revise)() !== "norender") render(); return; }
  if (ev.key === "Enter" && /^rp-[bl]-\d+$/.test(t.id || "")) { ev.preventDefault(); if (ACT["note-reply"](t.id.slice(3)) !== "norender") render(); }
  if (ev.key === "Enter" && t.id === "qa-name") addStudent();
  if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && t.id === "box" && !S.busy) make();
});
document.addEventListener("focusout", ev => {
  const t = tgt(ev); if (!t.hasAttribute || !t.hasAttribute("data-e")) return;
  if (!t.textContent.trim()) t.textContent = "";
  const path = t.getAttribute("data-e"); if (/\.hanzi$/.test(path)) autofill(path);
});
// Address suggestions under any box marked data-addr: a short list of real places as the tutor types, so the address
// that gets saved is a complete one. Picking one fills the box. Account mode only; if the lookup fails nothing is shown.
const ADDR = { items: [], el: null, box: null, t: 0, n: 0, skip: "" };
function addrClose(){ clearTimeout(ADDR.t); ADDR.n++; if (ADDR.box) ADDR.box.remove(); ADDR.box = null; ADDR.items = []; }
function addrLook(el){
  clearTimeout(ADDR.t);
  const q = el.value.trim(); if (q === ADDR.skip) return; ADDR.skip = "";
  if (!portal() || q.length < 3 || /^https?:/i.test(q)) { addrClose(); return; }
  const n = ++ADDR.n;
  ADDR.t = setTimeout(() => { let near = ""; try { near = localStorage.getItem("kewai-near") || ""; } catch (e) {}
    net("api/places?q=" + encodeURIComponent(q.slice(0, 120)) + (near ? "&near=" + encodeURIComponent(near) : "")).then(r => (r.ok ? r.json() : null)).then(j => {
      if (n !== ADDR.n || !el.isConnected || document.activeElement !== el) return;
      const items = j && Array.isArray(j.items) ? j.items.filter(x => x && typeof x.label === "string").slice(0, 5) : [];
      if (ADDR.box) ADDR.box.remove(); ADDR.box = null; ADDR.items = items; ADDR.el = el; if (!items.length) return;
      const box = document.createElement("div"); box.className = "sug"; box.setAttribute("role", "listbox"); box.setAttribute("aria-label", "Suggested addresses");
      box.innerHTML = items.map((x, i) => `<button type="button" role="option" data-act="addr-pick" data-id="${i}">${esc(x.label)}</button>`).join("");
      (el.closest("label") || el).after(box); ADDR.box = box;
    }).catch(() => {}); }, 280);
}
document.addEventListener("focusout", ev => { const el = tgt(ev); if (el && el.hasAttribute && el.hasAttribute("data-addr")) setTimeout(() => { if (ADDR.box && !ADDR.box.contains(document.activeElement) && document.activeElement !== ADDR.el) addrClose(); }, 200); });
document.addEventListener("keydown", ev => { if (!ADDR.box) return;
  const bs = [...ADDR.box.querySelectorAll("button")], i = bs.indexOf(document.activeElement);
  if (ev.key === "Escape") { addrClose(); if (ADDR.el) ADDR.el.focus(); }
  else if (ev.key === "ArrowDown" && (document.activeElement === ADDR.el || i >= 0)) { ev.preventDefault(); bs[Math.min(bs.length - 1, i + 1)].focus(); }
  else if (ev.key === "ArrowUp" && i >= 0) { ev.preventDefault(); (i === 0 ? ADDR.el : bs[i - 1]).focus(); } });
document.addEventListener("input", ev => {
  const el = tgt(ev); if (!el.hasAttribute) return;
  if (el.hasAttribute("data-addr")) addrLook(el);
  if (el.hasAttribute("data-box")) { S.box = el.value; keepDraft(); return; }
  if (el.hasAttribute("data-ibox")) { S.imp.text = el.value; return; }
  if (el.hasAttribute("data-q") || el.hasAttribute("data-fs")) { if (el.hasAttribute("data-q")) S.q = el.value; else S.fKind = el.value; const box = $("#sheetrows"); if (box) box.innerHTML = sheetRows(); return; }
  if (el.hasAttribute("data-revise")) { S.revise = el.value; return; }
  if (el.hasAttribute("data-prep")) { S.prepTopic = el.value; return; }
  if (el.hasAttribute("data-practice")) { S.practiceAsk = el.value; return; }
  if (el.hasAttribute("data-pl")) { S.placeVal = el.value; return; }
  if (el.hasAttribute("data-ac")) { const a = S.ac || (S.ac = {}), f = el.getAttribute("data-ac"); a[f] = f === "usual" ? el.checked : f === "place" ? el.value.slice(0, 300) : el.value;
    if (f === "who" || f === "where") { const s = docs[a.who]; a.place = a.where === "person" || !s ? "" : lastLink(s); a.usual = false; render(); } if (f === "rep") render(); return; }
  if (el.hasAttribute("data-slot")) { const s = docs[S.studentId], x = s && (s[el.getAttribute("data-slot")] || [])[+el.getAttribute("data-i")]; if (!x) return;
    const f = el.getAttribute("data-f"); x[f] = f === "day" || f === "mins" || f === "every" ? +el.value : f === "place" ? el.value.slice(0, 300) : el.value; if (f === "day" || (f === "every" && !okDay(x.since))) x.since = today(); if (f === "where") { const was = x.place || ""; x.place = x.alt || ""; x.alt = was; } save(s.id); noteZone();
    if (f === "where") render(); return; }
  if (el.hasAttribute("data-top")) { S.top = Object.assign({}, S.top, { [el.getAttribute("data-top")]: el.value.slice(0, 20) }); return; }
  if (el.hasAttribute("data-bill")) { const s = docs[el.getAttribute("data-sid")]; if (!s || s.example) return;
    const f = el.getAttribute("data-bill"); if (f === "rate" || f === "per" || f === "ahead") aheadSync(s.id);      // classes already taught keep the price they had
    const b = s.bill = Object.assign({}, billOf(s)); if (S.view === "student" && el.id !== "bf-name") S.billEdit = s.id;
    if (f === "email") b.email = el.value.trim().slice(0, 200); else if (f === "name") b.name = el.value.replace(/\s+/g, " ").slice(0, 200); else if (f === "rate") b.rate = el.value.replace(/[^0-9.,]/g, "").slice(0, 10); else if (f === "per") b.per = el.value === "hour" ? "hour" : "class"; else if (f === "how") b.how = own(HOWS, el.value) ? el.value : "invoice";
    else if (f === "ahead") { b.ahead = el.value === "1"; if (b.ahead && !okDay(b.aheadFrom)) b.aheadFrom = today(); if (b.ahead) recvLoad(); }
    else if (f === "aheadFrom") { if (!okDay(el.value) || el.value > today()) return; b.aheadFrom = el.value; if (b.since && b.since > el.value) b.since = el.value;
      const m = {}; Object.keys(billedOf(s)).forEach(k => { const r = s.billed[k]; if (!(isObj(r) && r.ahead === true && k.slice(0, 10) < el.value)) m[k] = r; }); s.billed = m; }      // classes before the new day are no longer on the balance
    if (!b.since && rateOf(s)) b.since = today();
    save(s.id); if (f === "per" || f === "how" || f === "ahead" || f === "aheadFrom") render(); return; }
  if (el.hasAttribute("data-set")) { settings()[el.getAttribute("data-set")] = el.value; save("settings");
    const pv = document.getElementById("mw-prev"); if (pv && /^(askMsg|remindMsg|askSubj)$/.test(el.getAttribute("data-set"))) pv.innerHTML = mailPreview(pv.dataset.for === "remind"); return; }
  if (el.hasAttribute("data-sbind")) {
    const s = docs[el.getAttribute("data-sid")]; if (!s) return;
    const f = el.getAttribute("data-sbind");
    if (f === "level") { if (!el.value) return; delete s.levelUnset; }
    if (f === "pinyin") s.pinyinSet = true;
    s[f] = el.value; save(s.id); if (S.view === "lesson" && $("#pv")) mountSheet(); return;
  }
  const l = docs[S.lessonId]; if (!l) return;
  if (el.hasAttribute("data-share")) { l.shared = el.checked; save(l.id); toast(el.checked ? "On their side now." : "Removed from their side. You still have it."); return; }
  if (el.hasAttribute("data-lbind")) { l[el.getAttribute("data-lbind")] = el.value; save(l.id); if (el.id === "f-date") mountSheet(); return; }
  if (el.hasAttribute("data-e")) {
    const p = el.getAttribute("data-e").split("."); let t = l;
    for (let i = 0; i < p.length - 1; i++) t = t && t[p[i]];
    if (t) { t[p[p.length - 1]] = el.textContent.replace(/ /g, " ").replace(/\n+$/, ""); save(l.id); }
  }
});

const h0 = (location.hash || "").slice(1); if (["new", "sheets", "students", "messages", "money", "invoice", "planpick", "practicepick", "import", "style"].includes(h0)) S.view = h0;
window.addEventListener("hashchange", () => { const h = (location.hash || "").slice(1);
  if (/^talk-/.test(h) && S.ready) { let sid = ""; try { sid = decodeURIComponent(h.slice(5)); } catch (e) {} if (docs[sid] && docs[sid].kind === "student") { ACT["talk-go"](sid); render(); } return; } if (["today", "new", "sheets", "students", "messages", "money", "invoice", "planpick", "practicepick", "import", "style"].includes(h) && h !== S.view) { S.view = h; render(); } });
render();
load();
})();
