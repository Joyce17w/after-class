// Shared by the functions in this folder: the database, the sign-in cookie, small helpers.
// Files starting with "_" are not routes.
const crypto = require("crypto");
const { Pool } = require("pg");

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
const local = /@(localhost|127\.0\.0\.1)[:/]|\/\/(localhost|127\.0\.0\.1)[:/]/.test(url);
let pool = null, made = null;
function db() {
  if (!url) throw Object.assign(new Error("no database"), { code: "not_set_up" });
  if (!pool) pool = new Pool({ connectionString: url, max: 3, ssl: local ? false : { rejectUnauthorized: true } });
  if (!made) made = pool.query(`
    create table if not exists docs (
      owner text not null, id text not null, data jsonb not null,
      updated_at timestamptz not null default now(), primary key (owner, id));
    create table if not exists login_fails (at timestamptz not null default now());
  `).catch((e) => { made = null; throw e; });
  return made.then(() => pool);
}

const COOKIE = "ac_session", DAYS = 90;
const secret = () => process.env.SESSION_SECRET || "";
const sign = (v) => crypto.createHmac("sha256", secret()).update(v).digest("base64url");
const same = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const isSetUp = () => !!(secret() && process.env.TUTOR_PASSWORD && url);

function cookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach((p) => { const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
// The only account for now is the tutor. Returns "tutor" or null.
function who(req) {
  if (!secret()) return null;
  const [name, exp, mac] = String(cookies(req)[COOKIE] || "").split(".");
  if (!name || !exp || !mac || !same(mac, sign(name + "." + exp))) return null;
  if (Number(exp) < Date.now()) return null;
  return name;
}
function setCookie(req, res, name) {
  const secure = !/^(localhost|127\.0\.0\.1)(:|$)/.test(String(req.headers.host || ""));
  const base = `; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  if (!name) return res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0${base}`);
  const v = name + "." + (Date.now() + DAYS * 864e5);
  res.setHeader("Set-Cookie", `${COOKIE}=${v}.${sign(v)}; Max-Age=${DAYS * 86400}${base}`);
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
// A change must come from this site's own pages, as JSON.
function ownRequest(req) {
  const o = req.headers.origin;
  if (o) { try { if (new URL(o).host !== req.headers.host) return false; } catch (e) { return false; } }
  return req.method === "GET" || /^application\/json/.test(String(req.headers["content-type"] || ""));
}
function guard(req, res) {
  if (!ownRequest(req)) { send(res, 403, { error: "forbidden" }); return null; }
  const me = who(req);
  if (!me) { send(res, 401, { error: "signed_out" }); return null; }
  return me;
}

module.exports = { db, who, setCookie, send, same, guard, ownRequest, isSetUp };
