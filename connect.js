// The page an AI app sends a student to: sign in (if needed), see exactly what the app would get, then allow it or not.
// The app's name comes from the app itself, so the address it returns to is always shown beside it.
(function () {
  var m = document.getElementById("m"), q = new URLSearchParams(location.search), busy = false;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var logo = '<img src="/icons/icon-192.png?v=4" alt="" width="52" height="52" style="border-radius:12px">';
  var ask = { client_id: q.get("client_id") || "", redirect_uri: q.get("redirect_uri") || "", code_challenge: q.get("code_challenge") || "", code_challenge_method: q.get("code_challenge_method") || "", state: q.get("state") || "", scope: q.get("scope") || "", resource: q.get("resource") || "" };
  var call = function (method, path, body) { return fetch(path, { method: method, credentials: "same-origin", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { s: r.status, j: j }; }); }); };
  function stop(title, why) { m.innerHTML = logo + "<h1>" + esc(title) + "</h1><p class=\"mut\">" + esc(why) + "</p>"; }
  function load() {
    if (q.get("response_type") !== "code" || !ask.client_id || !ask.redirect_uri) return stop("This link isn't complete", "Go back to your AI app and start connecting to kewai again.");
    call("GET", "/api/ai?do=ask&client_id=" + encodeURIComponent(ask.client_id) + "&redirect_uri=" + encodeURIComponent(ask.redirect_uri)).then(function (r) {
      if (r.s !== 200) return stop("kewai doesn't know this app", "Go back to your AI app and start connecting to kewai again. Nothing was shared.");
      return r.j.student ? consent(r.j) : signIn(r.j);
    }, function () { stop("Couldn't reach kewai", "Check your connection and reload this page."); });
  }
  var who = function (d) { return "<p><span class=\"host\">" + esc(d.app.name) + "</span> <span class=\"mut\">(" + esc(d.app.host) + ")</span> wants to read your review sheets.</p>"; };
  function signIn(d, err) {
    m.innerHTML = logo + "<h1>Sign in to kewai</h1>" + who(d) +
      "<form class=\"card\"><label>Your sign-in code<input id=\"code\" autocomplete=\"off\" autocapitalize=\"characters\" spellcheck=\"false\" maxlength=\"12\" inputmode=\"text\"></label>" +
      "<p class=\"mut small\">The 8-letter code your tutor gave you. It is typed here, on kewai, and is never given to the app.</p>" +
      "<button class=\"go\" type=\"submit\">Continue</button><p class=\"err\" role=\"alert\">" + esc(err || "") + "</p></form>" +
      "<button type=\"button\" id=\"no\">Cancel</button>";
    var f = m.querySelector("form"), box = document.getElementById("code"); box.focus();
    f.addEventListener("submit", function (ev) {
      ev.preventDefault(); if (busy) return; busy = true;
      call("POST", "/api/student", { code: box.value }).then(function (r) { busy = false;
        if (r.s === 200) return load();
        signIn(d, r.s === 429 ? "Too many tries. Wait a few minutes and try again." : "That code isn't right.");
      }, function () { busy = false; signIn(d, "Couldn't reach kewai. Try again."); });
    });
    document.getElementById("no").addEventListener("click", function () { decide("deny"); });
  }
  function consent(d, err) {
    m.innerHTML = logo + "<h1>Let " + esc(d.app.name) + " read your review sheets?</h1>" +
      "<p class=\"mut\">Signed in as <b>" + esc(d.student.name || "student") + "</b>" + (d.demo ? " (demo)" : "") + ". The app returns to <span class=\"host\">" + esc(d.app.host) + "</span>.</p>" +
      "<div class=\"card yes\"><h2>It will be able to read</h2><ul><li>The review sheets your tutor has shared with you: words, sentences, grammar notes, practice and homework</li><li>The words you added yourself</li><li>Your first name</li></ul></div>" +
      "<div class=\"card no\"><h2>It will not be able to</h2><ul><li>Change or delete anything</li><li>See messages between you and your tutor</li><li>See your email address or anything about payment</li><li>See anyone else's sheets</li></ul></div>" +
      "<div class=\"acts\"><button type=\"button\" id=\"no\">Cancel</button><button type=\"button\" class=\"go\" id=\"yes\">Allow</button></div>" +
      "<p class=\"err\" role=\"alert\">" + esc(err || "") + "</p><p class=\"mut small\">You can disconnect it at any time in kewai, under On my own.</p>";
    document.getElementById("yes").addEventListener("click", function () { decide("allow", d); });
    document.getElementById("no").addEventListener("click", function () { decide("deny", d); });
  }
  function decide(what, d) {
    if (busy) return; busy = true;
    call("POST", "/api/ai?do=" + what, ask).then(function (r) { busy = false;
      if (r.s === 200 && r.j.to) { m.innerHTML = logo + "<h1>" + (what === "allow" ? "Connected" : "Cancelled") + "</h1><p class=\"mut\">Taking you back to the app…</p>"; location.href = r.j.to; return; }
      if (r.s === 401) return load();
      if (d) consent(d, "That didn't work. Try again."); else stop("That didn't work", "Go back to your AI app and try again.");
    }, function () { busy = false; if (d) consent(d, "Couldn't reach kewai. Try again."); });
  }
  load();
})();
