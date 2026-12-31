// kewai 课外: a student's side. Loaded by student.html after accent.js and sheet.js.
(() => {
const $ = (q) => document.querySelector(q);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => iso(new Date());
const zhDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? m[1] + "年" + (+m[2]) + "月" + (+m[3]) + "日" : (s || ""); };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? (+m[3]) + " " + MON[+m[2] - 1] + (m[1] !== String(new Date().getFullYear()) ? " " + m[1] : "") : (s || ""); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// A title that starts with its own date ("Tue, Nov 10: 比, 更") is shown without it wherever the date already sits beside it.
const bare = (t) => { const s = String(t || ""), r = s.replace(/^\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}月\d{1,2}[日号])(?:,?\s*\d{4})?\s*[:：\-–—|·,]\s*/i, "").trim(); return r || s.trim(); };
const ACCENTS = { ink: "#1F3A5F", red: "#A8322A", jade: "#1E6B57", plum: "#6B2F5B" };
const accentOf = (k) => (typeof k === "string" && Object.prototype.hasOwnProperty.call(ACCENTS, k) ? ACCENTS[k] : ACCENTS.ink);
const GAP = [0, 1, 3, 7, 16, 35];          // days until a word comes back, by how well it's known
const KNOWN = 3, SESSION = 20;

let D = null, trad = false;
const S = { imp: null, impOpen: false, view: "today", sheet: null, P: null, front: "h", src: "", mode: "cards", busy: "", duoName: "" };
try { S.front = localStorage.getItem("kehou-front") === "m" ? "m" : "h"; S.mode = localStorage.getItem("kehou-mode") || "cards"; } catch (e) {}
if (!/^(cards|choose|listen|type|match|build)$/.test(S.mode)) S.mode = "cards";
const num = (n) => Number(n || 0).toLocaleString("en");

/* ---------- talking to the server ---------- */
const SLUG = (/^\/([a-z0-9][a-z0-9-]{1,29})\/?$/.exec(location.pathname) || [])[1] === "s" ? "" : ((/^\/([a-z0-9][a-z0-9-]{1,29})\/?$/.exec(location.pathname) || [])[1] || "");      // kewai.app/<their address>
const ME = "api/student" + (SLUG ? "?slug=" + encodeURIComponent(SLUG) : "");
const AS = new URLSearchParams(location.search).get("as") || "";          // the tutor, looking at this student's side
// `leaving` marks a save sent as the page closes, which the browser is asked to finish anyway. Browsers only allow a
// little data to be sent that way at one time, so ordinary saves must not use it.
const call = (method, path, body, leaving) => fetch(path + (AS ? (path.indexOf("?") < 0 ? "?" : "&") + "as=" + encodeURIComponent(AS) : ""), { method, credentials: "same-origin", cache: "no-store", keepalive: !!leaving,
  headers: Object.assign(D ? { "X-Space": D.demo ? "demo" : "real" } : {}, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
// Their classes as a calendar their phone keeps up to date. Apple devices open Calendar; everything else goes to Google Calendar.
function calLink(){
  if (!D || !D.cal || D.admin) return "";
  const feed = "webcal://" + location.host + "/api/calendar?u=" + encodeURIComponent(D.id) + "&sk=" + encodeURIComponent(D.cal), apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || "");
  return apple ? `<a class="btn plain" href="${esc(feed)}">Add to my calendar</a>` : `<a class="btn plain" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}" target="_blank" rel="noopener noreferrer">Add to my calendar</a>`;
}
function demoPill(){ if (document.getElementById("demo-pill")) return; const p = document.createElement("div"); p.id = "demo-pill"; p.textContent = "Demo space";
  p.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(6px + env(safe-area-inset-top));z-index:50;background:#1f2a24;color:#fff;font:600 12px/1 system-ui,sans-serif;padding:6px 10px;border-radius:999px;pointer-events:none;opacity:.85"; document.body.appendChild(p); }
let toastT = 0;
// A removal can be taken back for a few seconds: the toast carries an Undo that puts the list back as it was.
let undoFn = null;
function toastUndo(t, fn) { const el = $("#toast"); undoFn = fn; el.innerHTML = `<span>${esc(t)}</span><button data-act="undo">Undo</button>`; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; undoFn = null; }, 6000); }
function toast(t) { const el = $("#toast"); undoFn = null; el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200); }
// Saving. Each record is sent one request at a time: changes made while a save is on its way are gathered into the
// next one, so tapping quickly (removing a run of words, say) can neither overload the connection nor save out of order.
const saves = {};
let lastSave = 0, loadedAt = 0;
function keep(doc, now) {
  if (D.admin && doc === "progress") return;      // the tutor trying an exercise doesn't count as the student's practice
  const e = saves[doc] || (saves[doc] = { fails: 0, t: 0 });
  e.dirty = true; lastSave = Date.now(); clearTimeout(e.t);
  e.t = setTimeout(() => { e.t = 0; push(doc); }, now ? 150 : 700);
}
function push(doc, leaving) {
  const e = saves[doc]; if (!e || !e.dirty || !D) return;
  if (e.busy && !leaving) return;                  // the save in flight sends the newest state when it lands
  const second = !!e.busy;                         // leaving while this page's own save is still on its way: not "another device"
  clearTimeout(e.t); e.t = 0; e.dirty = false; e.busy = true;
  const body = { data: D.own[doc], base: second ? undefined : D.ver[doc] || 0 }; let failed = false, small = false, clash = false;
  try { small = new Blob([JSON.stringify(body)]).size < 50000; } catch (x) {}
  call("PUT", "api/student?doc=" + doc, body, leaving && small).then(async (r) => {
    if (r.status === 413) toast("That's more than can be saved. Remove something and try again.");
    else if (r.status === 401) { D = null; gate(); }
    else if (r.status === 409) clash = true;
    else if (!r.ok) failed = true;
    else { e.fails = 0; const j = await r.json().catch(() => ({})); if (j.ver && D) D.ver[doc] = j.ver; }
  }, () => { failed = true; }).then(() => {
    e.busy = false; if (!D) return;
    // Saved on another device since this copy was loaded: fetch that record as it is now, and say so.
    if (clash) { e.dirty = false; clearTimeout(e.t); e.t = 0;
      call("GET", ME).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!j || !D || !j.own) return;
        D.own[doc] = j.own[doc]; D.ver[doc] = (j.ver || {})[doc]; take(D); render(true);
        toast("This was changed on another device, so the newest version is showing. Make your change again."); }, () => {});
      return; }
    if (!failed) { if (e.dirty && !e.t) e.t = setTimeout(() => { e.t = 0; push(doc); }, 150); return; }   // something changed while it was on its way
    e.dirty = true; e.fails++;
    if (e.fails === 3) toast("Couldn't save. It will keep trying while this page is open.");
    clearTimeout(e.t); e.t = setTimeout(() => { e.t = 0; push(doc); }, Math.min(60000, 2000 * Math.pow(2, e.fails - 1)));   // wait longer after each failure
  });
}
const flush = (doc) => { const e = saves[doc]; if (e && e.dirty) { clearTimeout(e.t); e.t = 0; push(doc); } };
const unsaved = () => Object.keys(saves).some((k) => saves[k].dirty || saves[k].busy);
// A newer kewai is live (fresh.js): its Reload sends what is waiting and waits for it, and holds off while a save keeps failing.
if (window.kewaiFresh) kewaiFresh.hold = () => {
  if (!D || !unsaved()) return "";
  if (Object.keys(saves).some((k) => saves[k].fails)) return "unsaved";
  Object.keys(saves).forEach(flush); return "wait";
};
window.addEventListener("pagehide", () => { if (D) Object.keys(saves).forEach((doc) => { if (saves[doc].dirty) push(doc, true); }); });
window.addEventListener("online", () => { if (D) Object.keys(saves).forEach((doc) => { if (saves[doc].dirty) { saves[doc].fails = 0; flush(doc); } }); });
async function start() {
  // The key arrives after the # in the link: kewai.app/dan#<key>, or the older kewai.app/s#k=<key>.
  const k = /[#&]k=([\w-]+)/.exec(location.hash || "") || (SLUG ? /^#([\w-]{20,100})$/.exec(location.hash || "") : null);
  try {
    let oldLink = false;
    if (k && !AS) { const r = await call("POST", "api/student", { token: k[1] }); if (!r.ok && r.status !== 401) throw 0;
      oldLink = r.status === 401;
      if (r.ok && SLUG) { const j = await r.json().catch(() => ({})); if (j.slug && j.slug !== SLUG) { location.replace("/" + j.slug + location.hash); return; } }   // the address was changed since the link was sent
      if (r.ok) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} } }     // the key is not left in the address bar or the history
    const r = await call("GET", ME);
    if (r.status === 401) return gate(oldLink ? "This link has been replaced. Ask your tutor for the new one, or type your code." : "");
    if (r.status === 404 && AS) { $("#app").innerHTML = `<h1>That student isn't here any more</h1><p class="sub"><a href="./">Back to my side</a></p>`; return; }
    if (!r.ok) throw 0;
    take(await r.json());
  } catch (e) {
    $("#app").innerHTML = `<h1>Can't open this right now</h1><p class="sub">Check your connection, then try again.</p><div class="stack"><div><button class="btn" data-act="reload">Try again</button></div></div>`;
    return;
  }
  const tab = new URLSearchParams(location.search).get("tab");
  if (Object.prototype.hasOwnProperty.call(VIEWS, tab)) S.view = tab;
  else try { const at = (sessionStorage.getItem("kewai-at") || "").split("/");            // a reload comes back to the same screen
    if (Object.prototype.hasOwnProperty.call(VIEWS, at[0])) { S.view = at[0]; const id = at.slice(1).join("/"); if (at[0] === "sheets" && id && D.sheets.concat(D.hidden || []).some((x) => x.id === id)) S.sheet = id; } } catch (e) {}
  document.documentElement.lang = "en";
  document.title = D.tutor.brand || "kewai 课外";
  render();
  const dl = D.own.duolink;      // bring a connected Duolingo profile up to date, quietly
  if (dl && Date.now() - (dl.at || 0) > 3 * 3600e3) call("POST", "api/duolingo", {}).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.duo && D) { D.own.duolink = j.duo; if (S.view === "today") render(true); } }, () => {});
}
function take(j) {
  D = j; loadedAt = Date.now(); EX = null; if (D.demo) demoPill();
  D.sheets = (Array.isArray(D.sheets) ? D.sheets : []).filter((sh) => sh && typeof sh === "object");
  D.sheets.forEach((sh) => { const r = sh.review = sh.review && typeof sh.review === "object" && !Array.isArray(sh.review) ? sh.review : {};
    ["vocab", "sentences", "builds", "grammar", "practice"].forEach((k) => { if (r[k] != null) r[k] = (Array.isArray(r[k]) ? r[k] : []).filter((x) => x && typeof x === "object"); }); });
  D.ver = j.ver && typeof j.ver === "object" ? j.ver : {};
  D.hidden = D.hidden || [];
  D.own = D.own || {};
  const obj = (x) => !!x && typeof x === "object" && !Array.isArray(x), arr = (v) => (Array.isArray(v) ? v.filter(obj) : []);
  ["cards", "notes", "duo", "progress", "prefs"].forEach((k) => { if (!obj(D.own[k])) D.own[k] = {}; });
  D.own.cards.items = arr(D.own.cards.items); D.own.notes.items = arr(D.own.notes.items); D.own.duo.entries = arr(D.own.duo.entries);
  if (!obj(D.own.progress.box)) D.own.progress.box = {}; if (!obj(D.own.progress.days)) D.own.progress.days = {};
  if (!obj(D.own.duolink) || typeof D.own.duolink.user !== "string") delete D.own.duolink; else { if (!obj(D.own.duolink.days)) D.own.duolink.days = {}; D.own.duolink.courses = arr(D.own.duolink.courses); }
  const sheetOk = (sh) => Object.assign(sh, { review: obj(sh.review) ? sh.review : {}, missed: obj(sh.missed) ? sh.missed : {} });
  D.sheets = arr(D.sheets).map(sheetOk); D.hidden = arr(D.hidden).map(sheetOk);
  D.own.notes = Object.assign({ items: [] }, D.own.notes);
  D.own.prefs = Object.assign({}, D.own.prefs);
  D.replies = obj(D.replies) ? D.replies : {};
  D.own.cards = Object.assign({ items: [] }, D.own.cards);
  D.own.progress = Object.assign({ box: {}, days: {} }, D.own.progress);
  D.own.duo = Object.assign({ entries: [] }, D.own.duo);
  trad = D.student.script === "traditional";
  applyMissed();
}
/* ---------- what was missed in class ----------
   On a sheet, the tutor marks the words and sentences that didn't stick in class (app.js: missedCard). Each mark arrives
   as sheet.missed[key] = when it was marked. Here a mark sends its word or sentence back to the start: due now, first in
   today's session, then a day later, three, a week, like anything else answered wrong. A mark only counts once: what the
   student has answered since it was made stands. */
function missedMarks() {
  const out = {};
  D.sheets.forEach((sh) => Object.keys(sh.missed || {}).forEach((k) => { const t = Number(sh.missed[k]) || 0; if (t > (out[k] || 0)) out[k] = t; }));
  return out;
}
function applyMissed() {
  const box = D.own.progress.box, now = Date.now(), m = missedMarks(); let n = 0;
  Object.keys(m).forEach((k) => {
    if (m[k] > now + 864e5) return;                                    // a clock far ahead: wait until it is true
    const t = Math.min(m[k], now), b = box[k];
    if (b && (b.t || 0) >= t) return;
    box[k] = { b: 0, due: t, t }; n++;
  });
  if (n && !D.admin) keep("progress");                                 // kept, so it is the same on their other devices
}
// Marked in class and not yet known well.
const fromClass = (c) => { const b = D.own.progress.box[c.key]; return !!missedMarks()[c.key] && (!b || b.b < KNOWN); };
// Coming back to the page picks up anything the tutor changed in the meantime.
async function refresh(force) {
  const P = S.P, typing = () => /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "") && !force;
  const busy = () => unsaved() || (S.view === "practice" && S.P && S.P.i < S.P.queue.length) || !!S.imp;
  if (!D || (!force && (Date.now() - loadedAt < 15000 || Date.now() - lastSave < 5000)) || busy() || typing()) return;
  const t0 = Date.now();
  try { const r = await call("GET", ME); if (r.status === 401) { D = null; return gate(); } if (!r.ok) return;
    const j = await r.json();
    if (!D || lastSave > t0 || busy() || typing()) return;       // something changed here while the answer was on its way: keep what is on screen
    take(j); render(true); } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
function gate(msg) {
  if (window.kewaiNative && kewaiNative.widget) kewaiNative.widget(null);
  if (window.kewaiNative && kewaiNative.sync && !AS) { try { kewaiNative.sync([]); } catch (e) {} }      // no class reminders for someone who is no longer signed in here
  S.P = null; S.imp = null; S.custom = false;
  $("#tabs").hidden = true; $("#admin").hidden = true;
  if (AS) { location.replace("./"); return; }
  let nat = false; try { nat = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) {}
  const chev = `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3L5 8l5 5"/></svg>`;
  $("#app").innerHTML = `<style>.gate{max-width:420px;margin:0 auto;display:grid;gap:16px;padding:0 6px}.gate .top{display:flex;align-items:center;gap:10px;font-weight:600;font-size:17px;margin-bottom:max(12px,5vh)}.gate .top img{border-radius:8px}
    .gate .back{justify-self:start;display:inline-flex;align-items:center;gap:4px;margin:-6px 0 2px -4px;padding:6px 8px 6px 4px;font-weight:600;font-size:15px;color:var(--mut);text-decoration:none}
    .gate .hz{font-size:64px;line-height:1;color:var(--red)}.gate .py{font-size:15px;font-weight:600;color:var(--red);margin-top:6px}.gate .py i{font-style:normal;font-weight:500;color:var(--mut);margin-left:8px}
    .gate h1{font-size:28px;margin-top:6px;letter-spacing:-.01em}.gate .sub{margin:0}
    .gate #code{height:68px;width:100%;margin-top:4px;padding:0 12px;text-align:center;font-size:30px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;font-variant-numeric:tabular-nums;border:1.5px solid var(--ink);border-radius:14px;background:var(--surface);color:var(--ink);caret-color:var(--red);box-shadow:4px 4px 0 var(--ink)}
    .gate #code::placeholder{color:#D8CFBC;font-weight:500}.gate .btn.go{width:100%;min-height:56px;font-size:17px;border-radius:12px;margin-top:6px}
    .gate .err{color:#B3261E;margin:0}.gate .err:empty{display:none}.gate .help{margin:0;font-size:15px;color:var(--mut)}.gate .foot{border-top:1px solid var(--line);padding-top:16px;font-size:15px;color:var(--mut)}.gate .foot a{color:var(--ink);font-weight:600}</style>
    <div class="gate"><div class="top"><img src="${window.kewaiAccent ? kewaiAccent.icon(192) : "icons/icon-192.png?v=4"}" alt="" width="30" height="30">kewai</div>
    ${nat ? `<a class="back" href="./">${chev}Back</a>` : ""}
    <div><div class="zh hz" lang="zh" aria-hidden="true">你好</div><div class="py" aria-hidden="true">nǐ hǎo<i>hello</i></div></div>
    <h1>Enter your code</h1><p class="sub">Your tutor gave you eight letters and numbers. You only type them once on this ${nat ? "phone" : "device"}.</p>
    <input id="code" aria-label="Your code" placeholder="XXXX-XXXX" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12">
    <button class="btn go" data-act="code">Open my side</button><p class="err" role="alert">${esc(msg || "")}</p>
    <p class="help">No code yet? Ask your tutor, or open the link they sent you.</p>
    <p class="foot">Are you the tutor? <a href="./?tutor">Sign in here</a></p></div>`;
  const box = $("#code");
  // Shown as two groups of four, the way the tutor sees it; the dash is added while typing and ignored by the server.
  box.addEventListener("input", () => { const v = box.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); box.value = v.length > 4 ? v.slice(0, 4) + "-" + v.slice(4) : v; });
}
// A refused code stays in the box, selected, so one wrong letter can be fixed without typing all eight again.
function codeSays(msg) { const box = $("#code"), err = $(".gate .err"); if (!box || !err) return gate(msg); err.textContent = msg; box.focus(); try { box.select(); } catch (e) {} }
async function useCode() {
  const code = ($("#code").value || "").trim(); if (!code) return codeSays("Type your code first.");
  try {
    const r = await call("POST", "api/student", { code });
    if (r.ok) { const j = await r.json().catch(() => ({})); location.replace("/" + (j.slug || "s")); return; }
    codeSays(r.status === 429 ? "Too many tries. Wait 15 minutes, then try again." : r.status === 401 ? "That code isn't right. Check it with your tutor." : "That didn't work just now. Try again in a minute.");
  } catch (e) { codeSays("No connection. Check the internet and try again."); }
}

