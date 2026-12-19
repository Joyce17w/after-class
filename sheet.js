// The review sheet's look and its buttons (listen, hide pinyin, flashcards).
// Used by the tutor's app, by the students' page, and copied into exported web pages.
// Reading Chinese aloud. Phones ship several Chinese voices and the default is not always the clearest one,
// so this picks the best that is installed (premium and enhanced voices first, novelty voices never),
// waits for the voice list to load, and reads single words a touch slower than sentences.
// Pinyin for a student who does not read characters. kewaiTones turns tone marks into tone numbers, one after each
// syllable, with 0 for the neutral tone: "sījī" -> "si1ji1", "sìjì" -> "si4ji4", "péngyou" -> "peng2you0".
// Anything that is not pinyin (an English word, a number already written) is left exactly as it was.
var kewaiTones = (function () {
  var SYL = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(iang|iong|uang|ueng|iao|ian|uai|uan|üan|ang|eng|ong|ing|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ua|uo|ui|un|ue|üe|ün|a|o|e|i|u|ü)(r)?$/;
  var ALONE = /^(ng|n|m|r|hm|hng)$/;
  var MARK = { "̄": 1, "́": 2, "̌": 3, "̀": 4 };
  function word(w) {
    // letters without their marks, and which tone (if any) sits on each letter
    var base = "", tone = [], d = w.normalize("NFD");
    for (var i = 0; i < d.length; i++) {
      var ch = d[i];
      if (MARK[ch]) { if (!base) return w; if (tone[base.length - 1]) return w; tone[base.length - 1] = MARK[ch]; }
      else if (ch === "̈") { if (!/u$/i.test(base)) return w; base = base.slice(0, -1) + (base.slice(-1) === "U" ? "Ü" : "ü"); }
      else if (/[̀-ͯ]/.test(ch)) return w;
      else base += ch;
    }
    var low = base.toLowerCase().replace(/v/g, "ü"), n = low.length;
    if (!n || n > 60 || /[^a-zü]/.test(low)) return w;
    // the cheapest way to cut the word into syllables, each carrying at most one tone mark
    var best = new Array(n + 1), from = new Array(n + 1); best[0] = 0;
    for (var a = 0; a < n; a++) {
      if (best[a] == null) continue;
      for (var len = 1; len <= 7 && a + len <= n; len++) {
        var syl = low.slice(a, a + len), m = SYL.exec(syl), alone = !m && ALONE.test(syl);
        if (!m && !alone) continue;
        var marks = 0; for (var k = a; k < a + len; k++) if (tone[k]) marks++;
        if (marks > 1) continue;
        var cost = 1 + (m && m[3] ? 0.5 : 0) + (alone ? 1.5 : 0) + (m && !m[1] && a > 0 ? 2 : 0);
        if (best[a + len] == null || best[a] + cost < best[a + len]) { best[a + len] = best[a] + cost; from[a + len] = a; }
      }
    }
    if (best[n] == null) return w;
    var cuts = [], at = n; while (at > 0) { cuts.unshift([from[at], at]); at = from[at]; }
    return cuts.map(function (c) { var t = 0; for (var k = c[0]; k < c[1]; k++) if (tone[k]) t = tone[k]; return base.slice(c[0], c[1]) + t; }).join("");
  }
  return function (text) {
    return String(text == null ? "" : text).replace(/[A-Za-zÀ-ɏ̀-ͯ]+(?![0-9A-Za-zÀ-ɏ̀-ͯ])/g, function (w, i, all) {
      return /[0-9]/.test(all.charAt(i + w.length)) ? w : word(w.normalize("NFC"));
    });
  };
})();
// How one line of a sheet is shown to a student, by their pinyin setting ("only" and "numbers" mean no characters):
// the pinyin stands where the characters would be, and the characters are kept aside only for the voice.
var kewaiNoZh = function (mode) { return mode === "only" || mode === "numbers"; };
var kewaiLine = function (e, mode) {
  if (!e || typeof e !== "object") return e;
  var o = {}, k; for (k in e) o[k] = e[k];
  if (kewaiNoZh(mode) && e.pinyin) { o.say = e.hanzi || ""; o.hanzi = mode === "numbers" ? kewaiTones(e.pinyin) : e.pinyin; o.pinyin = ""; }
  else if (!e.hanzi && e.pinyin) { o.hanzi = mode === "numbers" ? kewaiTones(e.pinyin) : e.pinyin; o.pinyin = ""; o.say = ""; }
  else o.say = e.hanzi || "";
  return o;
};
// A sentence cut into labelled parts (who, when, where, action...), to show word order. Returns what to show:
// each part as it reads for this student, the order line, and the whole sentence put back together.
// The heading over a sheet's words: on a practice sheet (written between classes, from what was already taught) they are not new,
// unless some of them are (a first sheet, or new words the tutor asked for): then they are just "Words".
var kewaiWordHead = function (sheet, trad) { return !sheet || sheet.practice !== true ? [trad ? "生詞" : "生词", "New words"] : sheet.newWords === true ? [trad ? "詞語" : "词语", "Words"] : [trad ? "複習" : "复习", "Words to go back over"]; };
var kewaiBuild = function (b, mode) {
  var parts = (b && Array.isArray(b.parts) ? b.parts : []).filter(function (p) { return p && (p.hanzi || p.pinyin); }).map(function (p) { return kewaiLine(p, mode); });
  var zh = parts.every(function (p) { return /[\u3400-\u9fff\uf900-\ufaff]/.test(p.hanzi); });
  return { parts: parts, order: parts.map(function (p) { return String(p.label || "").trim(); }).filter(Boolean).join(" + "),
    hanzi: parts.map(function (p) { return p.hanzi; }).join(zh ? "" : " "), pinyin: parts.map(function (p) { return p.pinyin; }).filter(Boolean).join(" "),
    say: parts.map(function (p) { return p.say || ""; }).join(""), meaning: String((b && b.meaning) || "") };
};
var kewaiSayMaker = function () {
  var synth = window.speechSynthesis, voices = [], best = {};
  function load() { try { voices = synth.getVoices() || []; best = {}; } catch (e) { voices = []; } }
  if (synth) { load(); try { synth.addEventListener("voiceschanged", load); } catch (e) { synth.onvoiceschanged = load; } }
  function score(v, lang) {
    var n = (v.name || "") + " " + (v.voiceURI || ""), l = String(v.lang || "").replace("_", "-").toLowerCase(), want = lang.toLowerCase();
    if (l.slice(0, 2) !== "zh" || /hk|yue|wuu/.test(l)) return -1;                 // Mandarin only, never Cantonese
    var s = l === want ? 100 : 40;
    if (/premium/i.test(n)) s += 30; else if (/enhanced/i.test(n)) s += 20;
    if (/natural|neural|online/i.test(n)) s += 25;
    if (/google/i.test(n)) s += 15;
    if (/ting-?ting|li-?li|yu-?shu|mei-?jia|lilian|bin-?bin|li-?mu|han\b|xiaoxiao|yunxi/i.test(n)) s += 12;
    if (/compact/i.test(n)) s -= 8;
    if (/eloquence|eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i.test(n)) s -= 80;   // synthetic novelty voices
    return s;
  }
  function pick(lang) {
    if (best[lang] !== undefined) return best[lang];
    if (!voices.length) load();
    var top = null, ts = 0;
    voices.forEach(function (v) { var sc = score(v, lang); if (sc > ts) { ts = sc; top = v; } });
    if (voices.length) best[lang] = top;
    return top;
  }
  // On kewai's own pages, a neural voice from the server (api/say) reads first, and the phone's voice is the fallback.
  // Exported sheets never set say.cloud, so they keep the phone's voice. If the server can't read (not set up, offline,
  // signed out), the phone's voice takes over and the server is not asked again until the page reloads.
  var playing = null, clips = {}, cloudOff = false, fails = 0;
  function cloud(text, lang, pinyin) {
    if (!say.cloud || cloudOff || !window.Audio) return false;
    if (!/[\u3400-\u9fff]/.test(text)) return false;                               // the server reads Chinese only
    var key = lang + "|" + text + "|" + (pinyin || ""), a = clips[key], fellBack = false;
    function fallback() { if (fellBack) return; fellBack = true; if (++fails >= 2) cloudOff = true; delete clips[key]; device(text, lang); }
    if (!a) {
      a = new Audio("/api/say?t=" + encodeURIComponent(text) + "&l=" + encodeURIComponent(lang) + (pinyin ? "&p=" + encodeURIComponent(pinyin) : ""));
      a.preload = "auto"; clips[key] = a;
    }
    a.onerror = fallback;
    try { if (synth) synth.cancel(); } catch (e) {}
    if (playing && playing !== a) { try { playing.pause(); } catch (e) {} }
    playing = a;
    try { a.currentTime = 0; } catch (e) {}
    try { var pr = a.play(); if (pr && pr.catch) pr.catch(function (e) { if (!e || e.name !== "AbortError") fallback(); }); } catch (e) { fallback(); }
    return true;
  }
  function say(text, lang, pinyin) {
    var t = String(text || "").trim(); if (!t) return;
    lang = lang || "zh-CN";
    if (!cloud(t, lang, pinyin)) device(t, lang);
  }
  function device(text, lang) {
    if (!synth || !window.SpeechSynthesisUtterance) return;
    if (playing) { try { playing.pause(); } catch (e) {} }
    try {
      var t = String(text || "").trim(); if (!t) return;
      var short = Array.from(t).length <= 2;
      if (!/[。！？.!?]$/.test(t)) t += "。";                                       // a full stop keeps a lone word from being clipped
      var u = new SpeechSynthesisUtterance(t), v = pick(lang);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang;
      u.rate = short ? 0.88 : 0.95; u.pitch = 1; u.volume = 1;
      var busy = synth.speaking || synth.pending;
      synth.cancel();
      if (busy) setTimeout(function () { synth.speak(u); }, 80); else synth.speak(u);     // some phones drop a word spoken straight after a cancel
    } catch (e) {}
  }
  say.ok = !!(synth && window.SpeechSynthesisUtterance);
  // Is there a Mandarin voice on this device? true, false, or null while the list of voices has not arrived yet.
  say.zh = function () { if (say.cloud && !cloudOff) return true; if (!synth) return false; if (!voices.length) load(); return voices.length ? voices.some(function (v) { return score(v, "zh-CN") > 0; }) : null; };
  return say;
};
var kewaiSay = kewaiSayMaker();
kewaiSay.cloud = /^https?:$/.test(location.protocol);                             // kewai's own pages; exported copies leave it off
kewaiSay.src = "(" + kewaiSayMaker.toString() + ")()";
function handoutRuntime(root){
  var sheet = root.querySelector(".sheet"); if (!sheet) return;
  var lang = sheet.getAttribute("data-voice") || "zh-CN", synth = window.speechSynthesis;
  function say(t, p){ kewaiSay(t, lang, p); }
  if (kewaiSay.ok || kewaiSay.cloud) {
    sheet.querySelectorAll("[data-say]").forEach(function(el){
      var b = document.createElement("button"); b.type = "button"; b.className = "say"; b.setAttribute("aria-label", "Listen");
      b.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor"/><path d="M13 7a4 4 0 0 1 0 6M15 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
      b.addEventListener("click", function(){ var row = el.closest && el.closest("tr[data-p]"); say(el.getAttribute("data-say"), row ? row.getAttribute("data-p") : ""); });
      el.appendChild(b);
    });
  }
  function openCards(){
    var deck = [].slice.call(sheet.querySelectorAll("tr[data-w]")).map(function(r){ var t = r.querySelector("[data-say]"); return { h: r.getAttribute("data-w"), p: r.getAttribute("data-p"), m: r.getAttribute("data-m"), s: t ? t.getAttribute("data-say") : "" }; });
    if (!deck.length) return;
    var i = 0, open = false, ov = document.createElement("div"); ov.className = "cards";
    ov.innerHTML = '<div class="cbox"><p class="ccount"></p><div class="cwrap"><button type="button" class="card"><span class="ch"></span><span class="cp"></span><span class="cm"></span></button><button type="button" class="csay" aria-label="Listen"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor"/><path d="M13 7a4 4 0 0 1 0 6M15 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div><div class="cnav"><button type="button" data-c="prev">Back</button><button type="button" data-c="mix">Shuffle</button><button type="button" data-c="next">Next</button><button type="button" data-c="close">Close</button></div></div>';
    sheet.appendChild(ov);
    function draw(){ var c = deck[i]; ov.querySelector(".ccount").textContent = (i + 1) + " / " + deck.length;
      // the pinyin is on the front, unless "Hide pinyin" is on for the sheet: then it waits for the tap, like the meaning
      ov.querySelector(".ch").textContent = c.h; ov.querySelector(".cp").textContent = open || !sheet.classList.contains("no-py") ? c.p : "";
      ov.querySelector(".cm").textContent = open ? c.m : "Tap to see the meaning"; ov.querySelector(".cm").className = open ? "cm" : "cm dim";
      ov.querySelector(".csay").hidden = !(c.s && (kewaiSay.ok || kewaiSay.cloud)); }
    ov.querySelector(".csay").addEventListener("click", function(){ var c = deck[i]; if (c.s) say(c.s, c.p); });
    ov.querySelector(".card").addEventListener("click", function(){ open = !open; draw(); });
    ov.querySelectorAll("[data-c]").forEach(function(b){ b.addEventListener("click", function(){
      var k = b.getAttribute("data-c");
      if (k === "close") { ov.remove(); return; }
      if (k === "mix") { deck.sort(function(){ return Math.random() - 0.5; }); i = 0; }
      if (k === "next") i = (i + 1) % deck.length;
      if (k === "prev") i = (i - 1 + deck.length) % deck.length;
      open = false; draw(); }); });
    draw();
  }
  sheet.querySelectorAll("[data-t]").forEach(function(btn){ btn.addEventListener("click", function(){
    var k = btn.getAttribute("data-t"); if (k === "cards") { openCards(); return; }
    var off = sheet.classList.toggle("no-" + k); btn.textContent = (off ? "Show " : "Hide ") + btn.getAttribute("data-label");
  }); });
  if (root === document) window.addEventListener("beforeprint", function(){ sheet.querySelectorAll("details").forEach(function(d){ d.open = true; }); });
}
var SHEET_CSS = `
.sheet{--ink:#1d1d1b;--mut:#66665f;--line:#dcdcd3;box-sizing:border-box;max-width:740px;margin:0 auto;padding:40px 28px 56px;background:#fff;color:var(--ink);color-scheme:light;
 font:16px/1.55 "Avenir Next","Segoe UI","Helvetica Neue",Arial,"PingFang SC","PingFang TC","Microsoft YaHei",sans-serif;position:relative}
.sheet *{box-sizing:border-box}
.sheet p,.sheet h1,.sheet h2{margin:0}
.sheet .zh{font-family:"Kaiti SC","Kaiti TC","STKaiti","KaiTi","BiauKai","DFKai-SB","Songti SC","SimSun",serif}
.sheet .brand{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--ac)}
.sheet h1{font-size:30px;line-height:1.15;margin-top:4px;text-wrap:balance}
.sheet .meta{color:var(--mut);font-size:14px;margin-top:4px;display:flex;gap:16px}
.sheet .top{border-bottom:2px solid var(--ac);padding-bottom:14px}
.sheet .tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.sheet button{font:inherit;color:inherit;cursor:pointer}
.sheet .tools button,.sheet .cnav button{border:1px solid var(--line);background:#fff;border-radius:99px;padding:8px 14px;font-size:14.5px}
.sheet .note{margin-top:20px;font-size:17px;white-space:pre-line}
.sheet section{margin-top:30px}
.sheet h2{font-size:15px;font-weight:600;color:var(--ac);display:flex;gap:10px;align-items:baseline;margin-bottom:8px}
.sheet h2 .zh{font-size:22px}
.sheet table{border-collapse:collapse;width:100%}
.sheet td{padding:9px 10px 9px 0;border-top:1px solid var(--line);vertical-align:baseline}
.sheet td.w{font-size:26px;line-height:1.2;white-space:nowrap}
.sheet td.p{color:var(--ac);white-space:nowrap}
.sheet .wn{display:block;color:var(--mut);font-size:14px}
.sheet .say{border:0;background:none;color:var(--ac);padding:11px 10px;margin:-11px 0 -11px 2px;vertical-align:middle;line-height:0}
.sheet .say:hover{color:var(--ac)}
.sheet .lines{display:flex;flex-direction:column;gap:14px}
.sheet .ln{position:relative}
.sheet .ln .zh{font-size:22px;line-height:1.35}
.sheet .ln .py{color:var(--ac);font-size:15px}
.sheet .ln .en{color:var(--mut);font-size:15px}
.sheet .g{border-left:3px solid var(--ac);padding-left:14px;margin-top:14px;position:relative}
.sheet .bd{margin-top:14px;position:relative}
.sheet .bd+.bd{margin-top:22px}
.sheet .bdrow{display:flex;flex-wrap:wrap;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.sheet .bp{flex:1 1 auto;min-width:64px;display:flex;flex-direction:column;text-align:center;padding:10px 8px 0;border-right:1px solid var(--line);position:relative}
.sheet .bp:last-of-type{border-right:0}
.sheet .bp .zh{font-size:24px;line-height:1.3}
.sheet .bp .py{font-size:14px}
.sheet .bp .lb{margin:auto -8px 0;padding:5px 6px;border-top:8px solid #fff;background:#f1f1ec;font-size:11.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.sheet .bd .whole{margin-top:10px}
.sheet .bdorder{font-size:12.5px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--mut);margin-bottom:8px}
.sheet .g .pat{font-weight:600;font-size:18px}
.sheet .g .ex{white-space:pre-line}
.sheet .g .lines{margin-top:10px;gap:8px}
.sheet .g .ln .zh{font-size:20px}
.sheet ol{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:12px}
.sheet li{position:relative}
.sheet details{margin-top:4px}
.sheet summary{color:var(--mut);font-size:14px;cursor:pointer}
.sheet details p,.sheet .ans{margin-top:4px;color:var(--ac)}
.sheet .hw{white-space:pre-line}
.sheet .sign{margin-top:34px;white-space:pre-line}
.sheet.no-py .py,.sheet.no-py td.p{visibility:hidden}
.sheet.no-en .en,.sheet.no-en td.m{visibility:hidden}
.sheet .cards{position:fixed;inset:0;background:rgba(20,20,18,.55);display:grid;place-items:center;padding:16px;z-index:20}
.sheet .cbox{background:#fff;border-radius:10px;padding:18px;width:min(420px,100%);display:flex;flex-direction:column;gap:12px}
.sheet .ccount{color:var(--mut);font-size:13px;text-align:center}
.sheet .card{border:1px solid var(--line);border-radius:8px;background:#fff;min-height:220px;display:flex;flex-direction:column;gap:6px;align-items:center;justify-content:center;padding:16px}
.sheet .ch{font:56px/1.1 "Kaiti SC","Kaiti TC","STKaiti","KaiTi","BiauKai","DFKai-SB","Songti SC","SimSun",serif}
.sheet .cp{color:var(--ac);min-height:1.5em;font-size:20px}
.sheet .cwrap{position:relative}.sheet .cwrap .card{width:100%;padding-top:58px;padding-bottom:30px}
.sheet .csay{position:absolute;top:10px;right:10px;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:#fff;color:var(--ac);display:grid;place-items:center}
.sheet .csay[hidden]{display:none}
.sheet .cm.dim{color:var(--mut);font-size:14px}
.sheet .cnav{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
@media (max-width:520px){.sheet{padding:26px 18px 40px}}
/* On a phone a word row is two lines: the word and its pinyin, then the meaning. Three squeezed columns broke words in the middle. */
@media (max-width:520px){.sheet tr[data-w]{display:grid;grid-template-columns:fit-content(72%) 1fr auto;column-gap:12px;align-items:baseline;border-top:1px solid var(--line);padding:9px 0}
.sheet tr[data-w] td{border-top:0;padding:0;min-width:0}
.sheet tr[data-w] td.w{font-size:24px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
.sheet tr[data-w] td.p{white-space:normal;overflow-wrap:anywhere}
.sheet tr[data-w] td.m{grid-column:1/-1;grid-row:2;padding-top:2px}
.sheet tr[data-w] td.r{grid-column:3;grid-row:1}}
@media print{.sheet{padding:0;max-width:none}.sheet .tools,.sheet .say,.sheet .cards{display:none!important}.sheet section{break-inside:avoid-page}.sheet.no-py .py,.sheet.no-py td.p,.sheet.no-en .en,.sheet.no-en td.m{visibility:visible}}
`;
