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
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", json: "application/json", webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml" };

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const api = /^\/api\/([a-z]+)$/.exec(u.pathname);
  if (api) {
    const file = path.join(root, "api", api[1] + ".js");
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end("{}"); }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      req.query = Object.fromEntries(u.searchParams);
      try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined; } catch (e) { req.body = undefined; }
      Promise.resolve(require(file)(req, res)).catch((e) => { console.error(e); if (!res.headersSent) res.statusCode = 500; res.end(); });
    });
    return;
  }
  if (u.pathname === "/privacy" || u.pathname === "/support") u.pathname += ".html";
  if (u.pathname === "/s" || (/^\/[a-z0-9][a-z0-9-]+$/.test(u.pathname) && !fs.existsSync(path.join(root, u.pathname)))) u.pathname = "/student.html";
  let p = path.normalize(path.join(root, decodeURIComponent(u.pathname)));
  if (!p.startsWith(root) || /\/(api|node_modules|tools)\/|\/\.env/.test(p)) { res.statusCode = 404; return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("Content-Type", TYPES[path.extname(p).slice(1)] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-cache");
    // the same security headers the host sends, so they are tested here too
    try { JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")).headers.filter((h) => h.source === "/(.*)").forEach((h) => h.headers.forEach((x) => { if (x.key === "Strict-Transport-Security" || (process.env.FRAMES === "1" && x.key === "X-Frame-Options")) return; res.setHeader(x.key, process.env.FRAMES === "1" ? x.value.replace("; frame-ancestors 'none'", "") : x.value); })); } catch (e) {}
    res.end(buf);
  });
}).listen(process.env.PORT || 4174, () => console.log("http://localhost:" + (process.env.PORT || 4174)));
