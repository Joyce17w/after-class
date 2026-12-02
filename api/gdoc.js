// Fetches the text of a Google Doc or Google Sheet that is shared as "Anyone with the link", so a student can
// bring flashcards in from Google Drive without connecting their Google account.
// GET ?url=<the share link>   Only docs.google.com documents and spreadsheets are fetched, by their id.
const { send, acting } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (!acting(req)) return send(res, 401, { error: "signed_out" });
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
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1.5e6) return send(res, 413, { error: "too_big" });
    return send(res, 200, { text: buf.toString("utf8") });
  } catch (e) { return send(res, 502, { error: "unreachable" }); } finally { clearTimeout(t); }
};
