// Says so when a newer kewai has gone live while this page stayed open. A page keeps running the code it loaded, so a tab
// left open for days, or the iPhone app (which has no reload button), would otherwise keep an old version until closed.
// How it knows: the host labels every file with a fingerprint of its contents. The page notes the labels of itself and of
// its own scripts and styles when it loads, and asks for them again now and then. A label that changed means a newer
// version is live. Nothing reloads by itself: a notice offers Reload, and Reload waits for work that is still on its way.
(function () {
  const api = window.kewaiFresh = { stale: false, hold: null, check: check };
  if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
  const EVERY = 15 * 60000, GAP = 2 * 60000;      // asks every quarter of an hour while in view, and on coming back to the page
  let files = null, last = 0, running = null, bar = null;
  const seen = {};

  // This page, and the scripts and styles it loaded from kewai itself. Files under vendor/ never change once published.
  function list() {
    const out = [location.pathname];
    const add = function (u) { try { const x = new URL(u, location.href); if (x.origin === location.origin && !/^\/vendor\//.test(x.pathname) && out.indexOf(x.pathname) < 0) out.push(x.pathname); } catch (e) {} };
    Array.prototype.forEach.call(document.scripts, function (s) { if (s.src) add(s.src); });
    Array.prototype.forEach.call(document.querySelectorAll('link[rel="stylesheet"][href]'), function (l) { add(l.href); });
    return out;
  }
  // One file's label, or "" when it can't be read (offline, a server error). A compressed copy carries the same label marked W/.
  const label = function (p) {
    return fetch(p, { method: "HEAD", cache: "no-store", credentials: "same-origin" })
      .then(function (r) { return r.ok ? (r.headers.get("etag") || r.headers.get("last-modified") || "").replace(/^W\//, "") : ""; }, function () { return ""; });
  };
  // The first answer for a file is what this page is running; a different one later is a newer version.
  // A file that can't be read proves nothing, so it never raises the notice.
  function check() {
    if (api.stale) return Promise.resolve(true);
    if (running) return running;
    last = Date.now();
    if (!files) files = list();
    running = Promise.all(files.map(label)).then(function (now) {
      running = null;
      files.forEach(function (p, i) { if (!now[i]) return; if (!seen[p]) seen[p] = now[i]; else if (seen[p] !== now[i]) api.stale = true; });
      if (api.stale) show();
      return api.stale;
    });
    return running;
  }
  const soon = function () { if (!document.hidden && !api.stale && Date.now() - last >= GAP) check(); };

  function show() {
    if (bar || !document.body) return;
    bar = document.createElement("div"); bar.id = "fresh"; bar.setAttribute("role", "status");
    bar.innerHTML = '<span>A new version of kewai is ready.</span><button type="button" data-fresh="go">Reload</button><button type="button" data-fresh="later">Later</button>';
    bar.addEventListener("click", function (e) {
      const b = e.target.closest ? e.target.closest("button") : null; if (!b || b.disabled) return;
      if (b.getAttribute("data-fresh") === "later") { bar.remove(); bar = null; return; }      // it comes back the next time the page is returned to
      go(b, bar.querySelector("span"));
    });
    document.body.appendChild(bar);
  }
  // The page says when a reload would cost something (window.kewaiFresh.hold): "wait" while a sheet is being written or a
  // save is on its way, "unsaved" when a save has failed. Reload waits out the first and refuses the second.
  function go(btn, say) {
    btn.disabled = true;
    const until = Date.now() + 90000;
    (function step() {
      let h = ""; try { h = (api.hold && api.hold()) || ""; } catch (e) {}
      if (!h) { location.reload(); return; }
      if (h === "unsaved" || Date.now() > until) {
        say.textContent = h === "unsaved" ? "Not reloaded: a change here hasn't saved yet. Check the connection, then try again." : "Not reloaded yet: kewai is still busy. Try again in a moment.";
        btn.disabled = false; return; }
      say.textContent = "Reloading as soon as this is finished…";
      setTimeout(step, 300);
    })();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check); else check();
  document.addEventListener("visibilitychange", function () { if (document.hidden) return; if (api.stale) show(); else soon(); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) soon(); });
  setInterval(soon, EVERY);
})();
