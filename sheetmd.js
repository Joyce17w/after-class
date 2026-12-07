// A review sheet as plain Markdown, the form an AI assistant reads best.
// Used by the students' page ("Copy for AI") and by the server (api/_ai.js), so both say exactly the same thing.
(function (root) {
  var s = function (v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); };
  var list = function (v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === "object"; }) : []; };
  var bare = function (t) { return s(t).replace(/^#+\s*/, ""); };
  // 咖啡 (kāfēi): coffee
  var line = function (v) {
    var h = s(v.hanzi), p = s(v.pinyin), m = s(v.meaning), n = s(v.note);
    var head = h && p ? h + " (" + p + ")" : h || p;
    return [head, m].filter(Boolean).join(": ") + (n ? " [" + n + "]" : "");
  };
  function sheet(sh) {
    var r = (sh && sh.review) || {}, out = [], add = function (t) { out.push(t); };
    add("# " + (bare(r.title) || "Class review"));
    if (sh && sh.date) add("Class date: " + s(sh.date));
    if (sh && sh.id) add("Sheet id: " + s(sh.id));
    if (s(r.note)) { add(""); add(s(r.note)); }
    var words = list(r.vocab).filter(function (v) { return s(v.hanzi) || s(v.meaning); });
    if (words.length) { add(""); add("## Words"); words.forEach(function (v) { add("- " + line(v)); }); }
    var sents = list(r.sentences).filter(function (v) { return s(v.hanzi) || s(v.meaning); });
    if (sents.length) { add(""); add("## Sentences"); sents.forEach(function (v) { add("- " + line(v)); }); }
    var builds = list(r.builds).filter(function (b) { return list(b.parts).some(function (p) { return s(p.hanzi) || s(p.pinyin); }); });
    if (builds.length) {
      add(""); add("## Sentences in parts");
      builds.forEach(function (b, i) {
        var parts = list(b.parts).filter(function (p) { return s(p.hanzi) || s(p.pinyin); });
        add((i + 1) + ". " + parts.map(function (p) { return s(p.hanzi) || s(p.pinyin); }).join(" ") + (s(b.meaning) ? ": " + s(b.meaning) : ""));
        parts.forEach(function (p) { add("   - " + [s(p.hanzi) && s(p.pinyin) ? s(p.hanzi) + " (" + s(p.pinyin) + ")" : s(p.hanzi) || s(p.pinyin), s(p.label)].filter(Boolean).join(": ")); });
      });
    }
    var gram = list(r.grammar).filter(function (g) { return s(g.pattern) || s(g.explanation); });
    if (gram.length) {
      add(""); add("## Grammar");
      gram.forEach(function (g) {
        add("- " + [s(g.pattern), s(g.explanation)].filter(Boolean).join(": "));
        list(g.examples).filter(function (e) { return s(e.hanzi) || s(e.meaning); }).forEach(function (e) { add("   - " + line(e)); });
      });
    }
    var prac = list(r.practice).filter(function (p) { return s(p.prompt); });
    if (prac.length) { add(""); add("## Practice"); prac.forEach(function (p, i) { add((i + 1) + ". " + s(p.prompt) + (s(p.answer) ? "\n   Answer: " + s(p.answer) : "")); }); }
    if (s(r.homework)) { add(""); add("## Before next class"); add(s(r.homework)); }
    return out.join("\n") + "\n";
  }
  // Every sheet, newest first, under one heading.
  function all(name, sheets) {
    var ls = Array.isArray(sheets) ? sheets : [];
    return "Chinese review sheets" + (s(name) ? " for " + s(name) : "") + ", written by their tutor after each class. " + ls.length + (ls.length === 1 ? " sheet" : " sheets") + ", newest first.\n\n" +
      ls.map(sheet).join("\n---\n\n");
  }
  var api = { sheet: sheet, all: all, line: line };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.kewaiMarkdown = api;
})(typeof window !== "undefined" ? window : this);
