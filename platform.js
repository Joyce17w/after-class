// Runs the app outside Claude: in a browser tab or added to a phone's home screen.
// Inside Claude the page is given `window.claude` and this file does nothing.
// Here it supplies the same two services the app asks for:
//   sample    - drafting, through the Anthropic API with the key saved on this device
//   downloads - saving or sharing a finished file
// Everything else (students, sheets, settings) is kept by the app in this browser's storage.
//
// When the site is served with its own server (the functions in api/), it uses that instead:
// you sign in once, students and sheets are kept in the account's database, and drafting
// goes through the server, so no key is typed into the device.
(function () {
  if (window.claude && window.claude.use) return;

  var KEY = "kehou-key", DATA = "kehou";
  var SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.15.0/+esm";
  var MODEL = "claude-opus-5-5";
  var EFFORT = { quick: "low", default: "medium", complex: "high" };

  function getKey() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function setKey(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) {} }

  var sdk = null;
  function loadSdk() {
    if (!sdk) sdk = import(SDK_URL).then(function (m) { return m.default; }, function () { sdk = null; throw { code: "offline" }; });
    return sdk;
  }

  function b64(blob) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1]); };
      r.onerror = function () { no({ code: "image_rejected" }); };
      r.readAsDataURL(blob);
    });
  }

  function mapError(e, Anthropic, signal) {
    if (e && e.code && !e.status && !(e instanceof Error)) return e;
    if ((signal && signal.aborted) || e instanceof Anthropic.APIUserAbortError) return { code: "cancelled" };
    var msg = String((e && e.message) || "");
    if (e instanceof Anthropic.AuthenticationError) return { code: "bad_key", message: msg };
    if (e instanceof Anthropic.PermissionDeniedError) return { code: "key_denied", message: msg };
    if (e instanceof Anthropic.RateLimitError) return { code: "rate_limited", message: msg };
    if (e instanceof Anthropic.BadRequestError) {
      if (/credit balance/i.test(msg)) return { code: "no_credit", message: msg };
      if (/too long|too large/i.test(msg)) return { code: "prompt_too_large", message: msg };
      if (/image/i.test(msg)) return { code: "image_rejected", message: msg };
      return { code: "bad_request", message: msg };
    }
    if (e instanceof Anthropic.APIConnectionError) return { code: "offline", message: msg };
    return { code: "failed", message: msg };
  }

  // ---------- account mode: sign-in, storage and drafting through this site's server ----------
  var MIRROR = "kehou-cloud", SIGNED = "kehou-signed";
  var cloud = false, cache = null;
  var space = "";             // "real" or "demo" once known; sent with every request so a page never saves into the other space
  // The tutor this page was opened for ("tutor", or an account's id), once known. Sent with every request (X-Tutor): if
  // another account has signed in on this browser since, the server answers "signed out" and the page starts again,
  // instead of saving what it holds into the other account. Other tabs hear of a new sign-in at once (WHO, below).
  var meId = "", WHO = "kehou-who", WHO_SPACE = "kehou-who-space";      // (and the space it is in, "real" or "demo")
  function api(path, o) { o = o || {}; var h = {}; if (space) h["X-Space"] = space; if (meId) h["X-Tutor"] = meId; o.headers = Object.assign(h, o.headers); return fetch(path, Object.assign({ credentials: "same-origin", cache: "no-store" }, o)); }
  function setMe(id) { meId = id || "";
    try { if (id) { localStorage.setItem(WHO, id); localStorage.setItem(WHO_SPACE, space); } else { localStorage.removeItem(WHO); localStorage.removeItem(WHO_SPACE); } } catch (e) {} }
  // The account this browser was last signed in as, and its space: null if not known (both are needed, or a demo page
  // could be taken for the first tutor's).
  function lastMe() { try { var id = localStorage.getItem(WHO), sp = localStorage.getItem(WHO_SPACE); return id && (sp === "real" || sp === "demo") ? { id: id, space: sp } : null; } catch (e) { return null; } }
  // Which account this page holds, for what the app keeps on the device per account (unsent class notes): "" until known.
  window.kewaiWho = function () { return meId ? (space === "demo" ? "demo:" : "") + meId : ""; };
  // Signing out (or deleting the account) leaves nothing of the account on this device: its copy, and its unsent notes.
  function forgetHere() { try { localStorage.removeItem(MIRROR); var k = window.kewaiWho(); if (k) localStorage.removeItem("kewai-drafts:" + k); } catch (e) {} }
  // The session ended without Sign out on this browser (signed out everywhere, a new password, the account deleted
  // elsewhere): what was kept here for the account it was signed in as goes too.
  function forgetLast() { var l = lastMe(); try { if (l) localStorage.removeItem("kewai-drafts:" + (l.space === "demo" ? "demo:" : "") + l.id); localStorage.removeItem(WHO); localStorage.removeItem(WHO_SPACE); } catch (e) {} }
  window.addEventListener("storage", function (e) { if (e.key === WHO && meId && e.newValue !== meId) location.reload(); });
  // A short note at the bottom of the page (a confirmed email, a link that didn't work).
  function notice(text, keep) {
    function show() { var n = document.getElementById("kw-notice"); if (!n) { n = document.createElement("div"); n.id = "kw-notice"; n.setAttribute("role", "status");
        n.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:1100;max-width:min(92vw,460px);background:#1f2a24;color:#fff;font:15px/1.4 system-ui,sans-serif;padding:12px 16px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.18)";
        document.body.appendChild(n); }
      n.textContent = text; clearTimeout(n._t); if (!keep) n._t = setTimeout(function () { n.remove(); }, 7000); }
    document.body ? show() : document.addEventListener("DOMContentLoaded", show);
  }
  // A tutor with a new account who hasn't confirmed their email yet: kewai sends no email for them and drafts nothing
  // until they do. This says so, and sends the link again.
  function unverifiedBar(on) {
    function show() {
      var bar = document.getElementById("verify-bar");
      if (!on) { if (bar) bar.remove(); return; }
      if (bar) return;
      bar = document.createElement("div"); bar.id = "verify-bar"; bar.setAttribute("role", "status");
      bar.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom));z-index:60;width:min(94vw,560px);box-sizing:border-box;background:var(--raised,#FFFDF8);color:var(--ink,#1A1915);border:1.5px solid var(--accent,#F2651C);border-radius:14px;padding:12px 14px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.12);display:flex;gap:10px;align-items:center;flex-wrap:wrap";
      bar.innerHTML = '<span style="flex:1 1 260px"><b>Confirm your email.</b> Until you open the link kewai emailed you, kewai won\'t email your students or their parents, and AI drafting is off. <span class="vb-msg"></span></span>' +
        '<button type="button" data-verify="send" style="font:inherit;font-weight:600;padding:8px 12px;border-radius:10px;border:1.5px solid var(--accent,#F2651C);background:var(--accent,#F2651C);color:#fff;cursor:pointer">Send the link again</button>' +
        '<button type="button" data-verify="hide" aria-label="Hide" style="font:inherit;border:0;background:none;color:var(--muted,#6B665B);cursor:pointer;padding:4px 6px">✕</button>';
      document.body.appendChild(bar);
      bar.addEventListener("click", function (ev) {
        var b = ev.target.closest && ev.target.closest("[data-verify]"); if (!b) return;
        if (b.getAttribute("data-verify") === "hide") { bar.remove(); return; }
        resendVerify().then(function (msg) { bar.querySelector(".vb-msg").textContent = msg; });
      });
    }
    document.body ? show() : document.addEventListener("DOMContentLoaded", show);
  }
  function resendVerify() {
    return send("POST", "api/account", { action: "verify-send" }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; }, function () { return { ok: r.ok, j: {} }; }); })
      .then(function (x) { if (x.ok && x.j.already) { unverifiedBar(false); return "Your email is already confirmed."; }
        return x.ok ? "Sent again to " + (x.j.to || "your email") + ". Check your inbox (and spam)." : x.j.error === "too_many" ? "That's a few already. Wait an hour, then try again." : "Couldn't send it. Try again in a minute."; },
        function () { return "No connection. Try again."; });
  }
  function inSpace(demo) { space = demo ? "demo" : "real"; if (!demo || document.getElementById("demo-pill")) return;
    var p = document.createElement("div"); p.id = "demo-pill"; p.textContent = "Demo space";
    p.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(6px + env(safe-area-inset-top));z-index:50;background:#1f2a24;color:#fff;font:600 12px/1 system-ui,sans-serif;padding:6px 10px;border-radius:999px;pointer-events:none;opacity:.85";
    document.body.appendChild(p); }
  var keptBytes = 0;          // browsers allow about 64 KB of keepalive requests in flight at once, counted in bytes
  function send(method, path, body, signal) {
    var text = JSON.stringify(body || {}), size = 0;
    try { size = new Blob([text]).size; } catch (e) { size = text.length * 3; }
    // keepalive lets a small save finish even if the page is left straight afterwards
    var keep = !signal && keptBytes + size < 56000;
    if (keep) keptBytes += size;
    var done = function () { if (keep) { keptBytes -= size; keep = false; } };
    var p = api(path, { method: method, headers: { "Content-Type": "application/json" }, body: text, signal: signal, keepalive: keep });
    p.then(done, done);
    return p;
  }
  function flag(on) { try { on ? localStorage.setItem(SIGNED, "1") : localStorage.removeItem(SIGNED); } catch (e) {} }
  function expired() { flag(false); forgetHere(); location.reload(); return new Promise(function () {}); }
  function mirror() { try { return JSON.parse(localStorage.getItem(MIRROR) || "null"); } catch (e) { return null; } }
  function setMirror(o) { try { localStorage.setItem(MIRROR, JSON.stringify(o)); } catch (e) {} }

  function askSignIn() {
    return new Promise(function (done) {
      function show() {
        var box = document.createElement("div");
        box.id = "signin";
        var KAI = '"Kaiti SC","Kaiti TC","STKaiti","KaiTi","BiauKai","DFKai-SB","Songti SC","SimSun",serif';
        var logo = window.kewaiAccent ? window.kewaiAccent.icon(192) : "icons/icon-192.png?v=4";
        var chev = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>';
        box.innerHTML = '<style>#signin{position:fixed;inset:0;z-index:1000;background:var(--bg,#FBF7EE);overflow:auto;font:16px/1.5 var(--ui);color:var(--ink,#1A1915);-webkit-font-smoothing:antialiased}' +
          '#signin .fd{min-height:100%;max-width:420px;margin:0 auto;display:flex;flex-direction:column;box-sizing:border-box;padding:calc(18px + env(safe-area-inset-top,0px)) 24px calc(28px + env(safe-area-inset-bottom,0px))}' +
          '#signin .top{display:flex;align-items:center;gap:10px;font-weight:600;font-size:17px;letter-spacing:-.01em}#signin .top img{border-radius:8px}' +
          '#signin .zh{font-family:' + KAI + ';font-weight:400}' +
          '#signin .hero{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;padding:28px 0 36px}' +
          '#signin .hero .zh{font-size:clamp(96px,31vw,132px);line-height:1;color:var(--accent,#F2651C);margin-left:-4px}' +
          '#signin .hero .py{margin-top:14px;font-size:22px;font-weight:600;color:var(--accent,#F2651C);letter-spacing:.02em}#signin .hero .py i{font-style:normal;font-weight:500;color:var(--muted,#6B665B);margin-left:10px}' +
          '#signin .hero p{margin:18px 0 0;font-size:19px;line-height:1.4;max-width:17em}' +
          '#signin .ask{margin:0 0 12px;font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#6B665B)}' +
          '#signin .acts{display:grid;gap:14px}' +
          '#signin .door{display:grid;grid-template-columns:52px 1fr 18px;gap:14px;align-items:center;width:100%;box-sizing:border-box;text-align:left;font:inherit;padding:14px 16px 14px 14px;border-radius:16px;background:var(--raised,#FFFDF8);color:var(--ink,#1A1915);text-decoration:none;border:1.5px solid var(--line,#E4DCCB);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .08s,box-shadow .08s}' +
          '#signin .door .gl{width:52px;height:52px;border-radius:12px;display:grid;place-items:center;font-size:32px;line-height:1;background:var(--soft,#F3EDDF)}' +
          '#signin .door b{display:block;font-size:18px;font-weight:600;line-height:1.25}#signin .door small{display:block;font-size:14px;color:var(--muted,#6B665B);line-height:1.35;margin-top:1px}' +
          '#signin .door svg{color:var(--muted,#6B665B)}' +
          '#signin .door.main{border-color:var(--ink,#1A1915);box-shadow:4px 4px 0 var(--ink,#1A1915)}#signin .door.main .gl{background:var(--accent,#F2651C);color:#fff}#signin .door.main svg{color:var(--ink,#1A1915)}' +
          '#signin .door:active{transform:translate(2px,2px)}#signin .door.main:active{box-shadow:2px 2px 0 var(--ink,#1A1915)}' +
          '#signin form{display:grid;gap:16px;padding-top:max(28px,7vh)}#signin form[hidden],#signin .gate0[hidden]{display:none}' +
          '#signin .back{justify-self:start;display:inline-flex;align-items:center;gap:4px;margin:-6px 0 2px -4px;padding:6px 8px 6px 4px;font-weight:600;font-size:15px;color:var(--muted,#6B665B);text-decoration:none}#signin .back svg{transform:rotate(180deg)}' +
          '#signin form .zh{font-size:64px;line-height:1;color:var(--accent,#F2651C)}#signin form .py{font-size:15px;font-weight:600;color:var(--accent,#F2651C);margin-top:6px}#signin form .py i{font-style:normal;font-weight:500;color:var(--muted,#6B665B);margin-left:8px}' +
          '#signin h1{font-size:28px;line-height:1.15;margin:6px 0 0;font-weight:600;letter-spacing:-.01em}#signin form p{margin:0;color:var(--muted,#6B665B)}' +
          '#signin label{font-weight:600;font-size:14px;color:var(--muted,#6B665B)}' +
          '#signin input{font:inherit;height:56px;padding:0 16px;border:0;border-radius:14px;background:var(--raised,#FFFDF8);width:100%;box-sizing:border-box;color:var(--ink,#1A1915);-webkit-text-fill-color:var(--ink,#1A1915);caret-color:var(--accent,#F2651C);opacity:1;color-scheme:light;margin-top:6px}#signin input[type=password]{font-size:24px;letter-spacing:4px}' +
          '#signin button[type=submit]{font:inherit;font-size:17px;font-weight:600;height:56px;border:1.5px solid var(--accent,#F2651C);border-radius:12px;background:var(--accent,#F2651C);color:#fff;cursor:pointer}' +
          '#signin button:disabled{opacity:.6}#signin input:focus-visible{outline:none}#signin button:focus-visible,#signin a:focus-visible{outline:2px solid var(--accent,#F2651C);outline-offset:2px}#signin .err{color:#B3261E;min-height:1.5em}' +
          '#signin form .foot{display:block;border-top:1px solid var(--line,#E4DCCB);padding-top:16px;font-size:15px}#signin form .foot a{display:inline;color:var(--ink,#1A1915);font-weight:600}' +
          '#signin input::placeholder{color:var(--muted,#6B665B);opacity:.7;font-weight:400}#signin [hidden]{display:none!important}#signin .alt{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:15px}#signin .alt a{color:var(--ink,#1A1915);font-weight:600}#signin .hint{color:var(--muted,#6B665B);font-size:14px;margin:-6px 0 0}#signin .okmsg{color:var(--accent-ink,#14503F);min-height:1.5em}</style>' +
          '<div class="fd"><div class="top"><img data-logo src="' + logo + '" alt="" width="30" height="30">kewai</div>' +
          '<form><a class="back" href="#" hidden>' + chev + 'Back</a>' +
          '<div><div class="zh" lang="zh" aria-hidden="true">老师</div><div class="py" aria-hidden="true">lǎoshī<i>teacher</i></div></div>' +
          '<h1>Tutor sign-in</h1><p class="lede">Open your students and sheets.</p>' +
          '<label data-m="up">Your name<input type="text" name="name" autocomplete="name" maxlength="60" placeholder="What your students call you"></label>' +
          '<label data-m="in up forgot">Email<input type="email" name="email" autocomplete="username" autocapitalize="off" spellcheck="false"></label>' +
          '<label data-m="in up reset"><span class="pwl">Password</span><input type="password" name="password" autocomplete="current-password"></label>' +
          '<p class="hint" data-m="up reset">At least 10 characters. A few words in a row is easy to remember.</p>' +
          '<button type="submit">Sign in</button><p class="err" role="alert"></p><p class="okmsg" role="status"></p>' +
          '<p class="alt"><a href="#" data-go="up" data-m="in">New here? Create an account</a><a href="#" data-go="forgot" data-m="in">Forgot your password?</a><a href="#" data-go="in" data-m="up forgot reset">I have an account</a></p>' +
          '<p class="foot">Here for your own lessons? <a href="s">Open the student side</a></p></form></div>';
        document.body.appendChild(box);
        var form = box.querySelector("form"), err = box.querySelector(".err"), btn = form.querySelector("button[type=submit]"), pw = form.password, back = form.querySelector(".back");
        // In the iPhone app, a phone that has never been a tutor's is asked who is there first: most people who download it are students.
        var nat = false, known = false;
        try { nat = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) {}
        try { known = localStorage.getItem("kehou-tutor-device") === "1"; } catch (e) {}
        if (nat && !known && !/[?&]tutor\b/.test(location.search)) {      // "I'm the tutor" on the student door comes straight to the password
          var doors = document.createElement("div");
          doors.className = "doors"; doors.style.cssText = "flex:1 1 auto;display:flex;flex-direction:column";
          doors.innerHTML = '<div class="hero"><div class="zh" lang="zh" aria-hidden="true">课外</div><div class="py" aria-hidden="true">kèwài<i>after class</i></div>' +
            '<p>Everything from your Chinese lessons, ready when class is over.</p></div>' +
            '<p class="ask">Who is here?</p><div class="acts">' +
            '<a class="door main" href="s"><span class="gl zh" lang="zh" aria-hidden="true">学</span><span><b>I’m a student</b><small>I have a code from my tutor</small></span>' + chev + '</a>' +
            '<button type="button" class="door"><span class="gl zh" lang="zh" aria-hidden="true">教</span><span><b>I’m a tutor</b><small>Sign in to my students and sheets</small></span>' + chev + '</button></div>';
          form.hidden = true; form.parentNode.insertBefore(doors, form);
          doors.querySelector("button").addEventListener("click", function () { doors.hidden = true; doors.style.display = "none"; form.hidden = false; back.hidden = false; em.focus(); });
          back.addEventListener("click", function (ev) { ev.preventDefault(); form.hidden = true; doors.hidden = false; doors.style.display = "flex"; });
        } else pw.focus();
        // Modes: "in" sign in, "up" make an account, "forgot" email a reset link, "reset" choose a new password from that link.
        // The first tutor signs in with the server password and no email, as before.
        var ok = box.querySelector(".okmsg"), h1 = form.querySelector("h1"), lede = form.querySelector(".lede"), em = form.email, nm = form.name, mode = "in";
        var resetToken = (/^#reset=([A-Za-z0-9_.-]{20,200})$/.exec(location.hash || "") || [])[1] || "";
        var WORDS = { "in": ["Tutor sign-in", "Open your students and sheets.", "Sign in"], up: ["Make your account", "Free. Your students never need an account: they use a link or a code from you.", "Create account"],
          forgot: ["Forgot your password?", "Put in your email and kewai sends you a link to choose a new one.", "Email me a link"], reset: ["Choose a new password", "Then you're signed in, and every other device is signed out.", "Save and sign in"] };
        function setMode(m) { mode = m; h1.textContent = WORDS[m][0]; lede.textContent = WORDS[m][1]; btn.textContent = WORDS[m][2]; err.textContent = ""; ok.textContent = "";
          [].forEach.call(form.querySelectorAll("[data-m]"), function (el) { el.hidden = el.getAttribute("data-m").split(" ").indexOf(m) < 0; });
          form.querySelector(".pwl").textContent = m === "in" ? "Password" : "New password";
          pw.autocomplete = m === "in" ? "current-password" : "new-password";
          (m === "up" ? nm : m === "reset" ? pw : em).focus(); }
        [].forEach.call(form.querySelectorAll("[data-go]"), function (a) { a.addEventListener("click", function (ev) { ev.preventDefault(); setMode(a.getAttribute("data-go")); }); });
        setMode(resetToken ? "reset" : "in");
        var SAYS = { wrong: "That email and password don't match.", too_many: "Too many tries. Wait 15 minutes, then try again.", taken: "There's already an account with that email. Sign in instead.",
          bad_email: "That email doesn't look right.", password_short: "Use at least 10 characters.", password_long: "That password is too long.", link_old: "That link has expired or was already used. Ask for a new one." };
        function signedIn(demo, j) { inSpace(demo); flag(true); setMe(j.me || ""); try { localStorage.setItem("kehou-tutor-device", "1"); } catch (e) {} if (resetToken) history.replaceState(null, "", location.pathname); box.remove(); if (j.unverified) unverifiedBar(true); done(true); }
        form.addEventListener("submit", function (ev) {
          ev.preventDefault(); err.textContent = ""; ok.textContent = "";
          var email = em.value.trim(), body, path = "api/account";
          if (mode === "in" && !email) { path = "api/session"; body = { password: pw.value }; }          // the first tutor's server password
          else if (mode === "in") body = { action: "signin", email: email, password: pw.value };
          else if (mode === "up") body = { action: "signup", email: email, password: pw.value, name: nm.value.trim() };
          else if (mode === "forgot") body = { action: "forgot", email: email };
          else body = { action: "reset", token: resetToken, next: pw.value };
          if (mode !== "reset" && mode !== "in" && !email) { err.textContent = "Put in your email."; em.focus(); return; }
          if (mode !== "forgot" && !pw.value) { err.textContent = "Put in your password."; pw.focus(); return; }
          btn.disabled = true;
          send("POST", path, body).then(function (r) {
            return r.json().then(function (j) { return { r: r, j: j || {} }; }, function () { return { r: r, j: {} }; });
          }).then(function (x) {
            btn.disabled = false;
            if (x.r.ok && mode === "forgot") { ok.textContent = x.j.mail === false ? "Email isn't set up on this server, so no link can be sent." : "If there's an account for " + email + ", a link is on its way. Check your inbox."; return; }
            if (x.r.ok) { signedIn(!!x.j.demo, x.j); return; }
            err.textContent = SAYS[x.j.error] || (x.r.status === 401 ? (path === "api/session" ? "That password isn't right." : SAYS.wrong) : x.r.status === 429 ? SAYS.too_many : "Sign-in isn't working right now. Try again in a minute.");
            if (mode !== "forgot") pw.select();
          }, function () { btn.disabled = false; err.textContent = "No connection. Check the internet and try again."; });
        });
      }
      document.body ? show() : document.addEventListener("DOMContentLoaded", show);
    });
  }

  // Once this browser has reached the hosted app, a start-up that can't reach the server means "try again",
  // never "work on this device only": that mode would show a sample student and hide the real ones.
  var HOSTED = "kehou-hosted";
  function hosted() {
    try { if (localStorage.getItem(HOSTED) === "1") return true; } catch (e) {}
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }
  function cantReach() {
    return new Promise(function () {
      function show() {
        var box = document.createElement("div");
        box.id = "signin";
        box.innerHTML = '<div style="position:fixed;inset:0;z-index:1000;background:var(--bg,#FBF7EE);display:grid;place-items:start center;padding:24px;padding-top:calc(max(40px, 10vh) + env(safe-area-inset-top,0px));font:16px/1.5 -apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;color:var(--ink,#1A1915)">' +
          '<div style="width:100%;max-width:340px;display:grid;gap:14px"><h1 style="font-size:26px;margin:0;font-weight:650">kewai 课外</h1>' +
          '<p style="margin:0;color:var(--muted,#5E5A50)">kewai can\'t be reached right now. Check the internet, then try again. Nothing you saved is lost.</p>' +
          '<button type="button" style="font:inherit;font-weight:600;padding:12px 14px;border:0;border-radius:10px;background:#DC4733;color:#fff;cursor:pointer">Try again</button></div></div>';
        document.body.appendChild(box);
        box.querySelector("button").addEventListener("click", function () { location.reload(); });
      }
      document.body ? show() : document.addEventListener("DOMContentLoaded", show);
    });
  }
  // A reset link opened while someone is signed in on this browser: the link is for choosing a new password signed out,
  // so offer to sign out and carry on with it, or to stay signed in and leave the link alone.
  function resetWhileIn() {
    return new Promise(function (stay) {
      function show() {
        var box = document.createElement("div"); box.id = "reset-ask";
        box.innerHTML = '<div style="position:fixed;inset:0;z-index:1000;background:var(--bg,#FBF7EE);display:grid;place-items:start center;padding:24px;padding-top:calc(max(40px, 10vh) + env(safe-area-inset-top,0px));font:16px/1.5 system-ui,sans-serif;color:var(--ink,#1A1915)">' +
          '<div style="width:100%;max-width:380px;display:grid;gap:14px"><h1 style="font-size:26px;margin:0;font-weight:650">Choose a new password</h1>' +
          '<p style="margin:0;color:var(--muted,#5E5A50)">You\'re signed in to kewai on this device. To choose a new password with this link, sign out first: then you choose it and you\'re signed in again.</p>' +
          '<button type="button" data-r="out" style="font:inherit;font-weight:600;padding:12px 14px;border:0;border-radius:10px;background:var(--accent,#F2651C);color:#fff;cursor:pointer">Sign out and choose a new password</button>' +
          '<button type="button" data-r="stay" style="font:inherit;font-weight:600;padding:12px 14px;border:1.5px solid var(--line,#E4DCCB);border-radius:10px;background:none;color:inherit;cursor:pointer">Stay signed in</button>' +
          '<p class="err" role="alert" style="margin:0;color:#B3261E"></p></div></div>';
        document.body.appendChild(box);
        box.addEventListener("click", function (ev) {
          var b = ev.target.closest && ev.target.closest("[data-r]"); if (!b) return;
          if (b.getAttribute("data-r") === "stay") { history.replaceState(null, "", location.pathname + location.search); box.remove(); stay(true); return; }
          b.disabled = true;
          send("DELETE", "api/session").then(function () { flag(false); forgetHere(); setMe(""); location.reload(); },
            function () { b.disabled = false; box.querySelector(".err").textContent = "No connection. Check the internet and try again."; });
        });
      }
      document.body ? show() : document.addEventListener("DOMContentLoaded", show);
    });
  }
  // A link to confirm a new account's email (#verify=...): it works whether or not anyone is signed in here.
  function confirmEmail() {
    var token = (/^#verify=([A-Za-z0-9_.-]{20,200})$/.exec(location.hash || "") || [])[1];
    if (!token) return Promise.resolve();
    history.replaceState(null, "", location.pathname + location.search);
    return send("POST", "api/account", { action: "verify", token: token }).then(function (r) {
      notice(r.ok ? "Thank you: your email is confirmed." : "That link has expired or was already used. If your email isn't confirmed yet, sign in and send a new link.", false);
    }, function () { notice("Couldn't confirm your email: no connection. Open the link again when you're online.", false); });
  }
  function checkSession(tries) {
    return api("api/session").then(function (r) {
      if (r.status >= 500 || r.status === 429) throw 0;          // the server is there but stumbling: not the same as "no server"
      return r.ok && /json/.test(r.headers.get("content-type") || "") ? r.json() : null;
    }).then(function (s) {
      if (!s || s.app !== "after-class" || !s.ready) return false;
      try { localStorage.setItem(HOSTED, "1"); } catch (e) {}
      if (s.signedIn) { inSpace(!!s.demo); flag(true); setMe(s.me || ""); try { localStorage.setItem("kehou-tutor-device", "1"); } catch (e) {}
        unverifiedBar(!!s.unverified);
        if (/^#reset=/.test(location.hash || "")) return resetWhileIn();
        return true; }
      forgetLast();
      // A student who lands on the front door goes straight to their own side.
      var mine = false; try { mine = localStorage.getItem("kehou-tutor-device") === "1"; } catch (e) {}
      if (s.student && !mine && !/[?&]tutor\b/.test(location.search)) { location.replace("s"); return new Promise(function () {}); }
      return askSignIn();
    }, function () {
      var kept = false; try { kept = localStorage.getItem(SIGNED) === "1" && !!mirror(); } catch (e) {}
      // offline: open the last copy this device saw, for the account it was signed in as (so requests still say which,
      // and a sign-in in another tab still restarts this one)
      // (Not knowing which, nothing is kept on the device from this page.)
      if (kept) { var l = lastMe(); if (l) { inSpace(l.space === "demo"); meId = l.id; } return true; }
      if (!hosted()) return false;
      if (tries > 0) return new Promise(function (go) { setTimeout(go, 1200); }).then(function () { return checkSession(tries - 1); });
      return cantReach();
    });
  }
  // Resolves true when this page has a server and the tutor is signed in.
  var ready = (/^https?:$/.test(location.protocol) ? confirmEmail().then(function () { return checkSession(2); }) : Promise.resolve(false)).then(function (v) { cloud = !!v; return cloud; });

  // The same shape the app already uses for account storage inside Claude.
  var collection = {
    limit: function () { return collection; },
    get: async function () {
      var all;
      try {
        var r = await api("api/docs");
        if (r.status === 401) return expired();
        if (!r.ok) throw 0;
        all = {}; (await r.json()).docs.forEach(function (d) { all[d.id] = d.data; });
        setMirror(all);
      } catch (e) {
        all = mirror();            // offline: show the last copy this device saw
        if (!all) throw { code: "offline" };
      }
      cache = all;
      return { docs: Object.keys(all).map(function (id) { return { id: id, data: function () { return all[id]; } }; }) };
    },
    doc: function (id) {
      var path = "api/docs?id=" + encodeURIComponent(id);
      return {
        set: async function (data) {
          var r = await send("PUT", path, { data: data });
          if (r.status === 401) return expired();
          if (!r.ok) throw { code: "failed" };
          if (cache) { cache[id] = data; setMirror(cache); }
        },
        delete: async function () {
          var r = await send("DELETE", path);
          if (r.status === 401) return expired();
          if (!r.ok) throw { code: "failed" };
          if (cache) { delete cache[id]; setMirror(cache); }
        }
      };
    }
  };
  var account = {
    db: { collection: function () { return collection; } },
    user: { id: function () { return Promise.resolve("tutor"); } }
  };

  async function buildMessages(input, opts) {
    var messages = typeof input === "string"
      ? [{ role: "user", content: input }]
      : input.map(function (m) { return { role: m.role, content: m.content }; });
    if (opts.images && opts.images.length) {
      var last = messages[messages.length - 1], parts = [];
      for (var i = 0; i < opts.images.length; i++) {
        var img = opts.images[i];
        parts.push({ type: "image", source: { type: "base64", media_type: img.type || "image/jpeg", data: await b64(img) } });
      }
      parts.push({ type: "text", text: String(last.content) });
      last.content = parts;
    }
    return messages;
  }

  // Leaving the app on a phone cuts the connection, but the server finishes the draft and keeps it. So when the
  // connection drops part-way, wait for the finished draft and collect it instead of giving up.
  async function runCloud(input, opts) {
    var job = ""; for (var k = 0; k < 24; k++) job += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)];
    var drop = function () { send("DELETE", "api/draft?job=" + job).catch(function () {}); };
    try { return await stream(input, opts, job); }
    catch (e) {
      if (e && e.code === "cancelled") drop();
      if (!e || e.code !== "offline") throw e;
    }
    for (var missing = 0, down = 0;;) {
      await new Promise(function (r) { setTimeout(r, 2000); });
      if (opts.signal && opts.signal.aborted) { drop(); throw { code: "cancelled" }; }
      var r, j = null;
      try { r = await api("api/draft?job=" + job, { signal: opts.signal }); j = await r.json(); }
      catch (e) { if (opts.signal && opts.signal.aborted) { drop(); throw { code: "cancelled" }; } if (++down > 45) throw { code: "offline" }; continue; }
      down = 0;
      if (r.status === 401) return expired();
      if (r.status === 404) { if (++missing > 3) throw { code: "offline" }; continue; }      // the request may never have arrived
      if (!r.ok) { if (++missing > 8) throw { code: (j && j.error) || "failed" }; continue; }
      if (j.pending) continue;
      if (j.error) throw { code: j.error };
      if (opts.onText) { try { opts.onText({ text: j.text, delta: "" }); } catch (e) {} }
      return { text: j.text, truncated: !!j.truncated };
    }
  }
  async function stream(input, opts, job) {
    var messages = await buildMessages(input, opts);
    var body = { messages: messages, effort: EFFORT[opts.modelTier] || EFFORT.default, job: job };
    if (JSON.stringify(body).length > 4200000) throw { code: "prompt_too_large" };
    var r;
    try { r = await send("POST", "api/draft", body, opts.signal); }
    catch (e) { throw { code: opts.signal && opts.signal.aborted ? "cancelled" : "offline" }; }
    if (r.status === 401) return expired();
    if (r.status === 413) throw { code: "prompt_too_large" };
    if (!r.ok) { var j = null; try { j = await r.json(); } catch (e) {} throw { code: (j && j.error) || "failed" }; }
    var reader = r.body.getReader(), dec = new TextDecoder(), buf = "", text = "", end = null;
    try {
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        buf += dec.decode(step.value, { stream: true });
        var i;
        while ((i = buf.indexOf("\n")) >= 0) {
          var ln = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!ln) continue;
          var o = JSON.parse(ln);
          if (o.d) { text += o.d; if (opts.onText) { try { opts.onText({ text: text, delta: o.d }); } catch (e) {} } }
          else end = o;
        }
      }
    } catch (e) { throw { code: opts.signal && opts.signal.aborted ? "cancelled" : "offline" }; }
    if (!end) throw { code: "offline" };
    if (end.error) throw { code: end.error };
    return { text: text, truncated: !!end.truncated };
  }

  async function run(input, opts) {
    opts = opts || {};
    if (cloud) return runCloud(input, opts);
    var key = getKey();
    if (!key) throw { code: "no_key" };
    var Anthropic = await loadSdk();
    var client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
    var messages = await buildMessages(input, opts);

    var text = "";
    try {
      var stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: EFFORT[opts.modelTier] || EFFORT.default },
        messages: messages
      }, { signal: opts.signal });
      stream.on("text", function (delta) {
        text += delta;
        if (opts.onText) { try { opts.onText({ text: text, delta: delta }); } catch (e) {} }
      });
      var msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") throw { code: "refused" };
      var out = msg.content.filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
      return { text: out, truncated: msg.stop_reason === "max_tokens" };
    } catch (e) {
      throw mapError(e, Anthropic, opts.signal);
    }
  }

  function parseJson(text) {
    var t = String(text).trim().replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(t); } catch (e) {}
    var a = t.search(/[{\[]/), b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
    throw { code: "invalid_json" };
  }

  var sample = function (input, opts) { return run(input, opts); };
  sample.json = async function (input, opts) { return parseJson((await run(input, opts)).text); };
  sample.limits = function () { return Promise.resolve({ images: true }); };

  var TYPES = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ics: "text/calendar", html: "text/html", pdf: "application/pdf", json: "application/json", txt: "text/plain",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  function link(blob, filename) {
    var a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  var downloads = {
    // On a phone this opens the share sheet, so a sheet can go straight to Messages, WeChat or Mail.
    save: async function (o) {
      var ext = (/\.([a-z0-9]+)$/i.exec(o.filename) || [])[1] || "";
      var type = TYPES[ext.toLowerCase()] || "application/octet-stream";
      var blob = o.data instanceof Blob ? (o.data.type ? o.data : new Blob([o.data], { type: type })) : new Blob([o.data], { type: type });
      var phone = window.matchMedia && matchMedia("(pointer: coarse)").matches;
      if (phone && navigator.canShare) {
        var file = new File([blob], o.filename, { type: blob.type });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; }
          catch (e) {
            if (e && e.name === "AbortError") throw { code: "declined" };
            // A phone only opens its share sheet straight from a tap. Making the file took longer than the tap lasts,
            // so the page is handed the finished file to offer on a button: the tap on that button opens the sheet.
            throw { code: "needs_tap", filename: o.filename, share: function () { return navigator.share({ files: [file] }); } };
          }
        }
      }
      // Inside the phone app a plain download goes nowhere, so it is never passed off as saved.
      var native = false; try { native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) {}
      if (native) throw { code: "unavailable" };
      link(blob, o.filename);
    }
  };

  var services = { sample: sample, downloads: downloads };
  window.claude = { use: function (name) { return ready.then(function (on) { return services[name] || (on && account[name]) || null; }); } };

  // ---------- "This device" card on the My style page ----------
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var note = "", acct = null, acctUi = "";      // acct: the signed-in account ({email, name}), or {} for the first tutor
  function everything() { return cloud ? JSON.stringify(cache || {}) : (localStorage.getItem(DATA) || "{}"); }
  function count() {
    try { var o = JSON.parse(everything()), n = 0; for (var k in o) if (o[k] && o[k].kind === "lesson") n++; return n; } catch (e) { return 0; }
  }
  // A student's own page: their link, and what they have been doing on it. Account mode only.
  function invite(method, sid) {
    return api("api/invite?student=" + encodeURIComponent(sid), method === "GET" ? {} : { method: method, headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { if (r.status === 401) return expired(); if (!r.ok) throw { code: "failed" }; return r.json(); });
  }
  window.kehouLocal = {
    api: api,
    portal: {
      on: function () { return cloud; },
      get: function (sid) { return invite("GET", sid); },
      make: function (sid) { return invite("POST", sid); },
      off: function (sid) { return invite("DELETE", sid); },
      rename: function (sid, slug) {
        return api("api/invite?student=" + encodeURIComponent(sid), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug }) })
          .then(function (r) { if (r.status === 401) return expired(); return r.json().then(function (j) { if (!r.ok) throw { code: j.error || "failed" }; return j; }); });
      },
      address: function (slug) { return location.host + "/" + slug; },
      // The student's link: their own address followed by the key. The key sits after a # so it is never sent to the server or kept in its logs.
      link: function (token, slug) { return location.origin + (slug ? "/" + slug + "#" + token : "/s#k=" + token); }
    },
    hasKey: function () { return cloud || !!getKey(); },
    card: function () {
      if (cloud && acct === null) { acct = {}; api("api/account").then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { acct = j || {}; repaint(note); }, function () {}); }
      var mineAcct = cloud && acct && acct.email;
      if (cloud) return '<div class="card" id="local-card"><h2>Your account</h2>' +
        (mineAcct ? '<p>Signed in as <b>' + esc(acct.email) + '</b></p>' : "") +
        (mineAcct && acct.verified === false ? '<div class="aiusebox"><h3>Confirm your email</h3><p class="hint">Open the link kewai emailed to ' + esc(acct.email) + '. Until then kewai won\'t email your students or their parents, and AI drafting is off.</p><div class="actions"><button class="btn sm" data-local="verify-send">Send the link again</button></div></div>' : "") +
        (acct && acct.first ? '<div class="aiusebox"><h3>Sign in with your email</h3>' + (acct.email ? '<p>You can sign in with <b>' + esc(acct.email) + '</b> and its password, or with your kewai password as before.</p>' : '<p class="hint">Add an email and a password of your own, so you can sign in like any other account (and reset it by email if you forget). Your kewai password keeps working too.</p>') +
          (acctUi === "email" ? '<div class="acctf"><label class="f">Email<input type="email" id="ae-email" autocomplete="username" value="' + esc(acct.email || "") + '"></label><label class="f">A password for it<input type="password" id="ae-new" autocomplete="new-password" placeholder="At least 10 characters"></label><label class="f">Your kewai password, to confirm<input type="password" id="ae-old" autocomplete="current-password"></label><div class="actions"><button class="btn sm primary" data-local="email-save">Save</button>' + (acct.email ? '<button class="btn sm danger" data-local="email-remove">Remove email sign-in</button>' : "") + '</div></div>'
            : '<div class="actions"><button class="btn sm" data-local="email-open">' + (acct.email ? "Change email or its password" : "Add an email sign-in") + "</button></div>") + "</div>" : "") +
        (acct && acct.usage ? (function (u) {
          var line = function (m, label) { return '<p class="aiuse"><b>' + label + ': $' + m.dollars.toFixed(2) + '</b>' + (m.tutors.length ? ' · ' + m.tutors.map(function (t) { return esc(t.who) + ' $' + t.dollars.toFixed(2); }).join(", ") : "") + "</p>"; };
          return '<div class="aiusebox"><h3>AI cost</h3>' + line(u.now, "This month") + (u.last.dollars ? line(u.last, "Last month") : "") +
            '<p class="hint">You get a notification and an email when the month passes $' + u.steps.join(", $") + '. Each other tutor can use up to $' + u.perTutor + ' a month; then their AI pauses until the next month.</p></div>';
        })(acct.usage) : "") +
        '<p class="hint">You\'re signed in. Students and sheets are saved to your account, so they are the same on every device you sign in on. Drafting is included; there is no key to add.</p>' +
        '<div class="actions"><button class="btn sm" data-local="backup">Save a backup</button>' +
        '<label class="btn sm" style="cursor:pointer">Bring in a backup<input id="local-restore" type="file" accept="application/json,.json" hidden></label>' +
        '<button class="btn sm" data-local="signout">Sign out</button><button class="btn sm" data-local="signout-all">Sign out on every device</button></div>' +
        (mineAcct ? '<div class="actions"><button class="btn sm quiet" data-local="pw-open">Change password</button><button class="btn sm quiet" data-local="del-open">Delete account</button></div>' +
          (acctUi === "pw" ? '<div class="acctf"><label class="f">Current password<input type="password" id="ac-old" autocomplete="current-password"></label><label class="f">New password<input type="password" id="ac-new" autocomplete="new-password" placeholder="At least 10 characters"></label><div class="actions"><button class="btn sm primary" data-local="pw-save">Save new password</button></div><p class="hint">Every other device you\'re signed in on is signed out.</p></div>' : "") +
          (acctUi === "del" ? '<div class="acctf"><p><b>This deletes your account and everything in it, for good:</b> your students, their sheets, their pages and codes, and your messages with them. Save a backup first if you might want any of it.</p><label class="f">Your password, to confirm<input type="password" id="ac-del" autocomplete="current-password"></label><div class="actions"><button class="btn sm danger" data-local="del-go">Delete my account and everything in it</button></div></div>' : "") : "") +
        (note ? '<p class="hint" role="status">' + esc(note) + "</p>" : "") + "</div>";
      var k = getKey();
      return '<div class="card" id="local-card"><h2>This device</h2>' +
        '<label class="f">Anthropic API key, for drafting<input id="local-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (k ? "Saved. Paste a new key to replace it." : "sk-ant-…") + '"></label>' +
        '<p class="hint">' + (k ? "A key is saved on this device (ends in " + esc(k.slice(-4)) + "). " : "Drafting needs a key from console.anthropic.com. ") +
        "It is billed to that account as you use it, separately from a Claude subscription. The key stays on this device and is sent only to Anthropic.</p>" +
        (k ? '<div class="actions"><button class="btn sm" data-local="forget">Remove the key</button></div>' : "") +
        '<h2 style="margin-top:8px">Backup</h2>' +
        '<p class="hint">Students and sheets are kept on this device only. Save a backup now and then, and use it to move everything to another phone or laptop.</p>' +
        '<div class="actions"><button class="btn sm" data-local="backup">Save a backup</button>' +
        '<label class="btn sm" style="cursor:pointer">Restore from a backup<input id="local-restore" type="file" accept="application/json,.json" hidden></label></div>' +
        (note ? '<p class="hint" role="status">' + esc(note) + "</p>" : "") + "</div>";
    }
  };
  // Asks Anthropic for its model list: free, and it fails the same way drafting would.
  function checkKey(key) {
    return loadSdk().then(function (Anthropic) {
      var client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
      return client.models.list({ limit: 1 }).then(function () { return "Key saved, and Anthropic accepts it. You're ready to draft."; }, function (e) {
        if (e instanceof Anthropic.AuthenticationError) return "Key saved, but Anthropic doesn't recognise it. It may have been deleted or copied incompletely. Create a new key at console.anthropic.com and paste it here.";
        if (e instanceof Anthropic.PermissionDeniedError) return "Key saved, but Anthropic says it isn't allowed: " + String(e.message || "");
        return "Key saved. Couldn't check it just now; try drafting.";
      });
    }).catch(function () { return "Key saved. Couldn't check it just now; try drafting."; });
  }
  function repaint(msg) {
    note = msg || "";
    var el = document.getElementById("local-card");
    if (el) el.outerHTML = window.kehouLocal.card();
  }
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    if (el.id === "local-key") {
      var v = el.value.replace(/\s+/g, "");
      if (!v) return;
      if (/…|\.\.\./.test(v) || v.indexOf("sk-ant-") !== 0 || v.length < 80) {
        repaint("That isn't a whole key, so it wasn't saved. A key starts with sk-ant- and is about 100 characters long. The console shows it in full only once, when you create it; the shortened one in the list of keys won't work.");
        return;
      }
      setKey(v); repaint("Key saved. Checking it with Anthropic…");
      checkKey(v).then(function (r) { if (getKey() === v) repaint(r); });
    } else if (el.id === "local-restore" && el.files && el.files[0]) {
      el.files[0].text().then(function (t) {
        var inc = JSON.parse(t), cur = {};
        if (!inc || typeof inc !== "object" || Array.isArray(inc)) throw 0;
        if (cloud) {
          var ids = Object.keys(inc).filter(function (k) { return inc[k] && typeof inc[k] === "object" && (k === "settings" || inc[k].kind); });
          if (!ids.length) throw 0;
          repaint("Bringing in " + ids.length + " items…");
          return ids.reduce(function (p, id) { return p.then(function () { return collection.doc(id).set(inc[id]); }); }, Promise.resolve())
            .then(function () { location.reload(); }, function () { repaint("Some of the backup couldn't be saved. Check the connection and try again."); });
        }
        try { cur = JSON.parse(localStorage.getItem(DATA) || "{}"); } catch (e) {}
        var n = 0;
        for (var k in inc) if (inc[k] && typeof inc[k] === "object" && (k === "settings" || inc[k].kind)) { cur[k] = inc[k]; n++; }
        if (!n) throw 0;
        localStorage.setItem(DATA, JSON.stringify(cur));
        location.reload();
      }).catch(function () { repaint("That file isn't a backup from this app."); });
    }
  });
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-local]");
    if (!b) return;
    var act = b.getAttribute("data-local");
    if (act === "forget") { setKey(""); repaint("Key removed from this device."); }
    if (act === "verify-send") { resendVerify().then(function (msg) { acct = null; repaint(msg); }); }
    if (act === "pw-open" || act === "del-open") { acctUi = acctUi === act.slice(0, act.indexOf("-")) ? "" : act.slice(0, act.indexOf("-")); repaint(""); }
    var acctSay = { wrong: "That password isn't right.", too_many: "Too many tries. Wait 15 minutes.", password_short: "Use at least 10 characters for the new password." };
    if (act === "email-open") { acctUi = acctUi === "email" ? "" : "email"; repaint(""); }
    if (act === "email-save" || act === "email-remove") {
      var body = act === "email-save" ? { action: "add-email", email: document.getElementById("ae-email").value.trim(), next: document.getElementById("ae-new").value, password: document.getElementById("ae-old").value }
        : { action: "remove-email", password: document.getElementById("ae-old").value };
      var say = { wrong: "Your kewai password isn't right.", taken: "Another account already uses that email.", bad_email: "That email doesn't look right.", password_short: "Use at least 10 characters for the new password.", too_many: "Too many tries. Wait 15 minutes." };
      send("POST", "api/account", body).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; }, function () { return { ok: r.ok, j: {} }; }); })
        .then(function (x) { if (x.ok) { acctUi = ""; acct = null; repaint(act === "email-save" ? "Saved. You can now sign in with " + body.email + "." : "Email sign-in removed."); } else repaint(say[x.j.error] || "Couldn't save it. Try again."); }, function () { repaint("No connection. Try again."); });
    }
    if (act === "pw-save") {
      var o = document.getElementById("ac-old"), n = document.getElementById("ac-new");
      send("POST", "api/account", { action: "password", password: o.value, next: n.value }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; }, function () { return { ok: r.ok, j: {} }; }); })
        .then(function (x) { if (x.ok) { acctUi = ""; repaint("New password saved. Your other devices are signed out."); } else repaint(acctSay[x.j.error] || "Couldn't save it. Try again."); }, function () { repaint("No connection. Try again."); });
    }
    if (act === "del-go") {
      var pwd = document.getElementById("ac-del");
      send("POST", "api/account", { action: "delete", password: pwd.value }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j || {} }; }, function () { return { ok: r.ok, j: {} }; }); })
        .then(function (x) { if (x.ok && x.j.deleted) { flag(false); forgetHere(); setMe(""); location.reload(); } else repaint(acctSay[x.j.error] || "Couldn't delete it. Try again."); }, function () { repaint("No connection. Try again."); });
    }
    if (act === "signout-all") {
      if (window.kewaiNative && kewaiNative.widget) kewaiNative.widget(null);
      (window.kewaiNative && kewaiNative.clear && kewaiNative.clear(), window.kewaiNative && kewaiNative.forget ? kewaiNative.forget() : Promise.resolve()).then(function () { return send("POST", "api/session", { everywhere: true }); }).then(function (r) {
        if (!r.ok) { repaint("Couldn't do that. Check the connection."); return; }
        flag(false); forgetHere(); setMe("");
        location.reload();
      }, function () { repaint("Couldn't do that. Check the connection."); });
    }
    if (act === "signout") {
      if (window.kewaiNative && kewaiNative.widget) kewaiNative.widget(null);
      (window.kewaiNative && kewaiNative.clear && kewaiNative.clear(), window.kewaiNative && kewaiNative.forget ? kewaiNative.forget() : Promise.resolve()).then(function () { return send("DELETE", "api/session"); }).then(function () {
        flag(false); forgetHere(); setMe("");
        location.reload();
      }, function () { repaint("Couldn't sign out. Check the connection."); });
    }
    if (act === "backup") {
      var d = new Date(), stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      downloads.save({ filename: "after-class backup " + stamp + ".json", data: everything() })
        .then(function () { repaint("Backup saved (" + count() + " sheets)."); }, function () {});
    }
  });

  // Ask the browser not to clear this app's storage, and keep the app working offline.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
