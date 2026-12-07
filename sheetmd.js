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
  // Who the sheet is for, in the words an AI needs: "simplified characters, elementary (HSK 2)".
  var LEVELS = { "new": "complete beginner", hsk1: "beginner (HSK 1)", hsk2: "elementary (HSK 2)", hsk3: "intermediate (HSK 3)", hsk4: "upper intermediate (HSK 4)", hsk5: "advanced (HSK 5-6)", heritage: "heritage speaker" };
  function about(who) {
    who = who || {};
    return { name: s(who.name), script: who.script === "traditional" ? "traditional" : "simplified", level: !who.levelUnset && LEVELS[who.level] ? LEVELS[who.level] : "" };
  }
  // What an AI is asked to do with a sheet. Without this it tends to summarise the sheet or praise it.
  function rules(a) {
    return ["- Quiz me one question at a time, using only the words and grammar on this sheet, and wait for my answer before going on. I'll type my answers in characters or pinyin.",
      "- Correct my mistakes and say briefly why." + " Keep to " + a.script + " characters" + (a.level ? " and to my level." : "."),
      "- Don't show anything from the answer key until I've answered that question.",
      "- Don't write my homework for me. Check what I write."];
  }
  // opt.chat: the copy a student pastes into an AI themselves, which starts by saying who they are and what they want.
  function sheet(sh, opt) {
    var r = (sh && sh.review) || {}, out = [], add = function (t) { out.push(t); }, a = about(opt && opt.who), me = !!(opt && opt.chat);
    if (opt && opt.chat) {
      add("I'm learning Mandarin with a tutor, and this is my review sheet from class." + (a.name ? " I'm " + a.name + "." : "") + " I read " + a.script + " characters" + (a.level ? ", and my level is " + a.level + "." : "."));
      add("Please be my practice partner for this sheet:"); rules(a).forEach(add); add("");
    }
    add("# " + (bare(r.title) || "Class review"));
    if (sh && sh.date) add("Class date: " + s(sh.date));
    if (s(r.note)) { add(""); add((me ? "My tutor's note to me: " : "The tutor's note to the student: ") + s(r.note)); }      // the note says "you", so say who that is
    var words = list(r.vocab).filter(function (v) { return s(v.hanzi) || s(v.meaning); });
    if (words.length) { add(""); add("## Words"); words.forEach(function (v) { add("- " + line(v)); }); }
    var sents = list(r.sentences).filter(function (v) { return s(v.hanzi) || s(v.meaning); });
    if (sents.length) { add(""); add("## Sentences"); sents.forEach(function (v) { add("- " + line(v)); }); }
    var builds = list(r.builds).filter(function (b) { return list(b.parts).some(function (p) { return s(p.hanzi) || s(p.pinyin); }); });
    if (builds.length) {
      add(""); add("## Sentences in parts"); add("Each sentence split into chunks, with the job each chunk does, for word-order practice." + (me ? " You can give me the chunks out of order to put back together." : ""));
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
    if (prac.length) { add(""); add("## Practice"); prac.forEach(function (p, i) { add((i + 1) + ". " + s(p.prompt)); }); }
    if (s(r.homework)) { add(""); add("## Before next class"); add(me ? "This is my homework: check what I write, don't write it for me." : "Homework for the student to do themselves: check what they write, don't write it for them."); add(s(r.homework)); }
    // the answers come last and apart from the questions, so an AI quizzing the student is not looking straight at them
    var keyed = prac.map(function (p, i) { return s(p.answer) ? (i + 1) + ". " + s(p.answer) : ""; }).filter(Boolean);
    if (keyed.length) { add(""); add("## Answer key"); add(me ? "For checking only. Don't reveal an answer until I've answered that question." : "For checking only. Don't reveal an answer until the student has answered that question."); keyed.forEach(add); }
    return out.join("\n") + "\n";
  }
  // Every sheet, newest first, under one heading.
  function all(who, sheets) {
    var ls = Array.isArray(sheets) ? sheets : [], a = about(who);
    return "Chinese review sheets" + (a.name ? " for " + a.name : "") + ", written by their tutor after each class. " + ls.length + (ls.length === 1 ? " sheet" : " sheets") + ", newest first.\n" +
      "The student reads " + a.script + " characters" + (a.level ? " and is at this level: " + a.level + "." : ".") + "\n" + guide(who) + "\n\n" +
      ls.map(function (x) { return sheet(x); }).join("\n---\n\n");
  }
  // The same rules, said to an AI that fetched the sheets itself rather than being handed one by the student.
  function guide(who) {
    var a = about(who);
    return "When practising with the student: quiz one question at a time using only the words and grammar on their sheets, correct mistakes and say briefly why, keep to " + a.script + " characters" + (a.level ? " and their level (" + a.level + ")" : "") + ", never reveal an answer key before they have answered, and never write their homework for them (check what they write).";
  }
  var api = { sheet: sheet, all: all, line: line, guide: guide };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.kewaiMarkdown = api;
})(typeof window !== "undefined" ? window : this);
