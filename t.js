// A tutor's public page: a few lines about their classes and a short form to ask for a trial class.
// The address is kewai.app/t/<name>; what the page says comes from that tutor's settings.
(function () {
  var slug = (/^\/t\/([a-z0-9][a-z0-9-]+)\/?$/.exec(location.pathname) || [])[1] || "", tutor = "", busy = false;
  var $ = function (id) { return document.getElementById(id); };
  function show(id) { ["load", "gone", "fail", "page", "done"].forEach(function (s) { $(s).hidden = s !== id; }); }
  function call(body) {
    body.to = slug;
    return fetch("/api/trial", { method: "POST", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  // The tutor's own words, shown as plain text: a blank line starts a new paragraph.
  function paras(el, text) {
    el.textContent = "";
    String(text || "").split(/\n[ \t]*\n+/).forEach(function (t) { if (!t.trim()) return; var p = document.createElement("p"); p.textContent = t.trim(); el.appendChild(p); });
    return el.childNodes.length > 0;
  }
  function say(text, bad) { $("note2").className = "hint" + (bad ? " err" : ""); $("note2").textContent = text; }
  function open() {
    if (!slug) return show("gone");
    call({}).then(function (j) {
      if (j.status === 404) return show("gone");
      if (typeof j.title !== "string") return show("fail");
      tutor = j.tutor || "";
      var them = tutor || "the tutor";
      $("title").textContent = j.title; document.title = j.title + ", kewai 课外";
      paras($("intro"), j.intro);
      $("more").hidden = !paras($("more"), j.more);
      if (!$("more").hidden) { var b = document.createElement("b"); b.textContent = "Good to know"; $("more").insertBefore(b, $("more").firstChild); }
      $("sub").textContent = "Tell " + them + " a little about who is learning. They will answer by email.";
      $("small").textContent = "This goes to " + them + " and nobody else. ";
      var a = document.createElement("a"); a.href = "/privacy"; a.textContent = "What kewai keeps"; $("small").appendChild(a);
      show("page");
    }, function () { show("fail"); });
  }
  $("who").addEventListener("change", function () { $("learner-row").hidden = $("who").value === "me"; });
  $("form").addEventListener("submit", function (e) {
    e.preventDefault(); if (busy) return;
    var name = $("name").value.trim(), email = $("email").value.trim();
    if (!name) { say("Please add your name.", true); $("name").focus(); return; }
    if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) { say("That email doesn't look complete. " + (tutor || "The tutor") + " needs it to answer you.", true); $("email").focus(); return; }
    busy = true; $("go").disabled = true; say("Sending…");
    call({ name: name, email: email, who: $("who").value, learner: $("learner").value, level: $("level").value, how: $("how").value, note: $("note").value, site: $("site").value }).then(function (j) {
      busy = false; $("go").disabled = false;
      if (j.ok) { $("done-line").textContent = (tutor || "The tutor") + " has your request and will write to " + email + "."; show("done"); window.scrollTo(0, 0); return; }
      say(j.status === 404 ? "This page has just been closed, so it didn't send."
        : j.status === 429 && j.error === "full" ? (tutor || "The tutor") + " has a lot of requests waiting. Please try again in a day or two."
        : j.status === 429 ? "That's a few requests from here already. Please try again in an hour."
        : j.error === "email" ? "That email doesn't look complete." : j.error === "name" ? "Please add your name." : "It didn't send. Please try again.", true);
    }, function () { busy = false; $("go").disabled = false; say("It didn't send. Check your connection and try again.", true); });
  });
  open();
})();
