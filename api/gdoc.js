// Fetches the text of a Google Doc or Google Sheet that is shared as "Anyone with the link", so a student can
// bring flashcards in from Google Drive without connecting their Google account.
// GET ?url=<the share link>   Only docs.google.com documents and spreadsheets are fetched, by their id.
const { db, send, currentStudent } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  try { if (!(await currentStudent(await db(req), req))) return send(res, 401, { error: "signed_out" }); } catch (e) { return send(res, 500, { error: "failed" }); }
  const m = /^https:\/\/docs\.google\.com\/(document|spreadsheets)\/d\/([A-Za-z0-9_-]{20,80})(?:\/|$|\?|#)/.exec(String((req.query && req.query.url) || "").trim());
  if (!m) return send(res, 400, { error: "not_google" });
  const gid = /[#&?]gid=(\d{1,12})/.exec(String(req.query.url)) || [];
  const url = m[1] === "document" ? `https://docs.google.com/document/d/${m[2]}/export?format=txt`
    : `https://docs.google.com/spreadsheets/d/${m[2]}/export?format=tsv${gid[1] ? "&gid=" + gid[1] : ""}`;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; study-page)" } });
    const type = String(r.headers.get("content-type") || "");
    if (!r.ok || /text\/html/.test(type)) return send(res, 403, { error: "private" });      // a sign-in page means it isn't shared by link
    if (Number(r.headers.get("content-length") || 0) > 1.5e6) return send(res, 413, { error: "too_big" });
    const chunks = []; let size = 0;                       // stop reading as soon as it is too big
    for await (const c of r.body) { size += c.length; if (size > 1.5e6) { ctl.abort(); return send(res, 413, { error: "too_big" }); } chunks.push(c); }
    const buf = Buffer.concat(chunks);
    return send(res, 200, { text: buf.toString("utf8") });
  } catch (e) { return send(res, 502, { error: "unreachable" }); } finally { clearTimeout(t); }
};
