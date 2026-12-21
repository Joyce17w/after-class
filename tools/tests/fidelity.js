// Does what the tutor wrote reach the student? For sheets of every shape (lines missing characters, pinyin or meaning;
// every "Pinyin on sheets" setting), this opens the sheet the way a tutor does and checks, line by line, that everything
// written on it shows up in: the editor, Student view, the student's own page, Copy as text, Word and Excel.
// It exists because a sheet written without characters once exported as a title and nothing else, and no test noticed.
//
//   Run against a scratch database, never the real one (it reseeds with tools/monkey-seed.py):
//   DATABASE_URL=postgres://localhost/kewai_stress TUTOR_PASSWORD=... node tools/tests/fidelity.js [http://localhost:4199]
const { chromium } = require(process.env.PLAYWRIGHT || "/Users/joyce17w/Development/fusial-signer-reminders/node_modules/playwright-core");
const { execSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const B = process.argv[2] || "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), ROOT = path.join(__dirname, "../.."), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fidelity-"));
if (!/localhost|127\.0\.0\.1/.test(B) || !/stress|test|scratch/.test(process.env.DATABASE_URL || "")) { console.error("Refusing to run: needs a local server and a scratch DATABASE_URL."); process.exit(2); }

// Hand-written, so the expected tone numbers do not come from the code under test.
const WORDS = [["司机", "sījī", "si1ji1", "driver"], ["四季", "sìjì", "si4ji4", "four seasons"], ["朋友", "péngyou", "peng2you0", "friend"], ["手机", "shǒujī", "shou3ji1", "phone"],
  ["健身房", "jiànshēnfáng", "jian4shen1fang2", "gym"], ["音乐", "yīnyuè", "yin1yue4", "music"], ["哪儿", "nǎr", "nar3", "where"], ["女儿", "nǚ'ér", "nü3'er2", "daughter"],
  ["西安", "Xī'ān", "Xi1'an1", "the city of Xi'an"], ["什么", "shénme", "shen2me0", "what"], ["大陆", "dàlù", "da4lu4", "mainland"], ["相反", "xiāngfǎn", "xiang1fan3", "opposite"]];
const SENTS = [["我的朋友是司机。", "Wǒ de péngyou shì sījī.", "Wo3 de0 peng2you0 shi4 si1ji1.", "My friend is a driver."], ["你去哪儿？", "Nǐ qù nǎr?", "Ni3 qu4 nar3?", "Where are you going?"],
  ["我喜欢音乐。", "Wǒ xǐhuan yīnyuè.", "Wo3 xi3huan0 yin1yue4.", "I like music."], ["我的手机没电了。", "Wǒ de shǒujī méi diàn le.", "Wo3 de0 shou3ji1 mei2 dian4 le0.", "My phone is dead."],
  ["他在健身房。", "Tā zài jiànshēnfáng.", "Ta1 zai4 jian4shen1fang2.", "He is at the gym."], ["这是什么？", "Zhè shì shénme?", "Zhe4 shi4 shen2me0?", "What is this?"]];
const PARTS = [["我", "wǒ", "wo3", "WHO"], ["昨天", "zuótiān", "zuo2tian1", "WHEN"], ["在咖啡店", "zài kāfēidiàn", "zai4 ka1fei1dian4", "WHERE"], ["见到了", "jiàndào le", "jian4dao4 le0", "ACTION"], ["她", "tā", "ta1", "WHOM"]];
// Which of characters / pinyin / meaning a line has. "---" is an empty row, which should simply not appear.
const SHAPES = ["hpm", "-pm", "h-m", "hp-", "--m", "-p-", "h--", "---"];
const MODES = ["all", "words", "none", "only", "numbers"];
const CJK = /[㐀-鿿豈-﫿]/;