/* ---------- words ---------- */
function deck() {
  const seen = {}, out = [];
  D.sheets.forEach((sh) => ((sh.review && sh.review.vocab) || []).forEach((v) => {
    const h = String(v.hanzi || "").trim() || String(v.pinyin || "").trim(); if (!h || seen[h]) return;
    seen[h] = 1; out.push(Object.assign({ key: "w:" + h, m: v.meaning || "", from: (sh.review.title || "") }, face(String(v.hanzi || "").trim(), v.pinyin || "")));
  }));
  D.own.cards.items.forEach((c) => { if (!c.h || seen[c.h]) return; seen[c.h] = 1; out.push(Object.assign({ key: "w:" + c.h, m: c.m || "", mine: true }, face(c.h, c.p || ""))); });
  return out;
}
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const boxOf = (c) => D.own.progress.box[c.key];
const isDue = (c) => { const b = boxOf(c); return !b || b.due <= Date.now(); };
const known = (cs) => cs.filter((c) => (boxOf(c) || {}).b >= KNOWN).length;
function streak() {
  const days = D.own.progress.days; let n = 0; const d = new Date();
  if (!days[iso(d)]) d.setDate(d.getDate() - 1);
  while (days[iso(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function nextBack(cs) {
  const t = Math.min(...cs.map((c) => (boxOf(c) || {}).due || 0).filter((x) => x > Date.now()));
  if (!isFinite(t)) return "";
  const n = Math.round((new Date(t).setHours(0, 0, 0, 0) - startOfDay()) / 864e5);
  return n <= 1 ? "tomorrow" : "in " + n + " days";
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function say(t, p) { if (CJKRE.test(String(t || ""))) kewaiSay(t, trad ? "zh-TW" : "zh-CN", p); }      // the Chinese voice reads characters, never pinyin
// For a student who does not read characters, a word is shown as its pinyin (with tone numbers if they chose that);
// the characters stay with it only so it can be read aloud and so its practice record keeps one name.
const noZh = () => kewaiNoZh(D && D.student && D.student.pinyin);
const face = (h, p) => (noZh() && p ? { h: D.student.pinyin === "numbers" ? kewaiTones(p) : p, p: "", say: h } : h ? { h, p: p || "", say: h } : { h: D.student.pinyin === "numbers" ? kewaiTones(p) : p, p: "", say: "" });
const canSay = kewaiSay.cloud || ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window);

/* ---------- the sheet, as the tutor sent it ---------- */
function sheetHtml(sh) {
  const r = Object.assign({ title: "", note: "", vocab: [], sentences: [], grammar: [], practice: [], homework: "" }, sh.review), s = D.student, st = D.tutor;
  const L = trad ? { w: "生詞", s: "句子", g: "語法", p: "練習", h: "作業" } : { w: "生词", s: "句子", g: "语法", p: "练习", h: "作业" };
  const wordPy = s.pinyin !== "none" && !kewaiNoZh(s.pinyin), linePy = s.pinyin === "all";
  // A line written without characters still shows: its pinyin stands where the characters would be (and is not read aloud by the Chinese voice).
  const head = (e) => kewaiLine(e, s.pinyin);
  const sayAt = (t) => (CJKRE.test(String(t || "")) ? ` data-say="${esc(t)}"` : "");
  const ln = (e) => `<div class="ln"><p class="zh"${sayAt(e.say)}>${esc(e.hanzi)}</p>${linePy && e.pinyin ? `<p class="py">${esc(e.pinyin)}</p>` : ""}${e.meaning ? `<p class="en">${esc(e.meaning)}</p>` : ""}</div>`;
  const h2 = (zh, en) => `<h2>${kewaiNoZh(s.pinyin) ? "" : `<span class="zh">${zh}</span>`}<span>${en}</span></h2>`;
  const arr = (x) => (Array.isArray(x) ? x : []);
  const vocab = arr(r.vocab).map(head).filter((v) => v.hanzi || v.meaning), sents = arr(r.sentences).map(head).filter((x) => x.hanzi || x.meaning), gram = arr(r.grammar).filter((g) => g.pattern || g.explanation), prac = arr(r.practice).filter((p) => p.prompt);
  let b = `<div class="sheet" style="--ac:${accentOf(st.accent)}" data-voice="${trad ? "zh-TW" : "zh-CN"}"><header class="top">`;
  if (st.brand) b += `<p class="brand">${esc(st.brand)}</p>`;
  b += `<h1>${esc(r.title || "Class review")}</h1><p class="meta">${s.name ? `<span>${esc(s.name)}</span>` : ""}<span>${esc(zhDate(sh.date))}</span></p></header>`;
  b += `<div class="tools">${wordPy ? `<button type="button" data-t="py" data-label="pinyin">Hide pinyin</button>` : ""}<button type="button" data-t="en" data-label="meanings">Hide meanings</button>${vocab.length ? `<button type="button" data-t="cards">Flip through the words</button>` : ""}</div>`;
  if (r.note) b += `<p class="note">${esc(r.note).replace(/https?:\/\/[^\s<]+/g, (u) => { let tail = "";      // punctuation and quote marks after an address are not part of it
      for (;;) { const m = /(&quot;|&#0?39;|&#x27;|&gt;|&lt;|[.,;:!?)'"\]])$/.exec(u); if (!m) break; tail = m[1] + tail; u = u.slice(0, -m[1].length); }
      return /^https?:\/\/[^&]/.test(u) ? `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>${tail}` : u + tail; })}</p>`;
  if (vocab.length) b += `<section>${h2(...kewaiWordHead(sh, trad))}<table>${vocab.map((v) => `<tr data-w="${esc(v.hanzi)}" data-p="${wordPy ? esc(v.pinyin) : ""}" data-m="${esc(v.meaning)}"><td class="w zh"${sayAt(v.say)}>${esc(v.hanzi)}</td>${wordPy ? `<td class="p">${esc(v.pinyin)}</td>` : ""}<td class="m"><span>${esc(v.meaning)}</span>${v.note ? `<span class="wn">${esc(v.note)}</span>` : ""}</td></tr>`).join("")}</table></section>`;
  if (sents.length) b += `<section>${h2(L.s, "Sentences")}<div class="lines">${sents.map(ln).join("")}</div></section>`;
  const builds = arr(r.builds).map((x) => kewaiBuild(x, s.pinyin)).filter((B) => B.parts.length);
  if (builds.length) b += `<section>${h2("句型", "Build a sentence")}${builds.map((B) => `<div class="bd">${B.order ? `<p class="bdorder">${esc(B.order)}</p>` : ""}<div class="bdrow">${B.parts.map((p) => `<div class="bp"><p class="zh"${sayAt(p.say)}>${esc(p.hanzi)}</p>${wordPy && p.pinyin ? `<p class="py">${esc(p.pinyin)}</p>` : ""}${p.label ? `<p class="lb">${esc(p.label)}</p>` : ""}</div>`).join("")}</div><div class="ln whole"><p class="zh"${sayAt(B.say)}>${esc(B.hanzi)}</p>${wordPy && B.pinyin ? `<p class="py">${esc(B.pinyin)}</p>` : ""}${B.meaning ? `<p class="en">${esc(B.meaning)}</p>` : ""}</div></div>`).join("")}</section>`;
  if (gram.length) b += `<section>${h2(L.g, "Grammar")}${gram.map((g) => `<div class="g"><p class="pat">${esc(g.pattern)}</p><p class="ex">${esc(g.explanation)}</p><div class="lines">${arr(g.examples).map(head).filter((e) => e && (e.hanzi || e.meaning)).map(ln).join("")}</div></div>`).join("")}</section>`;
  if (prac.length) b += `<section>${h2(L.p, "Practice")}<ol>${prac.map((p) => `<li><p>${esc(p.prompt)}</p>${p.answer ? `<details><summary>Answer</summary><p>${esc(p.answer)}</p></details>` : ""}</li>`).join("")}</ol></section>`;
  if (r.homework) b += `<section>${h2(L.h, "Before next class")}<p class="hw">${esc(r.homework)}</p></section>`;
  if (st.signoff) b += `<p class="sign">${esc(st.signoff)}</p>`;
  return b + `</div>`;
}

/* ---------- exercises: what there is to practise ---------- */
const MODES = [
  { id: "cards", t: "Flashcards", d: "Flip each card and mark yourself." },
  { id: "choose", t: "Pick the answer", d: "Four choices for every word." },
  { id: "listen", t: "Listen", d: "Hear a word, then find its characters." },
  { id: "type", t: "Type the pinyin", d: "See the characters and type how they sound." },
  { id: "match", t: "Match pairs", d: "Pair each word with its meaning." },
  { id: "build", t: "Build the sentence", d: "Put sentences from class back in order." }
];
function tilesOf(h, words, py) {
  /* The tutor's pinyin already shows where the words are ("Wǒ yào yì bēi"), so follow its spacing; then join pieces back into
     any word the tutor taught whole (地铁 + 站, 在 + 哪儿). Only when the pinyin doesn't line up, ask the phone's own word-splitter. */
  // A name or number in Latin letters (H-E-B, iPhone, 15) is one piece, never a tile per letter.
  const LAT = /[A-Za-z0-9]+(?:[-'’.&][A-Za-z0-9]+)*/, isLat = (u) => /^[A-Za-z0-9]/.test(u), bare = (u) => u.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  const chars = h.match(new RegExp(LAT.source + "|[\\p{L}\\p{N}]", "gu")) || [], known = new Set((words || []).filter((w) => [...w].length > 1));
  const join = (t) => { const out = []; for (let i = 0; i < t.length;) { let j = t.length; for (; j > i + 1; j--) if (known.has(t.slice(i, j).join(""))) break; out.push(t.slice(i, j > i + 1 ? j : i + 1).join("")); i = j > i + 1 ? j : i + 1; } return out; };
  let parts = [], at = 0, lat = "";
  for (const w of String(py || "").split(/[^\p{L}\p{M}\p{N}'’]+/u).filter(Boolean)) {
    const flat = w.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (chars[at] && isLat(chars[at])) {                     // the pinyin line spells the name the same way: step over it whole
      lat += flat.replace(/[^a-z0-9]/g, ""); const need = bare(chars[at]);
      if (lat === need) { parts.push(chars[at]); at++; lat = ""; continue; }
      if (need.startsWith(lat)) continue;
      at = -1; break;
    }
    let n = flat.split(/['’]/).reduce((a, x) => a + (x.match(/[aeiouv]+/g) || []).length, 0);
    if (/r$/.test(flat) && /[儿兒]/.test(chars[at + n] || "")) n++;
    if (!n) { at = -1; break; }
    parts.push(chars.slice(at, at + n).join("")); at += n;
  }
  if (at === chars.length && parts.length && !lat) return join(parts);
  let sg = null; try { sg = new Intl.Segmenter(trad ? "zh-Hant" : "zh-Hans", { granularity: "word" }); } catch (e) { sg = null; }
  const zhOnly = (t) => (!t ? [] : sg ? [...sg.segment(t)].filter((x) => x.isWordLike).map((x) => x.segment) : [...t].filter((ch) => /[\p{L}\p{N}]/u.test(ch)));
  const loose = (t) => [].concat(...t.split(new RegExp("(" + LAT.source + ")")).map((x, i) => (i % 2 ? [x] : zhOnly(x))));
  const list = [...known].sort((a, b) => b.length - a.length); let gap = ""; parts = [];
  for (let i = 0; i < h.length;) { const w = list.find((k) => k.length < h.length && h.startsWith(k, i)); if (w) { parts.push(...loose(gap), w); gap = ""; i += w.length; } else { gap += h[i]; i++; } }
  parts.push(...loose(gap));
  return parts.length < 3 ? join(chars) : parts;
}
function sentences() {
  const seen = {}, out = [], arr = (x) => (Array.isArray(x) ? x : []);
  const words = []; D.sheets.forEach((sh) => arr(sh.review && sh.review.vocab).forEach((v) => { const w = String((v && v.hanzi) || "").trim(); if (w && !/[^\p{L}\p{N}]/u.test(w)) words.push(w); }));
  const add = (e) => {
    const zh = String((e && e.hanzi) || "").trim(), py = String((e && e.pinyin) || "").trim(), byEar = (noZh() || !zh) && !!py;
    const h = zh || py; if (!h || seen[h] || !e.meaning) return;
    // By ear, the pieces are the pinyin words as the tutor spaced them.
    const shown = byEar ? face(zh, py).h : h;
    const tiles = byEar ? shown.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean) : tilesOf(h, words, e.pinyin);
    if (tiles.length < 3 || tiles.length > 12) return;
    seen[h] = 1; out.push({ key: "s:" + h, h: shown, p: byEar ? "" : e.pinyin || "", m: e.meaning, tiles, say: zh });
  };
  D.sheets.forEach((sh) => { const r = sh.review || {}; arr(r.sentences).forEach(add); arr(r.grammar).forEach((g) => arr(g && g.examples).forEach(add));
    arr(r.builds).forEach((x) => { const B = kewaiBuild(x, D.student.pinyin), tiles = B.parts.map((p) => p.hanzi);      // the tutor's own cut is the best one
      if (!B.meaning || tiles.length < 3 || tiles.length > 12 || seen[B.hanzi]) return; seen[B.hanzi] = 1; out.push({ key: "s:" + (B.say || B.hanzi), h: B.hanzi, p: B.pinyin, m: B.meaning, tiles, say: B.say }); }); });
  return out;
}
// Sentences come back too. One that was built wrong, or marked as missed in class, is due at once; one built right rests
// a day, then three, then a week. A sentence never practised is not "due": today's session offers one of those at a time.
const SENT = 3;
function dueSentences() {
  const box = D.own.progress.box, now = Date.now();
  return sentences().filter((c) => { const b = box[c.key]; return b && b.due <= now; }).sort((a, b) => box[a.key].b - box[b.key].b || box[a.key].due - box[b.key].due);
}
// A word missed in class is also met inside a sentence: the one from their sheets with that word in it that they have gone longest without.
function sentenceWith(c, not) {
  const box = D.own.progress.box, w = String(c.say || c.h || "");
  if (!CJKRE.test(w)) return null;
  return sentences().filter((s) => !not[s.key] && String(s.say || s.h).indexOf(w) >= 0).sort((a, b) => ((box[a.key] || {}).t || 0) - ((box[b.key] || {}).t || 0))[0] || null;
}
const sessionLine = (w, s) => (w && s ? WORDS(w) + ", " + s + (s === 1 ? " sentence" : " sentences") : s ? s + (s === 1 ? " sentence" : " sentences") : WORDS(w));
function sheetWords(id) {
  const sh = D.sheets.find((x) => x.id === id), seen = {}, out = [];
  ((sh && sh.review && sh.review.vocab) || []).forEach((v) => { const h = String(v.hanzi || "").trim() || String(v.pinyin || "").trim(); if (!h || seen[h]) return; seen[h] = 1; out.push(Object.assign({ key: "w:" + h, m: v.meaning || "" }, face(String(v.hanzi || "").trim(), v.pinyin || ""))); });
  return out;
}
function fixSrc() {
  const cs = deck(), ok = S.src === "all" || (S.src === "due" && cs.some(isDue)) || (S.src === "mine" && cs.some((c) => c.mine)) || (S.src.slice(0, 2) === "s:" && sheetWords(S.src.slice(2)).length);
  if (!ok) S.src = cs.some(isDue) ? "due" : "all";
}
function pool() {
  const cs = deck();
  if (S.src === "due") return cs.filter(isDue);
  if (S.src === "mine") return cs.filter((c) => c.mine);
  if (S.src.slice(0, 2) === "s:") return sheetWords(S.src.slice(2));
  return cs;
}
const hasVoice = () => canSay && kewaiSay.zh() !== false;          // there is a Mandarin voice to listen to (unknown counts as yes)
const fit = (mode, cs) => (mode === "listen" ? cs.filter((c) => CJKRE.test(c.say == null ? c.h : c.say)) : mode === "type" ? cs.filter((c) => plain(c.p)) : mode === "choose" || mode === "match" ? cs.filter((c) => c.m) : cs);
function canDo(mode, cs) {
  if (mode === "build") return sentences().length > 0;
  const n = fit(mode, cs).length, all = deck();
  if (!n) return false;
  if (mode === "choose") return all.filter((c) => c.m).length >= 4;
  if (mode === "listen") return hasVoice() && all.length >= 4;
  if (mode === "match") return n >= 3;
  return true;
}
function options(c, f) {
  const P = S.P; if (P.optsI === P.i) return P.opts;
  const listen = P.queue[P.i] && P.queue[P.i].kind === "listen", seen = {}, o = [c]; seen[c[f]] = 1;
  // A wrong choice must be tellable from the right one: no word that sounds the same when listening, none that means the same when picking characters.
  const clash = (x) => (listen && plain(x.p) && plain(x.p) === plain(c.p)) || (f === "h" && c.m && x.m && x.m.trim().toLowerCase() === c.m.trim().toLowerCase());
  shuffle(deck().filter((x) => x.key !== c.key && x[f] && !clash(x))).some((x) => { if (seen[x[f]]) return false; seen[x[f]] = 1; o.push(x); return o.length === 4; });
  P.opts = shuffle(o); P.optsI = P.i; return P.opts;
}
const plain = (t) => String(t || "").toLowerCase().replace(/ɑ/g, "a").replace(/ɡ/g, "g").normalize("NFD").replace(/ü/g, "v").replace(/[̀-ͯ]/g, "").replace(/v/g, "u").replace(/[^a-z]/g, "");
const pinyinOk = (typed, p) => { const t = plain(typed); return !!t && (t === plain(p) || String(p).split(/[\/,;，；(（]|\s+or\s+/i).some((x) => plain(x) === t)); };
const ago = (t) => { const n = Math.round((startOfDay() - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n <= 0 ? "today" : n === 1 ? "yesterday" : n + " days ago"; };
function duoGain(d) {
  const ks = Object.keys(d.days || {}).sort(), cut = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), k = ks.find((x) => x >= cut);
  return !k || k === ks[ks.length - 1] ? null : Math.max(0, d.xp - d.days[k]);
}
const duoFigs = (dl) => { const g = duoGain(dl); return `<div class="fig"><div><b>${num(dl.streak)}</b><span>day streak</span></div><div><b>${num(dl.zh != null ? dl.zh : dl.xp)}</b><span>${dl.zh != null ? "XP in Chinese" : "XP in total"}</span></div>${g != null ? `<div><b>+${num(g)}</b><span>XP this week</span></div>` : ""}</div>`; };

/* ---------- views ---------- */
function vToday() {
  const cs = deck(), due = cs.filter(isDue), last = D.sheets[0], st = streak(), kn = known(cs), days = D.own.progress.days, dl = D.own.duolink;
  const dS = dueSentences(), nW = Math.min(TODAY, due.length), nS = Math.min(SENT, dS.length), nC = todaysWords().slice(0, TODAY).filter(fromClass).length + dS.slice(0, SENT).filter(fromClass).length;
  const who = String(D.tutor.name || "").trim().split(/\s+/)[0], marked = nC ? `<p class="small" id="from-class">${who ? esc(who) : "Your tutor"} marked ${nC} of these in class to go over again. They come first.</p>` : "";
  const head = `<h1><span class="zh">${esc(D.student.name || "")}${D.student.name ? "，" : ""}你好</span></h1>`, C = {};
  let h = "";
  if (!cs.length && !dS.length) h += `<div class="box"><h2>No words yet</h2><p class="mut">Words from your class sheets show up here to practise. You can also add your own under On my own.</p></div>`;
  else if ((due.length || dS.length) && doneToday()) h += `<div class="box"><p class="small mut">Today's session</p><h2>Done for today</h2><p class="mut">${doneLine()} The rest will wait for tomorrow.</p><div class="row"><button class="btn plain" data-act="go">${nW + nS} more if you like</button><button class="btn plain" data-act="tab" data-id="practice">Practise another way</button></div></div>`;
  else if (due.length || dS.length) h += `<div class="box due"><p class="small mut">Today's session</p><p class="big">${sessionLine(nW, nS)}</p>${marked}<p>About ${mins(nW + 2 * nS)} minutes.${due.length > TODAY ? ` ${due.length - TODAY} more are waiting after these, with no rush.` : ""}</p><div class="row"><button class="btn go" data-act="go">Start</button><button class="btn plain" data-act="tab" data-id="practice">Practise another way</button></div></div>`;
  else h += `<div class="box"><h2>All caught up</h2><p class="mut">Nothing to review today.${nextBack(cs) ? " The next words come back " + nextBack(cs) + "." : ""}</p><div><button class="btn plain" data-act="tab" data-id="practice">Practise anyway</button></div></div>`;
  C.due = h; h = "";
  { const nc = nextClass();
    if (nc) { const d = nc.at, same = iso(d) === today(), tom = iso(d) === iso(new Date(Date.now() + 864e5)), DAYN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), link = nc.where !== "person" && /^https:\/\/\S+$/.test(nc.place);
      C.class = `<div class="box"><p class="small mut">Next class</p><h2>${same ? "Today" : tom ? "Tomorrow" : DAYN[d.getDay()] + " " + d.getDate() + " " + MON[d.getMonth()]} at ${esc(time)}</h2>
        <p>${nc.where === "person" ? "In person" + (nc.place ? " at " + esc(nc.place) : "") : /^\s*face\s?time\b/i.test(nc.place || "") ? "On FaceTime" : "Online"}, ${nc.mins} minutes${nc.other ? `<span class="mut small"> (shown in your local time)</span>` : ""}</p>
        <div class="row">${link ? `<a class="btn" href="${esc(nc.place)}" target="_blank" rel="noopener noreferrer">Join the class</a>` : nc.where === "person" && nc.place ? `<button class="btn plain" data-act="map" data-id="${esc(nc.place)}">Open in Maps</button>` : ""}${calLink()}</div></div>`; } }
  if (cs.length) {
    const wk = [], DAY = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); wk.push(d); }
    const n = wk.filter((d) => days[iso(d)]).length;
    h += `<div class="box"><div class="week" role="img" aria-label="Practised on ${n} of the last 7 days">${wk.map((d, i) => `<span class="${days[iso(d)] ? "on" : ""}${i === 6 ? " now" : ""}"><i></i>${DAY[d.getDay()]}</span>`).join("")}</div>
      <p class="small mut">${st ? "Practised " + st + (st === 1 ? " day" : " days") + " in a row." : "Practise today to start a run."}</p>
      <div class="bar" aria-hidden="true"><i style="width:${Math.round(100 * kn / cs.length)}%"></i></div><p class="small mut">${kn} of ${cs.length} words known well</p></div>`;
  }
  C.week = h; h = "";
  if (last) {
    h += `<div class="box"><p class="small mut">${last.extra ? "New from your tutor" : "Latest class"}, ${esc(nice(last.date))}</p><h2>${esc(bare(last.review.title) || "Class review")}</h2>`;
    if (last.extra && last.review.note) h += `<p class="pre">${esc(String(last.review.note).slice(0, 160))}${String(last.review.note).length > 160 ? "…" : ""}</p>`;
    if (last.review.homework) h += `<p class="small mut" style="margin-top:6px">Before next class</p><p class="pre">${esc(last.review.homework)}</p>`;
    if (last.review.homework) { const sent = D.own.notes.items.filter((n) => n.kind === "hw" && n.sheet === last.id);
      h += `${sent.map((n) => `<div class="note"><span class="grow"><span class="small mut">You sent, ${esc(nice(n.date))}</span><p>${esc(n.text)}</p>${replyHtml(n)}</span></div>`).join("")}
        ${D.admin ? "" : `<details><summary>${sent.length ? "Send something more" : "Want to send your answer? Only if you like"}</summary><textarea id="n-hw" rows="3" aria-label="Your answer"></textarea><div style="margin-top:8px"><button class="btn plain" data-act="note" data-id="hw:${esc(last.id)}">Send to my tutor</button></div></details>`}`; }
    h += `<div class="row"><button class="btn" data-act="sheet" data-id="${esc(last.id)}">Open the sheet</button>${sheetWords(last.id).length ? `<button class="btn plain" data-act="sheet-practice" data-id="${esc(last.id)}">Practise its words</button>` : ""}</div></div>`;
  } else h += `<div class="box"><h2>No class sheets yet</h2><p class="mut">Your review sheets will appear here after class.</p></div>`;
  C.latest = h; h = "";
  if (dl) h += `<div class="box"><h2>Duolingo</h2>${duoFigs(dl)}</div>`;
  else h += `<div class="box"><h2>Use Duolingo too?</h2><p class="mut">Connect it and your streak shows up here.</p><div><button class="btn plain" data-act="tab" data-id="mine">Connect Duolingo</button></div></div>`;
  C.duo = h;
  C.talk = talkBox();
  if (cs.length) { const full = cs.filter((c) => c.m), from = full.length ? full : cs, w = from[Math.floor(startOfDay() / 864e5) % from.length];
    C.word = `<div class="box"><p class="small mut">Word of the day</p><p class="zh" lang="zh" style="font-size:54px;line-height:1.15">${esc(w.h)}</p><p><span style="color:var(--red)">${esc(w.p)}</span> ${esc(w.m)}</p>${canSay ? `<div><button class="say" data-act="say-word" data-id="${esc(w.say || w.h)}">Listen</button></div>` : ""}</div>`; }
  const P = homePrefs(), nr = D.admin ? [] : newReplies();
  // A new message from the tutor goes first, open, and stays there for this visit once read; otherwise Messages is a folded row in its place.
  const top = !D.admin && (talkNew().length > 0 || S.talkTop); if (top) { S.talkTop = true; C.talk = talkBox(true); }
  const said = nr.length ? `<div class="box said"><h2>Your tutor replied</h2>${nr.slice(0, 3).map((n) => `<div><p class="small mut">You wrote: ${esc(String(n.text).slice(0, 80))}${String(n.text).length > 80 ? "…" : ""}</p>${replyHtml(n)}</div>`).join("")}<div><button class="btn plain" data-act="replies-seen">OK</button></div></div>` : "";
  const ask = newsAsk();
  // A first visit, before any sheet or word: a welcome that shows what this page will be, in place of a row of empty boxes.
  if (!cs.length && !last && !S.custom) { const nz = noZh(), nums = D.student.pinyin === "numbers", py = nums ? kewaiTones("huānyíng") : "huānyíng", who = String(D.student.name || "").trim().split(/\s+/)[0];
    const n = (zh, d) => `<i aria-hidden="true">${nz ? d : zh}</i>`;
    return (said || top || ask ? `<div class="stack">${ask}${top ? C.talk : ""}${said}</div>` : "") + `<div class="box due hello"><div class="hw" lang="zh">${nz ? `<b class="py">${esc(py)}</b>` : `<b class="zh">欢迎</b>`}</div>
        <div class="ht"><p class="small mut">Your first word${nz ? "" : `: <span style="color:var(--red)">${esc(py)}</span>`}, welcome</p><h1>${who ? "Welcome, " + esc(who) : "Welcome"}</h1>
          <p>This is your own page${D.tutor.brand ? " from " + esc(D.tutor.brand) : " for Mandarin"}. After each class, your sheet and new words land here, ready to pick up where we left off.</p>
          ${canSay ? `<div><button class="say" data-act="say-word" data-id="欢迎">Listen</button></div>` : ""}</div></div>
      <div class="stack${C.class ? " home first" : ""}">${C.class || ""}
        <div class="box"><h2>How it works</h2>
          <div class="step">${n("一", 1)}<div><b>After each class, a review sheet</b><p class="mut">The words, sentences and notes from that lesson, under Sheets.</p></div></div>
          <div class="step">${n("二", 2)}<div><b>A few minutes of practice a day</b><p class="mut">Words from your sheets come back here just before you'd forget them.</p></div></div>
          <div class="step">${n("三", 3)}<div><b>Your own words, too</b><p class="mut">Heard something outside class? Add it and it joins your practice.</p><div style="margin-top:8px"><button class="btn plain" data-act="tab" data-id="mine">Add a word</button></div></div></div></div>${top ? "" : C.talk}</div>
      ${dl ? "" : `<p class="small mut" style="margin-top:16px">Use Duolingo too? <button class="back" style="padding:0;min-height:0;text-decoration:underline;color:inherit" data-act="tab" data-id="mine">Connect it</button> and your streak shows here.</p>`}`; }
  if (S.custom) return head + `<p class="sub">Drag to put your Home in the order you like, and hide what you don't use. It's the same on your phone and your laptop.</p><div style="margin:12px 0"><button class="btn go" data-act="custom">Done</button></div><div class="stack" id="hlist">${P.order.map((k) => { const off = P.hidden.indexOf(k) >= 0;
      return `<div class="box hrow" data-k="${k}" style="${off ? "opacity:.55" : ""}"><button class="grip" aria-label="Move ${HOME[k]}. Drag, or use the up and down arrow keys.">⠿</button><b class="grow">${HOME[k]}</b><button class="btn plain" data-act="home-hide" data-id="${k}" style="min-width:76px">${off ? "Show" : "Hide"}</button></div>`; }).join("")}</div>
`;
  return head + (said || top || ask ? `<div class="stack">${ask}${top ? C.talk : ""}${said}</div>` : "") + `<div class="stack home">${P.order.filter((k) => C[k] && P.hidden.indexOf(k) < 0 && !(top && k === "talk")).map((k) => C[k]).join("")}</div><p style="margin-top:14px"><button class="back" data-act="custom">Customise this page</button></p>`;
}
// The student's next class. The tutor types class times on her own clock, so each one is worked out in her time zone
// and then shown in the student's.
function wallToInstant(date, time, tz) {
  const [y, mo, da] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number), guess = Date.UTC(y, mo - 1, da, h, mi);
  if (!tz) return new Date(y, mo - 1, da, h, mi);
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
    const off = (t) => { const p = {}; f.formatToParts(new Date(t)).forEach((x) => { p[x.type] = +x.value; }); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
    let t = guess - off(guess); t = guess - off(t);
    return new Date(t);
  } catch (e) { return new Date(y, mo - 1, da, h, mi); }
}
function nextClass() { return comingClasses()[0] || null; }
function comingClasses() {
  const c = D.classes; if (!c || typeof c !== "object") return [];
  // A class every second or fourth week counts from its first day.
  const no = (k) => { const p = String(k).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5); };
  const everyOk = (x, date) => { const e = +x.every === 2 || +x.every === 4 ? +x.every : 1; if (e === 1 || !/^\d{4}-\d{2}-\d{2}$/.test(x.since || "")) return true;
    const a = no(x.since), first = a + ((x.day - new Date(a * 864e5).getUTCDay() + 7) % 7); return (no(date) - first) % (7 * e) === 0; };
  const tz = c.tz || "", now = Date.now(), skips = Array.isArray(c.skips) ? c.skips : [], out = [];
  let base = new Date();
  try { if (tz) { const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(base).forEach((x) => { p[x.type] = +x.value; }); base = new Date(p.year, p.month - 1, p.day); } } catch (e) {}
  for (let n = 0; n < 60; n++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n), date = iso(d);
    (Array.isArray(c.slots) ? c.slots : []).forEach((x) => { if (x.day === d.getDay() && (!x.since || x.since <= date) && (!x.until || date <= x.until) && everyOk(x, date) && skips.indexOf(date) < 0) out.push(Object.assign({ date }, x, c.spots && typeof c.spots[date] === "string" && c.spots[date] ? { place: c.spots[date] } : {})); });
    (Array.isArray(c.extras) ? c.extras : []).forEach((x) => { if (x.date === date) out.push(x); });
    if (out.length > 30) break;
  }
  let local = ""; try { local = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
  const all = out.map((x) => Object.assign({}, x, { at: wallToInstant(x.date, x.time, tz) })).filter((x) => +x.at + x.mins * 60000 > now).sort((a, b) => a.at - b.at);
  return all.map((x) => Object.assign(x, { other: !!(tz && local && tz !== local) }));
}
// Class reminders on the phone app follow the class times, whenever those change.
function syncReminders() {
  if (!window.kewaiNative || !kewaiNative.reminders || !D || D.admin) return;
  if (kewaiNative.news) kewaiNative.news("student");
  kewaiNative.sync(comingClasses().map((x) => ({ at: x.at, title: "Chinese class at " + x.at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), body: x.where === "person" ? "In person" + (x.place ? " at " + x.place : "") : "Online" })));
}
// The home-screen widget on the phone app: the coming classes and how many words are ready.
function syncWidget() {
  if (!window.kewaiNative || !kewaiNative.widget || !D || D.admin) return;
  // A few short words for the widget to show: ones that are due first, and only ones with a meaning.
  const dk = deck(), short = (c) => c.m && c.h.length <= 5, pick = dk.filter((c) => short(c) && isDue(c)).concat(dk.filter((c) => short(c) && !isDue(c))).slice(0, 10);
  kewaiNative.widget({ side: "student", ready: dk.filter(isDue).length, trad, words: pick.map((c) => ({ h: c.h, p: String(c.p).slice(0, 40), m: String(c.m).slice(0, 40) })),
    classes: comingClasses().slice(0, 12).map((x) => ({ at: +x.at, end: +x.at + x.mins * 60000, title: "Chinese class", sub: x.where === "person" ? (x.place || "In person") : "Online" })) });
}
// What the tutor said back to one of the student's notes.
const replyHtml = (n) => { const r = D.replies[String(n.id).slice(0, 40)]; return !r ? "" : r.text ? `<p class="reply"><b>Your tutor:</b> ${esc(r.text)}</p>` : r.seen ? `<p class="reply mut small">Seen by your tutor</p>` : ""; };
const newReplies = () => D.own.notes.items.filter((n) => { const r = D.replies[String(n.id).slice(0, 40)]; return r && r.text && r.at > (D.own.prefs.replySeen || 0); });
// Messages sits last and folded: the page leads with the student's own classes and words. A new message from the tutor
// lifts it, open, to the top instead (see vHome).
const HOME = { due: "Today's session", class: "Next class", week: "My week", latest: "Latest from class", word: "Word of the day", duo: "Duolingo", talk: "Messages" };
// The order Home had when Messages came first. Saving prefs for other reasons wrote it down without the student choosing
// it, so an order exactly like this one is not theirs and the new default applies; one they rearranged is kept.
const OLD_HOME = ["talk", "due", "class", "week", "latest", "word", "duo"];
// Messages with the tutor (api/_talk.js). In the thread "me" is the tutor and "them" this student.
const talkItems = () => (Array.isArray(D.talk) ? D.talk : []).filter((x) => x && typeof x === "object" && typeof x.text === "string");
const talkNew = () => talkItems().filter((x) => x.by === "me" && (Number(x.at) || 0) > (Number(D.own.prefs.talkSeen) || 0));
function talkBox(open) {
  const items = talkItems(), fresh = talkNew(), shown = S.talkAll ? items : items.slice(-4), tut = D.tutor.name || "Your tutor";
  if (!open && !S.talkOpen) { const last = items[items.length - 1], line = last ? (last.by === "me" ? tut + ": " : "You: ") + String(last.text).replace(/\s+/g, " ").slice(0, 90) : D.admin ? "Nothing yet." : "Write to " + tut + " here.";
    return `<div class="box" id="talk"><button class="fold" data-act="talk-open" aria-expanded="false"><span class="grow"><b>Messages</b><span class="small mut">${esc(line)}</span></span><span aria-hidden="true">›</span></button></div>`; }
  const at = (ms) => { const d = new Date(ms); return isNaN(d) ? "" : when(ms) + ", " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };
  setTimeout(() => { const l = document.querySelector("#talk .talk"); if (l && !S.talkAll) l.scrollTop = l.scrollHeight; }, 0);      // newest in view
  if (fresh.length && !D.admin) setTimeout(() => { D.own.prefs.talkSeen = Math.max(...items.map((x) => Number(x.at) || 0)); const P = homePrefs(); D.own.prefs.order = P.order; D.own.prefs.hidden = P.hidden; keep("prefs", true); }, 1500);
  return `<div class="box${fresh.length ? " said" : ""}" id="talk"><h2>${fresh.length ? "New message from your tutor" : "Messages"}</h2>
    ${items.length ? `${items.length > shown.length ? `<div><button class="back" data-act="talk-all">Show ${items.length - shown.length} earlier</button></div>` : ""}<div class="talk">${shown.map((x) => `<div class="tm ${x.by === "me" ? "them" : "me"}"><div class="tb">${esc(x.text)}</div><div class="tw">${x.by === "me" ? esc(tut) : "You"}${at(x.at) ? ", " + esc(at(x.at)) : ""}</div></div>`).join("")}</div>`
      : `<p class="mut">Questions about classes, times or paying? Write to ${esc(D.tutor.name || "your tutor")} here.</p>`}
    ${D.admin ? `<p class="small mut">What they write here comes to you in kewai.</p>` : `<textarea id="t-text" rows="2" maxlength="4000" aria-label="Message to your tutor" placeholder="Write to your tutor"></textarea><div style="margin-top:8px"><button class="btn plain" data-act="talk-send"${S.talking ? " disabled" : ""}>${S.talking ? "Sending…" : "Send"}</button></div>`}</div>`;
}
// In the iPhone app, once: an offer to be told when the tutor shares a sheet or writes back. The switch for it sits low on
// the On my own page, where few find it, so most phones never heard of a new sheet. The phone itself is asked only after
// a yes here, and either answer puts the offer away for good (the switch stays where it was).
const NEWS_ASKED = "kewai-news-asked";
function newsAsk() {
  if (D.admin || !window.kewaiNative || !kewaiNative.canNews || kewaiNative.prefs().news) return "";
  try { if (localStorage.getItem(NEWS_ASKED)) return ""; } catch (e) { return ""; }
  return `<div class="box" id="news-ask"><h2>Hear when something new arrives?</h2><p class="mut">Your phone can tell you when your tutor shares a sheet or writes back. Nothing else is sent, and you can switch it off under On my own.</p>
    <div class="row"><button class="btn go" data-act="news-yes">Tell me</button><button class="btn plain" data-act="news-no">Not now</button></div></div>`;
}
const newsAsked = (on) => { try { if (on) localStorage.setItem(NEWS_ASKED, "1"); else localStorage.removeItem(NEWS_ASKED); } catch (e) {} };
function homePrefs() {
  const p = D.own.prefs, keys = Object.keys(HOME);
  const has = (k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(HOME, k);
  const saved = (Array.isArray(p.order) ? p.order : []).filter((k, n, a) => has(k) && a.indexOf(k) === n);
  const order = p.arranged || saved.some((k, n) => k !== OLD_HOME[n]) ? saved : [];
  // A card added to the app later slots in where it sits by default, not at the bottom of a saved order.
  keys.forEach((k, n) => { if (order.indexOf(k) < 0) { const before = keys.slice(0, n).reverse().find((x) => order.indexOf(x) >= 0); order.splice(before ? order.indexOf(before) + 1 : 0, 0, k); } });
  return { order, hidden: (Array.isArray(p.hidden) ? p.hidden : []).filter(has) };
}

function vSheets() {
  if (S.sheet) {
    const sh = D.sheets.concat(D.hidden).find((x) => x.id === S.sheet);
    if (sh) return `<div class="row"><button class="back" data-act="sheets">‹ All sheets</button><span class="grow"></span>${sheetWords(sh.id).length ? `<button class="btn" data-act="sheet-practice" data-id="${esc(sh.id)}">Practise these words</button>` : ""}</div><div class="paper" id="pv">${sheetHtml(sh)}</div><p style="margin-top:14px"><button class="back" data-act="sheet-ai" data-id="${esc(sh.id)}">Copy this sheet for an AI chat</button></p>`;
  }
  let h = `<h1>Class sheets</h1>`;
  const row = (sh, on) => { const n = ((sh.review.vocab) || []).filter((v) => v.hanzi || v.pinyin).length;
    const b = `<button class="item" data-act="sheet" data-id="${esc(sh.id)}"><span class="d">${esc(nice(sh.date))}</span><span><b>${esc(bare(sh.review.title) || "Class review")}</b><span>${n ? n + (n === 1 ? " word" : " words") : ""}</span></span></button>`;
    return D.admin ? `<div class="shr">${b}<button class="btn plain" data-act="share" data-id="${esc(sh.id)}">${on ? "Remove" : "Put on their side"}</button></div>` : b; };
  if (!D.sheets.length) h += `<p class="sub">${D.admin ? "Nothing is on their side yet." : "Your review sheets will appear here after class."}</p>`;
  else h += `<div class="list">${D.sheets.map((sh) => row(sh, true)).join("")}</div>`;
  if (D.admin && D.hidden.length) h += `<h2 style="margin-top:28px">Not on their side</h2><p class="sub">Only you can see these.</p><div class="list">${D.hidden.map((sh) => row(sh, false)).join("")}</div>`;
  return h;
}
const hz = (c) => `<span class="h${[...c.h].length > 4 ? " long" : ""}" lang="zh">${esc(c.h)}</span>`;
const ICON = {
  speaker: '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  cards: '<path d="M8 4.5h10a1.5 1.5 0 0 1 1.5 1.5v11"/><rect x="4.5" y="7.5" width="12" height="12" rx="1.8"/>',
  choose: '<path d="M4.5 7l1.8 1.8L9.5 5.5M4.5 16l1.8 1.8L9.5 14.5M13 7h6.5M13 16.5h6.5"/>',
  listen: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  type: '<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
  match: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  build: '<rect x="3.5" y="13" width="7" height="7" rx="1.5"/><rect x="13.5" y="13" width="7" height="7" rx="1.5"/><rect x="8.5" y="4" width="7" height="7" rx="1.5"/>'
};
const icon = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
// A sentence from class that uses the word, so a card shows the word at work and not only on its own.
let EX = null; const CJKRE = /[\u3400-\u9fff\uf900-\ufaff]/;
function exampleFor(h) {
  if (!EX) { EX = []; const seen = {}, arr = (x) => (Array.isArray(x) ? x : []), add = (e) => { const t = String((e && e.hanzi) || "").trim(); if (t && !seen[t] && [...t].length <= 30) { seen[t] = 1; EX.push({ h: t, m: String(e.meaning || "") }); } };
    D.sheets.forEach((sh) => { arr(sh.review.sentences).forEach(add); arr(sh.review.grammar).forEach((g) => arr(g && g.examples).forEach(add)); }); }
  if (!h || !CJKRE.test(h)) return "";
  const e = EX.find((x) => x.h !== h && x.h.indexOf(h) >= 0);
  return e ? `<span class="ex"><span class="zh" lang="zh">${e.h.split(h).map(esc).join(`<mark>${esc(h)}</mark>`)}</span>${e.m ? `<span>${esc(e.m)}</span>` : ""}</span>` : "";
}
let ORDERS = null;                                                             // answers about other word orders, this visit
const after = (c, right, py) => `<div class="fb ${right ? "ok" : "no"}" role="status"><b>${right ? "Right" : "Not quite"}</b><span><span class="zh" lang="zh">${esc(c.h)}</span>${py !== false && c.p ? ` <span class="p">${esc(c.p)}</span>` : ""}</span><span>${esc(c.m)}</span>${c.tiles ? "" : exampleFor(c.h)}</div><button class="btn go next" id="next" data-act="next">Continue</button>`;
// When a built sentence differs from the sheet: both orders side by side, and how they differ (or why theirs doesn't work).
const afterOrder = (c, B) => { const ok = B.res === true, mine = B.picked.map((t) => c.tiles[t]).join(""), py = D.student.pinyin === "all" && c.p;
  return `<div class="fb ${ok ? "ok" : B.alt.unsure ? "" : "no"}" role="status"><b>${ok ? "Also right" : B.alt.unsure ? "Different from the sheet" : "Not quite"}</b>
    <span class="mut small">${ok ? "Yours" : "You wrote"}</span><span class="zh" lang="zh">${esc(mine)}</span>
    <span class="mut small" style="margin-top:6px">${ok ? "On the sheet" : "The sheet has"}</span><span><span class="zh" lang="zh">${esc(c.h)}</span>${py ? ` <span class="p">${esc(c.p)}</span>` : ""}</span><span>${esc(c.m)}</span>
    ${B.alt.note ? `<span class="ex" style="display:block;margin-top:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,.12)">${esc(B.alt.note)}</span>` : ""}</div><button class="btn go next" id="next" data-act="next">Continue</button>`; };
// Today's session: a few words at a time, the shakiest first, each asked in the way that suits how well it is known.
const TODAY = 12;
function todaysWords() {
  const cs = deck(), box = D.own.progress.box, latest = D.sheets[0] ? sheetWords(D.sheets[0].id).map((c) => c.key) : [];
  const rank = (c) => { const b = box[c.key]; return b && b.b === 0 ? 0 : !b && latest.indexOf(c.key) >= 0 ? 1 : b ? 2 : 3; };
  return cs.filter(isDue).map((c, i) => ({ c, i, r: rank(c), d: (box[c.key] || {}).due || 0 })).sort((a, b) => a.r - b.r || a.d - b.d || a.i - b.i).map((x) => x.c);
}
function kindFor(c, seenOnce) {
  const b = D.own.progress.box[c.key], all = deck(), canChoose = c.m && all.filter((x) => x.m).length >= 4, canListen = hasVoice() && all.length >= 4;
  if (!b && !seenOnce) return "learn";
  if (b && b.b >= 3 && plain(c.p)) return "type";
  if (b && b.b >= 2 && canListen) return "listen";
  return canChoose ? "choose" : "cards";
}
// Enough answered today to call today's session done: Home and Practice then say so instead of offering the same Start again.
const doneToday = () => !!D.own && (D.own.progress.days[today()] || 0) >= TODAY;
const doneLine = () => { const d = D.own.progress.days[today()] || 0, st = streak(); return WORDS(d) + " practised today" + (st > 1 && !D.admin ? ", " + st + " days in a row." : "."); };
const mins = (n) => Math.max(2, Math.round(n * 0.35));
const WORDS = (n) => n + (n === 1 ? " word" : " words");
function vPractice() {
  const P = S.P, cs = deck();
  if (!P) {
    fixSrc();
    const ready = todaysWords(), pl = pool(), mine = cs.filter((c) => c.mine).length, hasS = sentences().length > 0, n = Math.min(TODAY, ready.length), nS = Math.min(SENT, dueSentences().length), tot = n + nS;
    let h = `<h1>Practice</h1>${D.admin ? `<p class="sub">Try anything here. It isn't added to their record.</p>` : ""}`;
    if (!cs.length && !hasS) return h + `<p class="sub">Words from your class sheets show up here. You can also add your own under On my own.</p>`;
    h += `<div class="stack">`;
    const o = (v, t) => `<option value="${esc(v)}"${S.src === v ? " selected" : ""}>${esc(t)}</option>`, from = D.sheets.filter((sh) => sheetWords(sh.id).length);
    const tiles = `<div class="tiles">${MODES.filter((m) => canDo(m.id, pl)).map((m) => `<button class="tile" data-act="begin" data-id="${m.id}" title="${m.d}">${icon(m.id)}<b>${m.t}</b></button>`).join("")}</div>`;
    const pick = cs.length ? `<label class="f" style="flex:none;margin-top:14px">With these words<select id="src">${ready.length ? o("due", "Ready for review (" + ready.length + ")") : ""}${o("all", "All my words (" + cs.length + ")")}${mine ? o("mine", "Words I added (" + mine + ")") : ""}${from.length ? `<optgroup label="From one class">${from.map((sh) => o("s:" + sh.id, nice(sh.date) + ": " + (bare(sh.review.title) || "Class review"))).join("")}</optgroup>` : ""}</select></label>
        ${S.src === "due" ? `<p class="small mut" style="margin-top:6px">New words, and words it's time to see again. A word you get right rests longer each time: a day, then three, then a week.</p>` : ""}` : "";
    const one = /^s:/.test(S.src) ? D.sheets.find((sh) => "s:" + sh.id === S.src) : null, did = doneToday();
    const todays = !cs.length && !nS ? "" : tot && !did ? `<div class="hero"><p class="small">Today's session</p><p class="big">${sessionLine(n, nS)}</p><p>About ${mins(n + 2 * nS)} minutes. ${n ? "A mix of looking, listening and typing, starting with the words that need it most." : "Sentences from class to put back in order."}</p>
        <div><button class="btn go" data-act="begin" data-id="mix">Start</button></div>${ready.length > n ? `<p class="small">${ready.length - n} more are waiting after these. There's no rush; they come ${TODAY} at a time.</p>` : ""}</div>`
      : tot ? `<div class="hero calm"><p class="small">Today's session</p><p class="big">Done for today</p><p>${doneLine()} The rest will wait for tomorrow.</p><div><button class="btn plain" data-act="begin" data-id="mix">${tot} more if you like</button></div></div>`
      : `<div class="hero calm"><p class="small">Today's session</p><p class="big">All caught up</p><p>Every word is resting until it's time to see it again.${nextBack(cs) ? " The next ones come back " + nextBack(cs) + "." : ""}</p><div><button class="btn plain" data-act="begin" data-id="mix">Practise a few anyway</button></div></div>`;
    // Arriving from one sheet, that sheet's words lead; today's session steps back to a single line.
    if (one) h += `<div><p class="small mut">${esc(nice(one.date))}</p><h2 style="margin-top:2px">${esc(bare(one.review.title) || "Class review")}: ${WORDS(sheetWords(one.id).length)}</h2><p class="mut small" style="margin-top:4px">Pick a way to practise them.</p>${tiles}${pick}</div>
        ${tot ? `<div class="box"><div class="row" style="align-items:center"><span class="grow"><b>Today's session</b><br><span class="mut small">${did ? "Done for today" : sessionLine(n, nS) + " from all your sheets, about " + mins(n + 2 * nS) + " minutes"}</span></span><button class="btn plain" data-act="begin" data-id="mix">${did ? "More" : "Start"}</button></div></div>` : ""}`;
    else h += todays + `<div><h2>Or practise one way</h2>${tiles}${pick}</div>`;
    if (cs.length) h += `<details><summary>Options</summary><p class="small mut" style="margin:8px 0 6px">Flashcards and Pick the answer show</p><div class="seg" role="group" aria-label="Which side shows first"><button data-act="front" data-id="h" aria-pressed="${S.front === "h"}">Characters first</button><button data-act="front" data-id="m" aria-pressed="${S.front === "m"}">Meaning first</button></div></details>
      <div><div class="bar" aria-hidden="true"><i style="width:${Math.round(100 * known(cs) / cs.length)}%"></i></div><p class="mut small" style="margin-top:6px">${known(cs)} of ${cs.length} words known well</p></div>`;
    return h + `</div>`;
  }
  if (P.i >= P.queue.length) {
    const w = P.mode === "build" || (P.mode === "mix" && P.queue.every((x) => x.kind === "build")) ? "sentence" : "word", st = streak(), miss = P.mode === "match" || P.mode === "build" ? [] : Object.keys(P.missed).map((k) => deck().find((c) => c.key === k)).filter(Boolean).slice(0, 8), left = todaysWords().length;
    return `<h1>${P.mode === "mix" ? "That's today's session" : "Done"}</h1>${P.mode === "mix" ? `<p class="sub">Well done. That's enough for today${left ? "; the rest will wait" : ""}.</p>` : ""}<div class="stack">
      <div class="box"><div class="fig"><div><b>${P.seen}</b><span>${P.seen === 1 ? w : w + "s"} practised</span></div><div><b>${P.ok}</b><span>right first time</span></div>${st && !D.admin ? `<div><b>${st}</b><span>${st === 1 ? "day" : "days"} in a row</span></div>` : ""}</div></div>
      ${miss.length ? `<div class="box"><h2>Worth another look</h2><p class="mut small">These will come round again soon.</p><div class="words">${miss.map((c) => `<div class="word"><span class="h">${esc(c.h)}</span><span class="grow"><span class="p">${esc(c.p)}</span> ${esc(c.m)}</span>${canSay ? `<button class="say" data-act="say-word" data-id="${esc(c.say || c.h)}" aria-label="Listen to ${esc(c.h)}">${ICON.speaker}</button>` : ""}</div>`).join("")}</div></div>` : ""}
      <div class="row"><button class="btn go" data-act="tab" data-id="today">Finish</button>${P.mode === "mix" ? (left ? `<button class="btn plain" data-act="round">${Math.min(TODAY, left)} more</button>` : "") : `<button class="btn plain" data-act="round">Another round</button>`}<button class="btn plain" data-act="tab" data-id="practice">Something else</button></div></div>`;
  }
  const M = P.m, it = P.mode === "match" ? null : P.queue[P.i], kind = it ? it.kind : "match", c = it ? it.c : null, a = P.a, at = P.mode === "match" ? P.i + Object.keys(M.doneL).length : P.i, total = P.queue.length;
  // Progress counts each word once, when it is answered right; a word that comes round again doesn't lengthen the bar.
  const got = {}; if (P.mode !== "match") for (let k = 0; k < P.i; k++) if (P.log[k] && P.queue[k].kind !== "learn") got[P.queue[k].c.key || P.queue[k].c.h] = 1;
  const goal = P.mode === "match" ? total : P.goal || total, done = P.mode === "match" ? at : Math.min(Object.keys(got).length, goal);
  let h = `<div class="row"><button class="back" data-act="stop">‹ Stop</button><span class="grow"></span><span class="mut small">${done} of ${goal} done</span></div>`;
  h += `<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${done}" aria-label="Progress"><i style="width:${Math.round(100 * done / goal)}%"></i></div>`;
  const listenBtn = (label) => (canSay ? `<button class="say" data-act="say" aria-label="${label || "Listen"}">${ICON.speaker}<span>Listen</span></button>` : "");
  if (kind === "learn") return h + `<p class="sub" style="margin-top:14px">A new one. Take a look, then carry on.</p><div class="fc open still">${hz(c)}<span class="p">${esc(c.p)}</span><span class="m">${esc(c.m)}</span>${exampleFor(c.h)}</div>
      <div class="row" style="margin-top:14px;justify-content:center">${listenBtn()}</div><button class="btn go next" id="next" data-act="learned">Got it</button>`;
  if (kind === "cards") {
    const front = S.front === "h" ? hz(c) : `<span class="front-m">${esc(c.m || c.h)}</span>`;
    const backSide = S.front === "h" ? `<span class="p">${esc(c.p)}</span><span class="m">${esc(c.m)}</span>` : `${hz(c)}<span class="p">${esc(c.p)}</span>`;
    return h + `<button class="fc${P.open ? " open" : ""}" data-act="flip" aria-expanded="${P.open}">${front}${P.open ? backSide + exampleFor(c.h) : `<span class="tap">Tap to turn over</span>`}</button>
      <div class="row" style="margin-top:14px;justify-content:center">${P.open || S.front === "h" ? listenBtn() : ""}</div>
      ${P.open ? `<div class="ans"><button class="btn" data-act="again">Not yet</button><button class="btn ok" data-act="got">Knew it</button></div>` : ""}`;
  }
  if (kind === "choose" || kind === "listen") {
    const f = kind === "listen" || S.front === "m" ? "h" : "m", os = options(c, f);
    h += kind === "listen" ? `<div class="q"><button class="play" data-act="say" aria-label="Play the word again">${ICON.speaker}</button><span class="ask">Which word did you hear?</span></div>`
      : f === "m" ? `<div class="q">${hz(c)}${listenBtn()}<span class="ask">What does it mean?</span></div>`
      : `<div class="q"><span class="front-m">${esc(c.m)}</span><span class="ask">Which characters?</span></div>`;
    h += `<div class="opts${f === "h" ? " two" : ""}">${os.map((o, i) => `<button class="opt${f === "h" ? " zh" : ""}${a ? (o.key === c.key ? " right" : i === a.pick ? " wrong" : " dim") : ""}" data-act="pick" data-id="${i}"${f === "h" ? ' lang="zh"' : ""}><kbd aria-hidden="true">${i + 1}</kbd><span>${esc(o[f])}</span></button>`).join("")}</div>`;
    return h + (a ? after(c, a.right) : "");
  }
  if (kind === "type") {
    h += `<div class="q">${hz(c)}${c.m ? `<span class="m">${esc(c.m)}</span>` : ""}<span class="ask">Type how it sounds, in pinyin. Tones aren't checked.</span></div>`;
    if (!a) return h + `<input id="ty" style="margin-top:16px;font-size:20px;text-align:center" aria-label="Pinyin" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><button class="btn go next" data-act="check">Check</button>`;
    return h + (a.right ? "" : `<p class="mut" style="margin-top:12px;text-align:center">You typed: ${esc(a.typed)}</p>`) + after(c, a.right);
  }
  if (kind === "match") {
    const t = (side, i, c2, done) => `<button class="opt${side === "L" ? " zh" : ""}${done ? " done" : ""}${M.sel === side + i ? " sel" : ""}${M.bad && M.bad[side === "L" ? 0 : 1] === i ? " wrong" : ""}" aria-pressed="${M.sel === side + i}" data-act="tile" data-id="${side}${i}"${side === "L" ? ' lang="zh"' : ""}${done ? ' tabindex="-1" aria-hidden="true"' : ""}>${esc(side === "L" ? c2.h : c2.m)}</button>`;
    return h + `<p class="sub" style="margin-top:14px">Tap a word, then its meaning.</p><div class="pairs"><div>${M.cards.map((x, i) => t("L", i, x, M.doneL[i])).join("")}</div><div>${M.right.map((x, i) => t("R", i, x, M.doneR[i])).join("")}</div></div>`;
  }
  const B = P.b;                                                               // build the sentence
  h += `<div class="q"><span class="front-m">${esc(c.m)}</span><span class="ask">Tap the words in order.</span></div>
    <div class="line"><div class="room" aria-hidden="true">${B.order.map((ti) => `<span class="chip" lang="zh">${esc(c.tiles[ti])}</span>`).join("")}</div><div role="group" aria-label="Your sentence">${B.picked.map((ti, k) => `<button class="chip" data-act="unpick" data-id="${k}" lang="zh">${esc(c.tiles[ti])}</button>`).join("")}</div></div>`;
  if (B.res == null) return h + `<div class="bank">${B.order.map((ti) => { const used = B.picked.indexOf(ti) >= 0; return `<button class="chip${used ? " used" : ""}" data-act="chip" data-id="${ti}" lang="zh"${used ? ' tabindex="-1" aria-hidden="true"' : ""}>${esc(c.tiles[ti])}</button>`; }).join("")}</div>
    <button class="btn go next flow" data-act="check-build"${B.picked.length < c.tiles.length ? " disabled" : ""}>Check</button>`;
  if (B.res === "wait") return h + `<div class="fb" role="status"><b>Checking your order…</b><span class="mut small">It's different from the sheet, so kewai is seeing whether it works too.</span></div>`;
  if (B.alt) return h + `<div class="row" style="margin-top:12px;justify-content:center">${listenBtn()}</div>` + afterOrder(c, B);
  return h + `<div class="row" style="margin-top:12px;justify-content:center">${listenBtn()}</div>` + after(c, B.res, D.student.pinyin === "all");
}
/* ---------- their sheets for their own AI assistant ---------- */
// What is connected is fetched the first time this page is opened, and again after each change.
const when = (ms) => { if (!ms) return ""; const d = new Date(ms), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5); return n <= 0 ? "today" : n === 1 ? "yesterday" : d.getDate() + " " + MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""); };
function loadAi() { S.aiBusy = true; call("GET", "api/ai").then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => { S.ai = j; }, () => { S.ai = { off: true }; }).then(() => { S.aiBusy = false; if (S.view === "mine") render("keep"); }); }
function copyText(text, done) {
  const old = () => { try { const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.appendChild(t); t.select(); const ok = document.execCommand("copy"); t.remove(); toast(ok ? done : "Couldn't copy on this device."); } catch (e) { toast("Couldn't copy on this device."); } };
  try { navigator.clipboard.writeText(text).then(() => toast(done), old); } catch (e) { old(); }
}
const aiHow = (a, key) => "You can read my Chinese review sheets from kewai. They are written by my tutor after each class.\n\n" +
  "As tools (MCP server): " + a.mcp + "\nAs one Markdown document: GET " + a.feed + "  (add ?since=YYYY-MM-DD for recent classes, or ?format=json)\n\n" +
  "Send this header with every request:\nAuthorization: Bearer " + key + "\n\nThe access is read-only. Keep the key private and never put it in an address.";
function aiBox() {
  // Closed until asked for: most students never use it, and it is a screenful of setup.
  if (!S.aiOpen && !S.aiKey && location.hash !== "#ai") return `<div class="box" id="ai"><h2>Use with your AI</h2><p class="mut small">Optional. Let your own AI assistant, like Claude or ChatGPT, read your review sheets so it can quiz you. It can only read them.</p><div><button class="btn plain" data-act="ai-open">Set it up</button></div></div>`;
  if (!S.ai && !S.aiBusy) loadAi();
  const a = S.ai;
  let h = `<div class="box" id="ai"><h2>Use with your AI</h2><p class="mut small">Let your own AI assistant read your review sheets, so it can quiz you or build on what you covered in class. It can only read them. It can't change anything, and it never sees your messages, your email or anything about payment.</p>`;
  if (!a) return h + `<p class="mut small">Loading…</p></div>`;
  if (a.off) return h + `<p class="mut small">This couldn't be loaded just now.</p><div><button class="btn plain" data-act="ai-reload">Try again</button></div></div>`;
  h += `<h3>Claude, ChatGPT and other AI apps</h3><p class="mut small">In the app's settings, add a connector (some call it an MCP server) with this address. It sends you back here to sign in and approve it.</p>
    <div class="row"><code class="addr">${esc(a.mcp)}</code><button class="btn plain" data-act="ai-copy" data-id="mcp">Copy</button></div>
    ${a.apps.map((x) => `<div class="note"><span class="grow"><b>${esc(x.name)}</b> <span class="mut small">${esc(x.host)}</span><br><span class="mut small">Connected ${when(x.since)}${x.used ? ", last used " + when(x.used) : ", not used yet"}</span></span><button class="btn plain" data-act="ai-app-off" data-id="${esc(x.g)}">Disconnect</button></div>`).join("")}
    <h3>Your own agent</h3>`;
  if (S.aiKey) h += `<p class="small"><b>Your new key.</b> This is the only time it is shown, so give it to your agent now.</p><code class="addr key">${esc(S.aiKey)}</code>
    <div class="row"><button class="btn" data-act="ai-copy" data-id="how">Copy instructions for my agent</button><button class="btn plain" data-act="ai-copy" data-id="key">Copy the key only</button><button class="btn plain" data-act="ai-key-done">Done</button></div>`;
  else if (a.key) h += `<p class="mut small">An access key was made ${when(a.key.made)}${a.key.used ? " and last used " + when(a.key.used) : " and hasn't been used yet"}. Anyone who has it can read your sheets, so replace it if it gets out.</p>
    <div class="row"><button class="btn plain" data-act="ai-key"${S.aiBusy ? " disabled" : ""}>Replace the key</button><button class="btn plain" data-act="ai-key-off"${S.aiBusy ? " disabled" : ""}>Remove it</button></div>`;
  else h += `<p class="mut small">For an agent you set up yourself. It gets one key, which it sends with each request, never in an address.</p><div><button class="btn plain" data-act="ai-key"${S.aiBusy ? " disabled" : ""}>Create an access key</button></div>`;
  return h + `</div>`;
}
function vMine() {
  const items = D.own.cards.items, es = D.own.duo.entries, dl = D.own.duolink, busy = S.busy === "duo";
  const ns = D.own.notes.items;
  const ask = `<div class="box"><h2>${D.admin ? "Notes for you" : "Ask my tutor"}</h2>${D.admin ? `<p class="mut small">Notes ${esc(D.student.name || "they")} sent you. Reply from their page on your side.</p>` : `<p class="mut small">A question, or something to go over next time? Write it here and your tutor sees it. Replies show on your Home.</p>
    <textarea id="n-q" rows="3" aria-label="A note for your tutor"></textarea><div><button class="btn plain" data-act="note" data-id="q:">Send to my tutor</button></div>`}
    ${ns.length ? `<div>${ns.map((n) => `<div class="note"><span class="grow"><span class="small mut">${n.kind === "hw" ? "Answer for " + esc(n.title || "class") : "Question"}, ${esc(nice(n.date))}</span><p>${esc(n.text)}</p>${replyHtml(n)}</span><button class="x" data-act="note-del" data-id="${esc(n.id)}" aria-label="Remove this note">×</button></div>`).join("")}</div>` : ""}</div>`;
  let h = `<h1>On my own</h1><div class="stack">${ask}<div class="box"><h2>My words</h2><p class="mut small">Words you want to remember. They join your practice.</p>
    <div class="row"><label class="f">Characters<input class="zh" id="c-h" autocomplete="off" autocapitalize="off" lang="zh"></label><label class="f">Pinyin<input id="c-p" autocomplete="off" autocapitalize="off"></label><label class="f">Meaning<input id="c-m" autocomplete="off"></label></div>
    <div><button class="btn" data-act="card-add">Add word</button></div>
    ${S.imp ? (() => { const I = S.imp, F = I.fill, busy = F && !F.over, n = I.rows.length, L = I.left || [];
      return `<div class="fb" aria-live="polite">${busy ? `<b>Filling in the pinyin and meanings that were missing</b><div class="bar" style="margin:8px 0"><i style="width:${Math.round(100 * F.done / Math.max(1, F.total))}%"></i></div><span class="mut small">${F.done} of ${F.total} checked.</span>`
        : `<b>${WORDS(n)} ready to add</b>
          ${F && F.ok && F.filled ? `<span class="mut small">Missing pinyin and meanings were filled in. Have a look before adding.</span>`
          : F && F.why === "limit" ? `<span class="mut small">That's more than can be filled in for you in one day, so some are shown as they were read. You can add them now and fix them later, or come back tomorrow.</span>`
          : F && F.why ? `<span class="mut small">The missing pinyin and meanings couldn't be filled in just now, so these are shown as they were read.</span>` : ""}
          ${I.skipped ? `<span class="mut small">${I.skipped} ${I.skipped === 1 ? "line" : "lines"} with no Chinese ${I.skipped === 1 ? "was" : "were"} left out.</span>` : ""}
          ${I.over ? `<span class="mut small">A list holds 800 words, so the last ${I.over} didn't fit.</span>` : ""}`}
        <div class="words">${I.rows.slice(0, 8).map((c) => `<div class="word"><span class="h">${esc(c.h)}</span><span class="grow"><span class="p">${esc(c.p)}</span> ${esc(c.m)}</span></div>`).join("")}</div>
        ${n > 8 ? `<span class="mut small">and ${n - 8} more</span>` : ""}
        ${!busy && L.length ? `<div class="note" style="flex-direction:column;gap:6px"><span class="mut small">${L.length} ${L.length === 1 ? "line didn't look like a word and was" : "lines didn't look like words and were"} left out: ${esc(L.slice(0, 6).map((c) => c.h).join("、"))}${L.length > 6 ? "…" : ""}</span><div><button class="btn plain" data-act="imp-keep">Add ${L.length === 1 ? "it" : "them"} anyway</button></div></div>` : ""}
        <div class="row" style="margin-top:8px">${busy ? "" : `<button class="btn go" data-act="imp-add">Add ${n === 1 ? "it" : "all " + n}</button>`}<button class="btn plain" data-act="imp-cancel">Cancel</button></div></div>`; })()
    : `<details${S.impOpen ? " open" : ""}><summary>Bring in flashcards you already have</summary>
      <p class="mut small">From Anki, Quizlet, Pleco, a spreadsheet, a document or your notes. You'll see what was found before anything is added.</p>
      <div class="drop" id="c-drop"><label class="btn pickf">Choose a file<input class="vh" id="c-file" type="file" accept=".pdf,.docx,.xlsx,.txt,.csv,.tsv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/csv,text/tab-separated-values"></label>
        <span class="mut small">PDF, Word, Excel, CSV or text. On a computer you can also drop the file here; on a phone the chooser shows Google Drive and iCloud too.</span></div>
      <div class="row" style="align-items:flex-end;margin:8px 0"><label class="f">Or a Google Docs or Sheets link<input id="c-link" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://docs.google.com/…"></label><button class="btn plain" data-act="card-link"${S.busy === "imp" ? " disabled" : ""}>${S.busy === "imp" ? "Reading…" : "Read it"}</button></div>
      <p class="mut small">The Google file has to be shared as "Anyone with the link".</p>
      <textarea id="c-list" rows="5" aria-label="Or paste your flashcards" placeholder="Or paste them here, one card per line:&#10;苹果, píngguǒ, apple"></textarea><div style="margin-top:8px"><button class="btn plain" data-act="card-list">Look through these</button></div></details>`}
    ${items.length ? `<div class="row" style="margin-top:4px"><b style="flex:1 0 auto;white-space:nowrap">${WORDS(items.length)} added</b>${items.length > 6 ? `<input id="c-q" type="search" placeholder="Find a word" aria-label="Find a word" autocomplete="off" style="flex:1 1 180px;max-width:320px">` : ""}</div>
      <div class="words mine${S.wordsOpen ? " all" : ""}" id="wlist">${items.map((c) => `<div class="word"><span class="h">${esc(c.h)}</span><span class="grow"><span class="p">${esc(c.p)}</span> ${esc(c.m)}</span><button class="x" data-act="card-del" data-id="${esc(c.id)}" aria-label="Remove ${esc(c.h)}">×</button></div>`).join("")}</div>
      <div class="row">${items.length > 6 ? `<button class="btn plain" data-act="words-toggle">${S.wordsOpen ? "Show fewer" : "Show all " + items.length}</button>` : ""}<span class="grow"></span>
        ${items.length > 3 ? (S.wipeAsk ? `<span class="small">Remove all ${items.length}? This can't be undone.</span><button class="btn" data-act="words-wipe">Yes, remove them</button><button class="btn plain" data-act="words-wipe-ask">Keep them</button>` : `<button class="back" data-act="words-wipe-ask">Remove all</button>`) : ""}</div>` : ""}</div>`;
  h += `<div class="box"><h2>Duolingo</h2>`;
  if (dl) h += `<p class="mut small">Connected as ${esc(dl.user)}. Your tutor can see your streak and XP.</p>${duoFigs(dl)}
    ${(dl.courses || []).length ? `<p class="small mut">${dl.courses.map((c) => esc(c.t) + " " + num(c.xp) + " XP").join(", ")}</p>` : ""}
    <p class="small mut">Checked ${ago(dl.at)}.</p>
    <div class="row"><button class="btn plain" data-act="duo-refresh"${busy ? " disabled" : ""}>${busy ? "Checking…" : "Check again"}</button><button class="btn plain" data-act="duo-off"${busy ? " disabled" : ""}>Disconnect</button></div>`;
  else h += `<p class="mut small">Use Duolingo between classes? Type your username and your streak and XP show up here, and for your tutor. It's the name after the @ on your Duolingo profile. No password is needed.</p>
    <div class="row"><label class="f">Duolingo username<input id="du" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(S.duoName)}"></label></div>
    <div><button class="btn" data-act="duo-connect"${busy ? " disabled" : ""}>${busy ? "Looking…" : "Connect"}</button></div>`;
  h += `<details${es.length && !dl ? " open" : ""} style="margin-top:4px"><summary>${dl ? "Check-ins logged by hand" : "Log it by hand instead"}</summary>
    <div class="row"><label class="f">Streak, in days<input id="d-streak" type="number" inputmode="numeric" min="0"></label><label class="f">Total XP (optional)<input id="d-xp" type="number" inputmode="numeric" min="0"></label></div>
    <div class="row" style="margin-top:10px"><label class="btn plain pickf">Add a screenshot<input class="vh" id="d-img" type="file" accept="image/*"></label><span class="mut small" id="d-img-name">Optional</span></div>
    <div style="margin-top:10px"><button class="btn plain" data-act="duo-add">Save check-in</button></div>
    ${es.length ? `<div style="margin-top:10px">${es.map((e) => `<div class="duo">${/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(e.img || "") ? `<button class="x" style="padding:0;margin:0" data-act="img" data-id="${esc(e.id)}" aria-label="Open screenshot"><img src="${esc(e.img)}" alt=""></button>` : ""}<span class="grow"><b>${esc(String(e.streak))}-day streak</b>${e.xp ? ", " + esc(String(e.xp)) + " XP" : ""}<br><span class="mut small">${esc(nice(e.date))}</span></span><button class="x" data-act="duo-del" data-id="${esc(e.id)}" aria-label="Remove this check-in">×</button></div>`).join("")}</div>` : ""}</details></div>`;
  if (!D.admin && window.kewaiNative && kewaiNative.reminders) { const rp = kewaiNative.prefs(), b = (k, v, t, cur) => `<button data-act="remind" data-id="${k}:${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`;
    h += `<div class="box"><h2>Reminders</h2><p class="mut small">Only if you want them. They stay on this phone, and you can switch them off here any time.</p>
      <div class="kset"><div class="krow"><span>A nudge to practise<small>Once a day, at the time you pick</small></span><div class="kpick" role="group" aria-label="A nudge to practise">${b("practice", "", "Off", rp.practice)}${b("practice", "morning", "Morning", rp.practice)}${b("practice", "midday", "Midday", rp.practice)}${b("practice", "evening", "Evening", rp.practice)}</div></div>
      <div class="krow"><span>Before class<small>A heads-up that class is coming</small></span><div class="kpick" role="group" aria-label="Before class">${b("lead", 0, "Off", rp.lead)}${b("lead", 30, "30 min", rp.lead)}${b("lead", 60, "1 hour", rp.lead)}</div></div>
      ${kewaiNative.canNews ? `<div class="krow kline"><span>New sheets and replies<small>When your tutor shares something</small></span><button class="kswitch" role="switch" data-act="remind" data-id="news:${rp.news ? "" : "on"}" aria-checked="${rp.news ? "true" : "false"}" aria-label="New sheets and replies"></button></div>` : ""}</div></div>`; }
  if (!D.admin && window.kewaiMaps && D.classes && (D.classes.slots || []).concat(D.classes.extras || []).some((x) => x.where === "person")) h += `<div class="box"><h2>Maps</h2><p class="mut small">Where the place for an in-person class opens.</p>
    <div class="kset"><div class="krow"><div class="kpick" role="group" aria-label="Open places in">${kewaiMaps.list.map((m) => `<button data-act="maps" data-id="${m[0]}" aria-pressed="${kewaiMaps.get() === m[0]}">${m[1]}</button>`).join("")}</div></div></div></div>`;
  h += aiBox();
  if (!D.admin && window.kewaiAccent) h += `<div class="box"><h2>My colour</h2><p class="mut small">${window.kewaiNative && kewaiNative.on ? "Pick the colour for your page. Your widgets follow it too." : "Pick the colour for your page and its icon. If you've added the page to your home screen, add it again to change the icon there."}</p>
    <div class="row">${kewaiAccent.list.map((a) => `<button class="sw" data-act="accent" data-id="${a[0]}" aria-pressed="${kewaiAccent.get() === a[0]}" aria-label="${a[1]}" title="${a[1]}" style="--c:${a[2]}"></button>`).join("")}</div></div>`;
  h += `</div>${D.admin ? "" : `<p style="margin-top:18px">${S.outAsk ? `<span class="mut small" style="display:block;margin-bottom:8px">Sign out? You'll need your code or your link to get back in.</span><span class="row"><button class="btn plain" data-act="signout">Yes, sign out</button><button class="btn plain" data-act="signout-no">Stay signed in</button></span>` : `<button class="back" data-act="signout-ask">Sign out on this device</button>`}</p>`}`;
  return h;
}
const VIEWS = { today: vToday, sheets: vSheets, practice: vPractice, mine: vMine };
// Drawing is guarded: if one screen ever fails, the student lands back on Home with their work intact,
// and never on a blank page.
// `passive` is for updates the student did not ask for (a save landing, fresh data arriving): whatever they are
// typing, and any section they opened, stays as it was. After every draw the keyboard focus goes back to the same control.
// Back and reload behave: each screen is a step in the browser's history, and this tab remembers the screen it was on.
// The address never changes, so nothing about the student is written into it.
let navKey = null;
const navNow = () => S.view + (S.sheet ? "/" + S.sheet : "") + (S.P ? "/go" : "");
function navMark() {
  const k = navNow(); if (k === navKey) return;
  try { if (navKey === null) history.replaceState({ k }, ""); else history.pushState({ k }, ""); sessionStorage.setItem("kewai-at", k.replace(/\/go$/, "")); } catch (e) {}
  navKey = k;
}
window.addEventListener("popstate", (ev) => {
  if (!D) return;
  const p = String((ev.state && ev.state.k) || "today").replace(/\/go$/, "").split("/");
  if (!Object.prototype.hasOwnProperty.call(VIEWS, p[0])) return;
  if (S.P) flush("progress");
  S.P = null; S.custom = false; S.view = p[0]; S.sheet = p[0] === "sheets" && p[1] ? p.slice(1).join("/") : null;
  navKey = navNow(); try { history.replaceState({ k: navKey }, ""); } catch (e) {}
  render(); window.scrollTo(0, 0);
});
function render(passive) {
  if (!D) return;                                  // signed out while something was on its way: the sign-in screen stays
  try { syncReminders(); } catch (e) {}
  try { syncWidget(); } catch (e) {}
  const ae = document.activeElement, kept = {}, opened = [];
  const key = ae && ae !== document.body ? (ae.id ? "#" + ae.id : ae.dataset && ae.dataset.act ? ae.dataset.act + "|" + (ae.dataset.id || "") : "") : "";
  let sel = null;
  if (passive) {
    [].forEach.call(document.querySelectorAll("#app input[id]:not([type=file]), #app textarea[id]"), (el) => { if (el.value) kept[el.id] = el.value; });
    [].forEach.call(document.querySelectorAll("#app details"), (d) => opened.push(d.open));
    try { if (ae && ae.id && ae.selectionStart != null) sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) {}
  }
  try { draw(); } catch (e) { try { console.error(e); } catch (x) {} return crash(); }
  navMark();
  if (passive) {
    Object.keys(kept).forEach((id) => { const el = document.getElementById(id); if (el && !el.value) el.value = kept[id]; });
    const ds = document.querySelectorAll("#app details"); if (ds.length === opened.length) [].forEach.call(ds, (d, n) => { if (opened[n]) d.open = true; });
  }
  if (key && (!document.activeElement || document.activeElement === document.body)) {
    const el = key[0] === "#" ? document.getElementById(key.slice(1)) : [].find.call(document.querySelectorAll("[data-act]"), (x) => x.dataset.act + "|" + (x.dataset.id || "") === key);
    if (el && el.offsetParent !== null) { try { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) el.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
  }
}
function crash() {
  const was = S.view;
  S.P = null; S.custom = false; S.sheet = null; S.imp = null; S.wipeAsk = false; S.view = "today";
  if (was !== "today") { try { draw(); toast("That screen had a problem, so you're back on Home. Nothing was lost."); return; } catch (e) {} }
  $("#tabs").hidden = true;
  $("#app").innerHTML = `<h1>Something went wrong</h1><p class="sub">What you've done is saved. Reload the page to carry on.</p><div class="stack"><div><button class="btn" data-act="reload">Reload</button></div></div>`;
}
// Motion (ui-motion.js) plays only when something new is shown: another tab, the next card, an answer just given.
// Redrawing the same thing (typing, a toggle) never replays it.
let drawnKey = "", drawnAns = "";
function draw() {
  const km = window.kewaiMotion, P = S.P, inP = S.view === "practice" && P && P.i < P.queue.length;
  const key = S.view + "|" + (S.sheet || "") + "|" + (inP ? P.turn + ":" + P.i : P ? "done" : "");
  const ans = inP && P.a ? key : "", moved = key !== drawnKey, answered = ans && ans !== drawnAns;
  const segs = km ? km.segSnap() : null;
  drawnKey = key; drawnAns = ans;
  paintView();
  if (!km) return;
  try {
    const app = $("#app");
    if (moved) { km.enterView(app); km.grow(app); } else km.segThumb(segs);
    if (answered) { const ok = P.a && P.a.right; km[ok ? "good" : "bad"](app.querySelector(ok ? ".opt.right, .q" : ".opt.wrong, .q")); }
  } catch (e) {}
}
function paintView() {
  const zh = trad ? { today: "首頁", sheets: "講義", practice: "練習", mine: "自學" } : { today: "首页", sheets: "讲义", practice: "练习", mine: "自学" };
  const en = { today: "Home", sheets: "Sheets", practice: "Practice", mine: "On my own" };
  const P = S.P, inSession = S.view === "practice" && P && P.i < P.queue.length;
  $("#app").innerHTML = (D.tutor.brand && !inSession ? `<p class="brand">${esc(D.tutor.brand)}</p>` : "") + VIEWS[S.view]();
  $("#app").classList.toggle("wide", S.view === "today" && !S.custom);
  const bar = $("#admin"); bar.hidden = !D.admin;
  if (D.admin) bar.innerHTML = `<span>${esc(D.student.name || "This student")}'s view${D.live ? "" : " (they have no link yet)"}</span><a href="./?student=${encodeURIComponent(AS)}">Back to my side</a>`;
  const nav = $("#tabs"); nav.hidden = inSession;
  nav.innerHTML = `<div>${Object.keys(en).map((k) => `<button data-act="tab" data-id="${k}"${S.view === k ? ' aria-current="page"' : ""}><span class="zh" lang="zh">${zh[k]}</span>${en[k]}</button>`).join("")}</div>`;
  const pv = $("#pv");
  if (pv) { if (!$("#sheet-css")) { const st = document.createElement("style"); st.id = "sheet-css"; st.textContent = SHEET_CSS; document.head.appendChild(st); } handoutRuntime(pv); }
  if (inSession) {
    if (P.mode !== "match" && P.queue[P.i].kind === "listen" && !P.a && P.said !== P.i) { P.said = P.i; say(P.queue[P.i].c.say || P.queue[P.i].c.h, P.queue[P.i].c.p); }
    const f = $("#next") || $("#ty"); if (f) f.focus({ preventScroll: true });
    const fb = $(".fb"); if (fb && fb.scrollIntoView) fb.scrollIntoView({ block: "nearest" });
  }
}

/* ---------- doing things ---------- */
function matchRound() { const P = S.P, cards = P.queue.slice(P.i, P.i + 5); P.m = { cards, right: shuffle(cards.slice()), sel: "", bad: null, doneL: {}, doneR: {}, miss: {} }; }
function buildSetup() {
  const P = S.P, n = P.queue[P.i].c.tiles.length; let order = [...Array(n).keys()];
  for (let k = 0; k < 6 && order.every((v, i) => v === i); k++) order = shuffle(order);
  P.b = { order, picked: [], res: null };
}
function begin(mode) {
  fixSrc();
  let q, free = S.src !== "due";
  if (mode === "mix") {                       // today's session: the words that need it most, each asked the way that suits it
    let words = todaysWords().slice(0, TODAY); free = false;
    const dS = dueSentences().slice(0, SENT), used = {};
    if (!words.length && !dS.length) { words = shuffle(deck().slice()).slice(0, TODAY); free = true; }
    // What was missed in class leads: those words, then those sentences, then everything else that is due.
    const item = (c) => ({ c, kind: kindFor(c) }), build = (c) => { used[c.key] = 1; return { c, kind: "build" }; };
    q = words.filter(fromClass).map(item).concat(dS.filter(fromClass).map(build), words.filter((c) => !fromClass(c)).map(item), dS.filter((c) => !fromClass(c)).map(build));
    // Up to two of the words missed in class are also met inside a sentence, four sentences at most in one session.
    let more = 0;
    if (!free) words.filter(fromClass).forEach((c) => { if (more >= 2 || Object.keys(used).length >= 4) return; const s = sentenceWith(c, used); if (s) { more++; q.push(build(s)); } });
    if (!Object.keys(used).length) { const sen = shuffle(sentences())[0]; if (sen && q.length >= 4) q.push({ c: sen, kind: "build" }); }
  } else if (mode === "build") q = shuffle(sentences()).slice(0, 8).map((c) => ({ c, kind: "build" }));
  else if (mode === "match") q = shuffle(fit(mode, pool())).slice(0, 15);
  else q = shuffle(fit(mode, pool())).slice(0, SESSION).map((c) => ({ c, kind: mode }));
  if (!q.length) { toast("Nothing to practise there yet."); return false; }
  S.P = { mode, goal: q.length, from: S.view === "today" ? "today" : "practice", queue: q, i: 0, open: false, seen: 0, ok: 0, free, missed: {}, a: null, opts: null, optsI: -1, said: -1, log: [], turn: 0 };
  if (mode === "match") matchRound();
  if (mode !== "match" && q[0].kind === "build") buildSetup();
  S.view = "practice"; if (mode !== "mix") { S.mode = mode; try { localStorage.setItem("kehou-mode", mode); } catch (e) {} }
  window.scrollTo(0, 0);
}
function bump() {
  if (D.admin) return;                        // the tutor trying an exercise doesn't add to the student's count for the day
  const pr = D.own.progress; pr.days[today()] = (pr.days[today()] || 0) + 1;
  const cut = iso(new Date(Date.now() - 120 * 864e5));
  Object.keys(pr.days).forEach((d) => { if (d < cut) delete pr.days[d]; });
}
function grade(c, right) {                    // record one answer against the word
  const P = S.P, first = !P.missed[c.key];
  if (first) { P.seen++; if (right) P.ok++; bump(); }
  rest(c, right, first);
}
function rest(c, right, first) {              // when it comes back: at once if wrong, otherwise after a longer rest each time
  const P = S.P, pr = D.own.progress;
  const cur = pr.box[c.key] || { b: 0, due: 0 };
  if (!right) { P.missed[c.key] = 1; pr.box[c.key] = { b: 0, due: Date.now(), t: Date.now() }; }
  else if (!P.free || !pr.box[c.key] || cur.due <= Date.now()) {
    const b = first ? Math.min(cur.b + 1, GAP.length - 1) : 1;      // missed today: see it again tomorrow
    pr.box[c.key] = { b, due: startOfDay() + GAP[b] * 864e5, t: Date.now() };
  }
}
function next(right) {                        // move on; a missed word comes round again, as a straight question
  const P = S.P, it = P.queue[P.i]; P.turn++;
  if (!right) P.queue.push({ c: it.c, kind: P.mode === "mix" ? kindFor(it.c, true) : it.kind });
  P.i++; P.open = false; P.a = null;
  if (P.i < P.queue.length && P.queue[P.i].kind === "build") buildSetup();
  keep("progress", P.i >= P.queue.length);
}
// A right answer moves on by itself after a moment; a wrong one waits for the student to read the correction.
function answered(right) {
  const P = S.P, turn = P.turn, c = P.queue[P.i].c; P.log[P.i] = right;
  if (right) setTimeout(() => { if (S.P === P && P.turn === turn && P.a && S.view === "practice") { next(true); render(); } }, !c.tiles && exampleFor(c.h) ? 1900 : 900);   // longer when there is an example to read
}
// Reads flashcards exported or copied from other apps: one card per line, in columns split by tabs, commas or semicolons.
// Works out which column is the characters, which is pinyin and which is the meaning, whatever order they come in.
// Everyday English words that happen to be spelt like pinyin syllables.
const ENGLISH = "a an he she me men man you your long can pan fan sun ran run bang song sang hang pin pen ten hen die lie tie pie ban to too gang wan one bun sum".split(" ");
function parseCards(text) {
  const CJK = /[㐀-鿿豈-﫿]/, TONE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|[a-zü:][1-5](?![0-9])/i;
  const SYL = "(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ing|ong|iao|ian|uai|uan|van|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ua|uo|ui|un|ve|ue|vn|a|o|e|i|u|v)r?[1-5]?";
  const ONE = new RegExp("^" + SYL + "$");
  // Is this cell pinyin? Each word is checked a syllable at a time, marking which positions can be reached,
  // so the work grows in step with the length and hostile text cannot stall it.
  const isPy = (c) => {
    const t = String(c).toLowerCase().replace(/u:|ü/g, "v").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    if (!t || t.length > 80) return false;
    return t.split(/[\s'’·-]+/).every((w) => { if (!w) return true; if (w.length > 40) return false;
      const ok = new Uint8Array(w.length + 1); ok[0] = 1;
      for (let i = 0; i < w.length; i++) { if (!ok[i]) continue; for (let n = 1; n <= 7 && i + n <= w.length; n++) if (ONE.test(w.slice(i, i + n))) ok[i + n] = 1; }
      return !!ok[w.length]; });
  };
  const strip = (x) => String(x || "").replace(/\[sound:[^\]]*\]/g, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const split = (l) => { const out = []; let cur = "", q = false; l = l.replace(/\s[-–—=:]\s|[|]/g, ",");
    for (let i = 0; i < l.length; i++) { const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (!q && /[,;]/.test(ch)) { out.push(cur); cur = ""; } else cur += ch; }
    out.push(cur);
    // Chinese commas and colons separate cells only when nothing else does and what follows is not more Chinese (a sentence keeps its commas).
    if (out.length === 1) { const z = l.split(/[，；：]/); if (z.length > 1 && z.slice(1).every((x) => x.trim() && !CJK.test(x))) return z; }
    return out; };
  // Long lines and huge files are cut down first, so no pasted or uploaded text can make the page hang.
  // Left out before reading: comment lines (# and //) and lesson headings such as 第三课.
  const lines = String(text || "").slice(0, 2e6).replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() && !/^\s*(#|\/\/)/.test(l) && !/^\s*第[一二三四五六七八九十百\d]+[课課章单單元节節篇]/.test(l)).slice(0, 5000).map((l) => l.slice(0, 1000));
  const unq = (x) => { const t = x.trim(); return /^".*"$/.test(t) && t.length > 1 ? t.slice(1, -1).replace(/""/g, '"') : x; };      // "quoted" cells in tab-separated exports
  const cells = (l) => { let c = l.indexOf("\t") >= 0 ? l.split("\t").map(unq) : split(l);                 // each line is read by its own separator
    if (c.length === 2 && l.indexOf("\t") >= 0 && !CJK.test(c[1])) { const z = c[1].split(/\s[-–—=:]\s/); if (z.length === 2) c = [c[0], z[0], z[1]]; }   // "你好 ⇥ nǐ hǎo - hello"
    return c.map(strip); };
  // Clutter around the characters: list numbering, bullets, and the other script in brackets (你好[你好]).
  const tidyH = (h) => h.replace(/^\s*(?:\d{1,4}\s*[.)、．]|[•·\-–—*])\s*/, "").replace(/[\[【(（][㐀-鿿豈-﫿·\s]+[\]】)）]/g, "").trim() || h;
  // A heading row ("characters, pinyin, meaning" in any order) settles which column is which.
  let map = null;
  if (lines.length > 1 && !CJK.test(lines[0])) {
    const hd = cells(lines[0]).map((c) => c.toLowerCase()), find = (re) => hd.findIndex((c) => re.test(c));
    const tr = find(/traditional/), si = find(/simplified/), both = tr >= 0 && si >= 0;
    const h = both ? (trad ? tr : si) : find(/character|hanzi|chinese|simplified|traditional|term|word|front|headword/), p = find(/pinyin|pronunc|reading|romani/), m = find(/meaning|definition|english|translation|gloss|back/);
    if (h >= 0 && (p >= 0 || m >= 0) && hd.length <= 8 && hd.every((c) => c.length <= 30)) map = { h, p, m, skip: both ? (trad ? si : tr) : -1 };
  }
  const rows = []; let skipped = 0, open = null, taken = 0;
  lines.forEach((l, n) => {
    const all = cells(l);
    // A line with no Chinese, straight after a line that was only characters, belongs to that word.
    if (open && taken < 2 && !CJK.test(l) && l.trim().length <= 160) {
      const t = strip(l);
      if (!open.p && TONE.test(t) && isPy(t.replace(/[()（）\[\]]/g, ""))) { open.p = t.replace(/[()（）\[\]]/g, ""); taken++; return; }      // pinyin is told from a meaning by its tone marks
      if (!open.m && t) { open.m = t; taken++; return; }
    }
    open = null; taken = 0;
    if (map && n === 0) return;
    if (map && CJK.test(all[map.h] || "")) {
      let h0 = all[map.h], p0 = map.p >= 0 ? all[map.p] || "" : "";
      const o = /^([\u3400-\u9fff\uf900-\ufaff·\s]+?)\s*[(（\[]\s*([^)）\]]+?)\s*[)）\]]$/.exec(h0);
      if (!p0 && o && (TONE.test(o[2]) || isPy(o[2]))) { h0 = o[1].trim(); p0 = o[2].trim(); }
      rows.push({ h: tidyH(h0), p: p0, m: all.filter((c, i) => c && i !== map.h && i !== map.p && i !== map.skip).join("; ") }); return; }
    const cols = all.filter(Boolean), hi = cols.findIndex((c) => CJK.test(c));
    if (hi < 0) { skipped++; return; }
    if (cols.every((c) => /^(汉字|漢字|中文|生词|生詞|词语|詞語|单词|單詞|拼音|意思|英文|解释|解釋|翻译|翻譯|pinyin|english|meaning)$/i.test(c))) { skipped++; return; }   // a heading row written in Chinese
    let h = cols[hi].replace(/^\s*(?:\d{1,4}\s*[.)、．]|[•·*])\s*(?=[㐀-鿿豈-﫿])/, ""), p = ""; const rest = cols.filter((c, i) => i !== hi);      // "1. 苹果 …": the numbering is not part of the word
    const br = /^([㐀-鿿豈-﫿·\s]+?)\s*[(（\[]\s*([^)）\]]{1,60})\s*[)）\]]\s*(.*)$/.exec(h);      // "苹果 (píngguǒ) apple" in one cell
    if (br && (TONE.test(br[2]) || isPy(br[2]))) { h = br[1].trim(); p = br[2].trim(); if (br[3]) rest.unshift(br[3].replace(/^[-–—:=]\s*/, "")); }
    else { const sp = /^([㐀-鿿豈-﫿·]+)(?:\s*[:=]\s*|\s+)(\S.*)$/.exec(h);                                          // "生活 shēnghuó life" in one cell
      if (sp && !CJK.test(sp[2])) { const w = sp[2].split(/\s+/), bare1 = (x) => x.replace(/[()（）\[\],;.:]/g, ""); let n = 0;
        while (n < w.length && isPy(bare1(w[n])) && TONE.test(w[n])) n++;
        if (!n && isPy(sp[2])) n = w.length;                                                                         // pinyin typed without tones, and nothing else
        if (n) { h = sp[1]; p = w.slice(0, n).map(bare1).join(" "); if (w.length > n) rest.unshift(w.slice(n).join(" ").replace(/^[-–—:=]\s*/, "").replace(/^[(（\[](.*)[)）\]]$/, "$1")); }
        else if (!rest.length && /[A-Za-z]/.test(sp[2])) { h = sp[1]; rest.unshift(sp[2]); } } }      // "苹果 apple": characters, then a meaning
    let unsure = false;
    if (!p) {
      let pi = rest.findIndex((c) => isPy(c) && TONE.test(c));
      if (pi < 0 && rest.length >= 2) {                                    // pinyin typed without tones
        // Without tone marks, a short English meaning can look like pinyin too ("he", "you", "man"). When two cells both could be
        // pinyin, the one that is an everyday English word is taken as the meaning; if that doesn't settle it, the row is marked to be checked.
        const cand = rest.map((c, n) => n).filter((n) => isPy(rest[n])), plainEn = (c) => c.toLowerCase().split(/\s+/).some((w) => ENGLISH.indexOf(w) >= 0);
        if (cand.length === 1) { pi = cand[0]; unsure = plainEn(rest[pi]); }
        else if (cand.length > 1) { const not = cand.filter((n) => !plainEn(rest[n])); pi = not.length ? not[0] : cand[0]; unsure = not.length !== 1; }
      }
      if (pi >= 0) p = rest.splice(pi, 1)[0];
    }
    const made = { h: tidyH(h), p, m: rest.join("; ") }; if (unsure) made.unsure = true; rows.push(made);
    if (!made.p || !made.m) { open = made; taken = 0; }                // the next line or two may fill it in
  });
  return { rows, skipped };
}
function lookThrough(text) {
  const got = parseCards(text);
  if (!got.rows.length) { toast(String(text || "").trim() ? "No Chinese characters were found in that. Each card needs the characters." : "Choose a file or paste your cards first."); return false; }
  const have = {}; D.own.cards.items.forEach((c) => { have[c.h] = 1; });
  const seen = {}; got.rows = got.rows.filter((r) => (seen[r.h] || have[r.h] ? false : (seen[r.h] = 1)));
  if (!got.rows.length) { toast("Those words are already in your list."); return false; }
  const room = Math.max(0, 800 - D.own.cards.items.length);
  if (got.rows.length > room) { got.over = got.rows.length - room; got.rows = got.rows.slice(0, room); }
  if (!got.rows.length) { toast("Your list is full at 800 words. Remove some to add more."); return false; }
  S.imp = got; got.left = [];
  if (got.rows.some((r) => !r.p || !r.m || r.unsure)) fillIn(got);          // something is missing: have it filled in and the list tidied
}
// Rows that lack pinyin or a meaning are sent to be completed, a hundred at a time, three lots at once. Complete rows are
// never sent. Each row comes back under its own number, so none can go missing; a row judged not to be a word is set
// aside in `left`, where the student can still add it. If it can't be done, the rows stay exactly as they were read.
function fillIn(imp) {
  const todo = imp.rows.filter((r) => !r.p || !r.m || r.unsure), lots = [];        // incomplete, or pinyin and meaning possibly swapped
  for (let i = 0; i < todo.length; i += 100) lots.push(todo.slice(i, i + 100));
  imp.fill = { done: 0, total: todo.length, why: "", filled: 0 };
  let nextLot = 0;
  const show = () => { if (S.imp === imp && S.view === "mine") render(true); };
  const run = async () => {
    while (nextLot < lots.length && S.imp === imp && !imp.fill.why) {
      const lot = lots[nextLot++];
      try {
        const r = await call("POST", "api/tidy", { rows: lot.map((c) => [c.h, c.p, c.m]) }), j = await r.json().catch(() => ({}));
        if (!r.ok) { imp.fill.why = j.error === "daily_limit" || j.error === "month_limit" ? "limit" : "failed"; break; }
        (j.rows || []).forEach((x) => { const c = lot[x.n]; if (!c) return; c.h = String(x.h || c.h); c.p = String(x.p || c.p); c.m = String(x.m || c.m); imp.fill.filled++; });
        (j.dropped || []).forEach((n) => { const c = lot[n]; if (c) { c.out = true; imp.left.push(c); } });
      } catch (e) { imp.fill.why = "failed"; break; }
      imp.fill.done += lot.length; show();
    }
  };
  Promise.all([run(), run(), run()]).then(() => {
    if (S.imp !== imp) return;
    const seen = {}; imp.rows = imp.rows.filter((c) => !c.out && (seen[c.h] ? false : (seen[c.h] = 1)));
    imp.fill.ok = !imp.fill.why; imp.fill.over = true; show();
  });
}
function addCards(list) {
  const items = D.own.cards.items, have = {}; items.forEach((c) => { have[c.h] = 1; });
  let n = 0;
  list.forEach((c) => { const h = String(c.h || "").trim().slice(0, 40); if (!h || have[h] || items.length >= 800) return; have[h] = 1; items.unshift({ id: newId(), h, p: String(c.p || "").trim().slice(0, 80), m: String(c.m || "").trim().slice(0, 160) }); n++; });
  if (n) keep("cards", true);
  return n;
}
function shrink(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.7)); };
    img.onerror = () => { URL.revokeObjectURL(url); no(); };
    img.src = url;
  });
}
function duoSend(method, body, done) {
  const WHY = { not_found: "No Duolingo profile has that username. Check the spelling, and that your profile is public in Duolingo's privacy settings.", bad_name: "That doesn't look like a Duolingo username.", slow_down: "Give it a few seconds, then try again." };
  S.busy = "duo";
  call(method, "api/duolingo", body).then(async (r) => {
    const j = await r.json().catch(() => ({})); S.busy = "";
    if (r.ok) { if (j.duo) D.own.duolink = j.duo; else delete D.own.duolink; toast(done); }
    else toast(WHY[j.error] || "Couldn't reach Duolingo just now. Try again later.");
    if (S.view === "mine") render(true);
  }, () => { S.busy = ""; toast("Couldn't connect. Check your connection."); if (S.view === "mine") render(true); });
}
const ACT = {
  reload() { location.reload(); },
  code() { useCode(); return false; },
  accent(id) { kewaiAccent.set(id); return "keep"; },
  map(place) { if (window.kewaiMaps) kewaiMaps.open(place); return false; },
  maps(id) { if (window.kewaiMaps) kewaiMaps.set(id); return "keep"; },
  custom() { S.custom = !S.custom; window.scrollTo(0, 0); },
  "words-toggle"() { S.wordsOpen = !S.wordsOpen; return "keep"; },
  "words-wipe-ask"() { S.wipeAsk = !S.wipeAsk; },
  "words-wipe"() { const n = D.own.cards.items.length; D.own.cards.items = []; S.wipeAsk = false; S.wordsOpen = false; keep("cards", true); toast("Removed " + WORDS(n) + "."); },
  "talk-all"() { S.talkAll = true; return "keep"; },
  "talk-open"() { S.talkOpen = true; setTimeout(() => { const t = $("#t-text"); if (t) t.focus({ preventScroll: true }); const b = document.getElementById("talk"); if (b) b.scrollIntoView({ block: "nearest" }); }, 30); return "keep"; },
  "talk-send"() { const el = $("#t-text"), text = ((el && el.value) || "").trim().slice(0, 4000); if (!text) { toast("Write something first."); return false; } if (S.talking) return false;
    S.talking = true; render("keep");
    call("PUT", ME + (ME.indexOf("?") < 0 ? "?" : "&") + "doc=talk", { text }).then((r) => r.json().catch(() => ({})).then((j) => ({ r, j }))).then(({ r, j }) => { S.talking = false;
      if (r.ok && j.ok && j.item) { D.talk = talkItems().concat(j.item); const e2 = $("#t-text"); if (e2) e2.value = ""; toast("Sent. Your tutor will see it in kewai."); }
      else toast(r.status === 429 ? "That's a lot of messages for one day. Please try again tomorrow." : r.status === 401 ? "Please open your link again to send this." : "It didn't send. Please try again.");
      render("keep"); }, () => { S.talking = false; toast("It didn't send. Check your connection and try again."); render("keep"); });
    return false; },
  "replies-seen"() { D.own.prefs.replySeen = Math.max(Date.now(), ...Object.keys(D.replies).map((k) => Number(D.replies[k].at) || 0)); const P = homePrefs(); D.own.prefs.order = P.order; D.own.prefs.hidden = P.hidden; keep("prefs", true); return "keep"; },
  "home-hide"(id) { const P = homePrefs(), n = P.hidden.indexOf(id); if (n < 0) P.hidden.push(id); else P.hidden.splice(n, 1);
    D.own.prefs.order = P.order; D.own.prefs.hidden = P.hidden; keep("prefs", true); },
  "say-word"(id) { say(id); return false; },
  remind(id) { const k = id.split(":")[0], v = id.slice(k.length + 1), val = k === "lead" ? +v : k === "news" ? v === "on" : v;
    kewaiNative.set(k, val).then((ok) => { if (!ok && val) toast("Notifications are off for kewai. Turn them on in the Settings app, then try again."); syncReminders(); render(true); }); return false; },
  "news-yes"() { newsAsked(true); return ACT.remind("news:on"); },
  "news-no"() { newsAsked(true); },
  "signout-ask"() { S.outAsk = true; }, "signout-no"() { S.outAsk = false; },
  signout() { newsAsked(false); if (window.kewaiNative && kewaiNative.widget) kewaiNative.widget(null); if (window.kewaiNative && kewaiNative.clear) kewaiNative.clear(); (window.kewaiNative && kewaiNative.forget ? kewaiNative.forget() : Promise.resolve()).then(() => call("DELETE", "api/student", {})).then(() => location.replace(window.kewaiNative && kewaiNative.on ? "./" : "/s"), () => toast("Couldn't sign out. Check your connection.")); return false; },
  share(id) {
    const on = D.sheets.some((x) => x.id === id), from = on ? D.sheets : D.hidden, to = on ? D.hidden : D.sheets, sh = from.find((x) => x.id === id);
    if (!sh) return false;
    from.splice(from.indexOf(sh), 1); to.push(sh); to.sort((a, b) => (a.date < b.date ? 1 : -1));
    call("PUT", "api/student?doc=share", { data: { id, shared: !on } }).then((r) => { if (!r.ok) throw 0; toast(on ? "Removed from their side. You still have it on yours." : "On their side now."); })
      .catch(() => { toast("Couldn't save that. Check your connection."); loadedAt = 0; lastSave = 0; refresh(); });
  },
  note(id) {
    const kind = id.slice(0, id.indexOf(":")), sheet = id.slice(id.indexOf(":") + 1), el = $(kind === "hw" ? "#n-hw" : "#n-q"), text = (el.value || "").trim().slice(0, 2000);
    if (!text) { toast("Write something first."); return false; }
    const sh = D.sheets.find((x) => x.id === sheet), items = D.own.notes.items;
    items.unshift({ id: newId(), date: today(), kind, sheet, title: sh ? sh.review.title || "" : "", text });
    items.length = Math.min(items.length, 60);
    keep("notes", true); toast("Sent.");
  },
  undo() { const f = undoFn; undoFn = null; $("#toast").hidden = true; if (f) f(); },
  "note-del"(id) { const was = D.own.notes.items; D.own.notes.items = was.filter((n) => n.id !== id); keep("notes", true); toastUndo("Note removed.", () => { D.own.notes.items = was; keep("notes", true); }); },
  tab(id) { S.view = id; S.sheet = null; S.P = null; S.custom = false; S.wipeAsk = false; S.outAsk = false; window.scrollTo(0, 0); },
  sheets() { S.sheet = null; },
  "sheet-ai"(id) { const sh = D.sheets.concat(D.hidden || []).find((x) => x.id === id); if (sh && window.kewaiMarkdown) copyText(kewaiMarkdown.sheet(sh, { chat: true, who: D.student }), "Copied. Paste it into your AI."); return false; },
  "ai-open"() { S.aiOpen = true; },
  "ai-reload"() { S.ai = null; return "keep"; },
  "ai-copy"(what) { const a = S.ai; if (!a) return false;
    if (what === "mcp") copyText(a.mcp, "Address copied."); else if (S.aiKey) copyText(what === "how" ? aiHow(a, S.aiKey) : S.aiKey, what === "how" ? "Copied. Paste it to your agent." : "Key copied.");
    return false; },
  "ai-key-done"() { S.aiKey = ""; return "keep"; },
  "ai-key"() { if (S.aiBusy) return false; S.aiBusy = true;
    call("POST", "api/ai?do=key", {}).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => { S.aiKey = j.key; }, () => toast("That didn't work. Try again.")).then(() => { S.aiBusy = false; loadAi(); });
    return "keep"; },
  "ai-key-off"() { if (S.aiBusy) return false; S.aiBusy = true; S.aiKey = "";
    call("DELETE", "api/ai?do=key", {}).then((r) => { if (r.ok) toast("The key no longer works."); else toast("That didn't work. Try again."); }, () => toast("That didn't work. Try again.")).then(() => { S.aiBusy = false; loadAi(); });
    return "keep"; },
  "ai-app-off"(g) { if (S.aiBusy) return false; S.aiBusy = true;
    call("DELETE", "api/ai?do=app&g=" + encodeURIComponent(g), {}).then((r) => { if (r.ok) toast("Disconnected."); else toast("That didn't work. Try again."); }, () => toast("That didn't work. Try again.")).then(() => { S.aiBusy = false; loadAi(); });
    return "keep"; },
  sheet(id) { S.view = "sheets"; S.sheet = id; window.scrollTo(0, 0); },
  "sheet-practice"(id) { S.src = "s:" + id; S.view = "practice"; S.sheet = null; S.P = null; window.scrollTo(0, 0); },
  go() { return begin("mix"); },
  learned() { const P = S.P, it = P.queue[P.i]; P.log[P.i] = true; P.queue.splice(Math.min(P.i + 4, P.queue.length), 0, { c: it.c, kind: kindFor(it.c, true) }); P.turn++; P.i++; P.open = false; P.a = null; if (P.queue[P.i].kind === "build") buildSetup(); },
  begin(id) { return begin(id); },
  round() { return begin(S.P.mode); },
  front(id) { S.front = id; try { localStorage.setItem("kehou-front", id); } catch (e) {} return "keep"; },
  flip() { S.P.open = !S.P.open; },
  say() { const c = S.P.queue[S.P.i].c; say(c.say || c.h, c.p); return false; },
  again() { S.P.log[S.P.i] = false; grade(S.P.queue[S.P.i].c, false); next(false); },
  got() { S.P.log[S.P.i] = true; grade(S.P.queue[S.P.i].c, true); next(true); },
  pick(id) {
    const P = S.P; if (P.a) return false;
    const c = P.queue[P.i].c, right = P.opts[+id].key === c.key;
    grade(c, right); P.a = { pick: +id, right }; answered(right);
  },
  check() {
    const P = S.P, typed = $("#ty").value.trim(); if (P.a) return false;
    if (!typed) { toast("Type the pinyin first."); return false; }
    const c = P.queue[P.i].c, right = pinyinOk(typed, c.p);
    grade(c, right); P.a = { typed, right }; answered(right);
  },
  tile(id) {
    const P = S.P, M = P.m, side = id[0], i = +id.slice(1);
    if ((side === "L" ? M.doneL : M.doneR)[i]) return false;
    M.bad = null;
    if (!M.sel || M.sel[0] === side) { M.sel = M.sel === id ? "" : id; return; }
    const l = side === "L" ? i : +M.sel.slice(1), r = side === "R" ? i : +M.sel.slice(1), c = M.cards[l];
    M.sel = "";
    if (c.m !== M.right[r].m) { M.miss[c.key] = 1; M.bad = [l, r]; return; }
    M.doneL[l] = 1; M.doneR[r] = 1; grade(c, !M.miss[c.key]);
    if (Object.keys(M.doneL).length < M.cards.length) return;
    P.i += M.cards.length; keep("progress", P.i >= P.queue.length);
    if (P.i < P.queue.length) matchRound();
  },
  chip(id) { const B = S.P.b; if (B.res != null || B.picked.indexOf(+id) >= 0) return false; B.picked.push(+id); },
  unpick(id) { const B = S.P.b; if (B.res != null) return false; B.picked.splice(+id, 1); },
  "check-build"() {
    const P = S.P, B = P.b, c = P.queue[P.i].c; if (B.res != null || B.picked.length < c.tiles.length) return false;
    // A sentence is remembered like a word: wrong comes back at once, right rests longer each time. An order that couldn't be checked changes nothing.
    const done = (right, alt) => { if (S.P !== P || P.b !== B) return; B.res = right; B.alt = alt || null; P.seen++; if (right) P.ok++; P.log[P.i] = right || !!(alt && alt.unsure); if (!(alt && alt.unsure) && c.key) rest(c, right, true); bump(); keep("progress"); };
    const mine = B.picked.map((t) => c.tiles[t]);
    if (mine.join("") === c.tiles.join("")) return done(true);
    // A different order can be just as right (明年我们… or 我们明年…), so it is checked, and the difference explained.
    const key = c.tiles.join("|") + ">" + mine.join("|"); ORDERS = ORDERS || {};
    if (ORDERS[key]) return done(ORDERS[key].verdict === "ok", ORDERS[key]);
    B.res = "wait";
    const slow = new Promise((r) => setTimeout(r, 15000, null));            // never left on "Checking…": after 15 seconds the sheet's own order is shown
    Promise.race([call("POST", "api/order", { tiles: c.tiles, picked: mine, meaning: c.m }).then((r) => (r.ok ? r.json() : null)).catch(() => null), slow])
      .then((j) => { if (j && (j.verdict === "ok" || j.verdict === "no")) { ORDERS[key] = j; done(j.verdict === "ok", j); }
        else done(false, { unsure: true, note: "kewai couldn't check your order just now, so it isn't marked wrong. Compare it with the sheet's: a different order is sometimes right too." });
        render(); });
  },
  next() {
    const P = S.P;
    if (P.queue[P.i].kind !== "build") return next(P.a.right);
    P.turn++; P.i++; P.a = null; if (P.i < P.queue.length && P.queue[P.i].kind === "build") buildSetup(); if (P.i >= P.queue.length) keep("progress", true);
  },
  stop() { const P = S.P; flush("progress"); S.P = null; if (P) { S.view = P.from || "practice"; if (P.seen) toast(D.admin ? "Stopped." : "Stopped. " + WORDS(P.seen) + " saved."); } },
  "card-add"() {
    const h = $("#c-h").value;
    if (!h.trim()) { toast("Type the characters first."); return false; }
    if (!addCards([{ h, p: $("#c-p").value, m: $("#c-m").value }])) { toast("That word is already in your list."); return false; }
  },
  "card-list"() { return lookThrough($("#c-list").value); },
  "card-link"() {
    const url = ($("#c-link").value || "").trim(); if (!url) { toast("Paste the link first."); return false; }
    S.busy = "imp"; S.impOpen = true;
    const WHY = { not_google: "That isn't a Google Docs or Sheets link.", private: "That file isn't shared by link. In Google, press Share and choose \"Anyone with the link\", or download it and choose the file here.", too_big: "That file is too big to read." };
    call("GET", "api/gdoc?url=" + encodeURIComponent(url)).then(async (r) => { const j = await r.json().catch(() => ({})); S.busy = "";
      if (!r.ok) toast(WHY[j.error] || "Couldn't reach Google just now. Try again, or download the file and choose it here."); else lookThrough(j.text || "");
      if (S.view === "mine") render(true); }, () => { S.busy = ""; toast("Couldn't connect. Check your connection."); if (S.view === "mine") render(true); });
  },
  "imp-add"() { const n = addCards(S.imp.rows); S.imp = null; S.impOpen = false; toast(n ? "Added " + n + (n === 1 ? " word." : " words.") + " They're in your practice now." : "You already had all of those."); },
  "imp-cancel"() { S.imp = null; S.impOpen = true; },
  "imp-keep"() { const I = S.imp; if (!I) return false; I.left.forEach((c) => { c.out = false; I.rows.push(c); }); I.left = []; },
  "card-del"(id) { const was = D.own.cards.items; D.own.cards.items = was.filter((c) => c.id !== id); keep("cards", true); toastUndo("Word removed.", () => { D.own.cards.items = was; keep("cards", true); render(); }); return "keep"; },
  "duo-connect"() {
    const name = $("#du").value.trim(); S.duoName = name;
    if (!name) { toast("Type your Duolingo username first."); return false; }
    duoSend("POST", { username: name }, "Duolingo connected.");
  },
  "duo-refresh"() { duoSend("POST", {}, "Up to date."); },
  "duo-off"() { S.duoName = ""; duoSend("DELETE", {}, "Duolingo disconnected."); },
  "duo-add"() {
    const streak = parseInt($("#d-streak").value, 10), xp = parseInt($("#d-xp").value, 10), f = $("#d-img").files[0];
    if (!(streak >= 0)) { toast("Type your streak first."); return false; }
    const add = (img) => {
      const es = D.own.duo.entries;
      es.unshift({ id: newId(), date: today(), streak, xp: xp >= 0 ? xp : 0, img: img || "" });
      es.forEach((e, i) => { if (i >= 3) e.img = ""; });           // keep only the newest screenshots
      es.length = Math.min(es.length, 40);
      keep("duo", true); toast("Check-in saved."); render();
    };
    if (f) shrink(f).then(add, () => { toast("Couldn't read that picture, so it was saved without it."); add(""); }); else add("");
    return false;
  },
  "duo-del"(id) { const was = D.own.duo.entries; D.own.duo.entries = was.filter((e) => e.id !== id); keep("duo", true); toastUndo("Check-in removed.", () => { D.own.duo.entries = was; keep("duo", true); }); },
  img(id) {
    const e = D.own.duo.entries.find((x) => x.id === id); if (!e || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(e.img || "")) return false;
    const ov = document.createElement("button"); ov.className = "view-img"; ov.style.border = "0"; ov.setAttribute("aria-label", "Close screenshot");
    const im = document.createElement("img"); im.src = e.img; im.alt = "Duolingo screenshot"; ov.appendChild(im);
    ov.addEventListener("click", () => ov.remove()); document.body.appendChild(ov); ov.focus();
    return false;
  }
};
// Dragging a row in "Customise this page". The row follows the finger or mouse, and the rows it passes slide
// out of the way. The arrow keys do the same from the keyboard.
let drag = null;
const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
function saveOrder() { const P = homePrefs(); D.own.prefs.order = [].map.call(document.querySelectorAll("#hlist .hrow"), (r) => r.dataset.k); D.own.prefs.hidden = P.hidden; D.own.prefs.arranged = true; keep("prefs", true); }
// Move `row` in the list, sliding every other row from where it was to where it lands. Returns how far `row` itself shifted.
function slide(list, row, move) {
  const rows = [].slice.call(list.children), was = rows.map((r) => r.getBoundingClientRect().top), top0 = row.offsetTop;
  move();
  rows.forEach((r, n) => { if (r === row) return; const d = was[n] - r.getBoundingClientRect().top; if (!d || calm) return;
    r.style.transition = "none"; r.style.transform = "translateY(" + d + "px)";
    requestAnimationFrame(() => requestAnimationFrame(() => { r.style.transition = "transform .2s cubic-bezier(.2,.7,.2,1)"; r.style.transform = ""; })); });
  return row.offsetTop - top0;
}
document.addEventListener("pointerdown", (ev) => {
  const g = ev.target.closest && ev.target.closest(".grip"); if (!g) return;
  const row = g.closest(".hrow");
  drag = { row, id: ev.pointerId, y0: ev.clientY }; row.style.transition = "box-shadow .15s"; row.classList.add("drag");
  try { g.setPointerCapture(ev.pointerId); } catch (e) {} ev.preventDefault();
});
document.addEventListener("pointermove", (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const row = drag.row, list = row.parentNode;
  row.style.transform = "translateY(" + (ev.clientY - drag.y0) + "px) scale(1.02)";
  const box = row.getBoundingClientRect(), mid = box.top + box.height / 2, prev = row.previousElementSibling, next = row.nextElementSibling;
  const half = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  let shift = 0;
  if (next && mid > half(next)) shift = slide(list, row, () => list.insertBefore(row, next.nextElementSibling));
  else if (prev && mid < half(prev)) shift = slide(list, row, () => list.insertBefore(row, prev));
  if (shift) { drag.y0 += shift; row.style.transform = "translateY(" + (ev.clientY - drag.y0) + "px) scale(1.02)"; }   // keep it under the finger
});
const drop = (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const row = drag.row; drag = null;
  row.style.transition = calm ? "none" : "transform .2s cubic-bezier(.2,.7,.2,1), box-shadow .2s"; row.style.transform = "";
  setTimeout(() => { row.classList.remove("drag"); row.style.transition = ""; }, calm ? 0 : 200);
  saveOrder();
};
document.addEventListener("pointerup", drop); document.addEventListener("pointercancel", drop);
document.addEventListener("keydown", (ev) => {
  const g = ev.target.closest && ev.target.closest(".grip"); if (!g || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown")) return;
  ev.preventDefault(); const row = g.closest(".hrow"), list = row.parentNode, to = ev.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling; if (!to) return;
  slide(list, row, () => list.insertBefore(row, ev.key === "ArrowUp" ? to : to.nextElementSibling)); saveOrder(); g.focus();
});
document.addEventListener("click", (ev) => {
  const el = ev.target.closest && ev.target.closest("[data-act]"); if (!el || !ACT[el.dataset.act]) return;
  if (!D && el.dataset.act !== "reload" && el.dataset.act !== "code") return;
  let res; try { res = ACT[el.dataset.act](el.dataset.id); } catch (e) { try { console.error(e); } catch (x) {} return crash(); }
  if (res !== false) render(res === "keep");      // "keep": a small switch was tapped; what is typed and opened on the page stays
});
/* ---------- reading files people already have: PDF, Word, Excel, plain text ---------- */
// Word and Excel files are zip folders of XML. This opens one and returns the named parts.
async function unzip(buf, want) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder(), out = {};
  let i = buf.byteLength - 22; while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw new Error("not a zip");
  const n = dv.getUint16(i + 10, true); let p = dv.getUint32(i + 16, true);
  for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    if (want.test(name)) {
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(start, start + size);
      if (method === 0) { out[name] = dec.decode(data); }
      else {                                                   // unpack, giving up if it grows past 30 MB
        const rd = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), bits = []; let got = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; if (got > 3e7) { try { rd.cancel(); } catch (e) {} throw new Error("too big"); } bits.push(value); }
        out[name] = dec.decode(await new Blob(bits).arrayBuffer());
      }
    }
    p += 46 + nl + el + cl;
  }
  return out;
}
const xml = (t) => new DOMParser().parseFromString(t, "application/xml");
async function docxText(buf) {
  const part = (await unzip(buf, /^word\/document\.xml$/))["word/document.xml"]; if (!part) throw new Error("no text");
  const lines = [], para = (p) => { let t = ""; (function go(n) { [].forEach.call(n.childNodes, (c) => { if (c.nodeName === "w:t") t += c.textContent; else if (c.nodeName === "w:tab") t += "\t"; else if (c.nodeName === "w:br") t += "\n"; else go(c); }); })(p); return t; };
  (function walk(n) { [].forEach.call(n.childNodes, (c) => {
    if (c.nodeName === "w:tbl") [].forEach.call(c.getElementsByTagName("w:tr"), (tr) => lines.push([].map.call(tr.getElementsByTagName("w:tc"), (tc) => [].map.call(tc.getElementsByTagName("w:p"), para).join(" ").trim()).join("\t")));
    else if (c.nodeName === "w:p") lines.push(para(c)); else walk(c); }); })(xml(part).documentElement);
  return lines.join("\n");
}
async function xlsxText(buf) {
  const parts = await unzip(buf, /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/), names = Object.keys(parts).filter((n) => /sheet\d+\.xml$/.test(n)).sort();
  if (!names.length) throw new Error("no sheet");
  const strings = parts["xl/sharedStrings.xml"] ? [].map.call(xml(parts["xl/sharedStrings.xml"]).getElementsByTagName("si"), (si) => [].map.call(si.getElementsByTagName("t"), (t) => t.textContent).join("")) : [];
  const col = (ref) => { let n = 0; for (const ch of String(ref).replace(/\d/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  return [].map.call(xml(parts[names[0]]).getElementsByTagName("row"), (row) => { const cells = [];
    [].forEach.call(row.getElementsByTagName("c"), (c) => { const v = c.getElementsByTagName("v")[0], is = c.getElementsByTagName("is")[0];
      const at = col(c.getAttribute("r")); if (!(at >= 0 && at < 40)) return;
      cells[at] = (c.getAttribute("t") === "s" ? strings[+(v && v.textContent)] : is ? is.textContent : v ? v.textContent : "") || ""; });
    return Array.from(cells, (x) => (x || "").replace(/\s+/g, " ")).join("\t"); }).join("\n");
}
async function pdfText(buf) {
  const base = location.origin + "/vendor/pdfjs4/", lib = await import(base + "pdf.min.mjs");      // this site's own copy of the PDF reader
  lib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  const doc = await lib.getDocument({ data: buf, cMapUrl: base + "cmaps/", cMapPacked: true }).promise, lines = [];
  for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter((it) => it.str && it.str.trim()), rows = {};
    items.forEach((it) => { const y = Math.round(it.transform[5] / 4); (rows[y] = rows[y] || []).push(it); });
    Object.keys(rows).sort((a, b) => b - a).forEach((y) => { let line = "", end = null;
      rows[y].sort((a, b) => a.transform[4] - b.transform[4]).forEach((it) => { const x = it.transform[4];
        line += (end === null ? "" : x - end > 14 ? "\t" : x - end > 2 ? " " : "") + it.str.trim(); end = x + (it.width || 0); });
      lines.push(line); });
  }
  return lines.join("\n").normalize("NFKC");      // PDFs often store 女 and 儿 as look-alike radical symbols; this turns them back into the real characters
}
function readFile(f) {
  const name = f.name.toLowerCase(), kind = /\.pdf$/.test(name) || f.type === "application/pdf" ? "pdf" : /\.docx$/.test(name) ? "docx" : /\.xlsx$/.test(name) ? "xlsx" : /\.(doc|xls|pages|numbers|key|pptx?)$/.test(name) ? "old" : "text";
  if (kind === "old") { toast("That kind of file can't be read here. Save it as PDF, .docx or .xlsx first."); return; }
  if (f.size > (kind === "text" ? 2e6 : 15e6)) { toast("That file is too big to read here."); return; }
  toast("Reading " + f.name + "…");
  (kind === "text" ? f.text() : f.arrayBuffer().then(kind === "pdf" ? pdfText : kind === "docx" ? docxText : xlsxText)).then((t) => {
    if (kind === "text" && /\u0000/.test(t.slice(0, 2000))) { toast("That isn't a text file. Try it as PDF, Word or Excel."); return; }
    if (kind === "pdf" && !String(t).trim()) { toast("That PDF is a picture of the page, so there is no text in it to read."); return; }
    if (lookThrough(t) !== false) render();
  }, () => toast(kind === "pdf" ? "Couldn't read that PDF. Check your connection and try again." : "Couldn't read that file."));
}
document.addEventListener("change", (ev) => {
  if (ev.target.id === "c-file" && ev.target.files[0]) readFile(ev.target.files[0]);
  if (ev.target.id === "d-img") { const el = $("#d-img-name"); if (el) el.textContent = ev.target.files[0] ? ev.target.files[0].name : "Optional"; }
});
// Dropping a file onto the import box does the same as choosing it.
document.addEventListener("dragover", (ev) => { const z = ev.target.closest && ev.target.closest("#c-drop"); if (z) { ev.preventDefault(); z.classList.add("over"); } });
document.addEventListener("dragleave", (ev) => { const z = ev.target.closest && ev.target.closest("#c-drop"); if (z && !z.contains(ev.relatedTarget)) z.classList.remove("over"); });
document.addEventListener("drop", (ev) => { const z = ev.target.closest && ev.target.closest("#c-drop"); if (!z) return; ev.preventDefault(); z.classList.remove("over"); const f = ev.dataTransfer && ev.dataTransfer.files[0]; if (f) readFile(f); });
// Finding a word in a long list: rows are filtered in place as you type.
document.addEventListener("input", (ev) => {
  if (ev.target.id !== "c-q") return;
  const q = ev.target.value.trim().toLowerCase(), list = $("#wlist"); if (!list) return;
  list.classList.toggle("finding", !!q);
  [].forEach.call(list.children, (row) => { row.hidden = !!q && row.textContent.toLowerCase().indexOf(q) < 0; });
});
document.addEventListener("change", (ev) => { if (ev.target.id === "src") { S.src = ev.target.value; render(); const el = $("#src"); if (el) el.focus(); } });
document.addEventListener("keydown", (ev) => {
  if (ev.isComposing || ev.keyCode === 229) return;
  const id = ev.target.id || "", run = (a, v) => { ev.preventDefault(); if (ACT[a](v) !== false) render(); };
  if (ev.key === "Enter" && /^c-[hpm]$/.test(id)) { ev.preventDefault(); if (ACT["card-add"]() !== false) { render(); $("#c-h").focus(); } return; }
  if (ev.key === "Enter" && id === "du") return run("duo-connect");
  if (ev.key === "Enter" && id === "code") { ev.preventDefault(); return useCode(); }
  if (ev.key === "Enter" && id === "ty") { if (ev.repeat) return ev.preventDefault(); return run("check"); }
  const P = S.P; if (!P || S.view !== "practice" || P.i >= P.queue.length || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;        // browser shortcuts and a held key are not answers
  const kind = P.mode === "match" ? "match" : P.queue[P.i].kind;
  if (kind === "cards") {
    if (ev.key === " " && ev.target.tagName !== "BUTTON") run("flip");
    else if (P.open && ev.key === "1") run("again");
    else if (P.open && ev.key === "2") run("got");
  } else if ((kind === "choose" || kind === "listen") && !P.a && /^[1-4]$/.test(ev.key) && P.opts && P.opts[+ev.key - 1]) run("pick", +ev.key - 1);
});
start();
})();
