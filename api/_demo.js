// The demo space: a made-up tutor with two made-up students, for App Store review and for showing the app to someone.
// It lives in its own tables (see db() in _lib.js) and is put back to this starting state when someone signs in to it
// and it was last reset more than twelve hours ago.
const crypto = require("crypto");

const mac = (t) => crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update(t).digest();
const codeFrom = (t) => Array.from(mac(t).subarray(0, 8), (b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");
// The demo student's sign-in code. It stays the same across resets, so it can be written into the review notes once.
const demoCode = () => codeFrom("demo-code");
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const weekday = (n) => new Date(Date.now() + n * 864e5).getUTCDay();

function rows() {
  const drinks = { title: "Ordering drinks",
    note: "We practised ordering drinks today. You got 两 right every time. 杯 dropped out a few times, so that is the thing to watch this week.",
    vocab: [
      { hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee", note: "" },
      { hanzi: "杯", pinyin: "bēi", meaning: "cup, glass", note: "measure word for drinks" },
      { hanzi: "要", pinyin: "yào", meaning: "to want", note: "" },
      { hanzi: "热", pinyin: "rè", meaning: "hot", note: "" },
      { hanzi: "冰", pinyin: "bīng", meaning: "iced; ice", note: "" },
      { hanzi: "多少钱", pinyin: "duōshao qián", meaning: "how much (money)", note: "" }],
    sentences: [
      { hanzi: "我要一杯热咖啡。", pinyin: "Wǒ yào yì bēi rè kāfēi.", meaning: "I'd like a cup of hot coffee." },
      { hanzi: "一杯冰咖啡多少钱？", pinyin: "Yì bēi bīng kāfēi duōshao qián?", meaning: "How much is an iced coffee?" }],
    grammar: [{ pattern: "number + 杯 + drink", explanation: "Chinese puts a measure word between the number and the thing. For anything in a cup or glass, use 杯. When you count two of something, say 两, not 二.",
      examples: [{ hanzi: "一杯咖啡", pinyin: "yì bēi kāfēi", meaning: "one coffee" }, { hanzi: "两杯茶", pinyin: "liǎng bēi chá", meaning: "two teas" }] }],
    practice: [
      { prompt: "Say in Chinese: I want two cups of hot tea.", answer: "我要两杯热茶。Wǒ yào liǎng bēi rè chá." },
      { prompt: "Ask how much one iced coffee is.", answer: "一杯冰咖啡多少钱？Yì bēi bīng kāfēi duōshao qián?" }],
    homework: "Order three different drinks out loud, each with a number and 杯. Record yourself once." };
  const around = { title: "Getting around",
    note: "Good class. Your questions with 在哪儿 are natural now. Keep 怎么走 for asking the way, and listen for 左 and 右 in the answer.",
    vocab: [
      { hanzi: "地铁站", pinyin: "dìtiě zhàn", meaning: "subway station", note: "" },
      { hanzi: "在哪儿", pinyin: "zài nǎr", meaning: "where is", note: "" },
      { hanzi: "怎么走", pinyin: "zěnme zǒu", meaning: "how do I get there", note: "" },
      { hanzi: "左", pinyin: "zuǒ", meaning: "left", note: "" },
      { hanzi: "右", pinyin: "yòu", meaning: "right", note: "" },
      { hanzi: "一直走", pinyin: "yìzhí zǒu", meaning: "go straight", note: "" },
      { hanzi: "远", pinyin: "yuǎn", meaning: "far", note: "" }],
    sentences: [
      { hanzi: "请问，地铁站在哪儿？", pinyin: "Qǐngwèn, dìtiě zhàn zài nǎr?", meaning: "Excuse me, where is the subway station?" },
      { hanzi: "一直走，然后往右。", pinyin: "Yìzhí zǒu, ránhòu wǎng yòu.", meaning: "Go straight, then turn right." },
      { hanzi: "不远，走五分钟。", pinyin: "Bù yuǎn, zǒu wǔ fēnzhōng.", meaning: "It's not far, a five-minute walk." }],
    grammar: [{ pattern: "place + 在哪儿？", explanation: "Put the place first and 在哪儿 after it. There is no word for \"is\" to add.",
      examples: [{ hanzi: "洗手间在哪儿？", pinyin: "Xǐshǒujiān zài nǎr?", meaning: "Where is the restroom?" }] }],
    practice: [{ prompt: "Ask where the subway station is.", answer: "地铁站在哪儿？Dìtiě zhàn zài nǎr?" }, { prompt: "Say: go straight, then left.", answer: "一直走，然后往左。Yìzhí zǒu, ránhòu wǎng zuǒ." }],
    homework: "Write directions from your home to the nearest station in three sentences." };
  const family = { title: "家人",
    note: "今天聊了家人。量詞用得很好，「個」和「口」都對了。",
    vocab: [
      { hanzi: "家人", pinyin: "jiārén", meaning: "family", note: "" },
      { hanzi: "哥哥", pinyin: "gēge", meaning: "older brother", note: "" },
      { hanzi: "妹妹", pinyin: "mèimei", meaning: "younger sister", note: "" },
      { hanzi: "幾口人", pinyin: "jǐ kǒu rén", meaning: "how many people (in a family)", note: "" }],
    sentences: [{ hanzi: "你家有幾口人？", pinyin: "Nǐ jiā yǒu jǐ kǒu rén?", meaning: "How many people are in your family?" },
      { hanzi: "我有一個哥哥和一個妹妹。", pinyin: "Wǒ yǒu yí ge gēge hé yí ge mèimei.", meaning: "I have an older brother and a younger sister." }],
    grammar: [], practice: [{ prompt: "Say how many people are in your family.", answer: "我家有四口人。Wǒ jiā yǒu sì kǒu rén." }], homework: "Describe your family in four sentences." };
  const student = (id, name, more) => Object.assign({ id, kind: "student", name, level: "hsk1", lang: "English", memory: [], script: "simplified", pinyin: "all" }, more);
  const lesson = (id, studentId, date, review, raw) => ({ id, kind: "lesson", studentId, date, shared: true, rawNotes: raw, review });
  return [
    ["tutor", "settings", { id: "settings", kind: "settings", noSample: true, tutorName: "Li", brand: "Mandarin with Li", signoff: "下次见！\nLi", voice: "", lang: "English", accent: "ink", tz: "America/New_York" }],
    ["tutor", "demo-ana", student("demo-ana", "Ana", { about: "Moving to Shanghai for work next year. Likes food and travel topics.", memory: ["Forgets measure words", "Says 二 where it should be 两"],
      usual: "New York Public Library, 476 5th Ave, New York, NY 10018",
      slots: [{ id: "k-ana-1", day: weekday(1), time: "16:00", mins: 50, since: day(-30), where: "online", place: "" }, { id: "k-ana-2", day: weekday(4), time: "10:30", mins: 50, since: day(-30), where: "person", place: "" }],
      replies: { "n-ana-1": { text: "Yes! 两 is for counting things, 二 is for the number itself, like in a phone number.", seen: false, at: Date.now() - 36e5 } } })],
    ["tutor", "demo-ben", student("demo-ben", "Ben", { level: "hsk2", script: "traditional", about: "Heritage learner, speaks some at home, wants to read.",
      slots: [{ id: "k-ben-1", day: weekday(2), time: "18:00", mins: 60, since: day(-30), where: "online", place: "" }] })],
    ["tutor", "demo-l1", lesson("demo-l1", "demo-ana", day(-6), drinks, "Ana today\n咖啡 杯 yao 热/冰\n多少钱\nwo yao yi bei re kafei\nliang not er!! 两杯")],
    ["tutor", "demo-l2", lesson("demo-l2", "demo-ana", day(-2), around, "Ana\n地铁站 zai nar\nzenme zou, 左 右 一直走\nyuan / bu yuan")],
    ["tutor", "demo-l3", lesson("demo-l3", "demo-ben", day(-3), family, "Ben\n家人 幾口人\n哥哥 妹妹\n個 vs 口")],
    ["s:demo-ana", "cards", { items: [{ id: "c1", h: "机场", p: "jīchǎng", m: "airport" }, { id: "c2", h: "护照", p: "hùzhào", m: "passport" }, { id: "c3", h: "行李", p: "xíngli", m: "luggage" }] }],
    ["s:demo-ana", "progress", { box: { "w:咖啡": { b: 2, due: 1 }, "w:杯": { b: 1, due: 1 }, "w:要": { b: 3, due: 1 } }, days: { [day(-5)]: 8, [day(-3)]: 12, [day(-1)]: 6 } }],
    ["s:demo-ana", "notes", { items: [{ id: "n-ana-1", date: day(-1), kind: "q", sheet: "", title: "", text: "When do I say 两 and when 二?" }] }],
  ];
}

// `force` resets it now whatever its age: used when the demo student's code has stopped working because a visitor
// replaced or switched off that student's link, so the code written in the review notes always opens the student side.
async function seedDemo(pool, force) {
  if (!pool || pool.demo !== true) throw new Error("seedDemo: demo space only");      // never the real tables
  // Fresh enough to leave alone: seeded in the last twelve hours, and either untouched since, or someone is in the middle
  // of using it (a sign-in or a save in the last half hour). So a visitor who arrives after a quiet spell always finds the
  // demo as it was made, whatever the last visitor did to it; and nobody has it reset under them while they look around.
  const N = rows().length;
  const fresh = async (q) => {
    const r = (await q.query(`select
      (select updated_at > now() - interval '12 hours' from docs where owner = 'sys' and id = 'demo-seed') as young,
      (select count(*) from docs where owner <> 'sys')::int as n,
      (select count(*) from docs d, docs m where m.owner = 'sys' and m.id = 'demo-seed' and d.owner <> 'sys' and d.updated_at > m.updated_at)::int as changed,
      (select count(*) from student_links where code = $1)::int as code,
      (select count(*) from student_links)::int as links,
      coalesce((select max(updated_at) > now() - interval '30 minutes' from docs), false) as busy`, [demoCode()])).rows[0];
    if (!r.young) return false;
    return (r.n === N && !r.changed && r.code === 1 && r.links === 2) || r.busy;
  };
  const visit = (q) => q.query("insert into docs (owner, id, data) values ('sys', 'demo-visit', '{}') on conflict (owner, id) do update set updated_at = now()");
  if (!force && await fresh(pool)) { await visit(pool); return; }
  // One reset at a time, and all of it or none: a reset that stops half-way leaves the demo as it was, to be tried again.
  // (A caller that is already inside a transaction, like the code sign-in, hands over a view with no connect().)
  const own = typeof pool.connect === "function" ? await pool.connect() : null, q = own || pool;
  try {
    if (own) await q.query("begin");
    await q.query("select pg_advisory_xact_lock(hashtext('kewai-demo-seed'))");
    if (force || !(await fresh(q))) {
      await q.query("delete from docs where owner <> 'sys'");
      await q.query("delete from student_links");
      await q.query("delete from push_tokens");
      for (const [owner, id, data] of rows())
        await q.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [owner, id, JSON.stringify(data)]);
      const link = (id, code, slug) => q.query("insert into student_links (student_id, token, code, slug) values ($1, $2, $3, $4)",
        [id, mac("demo-token:" + id).toString("base64url").slice(0, 40), code, slug]);
      await link("demo-ana", demoCode(), "ana-demo");
      await link("demo-ben", codeFrom("demo-code-2"), "ben-demo");
      await q.query("insert into docs (owner, id, data) values ('sys', 'demo-seed', '{}') on conflict (owner, id) do update set updated_at = now()");
    }
    await visit(q);
    if (own) await q.query("commit");
  } catch (e) { if (own) { try { await q.query("rollback"); } catch (e2) {} } throw e; } finally { if (own) own.release(); }
}

module.exports = { seedDemo, demoCode };
