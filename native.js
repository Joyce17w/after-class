// What only the installed iPhone app can do. On the website every call here is a quiet no-op, so pages can call freely.
// Reminders are scheduled on the phone itself: nothing is sent to a server, and they are remembered per device.
(function () {
  const C = window.Capacitor, on = !!(C && C.isNativePlatform && C.isNativePlatform());
  const L = on && C.Plugins ? C.Plugins.LocalNotifications : null;
  const KEY = "kewai-remind", PRACTICE = 1, CLASS0 = 100, CLASSN = 30;
  const TIMES = { morning: [8, 0], midday: [12, 30], evening: [19, 0] };
  const read = () => { try { const p = JSON.parse(localStorage.getItem(KEY) || "{}"); return { practice: TIMES[p.practice] ? p.practice : "", lead: [15, 30, 60].indexOf(+p.lead) >= 0 ? +p.lead : 0 }; } catch (e) { return { practice: "", lead: 0 }; } };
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
    await sync(); return true;
  }
  window.kewaiNative = { on, reminders: !!L, prefs: read, set, sync };
  if (on) document.documentElement.setAttribute("data-native", "ios");
})();