function makeCase(mode, mix, n) {
  const tag = (k) => " [" + n + k + "]", pick = (i) => SHAPES[(i * (mix + 1) + mix) % (mix === 0 ? 1 : SHAPES.length)];      // mix 0: every line complete
  const line = (src, i, k) => { const sh = pick(i), w = src[i % src.length]; return { hanzi: sh[0] === "h" ? w[0] : "", pinyin: sh[1] === "p" ? w[1] : "", meaning: sh[2] === "m" ? w[3] + tag(k + i) : "", _num: w[2] }; };
  const vocab = WORDS.slice(0, 8).map((w, i) => Object.assign(line(WORDS, i, "v"), { note: i % 3 === 0 ? "usage note" + tag("vn" + i) : "" }));
  const sentences = SENTS.slice(0, 4).map((w, i) => line(SENTS, i + mix, "s"));
  const grammar = [{ pattern: "Subject + 是 + noun" + tag("gp"), explanation: "Use this to say what someone is." + tag("ge"), examples: [line(SENTS, 4, "x"), line(SENTS, 5 + mix, "x")] }];
  const builds = [{ parts: PARTS.map((p) => ({ hanzi: mix % 2 ? "" : p[0], pinyin: p[1], label: p[3], _num: p[2] })), meaning: "I saw her at the cafe yesterday." + tag("b") }];
  const practice = [{ prompt: "Say that your friend is a driver." + tag("q1"), answer: "answer one" + tag("a1") }, { prompt: "Fill the gap: wo ＿＿ music." + tag("q2"), answer: "" }];
  return { mode, mix, id: "fid" + n, review: { title: "Fidelity sheet" + tag("t"), note: "A note that opens the sheet." + tag("n"), vocab, sentences, builds, grammar, practice, homework: "Read the sentences aloud twice." + tag("hw") } };
}
// What must be readable for one line, under one pinyin setting.
function expectLine(e, mode) {
  if (!e.hanzi && !e.pinyin && !e.meaning) return [];
  const ear = mode === "only" || mode === "numbers", py = mode === "numbers" ? e._num : e.pinyin;
  const head = ear ? (e.pinyin ? py : e.hanzi) : (e.hanzi || py);
  return [head, e.meaning].filter(Boolean);
}
const strip = (r) => JSON.parse(JSON.stringify(r, (k, v) => (k === "_num" ? undefined : v)));
const norm = (t) => String(t || "").replace(/\s+/g, " ");
const xml = (file, inner) => { try { return execSync(`unzip -p "${file}" ${inner}`, { maxBuffer: 5e7 }).toString("utf8").replace(/<\/w:p>|<\/row>|<\/c>/g, " ").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); } catch (e) { return "UNREADABLE " + e.message; } };

