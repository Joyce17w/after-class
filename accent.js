// The colour each person picks for their own copy of the app. The logo, the tab icon and the
// home-screen icon follow it, and so does the app's accent colour. It is remembered on this device.
// Loaded in the page head, so the right icon is in place before anyone taps Add to Home Screen.
(function () {
  var LIST = [["vermilion", "Vermilion", "#E8421A"], ["lacquer", "Lacquer red", "#A3201E"], ["indigo", "Indigo", "#1F2F5C"], ["pine", "Pine", "#14503F"], ["plum", "Plum", "#4A1D4F"], ["ink", "Ink", "#1A1614"]];
  var THEMES = ["auto", "light", "dark"];
  function get() { var v = ""; try { v = localStorage.getItem("kewai-accent") || ""; } catch (e) {} return LIST.some(function (x) { return x[0] === v; }) ? v : "vermilion"; }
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
  window.kewaiAccent = {
    list: LIST, get: get, hex: hex, icon: icon, theme: theme,
    set: function (id) { try { localStorage.setItem("kewai-accent", id); } catch (e) {} apply(); },
    setTheme: function (t) { try { localStorage.setItem("kewai-theme", t); } catch (e) {} apply(); }
  };
  apply();
})();
