// Chinese read aloud by a neural voice (Azure Speech), for the listen buttons. Reached as /api/say, through api/student.js (see vercel.json).
// GET ?t=<Chinese text>&l=zh-CN|zh-TW&p=<pinyin, optional>   ->   an MP3
// Each line is made once and kept in the database, so the same word never costs a second call to Azure.
// For the signed-in tutor and for signed-in students only, so nobody else can spend the monthly allowance.
// Needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION. Without them the answer is 503 and the app reads with the phone's own voice.
const crypto = require("crypto");
const { db, send, ownRequest, spaceOk, live, currentStudent } = require("./_lib");

const VOICES = { "zh-CN": "zh-CN-XiaoxiaoNeural", "zh-TW": "zh-TW-HsiaoChenNeural" };
const MAX = 120;                                                     // characters: a word or a sentence, never a page

let made = null;
const table = (pool) => made || (made = pool.query(
  "create table if not exists tts_cache (key text primary key, audio bytea not null, created_at timestamptz not null default now())"
).catch((e) => { made = null; throw e; }));

const xml = (s) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

// "xíng" -> "xing 2". Only for a single plain syllable; anything else (ü, two syllables, odd spelling) gives null.
const MARKS = { "ā": "a1", "á": "a2", "ǎ": "a3", "à": "a4", "ē": "e1", "é": "e2", "ě": "e3", "è": "e4", "ī": "i1", "í": "i2", "ǐ": "i3", "ì": "i4",
  "ō": "o1", "ó": "o2", "ǒ": "o3", "ò": "o4", "ū": "u1", "ú": "u2", "ǔ": "u3", "ù": "u4" };
function syllable(p) {
  let s = String(p || "").trim().toLowerCase(), tone = 0;
  if (!s || /[üǖǘǚǜv]/.test(s)) return null;
  s = s.replace(/[āáǎàēéěèīíǐìōóǒòūúǔù]/g, (c) => { tone = +MARKS[c][1]; return MARKS[c][0]; });
  const m = /^([a-z]+)([1-5])?$/.exec(s);
  if (!m) return null;
  const t = m[2] || tone; if (!t) return null;                     // no tone written: let the voice choose
  return m[1] + " " + t;
}

// A lone character is where a voice most often picks the wrong reading (行, 长, 了), so there the tutor's pinyin decides.
// Longer words and sentences are left to the voice, which reads them in context and applies tone changes itself.
function ssml(text, lang, pinyin) {
  const one = Array.from(text).length === 1, ph = one ? syllable(pinyin) : null, slow = Array.from(text).length <= 4;
  const body = ph ? `<phoneme alphabet="sapi" ph="${ph}">${xml(text)}</phoneme>` : xml(text);
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${VOICES[lang]}">` +
    `<prosody rate="${slow ? "-15%" : "-5%"}">${body}</prosody></voice></speak>`;
}

async function azure(xmlBody) {
  if (process.env.SAY_FAKE) return { audio: Buffer.from("ID3-fake-audio:" + xmlBody.length) };      // tools/check.sh: no call leaves the Mac
  const region = String(process.env.AZURE_SPEECH_REGION || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");   // a pasted value can carry a space or a line end
  const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "Ocp-Apim-Subscription-Key": String(process.env.AZURE_SPEECH_KEY || "").trim(), "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "kewai" },
    body: xmlBody
  });
  if (!r.ok) { console.error("say: Azure answered", r.status); return { status: r.status }; }
  return { audio: Buffer.from(await r.arrayBuffer()) };
}

module.exports = async (req, res) => {
  if (!ownRequest(req) || !spaceOk(req)) return send(res, 403, { error: "forbidden" });
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  const q = req.query || {};
  const text = String(q.t || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const lang = VOICES[q.l] ? q.l : "zh-CN";
  const pinyin = String(q.p || "").slice(0, 60);
  if (!text || Array.from(text).length > MAX || !/\p{Script=Han}/u.test(text)) return send(res, 400, { error: "text" });
  if (!process.env.AZURE_SPEECH_KEY || !process.env.AZURE_SPEECH_REGION) return send(res, 503, { error: "not_set_up" });
  try {
    const pool = await db(req);
    if (!(await live(pool, req)) && !(await currentStudent(pool, req))) return send(res, 401, { error: "signed_out" });
    await table(pool);
    const xmlBody = ssml(text, lang, pinyin);
    const key = crypto.createHash("sha256").update(xmlBody).digest("hex");
    const hit = await pool.query("select audio from tts_cache where key = $1", [key]);
    let audio = hit.rows[0] && hit.rows[0].audio;
    if (!audio) {
      let got = await azure(xmlBody);
      if (!got.audio && /<phoneme/.test(xmlBody)) got = await azure(ssml(text, lang, ""));   // a reading Azure won't take: let the voice choose
      if (!got.audio) return send(res, got.status === 429 ? 429 : 502, { error: "voice" });
      audio = got.audio;
      await pool.query("insert into tts_cache (key, audio) values ($1, $2) on conflict (key) do nothing", [key, audio]);
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audio.length);
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    return res.end(audio);
  } catch (e) {
    console.error("say failed:", e && e.name, e && e.code, e && e.cause && e.cause.code);   // the kind of failure only: a message could quote the key
    return send(res, 500, { error: "failed" });
  }
};
