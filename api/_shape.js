// What a student's own records may contain. Anything a student's browser sends is rebuilt into this shape
// before it is stored, so a record can never hold something the pages don't expect.
const str = (v, max) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").slice(0, max);
const int = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const list = (v, max) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object" && !Array.isArray(x)).slice(0, max);
const day = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const HOME = ["talk", "due", "class", "week", "latest", "word", "duo"];

const SHAPE = {
  cards: (d) => ({ items: list(d.items, 800).map((c) => ({ id: str(c.id, 40), h: str(c.h, 40), p: str(c.p, 80), m: str(c.m, 160) })).filter((c) => c.h) }),
  notes: (d) => ({ items: list(d.items, 60).map((n) => ({ id: typeof n.id === "string" && /^[A-Za-z0-9-]{1,40}$/.test(n.id) ? n.id : "", date: day(n.date), kind: n.kind === "hw" ? "hw" : "q", sheet: str(n.sheet, 200), title: str(n.title, 200), text: str(n.text, 2000) })).filter((n) => n.id && n.text) }),
  duo: (d) => ({ entries: list(d.entries, 40).map((e, i) => ({ id: str(e.id, 40), date: day(e.date), streak: int(e.streak, 100000), xp: int(e.xp, 100000000),
    img: i < 3 && typeof e.img === "string" && e.img.length <= 600000 && IMG.test(e.img) ? e.img : "" })).filter((e) => e.id) }),
  progress: (d) => {
    const box = {}, days = {}, b = d.box && typeof d.box === "object" && !Array.isArray(d.box) ? d.box : {}, dd = d.days && typeof d.days === "object" && !Array.isArray(d.days) ? d.days : {};
    Object.keys(b).slice(0, 3000).forEach((k) => { const v = b[k]; if (k.length <= 120 && (k.slice(0, 2) === "w:" || k.slice(0, 2) === "s:") && v && typeof v === "object") box[k] = { b: int(v.b, 5), due: int(v.due, 1e14), t: int(v.t, 1e14) }; });
    Object.keys(dd).filter(day).slice(-200).forEach((k) => { days[k] = int(dd[k], 100000); });
    return { box, days };
  },
  prefs: (d) => {
    const pick = (v) => (Array.isArray(v) ? v : []).filter((k, n, a) => HOME.indexOf(k) >= 0 && a.indexOf(k) === n);
    return Object.assign({ order: pick(d.order), hidden: pick(d.hidden), replySeen: int(d.replySeen, 1e14), talkSeen: int(d.talkSeen, 1e14) }, d.arranged === true ? { arranged: true } : {});
  },
};
// Bytes each record may take once stored. Together they stay well under what one response can carry.
const LIMIT = { cards: 300e3, progress: 400e3, duo: 2000e3, notes: 250e3, prefs: 2e3 };
const KNOWN = Object.keys(LIMIT).concat("duolink");

// Practice done on two devices is joined, not overwritten: for each word the more recent answer wins, and a day's count is the larger one.
function mergeProgress(old, now) {
  const box = Object.assign({}, old && old.box), days = Object.assign({}, old && old.days);
  Object.keys(now.box).forEach((k) => { const a = box[k], b = now.box[k]; if (!a || (b.t || 0) >= (a.t || 0)) box[k] = b; });
  Object.keys(now.days).forEach((k) => { days[k] = Math.max(days[k] || 0, now.days[k]); });
  return SHAPE.progress({ box, days });
}
// What the tutor marked on a sheet as missed in class: a word ("w:咖啡") or a sentence ("s:我要一杯咖啡。"), and when it was marked.
// A student's page puts these at the front of practice (student.js: applyMissed).
function missedOf(v) {
  const out = {}; if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  Object.keys(v).slice(0, 60).forEach((k) => { const t = Math.round(Number(v[k])); if (k.length > 2 && k.length <= 120 && (k.slice(0, 2) === "w:" || k.slice(0, 2) === "s:") && Number.isFinite(t) && t > 0) out[k] = Math.min(t, 1e14); });
  return out;
}
module.exports = { SHAPE, LIMIT, KNOWN, mergeProgress, missedOf };
