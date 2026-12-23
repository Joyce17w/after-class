// Runs the whole app on this laptop: the pages plus the functions in api/, the way the host does.
//   node tools/dev.js      then open http://localhost:4174
//   FRAMES=1 node tools/dev.js   lets a test page show the app inside a phone-sized frame
// Settings come from .env.local (DATABASE_URL, SESSION_SECRET, TUTOR_PASSWORD, ANTHROPIC_API_KEY).
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
try {
  fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n").forEach((l) => {
    const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  });
} catch (e) {}
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", json: "application/json", webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml", css: "text/css; charset=utf-8", woff2: "font/woff2" };

const port = process.env.PORT || 4174;
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let api = /^\/api\/([a-z]+)$/.exec(u.pathname);
  // Local testing only (SIM=1): a blank page that runs tools/.sim-probe.js, and a place for it to report what it found.
  if (process.env.SIM === "1" && u.pathname === "/__probe") { res.setHeader("Content-Type", "text/html"); return res.end('<!doctype html><meta name="viewport" content="width=device-width"><body><pre id="o">probing</pre><script src="/__probe.js"></script>'); }
  if (process.env.SIM === "1" && u.pathname === "/__probe.js") { res.setHeader("Content-Type", "application/javascript"); let c = ""; try { c = fs.readFileSync(path.join(root, "tools", ".sim-probe.js"), "utf8"); } catch (e) {} return res.end(c); }
  if (process.env.SIM === "1" && u.pathname === "/__log") { fs.appendFileSync("/tmp/claude-501/sim.log", (u.searchParams.get("m") || "") + "\n"); return res.end("ok"); }
  // Local testing only (SIM=1): the first load of "/" hops once to the page tools/.sim-target names, signed in as the tutor
  // when it starts with "tutor ". Lets a simulated phone reach signed-in screens without anyone typing a password.
  if (process.env.SIM === "1" && (u.pathname === "/" || u.pathname === "/__sim.js")) {
    const tf = path.join(root, "tools", ".sim-target"); let t = ""; try { t = fs.readFileSync(tf, "utf8").trim(); } catch (e) {}
    if (t) {
      const tutor = t.startsWith("tutor "); if (tutor) t = t.slice(6);
      if (u.pathname === "/__sim.js") { try { fs.unlinkSync(tf); } catch (e) {} res.setHeader("Content-Type", "application/javascript"); return res.end("location.replace(" + JSON.stringify(t) + ");"); }
      const page = (cookie) => { if (cookie) res.setHeader("Set-Cookie", cookie); res.setHeader("Content-Type", "text/html"); res.setHeader("Cache-Control", "no-store"); res.end('<!doctype html><script src="/__sim.js"></script>'); };
      if (!tutor) return page();
      return fetch("http://localhost:" + port + "/api/session", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:" + port }, body: JSON.stringify({ password: process.env.TUTOR_PASSWORD }) })
        .then((r) => page(r.headers.getSetCookie())).catch(() => page());
    }
  }
  // the same rewrites as vercel.json for a student's AI access
  const AI = { "/api/ai/sheets": "sheets", "/api/ai": "api", "/mcp": "mcp", "/oauth/register": "register", "/oauth/token": "token", "/.well-known/oauth-protected-resource": "resource", "/.well-known/oauth-protected-resource/mcp": "resource",
    "/.well-known/oauth-authorization-server": "server", "/.well-known/oauth-authorization-server/mcp": "server", "/.well-known/openid-configuration": "server" }[u.pathname];
  if (AI) { api = ["", "student"]; u.searchParams.set("route", "ai"); u.searchParams.set("p", AI); }
  if (u.pathname === "/oauth/authorize") u.pathname = "/connect.html";
  if (api) {
    const via = { stripe: ["pay", "stripe"], push: ["session", "push"], account: ["session", "account"], order: ["student", "order"], say: ["student", "say"], talk: ["student", "talk"], trial: ["student", "trial"] }[api[1]];      // the same two rewrites as vercel.json
    if (via) { api[1] = via[0]; u.searchParams.set("route", via[1]); }
    const file = path.join(root, "api", api[1] + ".js");
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end("{}"); }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      req.query = Object.fromEntries(u.searchParams);
      const raw = Buffer.concat(chunks).toString("utf8");
      try { req.body = chunks.length ? JSON.parse(raw) : undefined; } catch (e) { req.body = /x-www-form-urlencoded/.test(String(req.headers["content-type"] || "")) ? Object.fromEntries(new URLSearchParams(raw)) : undefined; }
      Promise.resolve(require(file)(req, res)).catch((e) => { console.error(e); if (!res.headersSent) res.statusCode = 500; res.end(); });
    });
    return;
  }
  if (u.pathname === "/privacy" || u.pathname === "/support" || u.pathname === "/paid" || u.pathname === "/m") u.pathname += ".html";
  if (/^\/t\/[a-z0-9][a-z0-9-]+$/.test(u.pathname)) u.pathname = "/t.html";      // a tutor's public page, as in vercel.json
  if (u.pathname === "/s" || (/^\/[a-z0-9][a-z0-9-]+$/.test(u.pathname) && !fs.existsSync(path.join(root, u.pathname)))) u.pathname = "/student.html";
  let p = path.normalize(path.join(root, decodeURIComponent(u.pathname)));
  if (!p.startsWith(root) || /\/(api|node_modules|tools)\/|\/\.env/.test(p)) { res.statusCode = 404; return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("Content-Type", TYPES[path.extname(p).slice(1)] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-cache");
    // the host labels each file with a fingerprint of its contents; the new-version notice (fresh.js) reads it
    res.setHeader("ETag", '"' + require("crypto").createHash("md5").update(buf).digest("hex") + '"');
    // the same security headers the host sends, so they are tested here too
    try { JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")).headers.filter((h) => h.source === "/(.*)").forEach((h) => h.headers.forEach((x) => { if (x.key === "Strict-Transport-Security" || (process.env.FRAMES === "1" && x.key === "X-Frame-Options")) return; res.setHeader(x.key, process.env.FRAMES === "1" ? x.value.replace("; frame-ancestors 'none'", "") : x.value); })); } catch (e) {}
    // Local testing only (SIM=1): tools/.sim-inject.js, when present, runs at the end of app.js, inside the real page.
    if (process.env.SIM === "1" && /\/app\.js$/.test(p)) { try { const add = fs.readFileSync(path.join(root, "tools", ".sim-inject.js"), "utf8"), t = buf.toString("utf8"), at = t.lastIndexOf("})();"); buf = Buffer.from(t.slice(0, at) + "\n;" + add + "\n" + t.slice(at)); } catch (e) {} }
    res.end(buf);
  });
}).listen(process.env.PORT || 4174, () => console.log("http://localhost:" + (process.env.PORT || 4174)));
