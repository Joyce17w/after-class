// What only the installed iPhone app can do. On the website every call here is a quiet no-op, so pages can call freely.
// Reminders are scheduled on the phone itself: nothing is sent to a server, and they are remembered per device.
(function () {
  const C = window.Capacitor, on = !!(C && C.isNativePlatform && C.isNativePlatform());
  // In the app the page never zooms: not on a double tap, not on a pinch, not when a small text box takes focus. The website keeps pinching.
  if (on) {
    const v = document.querySelector('meta[name="viewport"]');
    if (v) v.setAttribute("content", "width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover");
    ["gesturestart", "gesturechange", "gestureend"].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
  }
  // A student's link tapped in Messages or Mail opens the app (from the build that carries the kewai.app link entitlement).
  // The app hands the address over here, and the page goes to it. Only kewai's own addresses are followed.
  const A = on && C.Plugins ? C.Plugins.App : null;
  if (A && A.addListener) {
    try {
      A.addListener("appUrlOpen", (e) => {
        let u; try { u = new URL(String((e && e.url) || "")); } catch (x) { return; }
        if (u.origin !== location.origin || u.href === location.href) return;
        const same = u.pathname === location.pathname && u.search === location.search;
        location.href = u.href;
        if (same) location.reload();      // only the key after the # changed: the page reads it when it loads
      });
    } catch (x) {}
  }
  const L = on && C.Plugins ? C.Plugins.LocalNotifications : null;
  const P = on && C.Plugins ? C.Plugins.PushNotifications : null, TOK = "kewai-push";
  const KEY = "kewai-remind", PRACTICE = 1, CLASS0 = 100, CLASSN = 30;
  const TIMES = { morning: [8, 0], midday: [12, 30], evening: [19, 0] };
  const read = () => { try { const p = JSON.parse(localStorage.getItem(KEY) || "{}"); return { practice: TIMES[p.practice] ? p.practice : "", lead: [15, 30, 60].indexOf(+p.lead) >= 0 ? +p.lead : 0, news: p.news === true }; } catch (e) { return { practice: "", lead: 0, news: false }; } };
  let last = "", lastClasses = [];
  const allowed = async (ask) => {
    if (!L) return false;
    try { let p = await L.checkPermissions(); if (p.display !== "granted" && ask) p = await L.requestPermissions(); return p.display === "granted"; } catch (e) { return false; }
  };
  // classes: [{ at: Date, title, body }], soonest first. Safe to call on every draw: it only does work when something changed.
  async function sync(classes) {
    if (!L) return;
    if (classes) lastClasses = classes;
    const p = read(), now = Date.now();
    const list = [];
    if (p.practice) list.push({ id: PRACTICE, title: "kewai 课外", body: "A few minutes of Chinese? Your words are ready.", schedule: { on: { hour: TIMES[p.practice][0], minute: TIMES[p.practice][1] }, allowWhileIdle: true } });
    if (p.lead) lastClasses.filter((c) => c && +c.at - p.lead * 60000 > now + 30000).slice(0, CLASSN)
      .forEach((c, i) => list.push({ id: CLASS0 + i, title: String(c.title || "Class soon").slice(0, 80), body: String(c.body || "").slice(0, 160), schedule: { at: new Date(+c.at - p.lead * 60000), allowWhileIdle: true } }));
    const sig = JSON.stringify(list); if (sig === last) return; last = sig;
    try {
      const ids = [{ id: PRACTICE }]; for (let i = 0; i < CLASSN; i++) ids.push({ id: CLASS0 + i });
      await L.cancel({ notifications: ids });
      if (list.length && (await allowed(false))) await L.schedule({ notifications: list });
    } catch (e) { last = ""; }
  }
  // Change one setting. Turning something on asks the phone's permission the first time; a "no" leaves it off.
  async function set(key, value) {
    if (!L) return false;
    const p = read(); p[key] = value;
    if (value && !(await allowed(true))) return false;
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
    if (key === "news") { if (value) { joined = ""; await news(side); } else await forget(); return true; }
    await sync(); return true;
  }
  // Notifications sent from the server: a new sheet or a reply for a student, a student's note for the tutor.
  // The phone gives the app an address for them; the server keeps it against whoever is signed in, and forgets it on sign-out.
  const tell = (method, token) => fetch("/api/push", { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, side }) }).catch(() => {});
  let side = "", joined = "", heard = false;
  // Pages call this on every draw with "tutor" or "student". It only does work once per sign-in, and only if this was switched on.
  async function news(who) {
    if (!P || !who) return; side = who;
    if (!read().news || joined === who) return; joined = who;
    try {
      if ((await P.checkPermissions()).receive !== "granted") { joined = ""; return; }
      if (!heard) { heard = true; await P.addListener("registration", (t) => { try { localStorage.setItem(TOK, t.value); } catch (e) {} tell("POST", t.value); }); }
      await P.register();
    } catch (e) { joined = ""; }
  }
  async function forget() { let t = ""; try { t = localStorage.getItem(TOK) || ""; localStorage.removeItem(TOK); } catch (e) {} joined = ""; if (t) await tell("DELETE", t); }
  // The home-screen widget shows what the page last handed over: the coming classes and, for a student, how many words are ready.
  // null clears it (signed out). Safe to call on every draw: it only does work when something changed.
  let lastW = null;
  function widget(data) {
    if (!on) return;
    const json = data ? JSON.stringify(Object.assign({ accent: window.kewaiAccent ? window.kewaiAccent.hex(window.kewaiAccent.get()) : "" }, data)) : "";
    if (json === lastW) return; lastW = json;
    try { const W = C.Plugins && C.Plugins.KewaiWidget; Promise.resolve(W && W.set ? W.set({ json }) : C.nativePromise("KewaiWidget", "set", { json })).catch(() => { lastW = null; }); } catch (e) { lastW = null; }
  }
  // Signing out: this person's reminders stop, and the next person on this phone starts with none switched on.
  async function clear() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    last = ""; lastClasses = [];
    if (!L) return;
    try { const ids = [{ id: PRACTICE }]; for (let i = 0; i < CLASSN; i++) ids.push({ id: CLASS0 + i }); await L.cancel({ notifications: ids }); } catch (e) {}
  }
  window.kewaiNative = { on, reminders: !!L, prefs: read, set, sync, news, forget, clear, widget, canNews: !!(L && P) };
  if (on) document.documentElement.setAttribute("data-native", "ios");
})();
