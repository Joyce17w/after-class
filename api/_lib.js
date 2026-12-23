// Shared by the functions in this folder: the database, the sign-in cookie, small helpers.
// Files starting with "_" are not routes.
const crypto = require("crypto");
const { Pool } = require("pg");

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
const local = /@(localhost|127\.0\.0\.1)[:/]|\/\/(localhost|127\.0\.0\.1)[:/]/.test(url);
let pool = null, made = null, demoPool = null;
// The demo space (for App Store review) keeps its own copies of the three tables, named demo_*.
// Its database handle rewrites every statement to those tables, so nothing run for a demo visitor can reach the real ones.
const toDemo = (q) => { if (typeof q !== "string") throw new Error("demo: text queries only"); return q.replace(/\b(docs|student_links|login_fails|push_tokens|ai_grants|tutors)\b/g, "demo_$1"); };
// Every route passes its request, and the request's space (real or demo) picks the tables. `force` is for sign-in, where the space is not known yet.
function db(req, force) {
  if (!url) throw Object.assign(new Error("no database"), { code: "not_set_up" });
  if (!req && !force) throw new Error("db needs the request");
  if (!pool) { pool = new Pool({ connectionString: url, max: 3, ssl: local ? false : { rejectUnauthorized: true } });
    pool.on("error", () => {}); }      // a connection the database closed while idle is replaced on the next query, not a crash
  if (!demoPool) demoPool = { demo: true, query: (q, p) => pool.query(toDemo(q), p),
    connect: async () => { const c = await pool.connect(); return { query: (q, p) => c.query(toDemo(q), p), release: () => c.release() }; } };
  const demo = force ? force === "demo" : isDemo(req);
  if (!made) made = pool.query(DDL + toDemo(DDL)).catch((e) => { made = null; throw e; });
  return made.then(() => (demo ? demoPool : pool));
}
// The demo tables through a connection that is already held, so a sign-in check never waits for a second connection.
const demoView = (client) => ({ demo: true, query: (q, p) => client.query(toDemo(q), p) });
const DDL = `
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
    create table if not exists push_tokens (token text primary key, who text not null, updated_at timestamptz not null default now());
    create table if not exists ai_grants (
      hash text primary key, student_id text not null, kind text not null, label text not null default '', data jsonb not null default '{}',
      expires_at timestamptz, used_at timestamptz, created_at timestamptz not null default now());
    create index if not exists ai_grants_student on ai_grants (student_id);
    -- Tutors with their own account. The first tutor, who signs in with TUTOR_PASSWORD, has no row and is "tutor".
    create table if not exists tutors (
      id text primary key, email text not null unique, pass text not null, name text not null default '',
      round int not null default 0, created_at timestamptz not null default now(), verified_at timestamptz);
    -- Whose student a link belongs to. Links made before accounts are the first tutor's.
    alter table student_links add column if not exists owner text not null default 'tutor';
    create index if not exists student_links_owner on student_links (owner);
  `;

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
  String(req.headers.cookie || "").split(";").forEach((p) => { const i = p.indexOf("="); if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) {} } });      // a damaged cookie is just not there
  return out;
}
// The demo space. A browser is in it while it holds a signed marker cookie, set when someone signs in with the demo
// password or a demo student's code. In the demo space the sign-in cookies have their own names, so a real sign-in
// never counts there and a demo sign-in never counts outside it.
const SPACE = "ac_space";
const demoOn = () => !!process.env.DEMO_PASSWORD && !!process.env.TUTOR_PASSWORD && process.env.DEMO_PASSWORD !== process.env.TUTOR_PASSWORD;
function isDemo(req) {
  if (!req) return false;
  if (req._space !== undefined) return req._space === "demo";
  let d = false;
  if (demoOn() && secret()) { const [name, exp, mac] = String(cookies(req)[SPACE] || "").split(".");
    d = name === "demo" && !!exp && !!mac && same(mac, sign(SPACE + ":" + name + "." + exp)) && Number(exp) >= Date.now(); }
  req._space = d ? "demo" : "";
  return d;
}
const addCookie = (res, c) => { const cur = res.getHeader("Set-Cookie"); res.setHeader("Set-Cookie", cur ? [].concat(cur, c) : c); };
const cookieBase = (req) => `; Path=/; HttpOnly; SameSite=Lax${/^(localhost|127\.0\.0\.1)(:|$)/.test(String(req.headers.host || "")) ? "" : "; Secure"}`;
// Puts this browser in the demo space, or takes it out. The rest of this request follows the new space.
function setSpace(req, res, space) {
  const demo = space === "demo" && demoOn();
  req._space = demo ? "demo" : "";
  if (!demo) { if (cookies(req)[SPACE]) addCookie(res, `${SPACE}=; Max-Age=0${cookieBase(req)}`); return; }
  const v = "demo." + (Date.now() + DAYS * 864e5);
  addCookie(res, `${SPACE}=${v}.${sign(SPACE + ":" + v)}; Max-Age=${DAYS * 86400}${cookieBase(req)}`);
}
const nameOf = (req, cookie) => (isDemo(req) ? cookie.replace(/^ac_/, "acd_") : cookie);
function read(req, cookie) {
  if (!secret()) return null;
  cookie = nameOf(req, cookie);
  const [name, exp, mac] = String(cookies(req)[cookie] || "").split(".");
  if (!name || !exp || !mac || !same(mac, sign(cookie + ":" + name + "." + exp))) return null;
  if (Number(exp) < Date.now()) return null;
  return name;
}
function write(req, res, cookie, name) {
  cookie = nameOf(req, cookie);
  const base = cookieBase(req);
  if (!name) return addCookie(res, `${cookie}=; Max-Age=0${base}`);
  const v = name + "." + (Date.now() + DAYS * 864e5);
  addCookie(res, `${cookie}=${v}.${sign(cookie + ":" + v)}; Max-Age=${DAYS * 86400}${base}`);
}
// The tutor: returns "tutor" or null.
// The cookie carries a stamp of the password, so changing the password signs out every browser that used the old one.
const passOf = (req) => (isDemo(req) ? process.env.DEMO_PASSWORD : process.env.TUTOR_PASSWORD) || "";
const passStamp = (req) => crypto.createHmac("sha256", secret()).update((isDemo(req) ? "demo-password:" : "tutor-password:") + passOf(req)).digest("base64url").slice(0, 16);
// It also carries a round number: "Sign out on every device" starts a new round, and cookies from an earlier round stop counting.
// A tutor with their own account has a cookie "acct~<id>~<round>" instead; the id is theirs everywhere they own things.
// Accounts exist only in the real space: the demo space has just its one shared tutor.
const okTutorId = (id) => /^t_[a-z0-9]{12,32}$/.test(id);
const tutorCookie = (req) => { const p = String(read(req, COOKIE) || "").split("~");
  return p[0] === "acct" ? { acct: p[1] || "", round: Number(p[2]) || 0 } : { stamp: p[0] + "~" + (p[1] || ""), round: Number(p[2]) || 0 }; };
