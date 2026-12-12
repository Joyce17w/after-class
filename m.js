// The "Write back" page: the messages between a tutor and the person they emailed, opened with the key after the # in the link.
(function () {
  var key = decodeURIComponent(String(location.hash || "").replace(/^#/, "")).trim(), tutor = "your tutor", busy = false;
  var $ = function (id) { return document.getElementById(id); };
  function show(id) { ["load", "gone", "busy", "fail", "talk"].forEach(function (s) { $(s).hidden = s !== id; }); }
  function call(body) {
    body.key = key;
    return fetch("api/talk", { method: "POST", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); });
  }
  function when(at) {
    var d = new Date(at); if (!at || isNaN(d)) return "";
    var today = new Date().toDateString() === d.toDateString();
    return (today ? "" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + ", ") + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  function paint(items) {
    var list = $("list"); list.textContent = "";
    items.forEach(function (x) {
      // "me" in the thread is the tutor; on this page that is the other side.
      var mine = x.by === "them", b = document.createElement("div"), t = document.createElement("div");
      b.className = "msg " + (mine ? "me" : "them"); b.textContent = x.text;
      t.className = "when" + (mine ? " me" : ""); t.textContent = (mine ? "You" : tutor) + (when(x.at) ? ", " + when(x.at) : "");
      list.appendChild(b); list.appendChild(t);
    });
    if (!items.length) { var p = document.createElement("p"); p.className = "hint"; p.textContent = "No messages yet."; list.appendChild(p); }
  }
  function open() {
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(key)) return show("gone");
    call({}).then(function (j) {
      if (j.status === 429) return show("busy");
      if (j.status === 404) return show("gone");
      if (!Array.isArray(j.items)) return show("fail");
      tutor = j.tutor || tutor;
      $("title").textContent = "Messages with " + tutor;
      $("sub").textContent = "Write here and " + tutor + " gets it in kewai.";
      $("lab").textContent = "Your message to " + tutor;
      document.title = "Messages with " + tutor + ", kewai 课外";
      paint(j.items); show("talk");
    }, function () { show("fail"); });
  }
  $("form").addEventListener("submit", function (e) {
    e.preventDefault(); if (busy) return;
    var text = $("text").value.trim(); if (!text) return;
    busy = true; $("go").disabled = true; $("note").textContent = "Sending…"; $("note").className = "hint";
    call({ text: text }).then(function (j) {
      busy = false; $("go").disabled = false;
      if (j.ok) { $("text").value = ""; $("note").textContent = "Sent. " + tutor + " will see it in kewai."; return call({}).then(function (k) { if (Array.isArray(k.items)) paint(k.items); }); }
      $("note").className = "hint err";
      $("note").textContent = j.status === 429 ? "That's a lot of messages for one day. Please try again tomorrow." : j.status === 404 ? "This link doesn't work any more." : "It didn't send. Please try again.";
    }, function () { busy = false; $("go").disabled = false; $("note").className = "hint err"; $("note").textContent = "It didn't send. Check your connection and try again."; });
  });
  window.addEventListener("hashchange", function () { key = decodeURIComponent(String(location.hash || "").replace(/^#/, "")).trim(); open(); });
  open();
})();