(async () => {
  execSync(`python3 ${ROOT}/tools/monkey-seed.py | psql "${process.env.DATABASE_URL}" -q`, { stdio: "ignore" });
  const browser = await chromium.launch(); const errs = [], fails = []; let checks = 0;
  const tc = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  let r = await tc.request.post(B + "/api/session", { data: { password: process.env.TUTOR_PASSWORD }, headers: { Origin: B } }); if (r.status() !== 200) throw new Error("tutor sign-in " + r.status());
  const sc = await browser.newContext({ viewport: { width: 420, height: 900 } });
  r = await sc.request.post(B + "/api/student", { data: { token: "monkeytoken_md_abcdefghijklmnop" }, headers: { Origin: B } }); if (r.status() !== 200) throw new Error("student sign-in " + r.status());
  const tp = await tc.newPage(), sp = await sc.newPage();
  for (const p of [tp, sp]) { p.on("pageerror", (e) => errs.push("page error: " + e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); }); }
  const put = async (id, data) => { const x = await tc.request.put(B + "/api/docs?id=" + id, { data: { data }, headers: { Origin: B } }); if (x.status() !== 200) throw new Error("save " + id + " " + x.status()); };
  const download = async (act, file) => { await tp.click("details.menu summary"); const [d] = await Promise.all([tp.waitForEvent("download", { timeout: 30000 }), tp.click(`[data-act="${act}"]`)]); await d.saveAs(file); await tp.waitForFunction(() => !document.querySelector("#toast") || document.querySelector("#toast").hidden || !/Making/.test(document.querySelector("#toast").textContent), null, { timeout: 15000 }).catch(() => {}); await tp.waitForTimeout(300); return file; };

  let n = 0;
  for (const mode of MODES) for (const mix of [0, 1, 2, 3]) {
    const c = makeCase(mode, mix, ++n), rv = c.review, where = `[${mode}, mix ${mix}]`;
    await put("md", { id: "md", kind: "student", name: "Rich", level: "hsk2", script: n % 2 ? "simplified" : "traditional", pinyin: mode, lang: "English", memory: [] });
    await put(c.id, { id: c.id, kind: "lesson", studentId: "md", date: "2026-12-04", shared: true, rawNotes: "", review: strip(rv), check: [], nextIdeas: [] });
    // what has to be readable
    const lines = [].concat(rv.vocab, rv.sentences, rv.grammar[0].examples, rv.builds[0].parts);
    const must = [].concat(...lines.map((e) => expectLine(e, mode)));
    rv.vocab.forEach((v) => { if (v.note && (v.hanzi || v.pinyin || v.meaning)) must.push(v.note); });
    rv.builds[0].parts.forEach((p) => must.push(p.label)); must.push(rv.builds[0].meaning);
    const prose = [rv.note, rv.grammar[0].pattern, rv.grammar[0].explanation, rv.homework].concat(rv.practice.map((p) => p.prompt));
    const answers = rv.practice.map((p) => p.answer).filter(Boolean);
    const vocabPy = mode === "all" || mode === "words" ? rv.vocab.filter((v) => v.hanzi && v.pinyin).map((v) => v.pinyin) : [];
    const everything = [rv.title].concat([].concat(...lines.map((e) => [e.hanzi, e.pinyin, e.meaning])), rv.vocab.map((v) => v.note), rv.builds[0].parts.map((p) => p.label), [rv.builds[0].meaning], prose, answers).filter(Boolean);

    await tp.goto(B + "/?c=" + n + "#sheets"); await tp.waitForSelector(`[data-act="lesson"][data-id="${c.id}"]`); await tp.click(`[data-act="lesson"][data-id="${c.id}"]`); await tp.waitForSelector("#pv");
    const out = {};
    out.editor = await tp.evaluate(() => document.querySelector("#pv").shadowRoot.querySelector(".sheet").innerText);
    out.word = xml(await download("word", path.join(TMP, c.id + ".docx")), "word/document.xml");
    out.excel = xml(await download("excel", path.join(TMP, c.id + ".xlsx")), "'xl/worksheets/*.xml'");
    await tp.click("details.menu summary"); await tp.click('[data-act="copy"]'); await tp.waitForTimeout(250); out.text = await tp.evaluate(() => navigator.clipboard.readText());
    await tp.click('[data-act="try"][data-id="view"]'); await tp.waitForTimeout(250);
    out["student view"] = await tp.evaluate(() => { const s = document.querySelector("#pv").shadowRoot.querySelector(".sheet"); s.querySelectorAll("details").forEach((d) => { d.open = true; }); return s.innerText; });
    await sp.goto(B + "/s?tab=sheets&c=" + n); await sp.waitForSelector(`[data-act="sheet"][data-id="${c.id}"]`); await sp.click(`[data-act="sheet"][data-id="${c.id}"]`); await sp.waitForTimeout(400);
    out["student's page"] = await sp.evaluate(() => { const host = [...document.querySelectorAll("*")].find((e) => e.shadowRoot && e.shadowRoot.querySelector(".sheet")); const s = host ? host.shadowRoot.querySelector(".sheet") : document.querySelector(".sheet"); if (!s) return "NO SHEET FOUND"; s.querySelectorAll("details").forEach((d) => { d.open = true; }); return s.innerText; });

    // The PDF is a picture, so it is only checked for being made and not blank. What goes on paper is read from the page the
    // picture is taken of, while it is being made. An answer printed under its question gives the question away: answers go
    // on a last page of their own, each under its question's number. Made for one sheet of every pinyin setting.
    if (mix === 0) {
      await tp.evaluate(() => { window.__paper = null; new MutationObserver((ms, ob) => { for (const m of ms) for (const box of m.addedNodes) { if (!box.style || box.style.left !== "-10000px") continue;
        const sheet = box.querySelector(".sheet"), ans = sheet.querySelector(".answers"), ol = sheet.querySelector("ol");
        window.__paper = { all: sheet.innerText, questions: ol ? ol.innerText : "", folded: sheet.querySelectorAll("details").length, last: !!ans && sheet.lastElementChild === ans,
          head: ans ? ans.querySelector("h2").textContent : "", rows: ans ? [...ans.querySelectorAll(".ansl")].map((x) => x.textContent) : [], breaks: ans ? getComputedStyle(ans).breakBefore : "" }; ob.disconnect(); } }).observe(document.body, { childList: true }); });
      const pdf = fs.readFileSync(await download("pdf", path.join(TMP, c.id + ".pdf"))); checks++;
      if (pdf.slice(0, 5).toString() !== "%PDF-" || pdf.length < 60000) fails.push(`${where} pdf: looks empty (${pdf.length} bytes)`);
      const paper = await tp.evaluate(() => window.__paper) || { all: "", questions: "", folded: -1, rows: [] };
      [].concat(must, prose, [rv.title]).forEach((t) => { checks++; if (norm(paper.all).indexOf(norm(t)) < 0) fails.push(`${where} pdf: missing "${t}"`); });
      checks += 5;
      if (paper.folded) fails.push(`${where} pdf: an answer is still folded under its question (${paper.folded})`);
      if (answers.some((x) => norm(paper.questions).indexOf(norm(x)) >= 0)) fails.push(`${where} pdf: an answer is printed among the questions`);
      if (!paper.last || paper.breaks !== "page") fails.push(`${where} pdf: the answers are not on a last page of their own (${paper.last}, ${paper.breaks})`);
      if (paper.rows.length !== 1 || norm(paper.rows[0]) !== norm("1." + answers[0])) fails.push(`${where} pdf: the answers page should hold answer 1 under its number and nothing for question 2, got ${JSON.stringify(paper.rows)}`);
      if ((mode === "only" || mode === "numbers") ? CJK.test(paper.head) : paper.head !== "答案Answers") fails.push(`${where} pdf: the answers heading reads "${paper.head}"`);
    }
    await tc.request.delete(B + "/api/docs?id=" + c.id, { data: {}, headers: { Origin: B } });      // keeps the list of sheets short
    const need = (name, list, what) => list.forEach((t) => { checks++; if (norm(out[name]).indexOf(norm(t)) < 0) fails.push(`${where} ${name}: missing ${what} "${t}"`); });
    need("editor", everything, "what was written");
    for (const name of ["student view", "student's page", "text", "word", "excel"]) {
      need(name, must, "line"); need(name, prose, "text"); need(name, vocabPy, "pinyin beside a word");
      if (name !== "excel") need(name, [rv.title], "title");
      if (name !== "student view" && name !== "student's page") need(name, answers, "answer"); else need(name, answers, "answer (behind Answer)");
    }
    // a student who does not read characters is shown none (when every line has its pinyin)
    if ((mode === "only" || mode === "numbers") && mix === 0) for (const name of ["student view", "student's page", "text", "word", "excel"]) {
      checks++; const left = norm(out[name]).replace(/\d{4}年\d{1,2}月\d{1,2}日|下次见|Subject \+ 是 \+ noun|＿/g, "");
      if (CJK.test(left)) fails.push(`${where} ${name}: shows characters to a student who does not read them: "${(left.match(/.{0,12}[㐀-鿿]+.{0,12}/) || [""])[0]}"`);
    }
  }
  await browser.close();
  [...new Set(errs)].forEach((e) => fails.push(e));
  const seen = {}; fails.forEach((f) => { const k = f.replace(/\[\d+\w*\]/g, "[..]").replace(/mix \d/, "mix ."); seen[k] = (seen[k] || 0) + 1; });
  console.log(`${checks} checks over ${n} sheets; ${fails.length} failed`);
  Object.keys(seen).slice(0, 40).forEach((k) => console.log("  " + seen[k] + "x " + k));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
