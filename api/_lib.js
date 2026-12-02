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
    create table if not exists student_links (
      student_id text primary key, token text not null unique, created_at timestamptz not null default now());
    alter table student_links add column if not exists code text unique;
    alter table student_links add column if not exists slug text unique;
    alter table login_fails add column if not exists kind text not null default 'tutor';
  `).catch((e) => { made = null; throw e; });
  return made.then(() => pool);
}

// Two separate cookies, so opening a student's link never signs the tutor out.
const COOKIE = "ac_session", STUDENT = "ac_student", DAYS = 90;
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
function read(req, cookie) {
  if (!secret()) return null;
  const [name, exp, mac] = String(cookies(req)[cookie] || "").split(".");
  if (!name || !exp || !mac || !same(mac, sign(cookie + ":" + name + "." + exp))) return null;
  if (Number(exp) < Date.now()) return null;
  return name;
}
function write(req, res, cookie, name) {
  const secure = !/^(localhost|127\.0\.0\.1)(:|$)/.test(String(req.headers.host || ""));
  const base = `; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  if (!name) return res.setHeader("Set-Cookie", `${cookie}=; Max-Age=0${base}`);
  const v = name + "." + (Date.now() + DAYS * 864e5);
  res.setHeader("Set-Cookie", `${cookie}=${v}.${sign(cookie + ":" + v)}; Max-Age=${DAYS * 86400}${base}`);
}
// The tutor: returns "tutor" or null.
const who = (req) => (read(req, COOKIE) === "tutor" ? "tutor" : null);
const setCookie = (req, res, name) => write(req, res, COOKIE, name);
// A student: the cookie holds their student id. Returns the id or null.
const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64url");
function whichStudent(req) {
  const v = read(req, STUDENT);
  try { return v ? Buffer.from(v, "base64url").toString("utf8") : null; } catch (e) { return null; }
}
const setStudent = (req, res, id) => write(req, res, STUDENT, id ? b64(id) : null);
// Where a student's own things (their words, practice record, Duolingo check-ins) are kept.
const studentOwner = (id) => "s:" + id;

// Whose side a request is about. The tutor may open any student's side (?as=<student id>); a student only their own.
function acting(req) {
  const as = String((req.query && req.query.as) || "");
  if (as) return who(req) && as.length <= 200 ? { id: as, admin: true } : null;
  const id = whichStudent(req);
  return id ? { id, admin: false } : null;
}
// A short code a student can type at the front door, without look-alike letters.
const newCode = () => Array.from({ length: 8 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[crypto.randomInt(31)]).join("");

// A student's short address: kewai.app/<slug>. Made from their name; the tutor can change it.
const RESERVED = ["s", "api", "icons", "www", "tutor", "admin", "index", "student", "students", "sw", "manifest", "sheet", "platform", "login", "signin", "app", "home", "help", "about"];
const okSlug = (t) => /^[a-z0-9][a-z0-9-]{1,29}$/.test(t) && RESERVED.indexOf(t) < 0;
const slugOf = (name) => String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
// Picks a free address for a student and saves it on their link.
async function giveSlug(pool, id) {
  const st = await pool.query("select data->>'name' as name from docs where owner = 'tutor' and id = $1", [id]);
  let base = slugOf(st.rows[0] && st.rows[0].name);
  if (base.length < 2 || !okSlug(base)) base = (base && base.length >= 2 ? base + "-" : "student-") + crypto.randomBytes(2).toString("hex");
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : base + "-" + n;
    const taken = await pool.query("select 1 from student_links where slug = $1 and student_id <> $2", [slug, id]);
    if (!taken.rows[0]) { await pool.query("update student_links set slug = $2 where student_id = $1", [id, slug]); return slug; }
  }
  return null;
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

module.exports = { okSlug, giveSlug, acting, newCode, db, who, setCookie, whichStudent, setStudent, studentOwner, send, same, guard, ownRequest, isSetUp };
