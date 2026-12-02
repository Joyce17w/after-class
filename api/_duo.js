// Reads a public Duolingo profile: streak, XP and courses. No sign-in is involved and nothing is written to Duolingo.
// The result is kept in the student's own "duolink" record, which only the server writes.
const { studentOwner } = require("./_lib");

const clean = (s) => {
  s = String(s || "").trim();
  const m = /duolingo\.com\/(?:profile|u)\/([^/?#\s]+)/i.exec(s);
  if (m) { try { s = decodeURIComponent(m[1]); } catch (e) { s = m[1]; } }
  s = s.replace(/^@/, "");
  return /^[A-Za-z0-9._-]{1,40}$/.test(s) ? s : "";
};

async function look(user) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch("https://www.duolingo.com/2017-06-30/users?username=" + encodeURIComponent(user) + "&fields=users%7Bname,username,streak,totalXp,courses%7D",
      { headers: { "User-Agent": "Mozilla/5.0 (compatible; study-page)", Accept: "application/json" }, signal: ctl.signal });
    if (!r.ok) return { error: "unreachable" };
    const j = await r.json(), u = j && Array.isArray(j.users) && j.users[0];
    if (!u) return { error: "not_found" };
    const num = (x) => (Number.isFinite(+x) && +x >= 0 ? Math.round(+x) : 0);
    const courses = (Array.isArray(u.courses) ? u.courses : []).map((c) => ({ t: String(c.title || "").slice(0, 60), lang: String(c.learningLanguage || "").slice(0, 8), xp: num(c.xp) }))
      .sort((a, b) => b.xp - a.xp).slice(0, 8);
    const zh = courses.filter((c) => /^zh/.test(c.lang));
    return { user: String(u.username || user).slice(0, 40), name: String(u.name || "").slice(0, 60), streak: num(u.streak), xp: num(u.totalXp),
      zh: zh.length ? zh.reduce((n, c) => n + c.xp, 0) : null, courses };
  } catch (e) { return { error: "unreachable" }; } finally { clearTimeout(t); }
}

const read = async (pool, id) => {
  const { rows } = await pool.query("select data from docs where owner = $1 and id = 'duolink'", [studentOwner(id)]);
  return rows[0] ? rows[0].data : null;
};
const write = (pool, id, data) => pool.query(
  "insert into docs (owner, id, data) values ($1, 'duolink', $2) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [studentOwner(id), JSON.stringify(data)]);
const drop = (pool, id) => pool.query("delete from docs where owner = $1 and id = 'duolink'", [studentOwner(id)]);

// Look the profile up and save it. `user` connects a (new) username; without it the saved one is checked again.
async function sync(pool, id, user) {
  const old = await read(pool, id);
  const name = user || (old && old.user);
  if (!name) return { error: "not_connected" };
  if (old && Date.now() - (old.tried || 0) < 15000) return user && user.toLowerCase() !== String(old.user).toLowerCase() ? { error: "slow_down" } : { duo: old };
  const got = await look(name);
  if (got.error) {
    if (old && !user) { old.tried = Date.now(); await write(pool, id, old); }
    return got;
  }
  const same = old && String(old.user).toLowerCase() === got.user.toLowerCase();
  const days = same && old.days && typeof old.days === "object" ? old.days : {};
  days[new Date().toISOString().slice(0, 10)] = got.xp;
  Object.keys(days).sort().slice(0, -60).forEach((d) => { delete days[d]; });
  const data = Object.assign(got, { at: Date.now(), tried: Date.now(), days });
  await write(pool, id, data);
  return { duo: data };
}

module.exports = { clean, read, sync, drop };
