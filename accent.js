// The colour each person picks for their own copy of the app. The logo, the tab icon and the
// home-screen icon follow it, and so does the app's accent colour. It is remembered on this device.
// Loaded in the page head, so the right icon is in place before anyone taps Add to Home Screen.
(function () {
  var LIST = [["orange", "Orange", "#F2651C"], ["vermilion", "Vermilion", "#E8421A"], ["lacquer", "Lacquer red", "#A3201E"], ["indigo", "Indigo", "#1F2F5C"], ["pine", "Pine", "#14503F"], ["plum", "Plum", "#4A1D4F"], ["ink", "Ink", "#1A1614"]];
  var THEMES = ["auto", "light", "dark"];
  function get() { var v = ""; try { v = localStorage.getItem("kewai-accent") || ""; } catch (e) {} return LIST.some(function (x) { return x[0] === v; }) ? v : "orange"; }
  function theme() { var v = ""; try { v = localStorage.getItem("kewai-theme") || ""; } catch (e) {} return THEMES.indexOf(v) > 0 ? v : "auto"; }
  function hex(id) { return LIST.filter(function (x) { return x[0] === id; })[0][2]; }
  function icon(size) { return "icons/a/" + get() + "-" + (size || 192) + ".png?v=1"; }
  function link(rel, href) {
    var el = document.querySelector('link[rel="' + rel + '"]');
    if (!el) { el = document.createElement("link"); el.rel = rel; document.head.appendChild(el); }
    el.href = href;
  }
  function apply() {
    var root = document.documentElement, id = get(), t = theme();
    root.setAttribute("data-accent", id);
    root.style.setProperty("--acc", hex(id));
    if (t === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", t);
    link("icon", icon(192)); link("apple-touch-icon", icon(180));
    var man = document.querySelector('link[rel="manifest"]');          // only the tutor's page installs as an app
    if (man) man.href = "icons/a/" + id + ".webmanifest";
    [].forEach.call(document.querySelectorAll("img[data-logo]"), function (im) { im.src = icon(192); });
  }
  // Which maps app a place opens in. Asked the first time someone taps a map button, remembered on this device,
  // and changeable in settings. Nothing is guessed: the person says which one they use.
  var MAPS = [["apple", "Apple Maps"], ["google", "Google Maps"]];
  function maps() { var v = ""; try { v = localStorage.getItem("kewai-maps") || ""; } catch (e) {} return v === "apple" || v === "google" ? v : ""; }
  function mapUrl(place, which) { var q = encodeURIComponent(String(place || "")); return which === "google" ? "https://www.google.com/maps/search/?api=1&query=" + q : "https://maps.apple.com/?q=" + q; }
  function go(url) { var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.appendChild(a); a.click(); a.remove(); }
  function openMap(place) {
    if (!String(place || "").trim()) return;
    var which = maps(); if (which) { go(mapUrl(place, which)); return; }
    var old = document.getElementById("kewai-maps"); if (old) old.remove();
    var dark = getComputedStyle(document.documentElement).colorScheme === "dark" || document.documentElement.getAttribute("data-theme") === "dark";
    var back = document.createElement("div"); back.id = "kewai-maps"; back.setAttribute("role", "dialog"); back.setAttribute("aria-modal", "true"); back.setAttribute("aria-label", "Choose your maps app");
    back.style.cssText = "position:fixed;inset:0;z-index:2000;background:rgba(10,10,9,.32);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);display:grid;place-items:end center;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom))";
    var box = document.createElement("div");
    box.style.cssText = "width:100%;max-width:380px;border-radius:24px;padding:20px;display:grid;gap:10px;font:inherit;box-shadow:var(--sh-3,0 12px 40px rgba(0,0,0,.25));background:var(--raised," + (dark ? "#1C1C1A" : "#fff") + ");color:var(--ink," + (dark ? "#F2F2EF" : "#111110") + ")";
    var h = document.createElement("div"); h.textContent = "Which maps app do you use?"; h.style.cssText = "font:600 19px/1.2 var(--display,inherit);letter-spacing:-.02em";
    var p = document.createElement("div"); p.textContent = "Places will open there from now on. You can change it later in your settings."; p.style.cssText = "font-size:14px;opacity:.72;margin-bottom:4px";
    box.appendChild(h); box.appendChild(p);
    var close = function () { back.remove(); document.removeEventListener("keydown", esc); };
    var esc = function (e) { if (e.key === "Escape") close(); };
    MAPS.forEach(function (m) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = m[1];
      b.style.cssText = "font:inherit;font-weight:600;padding:14px;border-radius:14px;cursor:pointer;border:0;box-shadow:inset 0 0 0 1px var(--line," + (dark ? "#33332F" : "#ECECE8") + ");background:var(--soft," + (dark ? "#1E1E1C" : "#F4F4F1") + ");color:inherit";
      b.addEventListener("click", function () { try { localStorage.setItem("kewai-maps", m[0]); } catch (e) {} close(); go(mapUrl(place, m[0])); });
      box.appendChild(b);
    });
    var no = document.createElement("button"); no.type = "button"; no.textContent = "Not now"; no.style.cssText = "font:inherit;padding:8px;border:0;background:none;color:inherit;opacity:.7;cursor:pointer";
    no.addEventListener("click", close); box.appendChild(no);
    back.addEventListener("click", function (e) { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    back.appendChild(box); document.body.appendChild(back); box.querySelector("button").focus();
  }
  window.kewaiMaps = { list: MAPS, get: maps, set: function (v) { try { if (v === "apple" || v === "google") localStorage.setItem("kewai-maps", v); else localStorage.removeItem("kewai-maps"); } catch (e) {} }, open: openMap };
  window.kewaiAccent = {
    list: LIST, get: get, hex: hex, icon: icon, theme: theme,
    set: function (id) { try { localStorage.setItem("kewai-accent", id); } catch (e) {} apply(); },
    setTheme: function (t) { try { localStorage.setItem("kewai-theme", t); } catch (e) {} apply(); }
  };
  apply();
})();
