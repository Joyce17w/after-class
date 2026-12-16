// A student's sheets for their own AI: the access key, the connector sign-in (OAuth), and what either one can reach.
const fs = require("fs"), crypto = require("crypto"); const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
const env = {}; fs.readFileSync(__dirname + "/../.env.test", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2]; });
if (process.env.DATABASE_URL) env.DATABASE_URL = process.env.DATABASE_URL;      // tools/check.sh may point the run at another scratch database
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
process.env.SESSION_SECRET = env.SESSION_SECRET;
const { demoCode } = require("../../api/_demo.js"), { okRedirect } = require("../../api/_ai.js");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };
const jar = () => ({ c: {} });
async function call(j, method, path, body, headers) {
  const h = Object.assign({}, headers || {});
  if (j && Object.keys(j.c).length) h.Cookie = Object.entries(j.c).map(([k, v]) => k + "=" + v).join("; ");
  if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = "application/json";
  const r = await fetch(B + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
  (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((sc) => { const [kv] = sc.split(";"), i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1); if (j) { if (v) j.c[k] = v; else delete j.c[k]; } });
  let json = null, text = ""; try { text = await r.text(); json = JSON.parse(text); } catch (e) {}
  return { s: r.status, j: json, t: text, h: r.headers };
}
const bearer = (k) => ({ Authorization: "Bearer " + k });
const rpc = (k, method, params, id) => call(null, "POST", "/mcp", { jsonrpc: "2.0", id: id === undefined ? 1 : id, method, params }, k ? bearer(k) : {});
const form = (o) => new URLSearchParams(o).toString(), FORM = { "Content-Type": "application/x-www-form-urlencoded" };
const psql = (q) => require("child_process").execSync(`psql "${env.DATABASE_URL}" -Atqc "${q}"`).toString().trim();
(async () => {
  try { psql("update demo_docs set updated_at = updated_at - interval '2 hours'"); psql("delete from ai_grants; delete from demo_ai_grants"); } catch (e) {}
  let r;
  // ---- nobody gets in without a secret, and the refusal says where to sign in
  r = await rpc(null, "initialize", {}); ok("no secret: the connector says sign in", r.s === 401 && new RegExp("resource_metadata=\"" + B.replace(/[./]/g, "\\$&") + "\\/\\.well-known\\/oauth-protected-resource\"").test(r.h.get("www-authenticate") || ""), [r.s, r.h.get("www-authenticate")]);
  r = await call(null, "GET", "/api/ai/sheets"); ok("no secret: no sheets", r.s === 401 && !/咖啡/.test(r.t), r.s);
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer("kw_" + "x".repeat(43))); ok("a made-up key is refused", r.s === 401, r.s);
  r = await call(null, "GET", "/api/ai/sheets?k=kw_" + "x".repeat(43)); ok("a secret in the address is never accepted", r.s === 401, r.s);
  r = await call(null, "GET", "/api/ai"); ok("the student's AI page needs their sign-in", r.s === 401, r.s);

  // ---- the access key
  const A = jar(); r = await call(A, "POST", "/api/student", { code: demoCode() }); ok("the student signs in", r.s === 200, r);
  r = await call(A, "GET", "/api/ai"); ok("nothing is connected to begin with", r.s === 200 && r.j.key === null && r.j.apps.length === 0 && /\/mcp$/.test(r.j.mcp), r.j);
  r = await call(A, "POST", "/api/ai?do=key", {}); const key = r.j && r.j.key; ok("a key is made", r.s === 200 && /^kw_[A-Za-z0-9_-]{43}$/.test(key || ""), r.s);
  ok("only a fingerprint of the key is stored", psql("select count(*) from demo_ai_grants where kind = 'key'") === "1" && !psql("select hash || data::text from demo_ai_grants").includes(key));
  r = await call(A, "POST", "/api/ai?do=key", {}, { Origin: "https://evil.example" }); ok("another site cannot make a key with the student's cookie", r.s === 403, r.s);
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key));
  ok("the key reads the sheets as Markdown", r.s === 200 && /text\/markdown/.test(r.h.get("content-type")) && /咖啡 \(kāfēi\)/.test(r.t) && /Ordering drinks/.test(r.t) && /Getting around/.test(r.t), r.t.slice(0, 200));
  ok("the sheets carry no private things", !/rawNotes|Forgets measure words|Moving to Shanghai|@|\$\d/.test(r.t), r.t.match(/rawNotes|Forgets|Shanghai|@|\$\d/));
  r = await call(null, "GET", "/api/ai/sheets?format=json", undefined, bearer(key)); ok("or as JSON", r.s === 200 && r.j.sheets.length === 2 && r.j.student === "Ana" && r.j.own_words.some((w) => w.hanzi === "机场") && !/rawNotes|memory|about|email|bill/.test(r.t), r.s);
  r = await call(null, "GET", "/api/ai/sheets?id=demo-l1", undefined, bearer(key)); ok("one sheet by id", r.s === 200 && /Ordering drinks/.test(r.t) && !/Getting around/.test(r.t));
  r = await call(null, "GET", "/api/ai/sheets?id=demo-l3", undefined, bearer(key)); ok("never another student's sheet", r.s === 404, r.s);
  r = await call(null, "POST", "/api/ai/sheets", {}, bearer(key)); ok("the key cannot change anything", r.s === 405, r.s);
  r = await call(null, "GET", "/api/student", undefined, bearer(key)); ok("the key opens nothing else on the site", r.s === 401, r.s);
  r = await call(null, "GET", "/api/docs", undefined, bearer(key)); ok("least of all the tutor's side", r.s === 401, r.s);
  r = await call(A, "GET", "/api/ai"); ok("the student sees the key was used", r.j.key && r.j.key.used > 0, r.j.key);

  // ---- the connector, with the key
  r = await rpc(key, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  ok("the connector tells the AI how to practise", /never reveal an answer key/.test(r.j.result.instructions) && /simplified characters/.test(r.j.result.instructions), r.j.result.instructions);
  ok("the connector starts", r.s === 200 && r.j.result.protocolVersion === "2025-06-18" && r.j.result.capabilities.tools && r.j.result.serverInfo.name === "kewai", r.j);
  r = await call(null, "POST", "/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }, bearer(key)); ok("a notice gets no answer", r.s === 202 && !r.t, r.s);
  r = await rpc(key, "tools/list"); const tools = (r.j.result.tools || []).map((t) => t.name);
  ok("its tools only read", tools.join() === "list_sheets,get_sheet,list_words,search" && r.j.result.tools.every((t) => t.annotations.readOnlyHint === true && t.inputSchema.type === "object"), tools);
  const tool = async (name, args) => (await rpc(key, "tools/call", { name, arguments: args || {} })).j.result;
  r = await tool("list_sheets"); ok("list_sheets", !r.isError && /Ordering drinks/.test(r.content[0].text) && /id: demo-l1/.test(r.content[0].text), r);
  r = await tool("get_sheet"); ok("get_sheet gives the newest", !r.isError && /^# Getting around/.test(r.content[0].text), r.content[0].text.slice(0, 80));
  { const md = require("../../sheetmd.js"), sh = { id: "l-x", date: "2026-12-01", review: { title: "T", vocab: [{ hanzi: "行", pinyin: "xíng", meaning: "ok" }], practice: [{ prompt: "Say ok", answer: "行" }, { prompt: "No answer here" }], homework: "Write three sentences.", builds: [{ parts: [{ hanzi: "我", pinyin: "wǒ", label: "WHO" }], meaning: "I" }] } };
    const t = md.sheet(sh, { chat: true, who: { name: "Dan", script: "simplified", level: "hsk2" } }), q = t.indexOf("## Practice"), k = t.indexOf("## Answer key");
    ok("Copy for AI says how answers come, whose note it is, and what the parts are for", /I'll type my answers in characters or pinyin/.test(t) && (!/\n## Sentences in parts/.test(t) || /chunks out of order to put back together/.test(t)) && !/\n\n(?!My tutor's note to me: )[^#\n-][^\n]*\n\n## Words/.test(t));
    ok("Copy for AI starts by saying who the learner is and what to do", /^I'm learning Mandarin/.test(t) && /I'm Dan/.test(t) && /simplified characters, and my level is elementary \(HSK 2\)/.test(t) && /one question at a time/.test(t) && /Correct my mistakes/.test(t), t.slice(0, 200));
    ok("the answers are in a key at the end, not under the questions", q > 0 && k > q && !/Answer:/.test(t) && !t.slice(q, k).includes("行") && /## Answer key\n[^\n]*Don't reveal[^\n]*\n1\. 行\n$/.test(t), t.slice(q));
    ok("the homework is not to be written for the student", /Don't write my homework for me/.test(t) && /don't write it for me\./.test(t) && /don't write it for them/.test(md.sheet(sh)));
    ok("no sheet id, and the parts are explained", !/Sheet id|l-x/.test(t) && /word-order practice/.test(t));
    ok("a traditional-script student is described as one", /traditional characters\./.test(md.sheet(sh, { chat: true, who: { script: "traditional", level: "", name: "" } }))); }
  r = await tool("get_sheet", { id: "demo-l1" }); ok("get_sheet by id", /^# Ordering drinks/.test(r.content[0].text) && /## Words/.test(r.content[0].text));
  r = await tool("get_sheet", { id: "demo-l3" }); ok("get_sheet refuses another student's sheet", r.isError === true && !/家/.test(r.content[0].text), r);
  r = await tool("list_words"); ok("list_words includes the student's own", /咖啡/.test(r.content[0].text) && /机场 \(jīchǎng\): airport/.test(r.content[0].text));
  r = await tool("search", { query: "kafei" }); ok("search understands plain pinyin", /咖啡/.test(r.content[0].text) && /demo-l1/.test(r.content[0].text), r.content[0].text.slice(0, 120));
  r = await rpc(key, "tools/call", { name: "delete_sheet", arguments: {} }); ok("there is no tool that changes anything", r.j.error && r.j.error.code === -32602, r.j);
  r = await rpc(key, "resources/list"); ok("an unknown method is an error, not a crash", r.j.error && r.j.error.code === -32601, r.j);
  r = await call(null, "GET", "/mcp", undefined, bearer(key)); ok("GET on the connector is turned away", r.s === 405, r.s);

  // ---- replacing and removing the key
  r = await call(A, "POST", "/api/ai?do=key", {}); const key2 = r.j.key;
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key)); ok("a new key stops the old one", r.s === 401, r.s);
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key2)); ok("and works itself", r.s === 200, r.s);
  r = await call(A, "DELETE", "/api/ai?do=key", {}); r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key2)); ok("a removed key stops working", r.s === 401, r.s);

  // ---- the connector sign-in (OAuth 2.1 with PKCE)
  r = await call(null, "GET", "/.well-known/oauth-protected-resource"); ok("the resource says who signs people in", r.s === 200 && r.j.resource === B + "/mcp" && r.j.authorization_servers[0] === B, r.j);
  r = await call(null, "GET", "/.well-known/oauth-authorization-server"); const M = r.j;
  ok("the sign-in describes itself", r.s === 200 && M.authorization_endpoint === B + "/oauth/authorize" && M.token_endpoint === B + "/oauth/token" && M.registration_endpoint === B + "/oauth/register" && M.code_challenge_methods_supported.join() === "S256", M);
  ok("redirects that a browser would run are refused", !okRedirect("javascript:alert(1)") && !okRedirect("data:text/html,x") && !okRedirect("http://evil.example/cb") && !okRedirect("https://a.example/cb#x") && okRedirect("https://claude.ai/api/mcp/auth_callback") && okRedirect("http://localhost:3334/cb") && okRedirect("cursor://anysphere.cursor-mcp/oauth/callback"));
  r = await call(null, "POST", "/oauth/register", { client_name: "Evil", redirect_uris: ["javascript:alert(1)"] }); ok("an app with a bad redirect cannot register", r.s === 400, r.s);
  const CB = "https://app.example/callback";
  r = await call(null, "POST", "/oauth/register", { client_name: "Test <b>App</b>", redirect_uris: [CB] }); const cid = r.j && r.j.client_id;
  ok("an app registers", r.s === 201 && /^c_[a-f0-9]{32}$/.test(cid || "") && r.j.client_name === "Test bAppb" && r.j.token_endpoint_auth_method === "none", r.j);
  r = await call(null, "GET", "/oauth/authorize?client_id=" + cid); ok("the approval page is served, and cannot be framed", r.s === 200 && /connect\.js/.test(r.t) && /DENY/.test(r.h.get("x-frame-options") || ""), r.s);
  const verifier = crypto.randomBytes(32).toString("base64url"), challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const ask = { client_id: cid, redirect_uri: CB, code_challenge: challenge, code_challenge_method: "S256", state: "st 1&x" };
  r = await call(null, "GET", "/api/ai?do=ask&client_id=" + cid + "&redirect_uri=" + encodeURIComponent(CB)); ok("the page learns which app is asking, before sign-in", r.s === 200 && r.j.app.name === "Test bAppb" && r.j.app.host === "app.example" && r.j.student === null, r.j);
  r = await call(null, "GET", "/api/ai?do=ask&client_id=" + cid + "&redirect_uri=" + encodeURIComponent("https://evil.example/cb")); ok("a redirect the app did not register is refused outright", r.s === 400, r.s);
  r = await call(null, "POST", "/api/ai?do=allow", ask); ok("nobody signed in: nothing is approved", r.s === 401, r.s);
  r = await call(A, "POST", "/api/ai?do=allow", ask, { Origin: "https://evil.example" }); ok("another site cannot approve for the student", r.s === 403, r.s);
  r = await call(A, "POST", "/api/ai?do=allow", Object.assign({}, ask, { code_challenge_method: "plain" })); ok("no PKCE, no code", r.s === 200 && /error=invalid_request/.test(r.j.to) && !/code=/.test(r.j.to), r.j);
  const T = jar(); await call(T, "POST", "/api/session", { password: env.DEMO_PASSWORD });
  r = await call(T, "POST", "/api/ai?do=allow&as=demo-ana", ask); ok("the tutor cannot approve an app on a student's behalf", r.s === 403, r.s);
  r = await call(A, "POST", "/api/ai?do=deny", ask); ok("saying no sends the app a refusal", r.s === 200 && /error=access_denied/.test(r.j.to) && /state=st\+1%26x/.test(r.j.to), r.j);
  r = await call(A, "GET", "/api/ai?do=ask&client_id=" + cid + "&redirect_uri=" + encodeURIComponent(CB)); ok("signed in, the page names the student", r.j.student && r.j.student.name === "Ana", r.j);
  const approve = async () => { const x = await call(A, "POST", "/api/ai?do=allow", ask); return new URL(x.j.to); };
  let back = await approve(); let code = back.searchParams.get("code");
  ok("approving sends the app a one-time code", back.origin + back.pathname === CB && /^kwc_/.test(code || "") && back.searchParams.get("state") === "st 1&x", back.toString());
  const swap = (o) => call(null, "POST", "/oauth/token", form(o), FORM);
  r = await swap({ grant_type: "authorization_code", code, client_id: cid, redirect_uri: CB, code_verifier: "wrong" + verifier }); ok("the wrong proof gets nothing", r.s === 400 && r.j.error === "invalid_grant", r.j);
  r = await swap({ grant_type: "authorization_code", code, client_id: cid, redirect_uri: CB, code_verifier: verifier }); ok("and the code is spent by that try", r.s === 400, r.s);
  code = (await approve()).searchParams.get("code");
  r = await swap({ grant_type: "authorization_code", code, client_id: "c_" + "0".repeat(32), redirect_uri: CB, code_verifier: verifier }); ok("another app cannot use the code", r.s === 400, r.s);
  code = (await approve()).searchParams.get("code");
  r = await swap({ grant_type: "authorization_code", code, client_id: cid, redirect_uri: CB, code_verifier: verifier }); const tok = r.j;
  ok("the right proof gets a short-lived secret", r.s === 200 && /^kwa_/.test(tok.access_token) && /^kwr_/.test(tok.refresh_token) && tok.token_type === "Bearer" && tok.expires_in === 3600, r.j);
  r = await swap({ grant_type: "authorization_code", code, client_id: cid, redirect_uri: CB, code_verifier: verifier }); ok("a code works once", r.s === 400, r.s);
  r = await rpc(tok.access_token, "tools/call", { name: "get_sheet", arguments: {} }); ok("the app reads the sheets", r.s === 200 && /Getting around/.test(r.j.result.content[0].text), r.s);
  r = await rpc(tok.refresh_token, "tools/list"); ok("the refresh secret is not a way in", r.s === 401, r.s);
  r = await call(A, "GET", "/api/ai"); const g = r.j.apps[0] && r.j.apps[0].g; ok("the student sees the connected app", r.j.apps.length === 1 && r.j.apps[0].name === "Test bAppb" && r.j.apps[0].host === "app.example", r.j.apps);
  r = await swap({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: cid }); const tok2 = r.j;
  ok("refreshing gives a new pair", r.s === 200 && tok2.access_token !== tok.access_token && tok2.refresh_token !== tok.refresh_token, r.j);
  r = await rpc(tok.access_token, "tools/list"); ok("the old secret stops", r.s === 401, r.s);
  r = await swap({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: cid }); ok("a refresh secret works once", r.s === 400, r.s);
  r = await rpc(tok2.access_token, "tools/list"); ok("the new one works", r.s === 200, r.s);
  psql("update demo_ai_grants set expires_at = now() - interval '1 minute' where kind = 'access'");
  r = await rpc(tok2.access_token, "tools/list"); ok("an expired secret stops", r.s === 401 && /invalid_token/.test(r.h.get("www-authenticate") || ""), r.s);
  r = await swap({ grant_type: "refresh_token", refresh_token: tok2.refresh_token, client_id: cid }); const tok3 = r.j; ok("and is renewed with the refresh secret", r.s === 200, r.s);
  r = await call(A, "GET", "/api/ai"); ok("still one connected app after renewals", r.j.apps.length === 1 && r.j.apps[0].g === g, r.j.apps);
  r = await call(A, "DELETE", "/api/ai?do=app&g=" + encodeURIComponent(g), {}); ok("the student disconnects it", r.s === 200, r.s);
  r = await rpc(tok3.access_token, "tools/list"); ok("which stops it at once", r.s === 401, r.s);
  r = await swap({ grant_type: "refresh_token", refresh_token: tok3.refresh_token, client_id: cid }); ok("for good", r.s === 400, r.s);

  // ---- the tutor replaces the student's link: every key and app made under it ends
  r = await call(A, "POST", "/api/ai?do=key", {}); const key3 = r.j.key; code = (await approve()).searchParams.get("code");
  const tok4 = (await swap({ grant_type: "authorization_code", code, client_id: cid, redirect_uri: CB, code_verifier: verifier })).j;
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key3)); ok("before: key works", r.s === 200, r.s);
  r = await call(T, "GET", "/api/ai?as=demo-ana"); ok("the tutor can see what is connected", r.s === 200 && r.j.key && r.j.apps.length === 1, r.j);
  r = await call(T, "POST", "/api/invite?student=demo-ana", {}); ok("the tutor replaces the link", r.s === 200, r.s);
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key3)); ok("after: the key is dead", r.s === 401, r.s);
  r = await rpc(tok4.access_token, "tools/list"); ok("after: the app is cut off", r.s === 401, r.s);
  r = await swap({ grant_type: "refresh_token", refresh_token: tok4.refresh_token, client_id: cid }); ok("after: it cannot renew", r.s === 400, r.s);

  // ---- a sheet the tutor has not shared is never given
  psql("update demo_docs set data = jsonb_set(data, '{shared}', 'false') where id = 'demo-l2'");
  const A2 = jar(); const link = psql("select code from demo_student_links where student_id = 'demo-ana'"); await call(A2, "POST", "/api/student", { code: link });
  const key4 = (await call(A2, "POST", "/api/ai?do=key", {})).j.key;
  r = await call(null, "GET", "/api/ai/sheets", undefined, bearer(key4)); ok("an unshared sheet is left out", r.s === 200 && /Ordering drinks/.test(r.t) && !/Getting around/.test(r.t), r.s);
  r = await call(null, "GET", "/api/ai/sheets?id=demo-l2", undefined, bearer(key4)); ok("also when asked for by id", r.s === 404, r.s);
  psql("update demo_docs set updated_at = updated_at - interval '2 hours'");

  // ---- the neural voice (/api/say): signed-in people only, Chinese only, each line made once
  r = await call(null, "GET", "/api/say?t=" + encodeURIComponent("咖啡")); ok("the voice is not for strangers", r.s === 401, r.s);
  r = await call(A2, "GET", "/api/say?t=hello"); ok("the voice reads Chinese only", r.s === 400, r.s);
  r = await call(A2, "GET", "/api/say?t=" + encodeURIComponent("好".repeat(121))); ok("a word or a sentence, never a page", r.s === 400, r.s);
  psql("drop table if exists tts_cache");
  r = await call(A2, "GET", "/api/say?t=" + encodeURIComponent("行") + "&l=zh-CN&p=" + encodeURIComponent("xíng")); ok("a signed-in student hears it", r.s === 200 && /audio\/mpeg/.test(r.h.get("content-type")) && /^ID3/.test(r.t), [r.s, r.h.get("content-type")]);
  r = await call(A2, "GET", "/api/say?t=" + encodeURIComponent("行") + "&l=zh-CN&p=" + encodeURIComponent("xíng")); ok("the second time comes from the saved copy", r.s === 200 && psql("select count(*) from tts_cache") === "1", r.s);
  r = await call(A2, "GET", "/api/say?t=" + encodeURIComponent("行") + "&l=zh-CN&p=" + encodeURIComponent("háng")); ok("another reading of the same character is its own recording", r.s === 200 && psql("select count(*) from tts_cache") === "2", r.s);
  r = await call(T, "GET", "/api/say?t=" + encodeURIComponent("你好")); ok("the tutor hears it too", r.s === 200, r.s);

  // ---- guessing is slowed down
  let last = 0; for (let i = 0; i < 34; i++) last = (await call(null, "GET", "/api/ai/sheets", undefined, bearer("kw_" + crypto.randomBytes(32).toString("base64url")))).s;
  ok("many wrong keys from one address are held off", last === 429, last);
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
