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
    alter table login_fails add column if not exists ip text not null default '';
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
// The cookie carries a stamp of the password, so changing the password signs out every browser that used the old one.
const passStamp = () => crypto.createHmac("sha256", secret()).update("tutor-password:" + (process.env.TUTOR_PASSWORD || "")).digest("base64url").slice(0, 16);
// It also carries a round number: "Sign out on every device" starts a new round, and cookies from an earlier round stop counting.
const tutorCookie = (req) => { const p = String(read(req, COOKIE) || "").split("~"); return { stamp: p[0] + "~" + (p[1] || ""), round: Number(p[2]) || 0 }; };
const who = (req) => { const c = tutorCookie(req); return process.env.TUTOR_PASSWORD && c.stamp.length > 6 && same(c.stamp, "tutor~" + passStamp()) ? "tutor" : null; };
const setCookie = (req, res, name, round) => write(req, res, COOKIE, name ? "tutor~" + passStamp() + "~" + (Number(round) || 0) : null);
let roundSeen = { n: 0, at: 0 };            // looked up at most every ten seconds
async function round(pool, fresh) {
  if (!fresh && Date.now() - roundSeen.at < 10000) return roundSeen.n;
  const { rows } = await pool.query("select data->>'n' as n from docs where owner = 'sys' and id = 'session'");
  roundSeen = { n: rows[0] ? Number(rows[0].n) || 0 : 0, at: Date.now() };
  return roundSeen.n;
}
async function nextRound(pool) {
  const n = (await round(pool, true)) + 1;
  await pool.query("insert into docs (owner, id, data) values ('sys', 'session', $1) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [JSON.stringify({ n })]);
  roundSeen = { n, at: Date.now() }; return n;
}
// The tutor, signed in, in the current round.
const live = async (pool, req) => !!who(req) && tutorCookie(req).round >= await round(pool);
// A student: the cookie holds their student id and a stamp of the link it was opened with,
// so replacing a student's link also signs out every browser that used the old one.
const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64url");
const stampOf = (token) => crypto.createHash("sha256").update(String(token)).digest("base64url").slice(0, 16);
function studentCookie(req) {
  const [idPart, stamp] = String(read(req, STUDENT) || "").split("~");
  if (!idPart || !stamp) return null;
  try { return { id: Buffer.from(idPart, "base64url").toString("utf8"), stamp }; } catch (e) { return null; }
}
// True when the student's cookie was made from the link that is current now.
const stampOk = (req, token) => { const c = studentCookie(req); return !!(c && token && same(c.stamp, stampOf(token))); };
// Wrong sign-in tries are counted per address, with a wider cap overall, so one person guessing can't lock everyone out.
const ipOf = (req) => String(req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || (req.socket && req.socket.remoteAddress) || "").trim().slice(0, 64);
// One address gets `limit` wrong tries per 15 minutes. The count and the new entry happen under a lock for that
// address, so a burst of requests sent together cannot slip past, and nobody else's sign-in is affected.
// `check(client)` returns the result of a correct try, or null for a wrong one.
async function attempt(pool, kind, ip, limit, check) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [kind + "|" + ip]);
    const { rows } = await client.query("select count(*)::int as n from login_fails where kind = $1 and ip = $2 and at > now() - interval '15 minutes'", [kind, ip]);
    if (rows[0].n >= limit) { await client.query("rollback"); return { blocked: true }; }
    const got = await check(client);
    if (!got) await client.query("insert into login_fails (kind, ip) values ($1, $2)", [kind, ip]);
    await client.query("commit");
    if (!got) pool.query("delete from login_fails where at < now() - interval '1 day'").catch(() => {});
    return { got };
  } catch (e) { try { await client.query("rollback"); } catch (e2) {} throw e; } finally { client.release(); }
}
// A signed-in student whose link is still the current one, or the tutor acting for a student (?as=). Null otherwise.
async function currentStudent(pool, req) {
  const me = acting(req); if (!me) return null;
  if (me.admin && !(await live(pool, req))) return null;
  const { rows } = await pool.query("select slug, token from student_links where student_id = $1", [me.id]);
  if (!me.admin && (!rows[0] || !stampOk(req, rows[0].token))) return null;
  return { id: me.id, admin: me.admin, link: rows[0] || null };
}
function whichStudent(req) {
  const c = studentCookie(req);
  return c ? c.id : null;
}
const setStudent = (req, res, id, token) => write(req, res, STUDENT, id && token ? b64(id) + "~" + stampOf(token) : null);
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
const RESERVED = ["s", "api", "icons", "www", "tutor", "admin", "index", "student", "students", "sw", "manifest", "sheet", "platform", "login", "signin", "app", "home", "help", "about", "privacy", "support", "terms", "vendor", "legal", "contact"];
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

module.exports = { live, round, nextRound, stampOk, ipOf, attempt, currentStudent, okSlug, giveSlug, acting, newCode, db, who, setCookie, whichStudent, setStudent, studentOwner, send, same, guard, ownRequest, isSetUp };
