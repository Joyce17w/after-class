// A student's review sheets for their own AI assistant. Read-only, and only the sheets their tutor has shared:
// never a message, an email address, anything about payment, or another student.
//
// Two ways in, both sent as "Authorization: Bearer <secret>", never in an address:
//   an access key        the student makes one on their page and gives it to their agent
//   a connector sign-in  an AI app (Claude, ChatGPT) sends the student here to sign in and approve it (OAuth 2.1 with PKCE)
//
// What is served (arriving through api/student.js, see vercel.json):
//   /api/ai            the student's own page: what is connected, make or remove the key, disconnect an app, approve an app
//   /api/ai/sheets     with a key or sign-in: the sheets as Markdown (?id= one sheet, ?since=YYYY-MM-DD, ?format=json)
//   /mcp               with a key or sign-in: the same sheets as tools an AI app can call (Model Context Protocol)
//   /oauth/register, /oauth/token, /.well-known/...   the connector sign-in itself; /oauth/authorize is the page connect.html
//
// Only a fingerprint (SHA-256) of each secret is stored, so the table alone opens nothing.
// Replacing or switching off a student's link also ends every key and connection made under it.
const crypto = require("crypto");
const md = require("../sheetmd.js");
const { db, send, demoOn, isDemo, spaceOk, ownRequest, currentStudent, ipOf, attempt, stampOf } = require("./_lib"); const { OWNER_OF_1 } = require("./_lib");

