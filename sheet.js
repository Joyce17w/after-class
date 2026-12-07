// The review sheet's look and its buttons (listen, hide pinyin, flashcards).
// Used by the tutor's app, by the students' page, and copied into exported web pages.
// Reading Chinese aloud. Phones ship several Chinese voices and the default is not always the clearest one,
// so this picks the best that is installed (premium and enhanced voices first, novelty voices never),
// waits for the voice list to load, and reads single words a touch slower than sentences.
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
      b.innerHTML = '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor"/><path d="M13 7a4 4 0 0 1 0 6M15 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
      b.addEventListener("click", function(){ var row = el.closest && el.closest("tr[data-p]"); say(el.getAttribute("data-say"), row ? row.getAttribute("data-p") : ""); });
      el.appendChild(b);
    });
  }
  function openCards(){
    var deck = [].slice.call(sheet.querySelectorAll("tr[data-w]")).map(function(r){ return { h: r.getAttribute("data-w"), p: r.getAttribute("data-p"), m: r.getAttribute("data-m") }; });
    if (!deck.length) return;
    var i = 0, open = false, ov = document.createElement("div"); ov.className = "cards";
    ov.innerHTML = '<div class="cbox"><p class="ccount"></p><button type="button" class="card"><span class="ch"></span><span class="cp"></span><span class="cm"></span></button><div class="cnav"><button type="button" data-c="prev">Back</button><button type="button" data-c="mix">Shuffle</button><button type="button" data-c="next">Next</button><button type="button" data-c="close">Close</button></div></div>';
    sheet.appendChild(ov);
    function draw(){ var c = deck[i]; ov.querySelector(".ccount").textContent = (i + 1) + " / " + deck.length;
      ov.querySelector(".ch").textContent = c.h; ov.querySelector(".cp").textContent = open ? c.p : "";
      ov.querySelector(".cm").textContent = open ? c.m : "Tap to check"; ov.querySelector(".cm").className = open ? "cm" : "cm dim"; }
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
.sheet .tools button,.sheet .cnav button{border:1px solid var(--line);background:#fff;border-radius:99px;padding:4px 12px;font-size:13.5px}
.sheet .note{margin-top:20px;font-size:17px;white-space:pre-line}
.sheet section{margin-top:30px}
.sheet h2{font-size:15px;font-weight:600;color:var(--ac);display:flex;gap:10px;align-items:baseline;margin-bottom:8px}
.sheet h2 .zh{font-size:22px}
.sheet table{border-collapse:collapse;width:100%}
.sheet td{padding:9px 10px 9px 0;border-top:1px solid var(--line);vertical-align:baseline}
.sheet td.w{font-size:26px;line-height:1.2;white-space:nowrap}
.sheet td.p{color:var(--ac);white-space:nowrap}
.sheet .wn{display:block;color:var(--mut);font-size:14px}
.sheet .say{border:0;background:none;color:var(--mut);padding:2px 6px;margin-left:4px;vertical-align:middle}
.sheet .say:hover{color:var(--ac)}
.sheet .lines{display:flex;flex-direction:column;gap:14px}
.sheet .ln{position:relative}
.sheet .ln .zh{font-size:22px;line-height:1.35}
.sheet .ln .py{color:var(--ac);font-size:15px}
.sheet .ln .en{color:var(--mut);font-size:15px}
.sheet .g{border-left:3px solid var(--ac);padding-left:14px;margin-top:14px;position:relative}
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
.sheet .cp{color:var(--ac);min-height:1.5em}
.sheet .cm.dim{color:var(--mut);font-size:14px}
.sheet .cnav{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
@media (max-width:520px){.sheet{padding:26px 18px 40px}.sheet td.w{font-size:22px;white-space:normal}.sheet td.p{white-space:normal}}
@media print{.sheet{padding:0;max-width:none}.sheet .tools,.sheet .say,.sheet .cards{display:none!important}.sheet section{break-inside:avoid-page}.sheet.no-py .py,.sheet.no-py td.p,.sheet.no-en .en,.sheet.no-en td.m{visibility:visible}}
`;
