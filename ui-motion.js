// Motion for kewai, on top of Motion (vendor/motion.js). Small, named moments only:
// a page settling in when you go somewhere new, the sidebar pill sliding to where you went,
// segmented controls sliding their thumb, menus and the toast springing in, practice cards flipping.
// Every helper does nothing when Motion is missing or the person asked for less motion, and every
// animation runs from a hidden state to the element's own CSS, so if anything fails the page is simply still.
(function () {
  var M = window.Motion;
  var less = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  // kewai keeps still: pages, menus, the sidebar and notices appear in place. The one movement kept is a practice card
  // turning over, which shows that it was turned.
  function on() { return false; }
  function live() { return !!(M && M.animate) && !less.matches; }
  var SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 1 };
  var SOFT = { type: "spring", stiffness: 300, damping: 30, mass: 1 };
  var QUICK = { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] };

  function clear(els, props) { els.forEach(function (el) { props.forEach(function (p) { el.style[p] = ""; }); }); }
  // Start from hidden right away (no flash during a stagger delay); a fallback puts everything back regardless.
  function run(els, from, go, props) {
    if (!els.length) return;
    els.forEach(function (el) { Object.keys(from).forEach(function (k) { el.style[k] = from[k]; }); });
    var done = function () { clear(els, props); };
    var t = setTimeout(done, 1600);
    try { Promise.all(go()).then(function () { clearTimeout(t); done(); }, done); }
    catch (e) { clearTimeout(t); done(); }
  }
  function shown(el) { return el.offsetParent !== null || getComputedStyle(el).position === "fixed"; }

  // A new page: its blocks rise a little and fade in, one after another.
  function enterView(root) {
    if (!on() || !root) return;
    var kids = [].slice.call(root.children).filter(function (el) { return el.tagName !== "STYLE" && shown(el); }).slice(0, 10);
    run(kids, { opacity: "0", transform: "translateY(12px)" }, function () {
      var d = M.stagger(0.035);
      return [M.animate(kids, { opacity: [0, 1] }, { duration: 0.28, ease: "easeOut", delay: d }),
              M.animate(kids, { transform: ["translateY(12px)", "translateY(0px)"] }, Object.assign({ delay: d }, SOFT))];
    }, ["opacity", "transform"]);
  }

  // The sidebar: a raised pill sits behind the current page and slides from where it was.
  function navPill(prevTop) {
    var nav = document.querySelector(".nav"), pill = nav && nav.querySelector(".navpill");
    var cur = nav && nav.querySelector('.navi[aria-current="page"]');
    if (!pill || !cur || !shown(pill.parentNode) || getComputedStyle(pill).display === "none") {
      if (cur && on() && prevTop != null && prevTop !== "same") {              // the phone's tab bar: the chosen icon gives a small hop
        var ic = cur.querySelector("svg"); if (ic) M.animate(ic, { transform: ["scale(.7)", "scale(1)"] }, { type: "spring", stiffness: 500, damping: 16 });
      }
      return;
    }
    pill.style.top = cur.offsetTop + "px"; pill.style.height = cur.offsetHeight + "px";
    nav.classList.add("has-pill");
    if (!on() || prevTop == null || prevTop === "same" || prevTop === cur.offsetTop) return;
    M.animate(pill, { transform: ["translateY(" + (prevTop - cur.offsetTop) + "px)", "translateY(0px)"] }, SPRING);
  }
  function navTop() {
    var cur = document.querySelector('.nav .navi[aria-current="page"]');
    return cur ? cur.offsetTop : null;
  }

  // Segmented controls: remember which option was chosen, and slide a ghost thumb from it to the new one.
  var SEG = ".seg, .kpick";
  function segSnap() {
    return [].map.call(document.querySelectorAll(SEG), function (s) {
      var b = [].slice.call(s.querySelectorAll("button")), i = b.findIndex(function (x) { return x.getAttribute("aria-pressed") === "true"; });
      return { n: b.length, i: i, r: i >= 0 ? b[i].getBoundingClientRect() : null };
    });
  }
  function segThumb(before) {
    if (!on() || !before) return;
    [].forEach.call(document.querySelectorAll(SEG), function (s, k) {
      var was = before[k]; if (!was || !was.r) return;
      var b = [].slice.call(s.querySelectorAll("button")), i = b.findIndex(function (x) { return x.getAttribute("aria-pressed") === "true"; });
      if (b.length !== was.n || i < 0 || i === was.i) return;
      var to = b[i], tr = to.getBoundingClientRect(), sr = s.getBoundingClientRect();
      if (!tr.width) return;
      var cs = getComputedStyle(to), g = document.createElement("span");
      g.setAttribute("aria-hidden", "true");
      g.style.cssText = "position:absolute;pointer-events:none;z-index:0;left:" + (tr.left - sr.left - s.clientLeft) + "px;top:" + (tr.top - sr.top - s.clientTop) + "px;width:" + tr.width + "px;height:" + tr.height + "px;border-radius:" + cs.borderRadius + ";background:" + cs.backgroundColor + ";box-shadow:" + cs.boxShadow;
      if (getComputedStyle(s).position === "static") s.style.position = "relative";
      b.forEach(function (x) { x.style.position = "relative"; x.style.zIndex = "1"; });
      var bg = to.style.background, sh = to.style.boxShadow;
      to.style.background = "transparent"; to.style.boxShadow = "none";
      s.insertBefore(g, s.firstChild);
      var a = M.animate(g, { transform: ["translateX(" + (was.r.left - tr.left) + "px) scaleX(" + (was.r.width / tr.width) + ")", "translateX(0px) scaleX(1)"] }, SPRING);
      var end = function () { g.remove(); to.style.background = bg; to.style.boxShadow = sh; };
      Promise.resolve(a).then(end, end); setTimeout(end, 1200);
    });
  }

  // Menus and lists that open: grow from where they are anchored.
  function pop(el) {
    if (!on() || !el) return;
    run([el], { opacity: "0", transform: "scale(.96) translateY(-4px)" }, function () {
      return [M.animate(el, { opacity: [0, 1] }, { duration: 0.14 }),
              M.animate(el, { transform: ["scale(.96) translateY(-4px)", "scale(1) translateY(0px)"] }, SPRING)];
    }, ["opacity", "transform"]);
  }
  document.addEventListener("toggle", function (e) {
    var d = e.target; if (!d || !d.matches || !d.matches("details.menu") || !d.open) return;
    pop(d.querySelector(".pop"));
  }, true);

  // The toast springs up; going away it sinks and fades, then is hidden.
  function toastIn(el) {
    if (!el) return;
    delete el.dataset.leaving;                                                  // a new message cancels one on its way out
    el.getAnimations && el.getAnimations().forEach(function (a) { a.cancel(); });
    el.style.opacity = ""; el.style.transform = "";
    if (!on()) return;
    run([el], { opacity: "0", transform: "translateY(18px) scale(.96)" }, function () {
      return [M.animate(el, { opacity: [0, 1] }, { duration: 0.16 }),
              M.animate(el, { transform: ["translateY(18px) scale(.96)", "translateY(0px) scale(1)"] }, { type: "spring", stiffness: 520, damping: 30 })];
    }, ["opacity", "transform"]);
  }
  function toastOut(el, then) {
    if (!el) return;
    var fin = function () { if (el.dataset.leaving !== "1") return; delete el.dataset.leaving; el.hidden = true; el.style.opacity = ""; el.style.transform = ""; if (then) then(); };
    el.dataset.leaving = "1";
    if (!on() || el.hidden) { fin(); return; }
    var a = M.animate(el, { opacity: [1, 0], transform: ["translateY(0px) scale(1)", "translateY(10px) scale(.97)"] }, { duration: 0.18, ease: "easeIn" });
    var t = setTimeout(fin, 600);
    Promise.resolve(a).then(function () { clearTimeout(t); fin(); }, function () { clearTimeout(t); fin(); });
  }

  // Practice, on the student's page.
  function flip(card) {
    if (!live() || !card) return;
    card.style.transformOrigin = "50% 50%";
    M.animate(card, { transform: ["perspective(900px) rotateY(-90deg)", "perspective(900px) rotateY(0deg)"], opacity: [0.4, 1] }, { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] })
      .then(function () { card.style.transform = ""; card.style.opacity = ""; });
  }
  function good(el) {
    if (!on() || !el) return;
    M.animate(el, { transform: ["scale(1)", "scale(1.045)", "scale(1)"] }, { duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }).then(function () { el.style.transform = ""; });
  }
  function bad(el) {
    if (!on() || !el) return;
    M.animate(el, { transform: ["translateX(0px)", "translateX(-7px)", "translateX(6px)", "translateX(-4px)", "translateX(2px)", "translateX(0px)"] }, { duration: 0.4 }).then(function () { el.style.transform = ""; });
  }
  // Bars that show progress grow to their width instead of appearing at it.
  function grow(root) {
    if (!on() || !root) return;
    [].forEach.call(root.querySelectorAll(".meter i, .bar i"), function (i) {
      var w = i.style.width; if (!w || w === "0%") return;
      M.animate(i, { width: ["0%", w] }, { type: "spring", stiffness: 140, damping: 24, delay: 0.12 });
    });
  }

  window.kewaiMotion = { on: on, enterView: enterView, navPill: navPill, navTop: navTop, segSnap: segSnap, segThumb: segThumb,
    pop: pop, toastIn: toastIn, toastOut: toastOut, flip: flip, good: good, bad: bad, grow: grow };
})();