const HOUR = 3600e3, ACCESS_MS = HOUR, REFRESH_MS = 60 * 864e5, CODE_MS = 3 * 60e3, PER_HOUR = 300;
const fp = (secret) => crypto.createHash("sha256").update(String(secret)).digest("hex");
const fresh = (prefix) => prefix + crypto.randomBytes(32).toString("base64url");
const str = (v, max) => (typeof v === "string" ? v : "").slice(0, max);
const origin = (req) => { const h = String(req.headers.host || "kewai.app"); return (/^(localhost|127\.0\.0\.1)(:|$)/.test(h) ? "http://" : "https://") + h; };
// Answers that an AI app's own page may read. No cookie is ever used on these, so any origin may ask.
function open(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id");
  res.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate");
  res.setHeader("Access-Control-Max-Age", "600");
}
const text = (res, status, type, body) => { res.statusCode = status; res.setHeader("Content-Type", type + "; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(body); };
const spaces = async (req) => [await db(req, "real")].concat(demoOn() ? [await db(req, "demo")] : []);

// Where an app may send the student back to: https, this computer, or an app's own scheme. Never something a browser would run.
function okRedirect(u) {
  if (typeof u !== "string" || u.length > 400 || /[\s<>"'`\\]/.test(u) || u.indexOf("#") >= 0) return false;
  let x; try { x = new URL(u); } catch (e) { return false; }
  if (x.username || x.password) return false;
  if (x.protocol === "https:") return true;
  if (x.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].indexOf(x.hostname) >= 0;
  return /^[a-z][a-z0-9+.-]{2,40}:$/.test(x.protocol) && ["javascript:", "data:", "vbscript:", "file:", "blob:", "about:", "ws:", "wss:", "ftp:", "mailto:", "tel:", "sms:"].indexOf(x.protocol) < 0;
}
const hostOf = (u) => { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.host : x.protocol.replace(/:$/, "") + " app"; } catch (e) { return ""; } };
const clientRow = async (req, id) => {
  if (!/^c_[a-f0-9]{32}$/.test(String(id || ""))) return null;
  const real = await db(req, "real");
  const r = await real.query("select data from ai_grants where hash = $1 and kind = 'client'", ["client:" + id]);
  return r.rows[0] ? r.rows[0].data : null;
};

// The student's shared sheets, their name and the words they added themselves: all that an AI is ever given.
async function load(pool, id) {
  const st = await pool.query("select data->>'name' as name, data->>'script' as script, data->>'level' as level, data->>'levelUnset' as unset from docs where owner = " + OWNER_OF_1 + " and id = $1 and data->>'kind' = 'student'", [id]);
  if (!st.rows[0]) return null;
  const who = { name: String(st.rows[0].name || ""), script: st.rows[0].script === "traditional" ? "traditional" : "simplified", level: st.rows[0].unset === "true" ? "" : String(st.rows[0].level || "") };
  const ls = await pool.query(
    "select id, data from docs where owner = " + OWNER_OF_1 + " and data->>'kind' = 'lesson' and data->>'studentId' = $1 and coalesce(data->>'prep', '') <> 'true' and coalesce(data->>'example', '') <> 'true' and data->>'shared' = 'true'", [id]);
  const own = await pool.query("select data from docs where owner = $1 and id = 'cards'", ["s:" + id]);
  const sheets = ls.rows.map((r) => ({ id: r.id, date: String(r.data.date || ""), review: r.data.review || {} })).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  const cards = ((own.rows[0] && own.rows[0].data && own.rows[0].data.items) || []).filter((c) => c && c.h).map((c) => ({ hanzi: String(c.h || ""), pinyin: String(c.p || ""), meaning: String(c.m || "") }));
  return { name: who.name, who, sheets, cards };
}
const titleOf = (sh) => String((sh.review && sh.review.title) || "").replace(/^#+\s*/, "").trim() || "Class review";
const wordsOf = (sh) => (Array.isArray(sh.review.vocab) ? sh.review.vocab : []).filter((v) => v && (v.hanzi || v.meaning));
const since = (sheets, d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? sheets.filter((s) => s.date >= d) : sheets);

// Who a Bearer secret belongs to. Null when it is unknown, expired, or made under a link that has since been replaced.
async function bearer(req) {
  const m = /^Bearer\s+(kw[a-z]?_[A-Za-z0-9_-]{20,100})\s*$/i.exec(String(req.headers.authorization || ""));
  if (!m) return { none: !req.headers.authorization };
  const hash = fp(m[1]), hour = String(Math.floor(Date.now() / HOUR));
  for (const pool of await spaces(req)) {
    const r = await pool.query(
      `update ai_grants set used_at = now(), data = data || jsonb_build_object('h', $2::text, 'n', case when data->>'h' = $2 then coalesce((data->>'n')::int, 0) + 1 else 1 end)
       where hash = $1 and kind in ('key', 'access') and (expires_at is null or expires_at > now()) returning student_id, kind, data`, [hash, hour]);
    const g = r.rows[0]; if (!g) continue;
    const link = await pool.query("select token from student_links where student_id = $1", [g.student_id]);
    if (!link.rows[0] || stampOf(link.rows[0].token) !== g.data.st) return {};
    if (Number(g.data.n) > PER_HOUR) return { busy: true };
    if (g.kind === "access" && g.data.g) pool.query("update ai_grants set used_at = now() where kind = 'refresh' and data->>'g' = $1 and (used_at is null or used_at < now() - interval '5 minutes')", [g.data.g]).catch(() => {});
    return { pool, id: g.student_id };
  }
  // an unknown secret counts as a wrong try from this address
  const real = await db(req, "real"), r = await attempt(real, "ai", ipOf(req), 30, async () => null);
  return r.blocked ? { busy: true } : {};
}
// Turned away: the answer says where an app can learn how to sign in.
function refuse(req, res, who) {
  open(res);
  if (who.busy) { res.setHeader("Retry-After", "600"); return send(res, 429, { error: "too_many" }); }
  res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${origin(req)}/.well-known/oauth-protected-resource"` + (who.none ? "" : `, error="invalid_token"`));
  return send(res, 401, { error: who.none ? "sign_in_needed" : "invalid_token" });
}

/* ---------- the sheets as a document: /api/ai/sheets ---------- */
async function sheetsRoute(req, res) {
  open(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  const who = await bearer(req); if (!who.id) return refuse(req, res, who);
  const d = await load(who.pool, who.id); if (!d) return refuse(req, res, {});
  const q = req.query || {};
  let ls = since(d.sheets, q.since);
  if (q.id) { ls = d.sheets.filter((s) => s.id === String(q.id)); if (!ls.length) return send(res, 404, { error: "no_such_sheet" }); }
  if (q.format === "json") return send(res, 200, { student: d.name, sheets: ls.map((s) => ({ id: s.id, date: s.date, title: titleOf(s), review: s.review })), own_words: d.cards });
  return text(res, 200, "text/markdown", q.id ? md.sheet(ls[0]) : md.all(d.who, ls));
}

/* ---------- the sheets as tools: /mcp ---------- */
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const day = { type: "string", description: "A date as YYYY-MM-DD. Only sheets from classes on or after it are included.", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  { name: "list_sheets", title: "List review sheets", description: "Lists the student's Chinese review sheets from their tutor, newest first: id, class date, title and number of words. Call this first to see what there is.",
    inputSchema: { type: "object", properties: { since: day }, additionalProperties: false }, annotations: READ },
  { name: "get_sheet", title: "Read a review sheet", description: "Returns one review sheet in full as Markdown: words with pinyin and meanings, example sentences, grammar notes, practice questions and homework. With no id, returns the most recent sheet.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "A sheet id from list_sheets. Leave out for the most recent sheet." } }, additionalProperties: false }, annotations: READ },
  { name: "list_words", title: "List vocabulary", description: "Returns every vocabulary word across the student's review sheets (characters, pinyin, meaning, and the class date it came from), followed by the words the student added on their own.",
    inputSchema: { type: "object", properties: { since: day }, additionalProperties: false }, annotations: READ },
  { name: "search", title: "Search review sheets", description: "Finds the review sheets that mention a word or phrase, in Chinese characters, pinyin (tone marks optional) or English, and returns the matching lines.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "What to look for." } }, required: ["query"], additionalProperties: false }, annotations: READ },
];
const plain = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ü/g, "u");
function runTool(d, name, a) {
  a = a && typeof a === "object" ? a : {};
  if (name === "list_sheets") {
    const ls = since(d.sheets, a.since);
    return ls.length ? ls.map((s) => `- ${s.date || "no date"} | ${titleOf(s)} | ${wordsOf(s).length} words | id: ${s.id}`).join("\n") : "No review sheets have been shared yet.";
  }
  if (name === "get_sheet") {
    const sh = a.id ? d.sheets.find((s) => s.id === String(a.id)) : d.sheets[0];
    if (!sh) throw new Error(a.id ? "There is no sheet with that id. Use list_sheets to see the ids." : "No review sheets have been shared yet.");
    return md.sheet(sh);
  }
  if (name === "list_words") {
    const out = [];
    since(d.sheets, a.since).forEach((s) => { const w = wordsOf(s); if (w.length) { out.push(`## ${s.date || "no date"}: ${titleOf(s)}`); w.forEach((v) => out.push("- " + md.line(v))); out.push(""); } });
    if (d.cards.length) { out.push("## Words the student added themselves"); d.cards.forEach((v) => out.push("- " + md.line(v))); }
    return out.join("\n").trim() || "There are no words yet.";
  }
  if (name === "search") {
    const q = plain(str(a.query, 100)).trim(), q0 = q.replace(/\s+/g, ""); if (!q) throw new Error("Give a word or phrase to look for.");
    const hit = (t) => { const x = plain(t); return x.includes(q) || x.replace(/\s+/g, "").includes(q0); };
    const out = [];
    d.sheets.forEach((s) => { const lines = md.sheet(s).split("\n").filter((l) => l.trim() && !/^(Sheet id|Class date):/.test(l) && hit(l)).slice(0, 12);
      if (lines.length) out.push(`## ${s.date || "no date"}: ${titleOf(s)} (id: ${s.id})\n` + lines.map((l) => l.trim()).join("\n")); });
    return out.slice(0, 20).join("\n\n") || "Nothing in the review sheets matches that.";
  }
  const e = new Error("unknown tool"); e.unknown = true; throw e;
}
async function mcpRoute(req, res) {
  open(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return send(res, 405, { error: "method" }); }
  const who = await bearer(req); if (!who.id) return refuse(req, res, who);
  const body = req.body, many = Array.isArray(body), msgs = (many ? body : [body]).slice(0, 20);
  let d = null;
  const data = async () => d || (d = await load(who.pool, who.id));
  const one = async (m) => {
    if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: (m && m.id) || null, error: { code: -32600, message: "Invalid request" } };
    if (m.id === undefined || m.id === null) return null;                    // a notification: nothing to answer
    const reply = (result) => ({ jsonrpc: "2.0", id: m.id, result }), fail = (code, message) => ({ jsonrpc: "2.0", id: m.id, error: { code, message } });
    if (m.method === "initialize") { const want = m.params && m.params.protocolVersion;
      return reply({ protocolVersion: VERSIONS.indexOf(want) >= 0 ? want : "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "kewai", title: "kewai 课外", version: "1.0.0" },
        instructions: "kewai holds this student's Chinese review sheets, written by their tutor after each class. Everything here is read-only. Start with list_sheets, then get_sheet for the one you need. " + md.guide(((await data()) || {}).who) }); }
    if (m.method === "ping") return reply({});
    if (m.method === "tools/list") return reply({ tools: TOOLS });
    if (m.method === "tools/call") {
      const p = m.params || {};
      if (!TOOLS.some((t) => t.name === p.name)) return fail(-32602, "Unknown tool: " + str(String(p.name), 60));
      await data();
      if (!d) return fail(-32603, "This student's sheets are no longer available.");
      try { return reply({ content: [{ type: "text", text: runTool(d, p.name, p.arguments) }], isError: false }); }
      catch (e) { return reply({ content: [{ type: "text", text: String(e.message || "That didn't work.") }], isError: true }); }
    }
    return fail(-32601, "Method not found");
  };
  const out = []; for (const m of msgs) { const r = await one(m); if (r) out.push(r); }
  if (!out.length) { res.statusCode = 202; return res.end(); }
  return send(res, 200, many ? out : out[0]);
}

/* ---------- the connector sign-in ---------- */
function meta(req, res, which) {
  open(res);
  const o = origin(req);
  if (which === "resource") return send(res, 200, { resource: o + "/mcp", authorization_servers: [o], bearer_methods_supported: ["header"], scopes_supported: ["sheets:read"], resource_name: "kewai review sheets" });
  return send(res, 200, { issuer: o, authorization_endpoint: o + "/oauth/authorize", token_endpoint: o + "/oauth/token", registration_endpoint: o + "/oauth/register",
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["sheets:read"], service_documentation: o + "/support" });
}
// An AI app introduces itself before it sends anyone here. Nothing it says is trusted beyond where it may send the student back to.
async function register(req, res) {
  open(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const b = req.body && typeof req.body === "object" ? req.body : {}, uris = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
  if (!uris.length || uris.length > 6 || !uris.every(okRedirect)) return send(res, 400, { error: "invalid_redirect_uri", error_description: "Each redirect address must be https, or http on localhost." });
  const real = await db(req, "real"), ip = ipOf(req);
  const n = await real.query("select count(*)::int as n from login_fails where kind = 'aireg' and ip = $1 and at > now() - interval '15 minutes'", [ip]);
  if (n.rows[0].n >= 12) return send(res, 429, { error: "too_many" });
  await real.query("insert into login_fails (kind, ip) values ('aireg', $1)", [ip]);
  real.query("delete from ai_grants where (kind = 'client' and created_at < now() - interval '120 days') or (expires_at is not null and expires_at < now() - interval '1 day')").catch(() => {});
  const id = "c_" + crypto.randomBytes(16).toString("hex"), name = str(b.client_name, 60).replace(/[^\p{L}\p{N} .,&()'+-]/gu, "").trim() || "An AI app";
  await real.query("insert into ai_grants (hash, student_id, kind, label, data) values ($1, '', 'client', $2, $3)", ["client:" + id, name, JSON.stringify({ uris, name })]);
  return send(res, 201, { client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" });
}
const pair = async (pool, sid, d) => {
  const access = fresh("kwa_"), refresh = fresh("kwr_");
  await pool.query("insert into ai_grants (hash, student_id, kind, label, data, expires_at) values ($1, $2, 'access', $3, $4, now() + ($5 || ' milliseconds')::interval), ($6, $2, 'refresh', $3, $4, now() + ($7 || ' milliseconds')::interval)",
    [fp(access), sid, d.name, JSON.stringify(d), String(ACCESS_MS), fp(refresh), String(REFRESH_MS)]);
  return { access_token: access, token_type: "Bearer", expires_in: Math.floor(ACCESS_MS / 1000), refresh_token: refresh, scope: "sheets:read" };
};
// The app swaps the one-time code (or its refresh secret) for a short-lived secret. Each code and refresh secret works once.
async function token(req, res) {
  open(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  let b = req.body; if (typeof b === "string") b = Object.fromEntries(new URLSearchParams(b)); if (!b || typeof b !== "object") b = {};
  const bad = (error, why) => send(res, 400, { error, error_description: why });
  const take = async (secret, kind) => { for (const pool of await spaces(req)) { const r = await pool.query("delete from ai_grants where hash = $1 and kind = $2 returning student_id, data, expires_at > now() as live", [fp(secret), kind]); if (r.rows[0]) return { pool, row: r.rows[0] }; } return null; };
  if (b.grant_type === "authorization_code") {
    const got = await take(str(b.code, 200), "code");
    if (!got || !got.row.live) return bad("invalid_grant", "That code is not valid any more.");
    const d = got.row.data, proof = crypto.createHash("sha256").update(str(b.code_verifier, 200)).digest("base64url");
    if (d.c !== b.client_id || d.r !== b.redirect_uri || !b.code_verifier || proof !== d.ch) return bad("invalid_grant", "The request does not match the one that was approved.");
    return send(res, 200, await pair(got.pool, got.row.student_id, { c: d.c, g: crypto.randomBytes(9).toString("base64url"), st: d.st, name: d.name, host: d.host, since: Date.now() }));
  }
  if (b.grant_type === "refresh_token") {
    const got = await take(str(b.refresh_token, 200), "refresh");
    if (!got || !got.row.live) return bad("invalid_grant", "Sign in again.");
    const d = got.row.data;
    if (b.client_id && d.c !== b.client_id) return bad("invalid_grant", "Sign in again.");
    await got.pool.query("delete from ai_grants where kind = 'access' and data->>'g' = $1", [d.g]);
    const link = await got.pool.query("select token from student_links where student_id = $1", [got.row.student_id]);
    if (!link.rows[0] || stampOf(link.rows[0].token) !== d.st) return bad("invalid_grant", "Sign in again.");
    return send(res, 200, await pair(got.pool, got.row.student_id, { c: d.c, g: d.g, st: d.st, name: d.name, host: d.host, since: d.since }));
  }
  return bad("unsupported_grant_type", "Only authorization_code and refresh_token.");
}

/* ---------- the student's own page: /api/ai ---------- */
async function own(req, res) {
  if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
  if (!spaceOk(req)) return send(res, 401, { error: "signed_out" });
  const q = req.query || {}, b = req.body && typeof req.body === "object" ? req.body : {}, what = String(q.do || "");
  const pool = await db(req), me = await currentStudent(pool, req);
  // What an app is asking for, shown on the approval page before the student signs in or decides.
  const asked = async (src) => {
    const c = await clientRow(req, src.client_id);
    if (!c || (c.uris || []).indexOf(String(src.redirect_uri || "")) < 0) return null;
    return { name: c.name || "An AI app", host: hostOf(String(src.redirect_uri)) };
  };
  if (req.method === "GET" && what === "ask") {
    const app = await asked(q); if (!app) return send(res, 400, { error: "unknown_app" });
    let name = "";
    if (me && !me.admin) { const st = await pool.query("select data->>'name' as name from docs where owner = " + OWNER_OF_1 + " and id = $1", [me.id]); name = (st.rows[0] && st.rows[0].name) || ""; }
    return send(res, 200, { app, student: me && !me.admin ? { name } : null, demo: isDemo(req) || undefined });
  }
  // Turning an app down needs no sign-in: it only sends the visitor back to the app with "no".
  if (req.method === "POST" && what === "deny") {
    const app = await asked(b); if (!app) return send(res, 400, { error: "unknown_app" });
    const back = new URL(String(b.redirect_uri)); if (str(b.state, 500)) back.searchParams.set("state", str(b.state, 500));
    back.searchParams.set("error", "access_denied"); return send(res, 200, { to: back.toString() });
  }
  if (!me) return send(res, 401, { error: "signed_out" });
  if (!me.link) return send(res, 409, { error: "link_off" });
  const st = stampOf(me.link.token);
  if (req.method === "GET") {
    const r = await pool.query("select kind, data, (extract(epoch from created_at) * 1000)::bigint as made, (extract(epoch from used_at) * 1000)::bigint as used from ai_grants where student_id = $1 and kind in ('key', 'refresh') and (expires_at is null or expires_at > now())", [me.id]);
    const live = r.rows.filter((x) => x.data.st === st), key = live.find((x) => x.kind === "key");
    return send(res, 200, { key: key ? { made: Number(key.made), used: Number(key.used) || 0 } : null, mcp: origin(req) + "/mcp", feed: origin(req) + "/api/ai/sheets",
      apps: live.filter((x) => x.kind === "refresh").map((x) => ({ g: x.data.g, name: x.data.name || "An AI app", host: x.data.host || "", since: Number(x.data.since) || Number(x.made), used: Number(x.used) || 0 })).sort((a, b) => b.since - a.since) });
  }
  if (req.method === "POST" && what === "key") {                              // a new key replaces the old one, which stops working at once
    const key = fresh("kw_");
    await pool.query("delete from ai_grants where student_id = $1 and kind = 'key'", [me.id]);
    await pool.query("insert into ai_grants (hash, student_id, kind, label, data) values ($1, $2, 'key', 'Access key', $3)", [fp(key), me.id, JSON.stringify({ st })]);
    return send(res, 200, { key, mcp: origin(req) + "/mcp", feed: origin(req) + "/api/ai/sheets" });
  }
  if (req.method === "DELETE" && what === "key") { await pool.query("delete from ai_grants where student_id = $1 and kind = 'key'", [me.id]); return send(res, 200, { ok: true }); }
  if (req.method === "DELETE" && what === "app") { await pool.query("delete from ai_grants where student_id = $1 and kind in ('access', 'refresh') and data->>'g' = $2", [me.id, str(String(q.g || ""), 40)]); return send(res, 200, { ok: true }); }
  // Approving, or turning down, an app. Only the student themself can approve, from this site's own page.
  if (req.method === "POST" && what === "allow") {
    const app = await asked(b); if (!app) return send(res, 400, { error: "unknown_app" });
    const back = new URL(String(b.redirect_uri)), state = str(b.state, 500);
    if (state) back.searchParams.set("state", state);
    if (me.admin) return send(res, 403, { error: "student_only" });
    if (b.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(String(b.code_challenge || ""))) { back.searchParams.set("error", "invalid_request"); back.searchParams.set("error_description", "PKCE with S256 is required."); return send(res, 200, { to: back.toString() }); }
    const code = fresh("kwc_");
    await pool.query("insert into ai_grants (hash, student_id, kind, label, data, expires_at) values ($1, $2, 'code', $3, $4, now() + ($5 || ' milliseconds')::interval)",
      [fp(code), me.id, app.name, JSON.stringify({ c: String(b.client_id), r: String(b.redirect_uri), ch: String(b.code_challenge), st, name: app.name, host: app.host }), String(CODE_MS)]);
    back.searchParams.set("code", code);
    return send(res, 200, { to: back.toString() });
  }
  return send(res, 405, { error: "method" });
}

module.exports = async (req, res) => {
  const p = String((req.query && req.query.p) || "");
  try {
    if (p === "sheets") return await sheetsRoute(req, res);
    if (p === "mcp") return await mcpRoute(req, res);
    if (p === "resource" || p === "server") return meta(req, res, p);
    if (p === "register") return await register(req, res);
    if (p === "token") return await token(req, res);
    if (p === "api") return await own(req, res);
    return send(res, 404, { error: "not_found" });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
module.exports.okRedirect = okRedirect;
