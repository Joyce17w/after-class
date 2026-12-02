// Random-use test: taps anything tappable and types junk into anything typable, and records every failure.
window.__monkey = async function (steps, seed) {
  let s = seed || 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  const errs = [], seen = {}; const note = (m) => { m = String(m).slice(0, 200); if (!seen[m]) { seen[m] = 1; errs.push(m); } };
  addEventListener("error", (e) => note("error: " + e.message + " @" + e.lineno));
  addEventListener("unhandledrejection", (e) => note("rejection: " + ((e.reason && e.reason.message) || e.reason)));
  const ce = console.error; console.error = function (e) { note("caught: " + ((e && e.message) || e) + " " + String((e && e.stack) || "").split("\n")[1]); ce.apply(console, arguments); };
  if (window.speechSynthesis) speechSynthesis.speak = () => {};
  HTMLAnchorElement.prototype.click = function () {}; window.print = () => {}; window.open = () => null;
  const of = window.fetch; window.fetch = function (u, o) { u = String(u); if (/api\/(duolingo|gdoc|draft)/.test(u)) return Promise.resolve(new Response(JSON.stringify({ error: "unreachable" }), { status: 502, headers: { "Content-Type": "application/json" } })); return of.apply(this, arguments); };
  const JUNK = ["", " ", "外", "苹果, píngguǒ, apple\n贵\n\nxx", "<img src=x onerror=alert(1)>", "a".repeat(3000), "0", "-5", "9e99", "😀😀", "2026-13-45", "25:99", "https://docs.google.com/document/d/" + "a".repeat(30) + "/edit", "pinguo", "wài", "\t\t\t", "'\"`${}"];
  const SKIP = /^(signout|reload|code|del-student|portal-off|cal-export|pdf|word|download|print|share|export)$/;
  const acts = {}; let blank = 0;
  for (let i = 0; i < steps; i++) {
    const vis = (el) => el.offsetParent !== null && !el.disabled;
    if (rnd() < 0.22) {
      const f = [].filter.call(document.querySelectorAll("input:not([type=file]):not([type=checkbox]):not([readonly]), textarea, select"), vis);
      if (f.length) { const el = pick(f); try { if (el.tagName === "SELECT") { el.selectedIndex = Math.floor(rnd() * el.options.length); el.dispatchEvent(new Event("change", { bubbles: true })); } else { el.value = pick(JUNK); el.dispatchEvent(new Event("input", { bubbles: true })); if (rnd() < 0.4) el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); if (rnd() < 0.3) el.dispatchEvent(new Event("change", { bubbles: true })); } } catch (e) { note("typing threw: " + e.message); } }
    } else if (rnd() < 0.06) { document.dispatchEvent(new KeyboardEvent("keydown", { key: pick([" ", "1", "2", "3", "4", "Enter", "Escape", "ArrowDown", "n"]), bubbles: true })); }
    else {
      const b = [].filter.call(document.querySelectorAll("[data-act]"), (el) => vis(el) && !SKIP.test(el.getAttribute("data-act")));
      if (b.length) { const el = pick(b); acts[el.getAttribute("data-act")] = (acts[el.getAttribute("data-act")] || 0) + 1; try { el.click(); } catch (e) { note("click threw: " + e.message); } }
    }
    const root = document.querySelector("#app"); if (!root || !root.innerHTML.trim()) { blank++; note("blank page after step " + i); }
    if (/Something went wrong|had a problem/.test(document.body.innerText)) note("crash screen shown at step " + i);
    if (i % 25 === 0) await new Promise((r) => setTimeout(r, rnd() < 0.15 ? 950 : 15));
  }
  await new Promise((r) => setTimeout(r, 1200));
  return { steps, kinds: Object.keys(acts).length, errs, blank };
};