// The signed-in tutor's id ("tutor" for the first tutor), or null. Their account still existing, and the round, are checked by live().
// A page says which tutor it was loaded for (X-Tutor). If another account has since signed in on this browser (in another
// tab), the page is treated as signed out, so it never saves one tutor's things into another tutor's account.
const who = (req) => { const c = tutorCookie(req);
  const id = c.acct !== undefined ? (!isDemo(req) && okTutorId(c.acct) ? c.acct : null)
    : passOf(req) && c.stamp.length > 6 && same(c.stamp, "tutor~" + passStamp(req)) ? "tutor" : null;
  const want = req.headers && req.headers["x-tutor"];
  return id && want && want !== id ? null : id; };
const setCookie = (req, res, name, round) => write(req, res, COOKIE, !name ? null : name === "tutor" ? "tutor~" + passStamp(req) + "~" + (Number(round) || 0) : okTutorId(name) ? "acct~" + name + "~" + (Number(round) || 0) : null);
const roundsSeen = { real: { n: 0, at: 0 }, demo: { n: 0, at: 0 } };            // the first tutor's, looked up at most every ten seconds, per space
// The current round for a tutor: "Sign out on every device" and a new password start a new one. -1: no such account.
async function round(pool, fresh, me) {
  if (me && me !== "tutor") { const { rows } = await pool.query("select round from tutors where id = $1", [me]); return rows[0] ? Number(rows[0].round) || 0 : -1; }
  const roundSeen = roundsSeen[pool.demo ? "demo" : "real"];
  if (!fresh && Date.now() - roundSeen.at < 10000) return roundSeen.n;
  const { rows } = await pool.query("select data->>'n' as n from docs where owner = 'sys' and id = 'session'");
  roundSeen.n = rows[0] ? Number(rows[0].n) || 0 : 0; roundSeen.at = Date.now();
  return roundSeen.n;
}
async function nextRound(pool, me) {
  if (me && me !== "tutor") { const { rows } = await pool.query("update tutors set round = round + 1 where id = $1 returning round", [me]); return rows[0] ? Number(rows[0].round) : -1; }
  const n = (await round(pool, true)) + 1;
  await pool.query("insert into docs (owner, id, data) values ('sys', 'session', $1) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [JSON.stringify({ n })]);
  Object.assign(roundsSeen[pool.demo ? "demo" : "real"], { n, at: Date.now() }); return n;
}
// The tutor, signed in, with an account that still exists, in the current round.
const live = async (pool, req) => { const me = who(req); if (!me) return false; const n = await round(pool, false, me); return n >= 0 && tutorCookie(req).round >= n; };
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
// `more`: other counts the try also goes against, as [kind, key, limit] (an account's own count, whatever the address).
async function attempt(pool, kind, ip, limit, check, more) {
  const counts = [[kind, ip, limit]].concat(more || []);
  const client = await pool.connect();
  try {
    await client.query("begin");
    // locks are always taken in the same order, so two requests never wait on each other's
    for (const k of counts.map((c) => c[0] + "|" + c[1]).sort()) await client.query("select pg_advisory_xact_lock(hashtext($1))", [k]);
    for (const [k, key, max] of counts) {
      const { rows } = await client.query("select count(*)::int as n from login_fails where kind = $1 and ip = $2 and at > now() - interval '15 minutes'", [k, key]);
      if (rows[0].n >= max) { await client.query("rollback"); return { blocked: true }; }
    }
    const got = await check(client);
    if (!got) for (const [k, key] of counts) await client.query("insert into login_fails (kind, ip) values ($1, $2)", [k, key]);
    await client.query("commit");
    if (!got) pool.query("delete from login_fails where at < now() - interval '1 day'").catch(() => {});
    return { got };
  } catch (e) { try { await client.query("rollback"); } catch (e2) {} throw e; } finally { client.release(); }
}
// At most `limit` of something (sign-ups from one address, emails asking to confirm an account) in `minutes`. Counted and
// written under a lock, so requests sent at the same moment cannot all pass the count before any of them is written.
async function limited(pool, kind, key, limit, minutes) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [kind + "|" + key]);
    const { rows } = await client.query("select count(*)::int as n from login_fails where kind = $1 and ip = $2 and at > now() - make_interval(mins => $3)", [kind, key, minutes]);
    if (rows[0].n >= limit) { await client.query("rollback"); return false; }
    await client.query("insert into login_fails (kind, ip) values ($1, $2)", [kind, key]);
    await client.query("commit");
    return true;
  } catch (e) { try { await client.query("rollback"); } catch (e2) {} throw e; } finally { client.release(); }
}
// Whether a tutor may send email to students and parents, and use the AI: the first tutor always; another tutor once
// they have confirmed their email address with the link kewai sent them.
const verified = async (pool, me) => !me || me === "tutor" || !!pool.demo || !!(await pool.query("select 1 from tutors where id = $1 and verified_at is not null", [me])).rows[0];
// A signed-in student whose link is still the current one, or the tutor acting for one of their own students (?as=).
// Null otherwise. `owner` is the tutor the student belongs to: everything about them is read from that tutor's records.
async function currentStudent(pool, req) {
  const me = acting(req); if (!me) return null;
  if (me.admin && !(await live(pool, req))) return null;
  const { rows } = await pool.query("select slug, token, owner from student_links where student_id = $1", [me.id]);
  if (!me.admin && (!rows[0] || !stampOk(req, rows[0].token))) return null;
  const owner = me.admin ? me.owner : rows[0].owner;
  if (me.admin && !(await ownsStudent(pool, owner, me.id))) return null;
  return { id: me.id, admin: me.admin, owner, link: rows[0] && rows[0].owner === owner ? rows[0] : null };
}
// The tutor a student belongs to ("tutor", "t_…"), or null. Student ids are unique across tutors (see studentIdTaken).
const tutorOfStudent = async (pool, sid) => { const r = await pool.query("select owner from docs where id = $1 and data->>'kind' = 'student' and (owner = 'tutor' or owner ~ '^t_[a-z0-9]{12,32}$') limit 1", [sid]); return r.rows[0] ? r.rows[0].owner : null; };
// The same, as a piece of SQL, for a query whose $1 is the student's id.
const OWNER_OF_1 = "(select o.owner from docs o where o.id = $1 and o.data->>'kind' = 'student' and (o.owner = 'tutor' or o.owner ~ '^t_[a-z0-9]{12,32}$') limit 1)";
// True when this tutor has a student with this id.
const ownsStudent = async (pool, owner, id) => !!(await pool.query("select 1 from docs where owner = $1 and id = $2 and data->>'kind' = 'student'", [owner, id])).rows[0];
// A student id belongs to one tutor only, across all tutors, because a student's own records and messages are kept
// under their id. True when another tutor already has a student, or a student link, with this id.
const studentIdTaken = async (pool, owner, id) => !!(await pool.query(
  "select 1 from docs where id = $2 and owner <> $1 and data->>'kind' = 'student' and owner not like 's:%' union all select 1 from student_links where student_id = $2 and owner <> $1 limit 1", [owner, id])).rows[0];
// Saves a tutor's student only if no other tutor has that id, checked and saved under a lock on the id, so two tutors
// saving the same new id at the same moment can't both get it. `save(client)` does the saving. False: taken.
async function claimStudent(pool, owner, id, save) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", ["kewai-student-id|" + id]);
    if (await studentIdTaken(client, owner, id)) { await client.query("rollback"); return false; }
    await save(client);
    await client.query("commit");
    return true;
  } catch (e) { try { await client.query("rollback"); } catch (e2) {} throw e; } finally { client.release(); }
}
function whichStudent(req) {
  const c = studentCookie(req);
  return c ? c.id : null;
}
const setStudent = (req, res, id, token) => write(req, res, STUDENT, id && token ? b64(id) + "~" + stampOf(token) : null);
// Where a student's own things (their words, practice record, Duolingo check-ins) are kept.
const studentOwner = (id) => "s:" + id;

// Whose side a request is about. A tutor may open their own students' sides (?as=<student id>); a student only their own.
// For a tutor, `owner` is who they are; currentStudent() and the routes check the student is theirs.
function acting(req) {
  const as = String((req.query && req.query.as) || "");
  if (as) { const t = who(req); return t && as.length <= 200 ? { id: as, admin: true, owner: t } : null; }
  const id = whichStudent(req);
  return id ? { id, admin: false } : null;
}
// A short code a student can type at the front door, without look-alike letters.
const newCode = () => Array.from({ length: 8 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[crypto.randomInt(31)]).join("");

// A student's short address: kewai.app/<slug>. Made from their name; the tutor can change it.
const RESERVED = ["s", "api", "icons", "www", "tutor", "admin", "index", "student", "students", "sw", "manifest", "sheet", "platform", "login", "signin", "app", "home", "help", "about", "privacy", "support", "terms", "vendor", "legal", "contact", "paid", "pay", "mcp", "oauth", "connect", "ai"];
const okSlug = (t) => /^[a-z0-9][a-z0-9-]{1,29}$/.test(t) && RESERVED.indexOf(t) < 0;
const slugOf = (name) => String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
// Picks a free address for a student and saves it on their link.
async function giveSlug(pool, id, owner) {
  const st = await pool.query("select data->>'name' as name from docs where owner = $2 and id = $1", [id, owner || "tutor"]);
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
// A page says which space it was loaded in. If the browser has since moved to the other one (signed in to the demo in
// another tab, or out of it), the request is turned away, so a page never saves one space's things into the other.
const spaceOk = (req) => { const want = req.headers["x-space"]; return !want || (want === "demo") === isDemo(req); };
function guard(req, res) {
  if (!ownRequest(req)) { send(res, 403, { error: "forbidden" }); return null; }
  if (!spaceOk(req)) { send(res, 401, { error: "signed_out" }); return null; }
  const me = who(req);
  if (!me) { send(res, 401, { error: "signed_out" }); return null; }
  return me;
}

// The key in a student's calendar address. It is made from their link, so replacing the link retires the address too.
const feedKey = (token) => crypto.createHmac("sha256", secret()).update("student-feed:" + token).digest("base64url").slice(0, 32);

module.exports = { OWNER_OF_1, tutorOfStudent, okTutorId, ownsStudent, studentIdTaken, claimStudent, limited, verified, stampOf, demoView, spaceOk, isDemo, setSpace, demoOn, feedKey, live, round, nextRound, stampOk, ipOf, attempt, currentStudent, okSlug, slugOf, giveSlug, acting, newCode, db, who, setCookie, whichStudent, setStudent, studentOwner, send, same, guard, ownRequest, isSetUp };
