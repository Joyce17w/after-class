// The tutor's classes as a calendar a phone can subscribe to, so changes made in the app reach the calendar on their own.
// GET ?link=1   (tutor, signed in)  the key that goes in the subscription address
// GET ?k=<key>  (the calendar app)  every class: weekly ones repeating, cancelled days left out, one-off classes added
// GET ?u=<student id>&sk=<key>  (a student's calendar app)  that one student's classes, in the tutor's time zone
// In the tutor's own feed, times carry no time zone, so the calendar shows them at the same clock time the tutor typed.
const crypto = require("crypto");
const { db, send, live, who, same, ownRequest, spaceOk, isDemo, demoOn, feedKey, okTutorId } = require("./_lib");

// The key is made from the server's secret and a counter the tutor can bump ("Reset the address"), which retires the old address.
// A tutor with their own account has a key that starts with their id ("t_….<key>"), so the feed knows whose classes to give;
// the first tutor's key is as it always was, so a calendar already subscribed keeps working.
const mac = (n, demo, t) => crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update(t && t !== "tutor" ? "acct-calendar-feed:" + t + ":" + n : (demo ? "demo-" : "") + "calendar-feed" + (n ? ":" + n : "")).digest("base64url").slice(0, 32);
const key = (n, demo, t) => (t && t !== "tutor" ? t + "." : "") + mac(n, demo, t);
const turnId = (t) => (t && t !== "tutor" ? "calendar:" + t : "calendar");
const turn = async (pool, t) => { const { rows } = await pool.query("select data->>'n' as n from docs where owner = 'sys' and id = $1", [turnId(t)]); return rows[0] ? Number(rows[0].n) || 0 : 0; };
const p2 = (n) => String(n).padStart(2, "0");
const E = (t) => String(t).replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\n/g, "\\n");
const okTime = (t) => /^\d{2}:\d{2}$/.test(t || ""), okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const stampOf = (date, time, addMins) => {
  const [y, mo, da] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number), d = new Date(Date.UTC(y, mo - 1, da, h, mi + (addMins || 0)));
  return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + "T" + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + "00";
};
const dayOf = (date) => { const [y, mo, da] = date.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, da)).getUTCDay(); };
const plus = (date, n) => { const [y, mo, da] = date.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, da + n)).toISOString().slice(0, 10); };

module.exports = async (req, res) => {
  if (!process.env.SESSION_SECRET) return send(res, 503, { error: "not_set_up" });
  try {
    let pool = await db(req);
    if (req.method === "POST") {      // the tutor asks for a new address
      if (!ownRequest(req)) return send(res, 403, { error: "forbidden" });
      if (!spaceOk(req) || !(await live(pool, req))) return send(res, 401, { error: "signed_out" });
      const t = who(req), n = (await turn(pool, t)) + 1;
      await pool.query("insert into docs (owner, id, data) values ('sys', $2, $1) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [JSON.stringify({ n }), turnId(t)]);
      return send(res, 200, { k: key(n, isDemo(req), t) });
    }
    if (req.method !== "GET") return send(res, 405, { error: "method" });
    const Q = req.query || {};
    if (Q.link) return (await live(pool, req)) ? send(res, 200, { k: key(await turn(pool, who(req)), isDemo(req), who(req)) }) : send(res, 401, { error: "signed_out" });
    // A calendar app sends no sign-in, so the key alone says whose feed this is and which space it is in.
    const real = await db(req, "real"), demo = demoOn() ? await db(req, "demo") : null;
    let only = "", zone = "", tutor = "tutor";
    if (Q.u || Q.sk) {
      const u = String(Q.u || "").slice(0, 200), sk = String(Q.sk || ""), q = "select token, owner from student_links where student_id = $1";
      const a = (await real.query(q, [u])).rows[0], b = demo && (await demo.query(q, [u])).rows[0];
      if (a && same(sk, feedKey(a.token))) { pool = real; tutor = a.owner; } else if (b && same(sk, feedKey(b.token))) { pool = demo; tutor = b.owner; } else return send(res, 404, { error: "not_found" });
      only = u;
      const set = await pool.query("select data->>'tz' as tz from docs where owner = $1 and id = 'settings'", [tutor]);
      zone = set.rows[0] && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(set.rows[0].tz || "") ? ";TZID=" + set.rows[0].tz : "";
    } else {
      const k = String(Q.k || ""), dot = k.indexOf("."), t = dot > 0 ? k.slice(0, dot) : "";
      if (t) { if (!okTutorId(t) || !same(k, key(await turn(real, t), false, t))) return send(res, 404, { error: "not_found" }); pool = real; tutor = t; }
      else if (same(k, key(await turn(real)))) pool = real; else if (demo && same(k, key(await turn(demo), true))) pool = demo; else return send(res, 404, { error: "not_found" });
    }
    const { rows } = only ? await pool.query("select data from docs where owner = $2 and data->>'kind' = 'student' and id = $1", [only, tutor])
      : await pool.query("select data from docs where owner = $1 and data->>'kind' = 'student'", [tutor]);
    const from = plus(new Date().toISOString().slice(0, 10), -1), BY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    const now = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//After-Class//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:" + (only ? "Chinese classes" : "Mandarin classes"), "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M"];
    const loc = (x, s) => { const p = String(x.place || (x.where === "person" ? s.usual : "") || "").replace(/[\r\n]+/g, " ").trim().slice(0, 300); return p ? ["LOCATION:" + E(p)].concat(x.where !== "person" && /^https:\/\/\S+$/.test(p) ? ["URL:" + p] : []) : (x.where === "person" ? [] : ["LOCATION:Online"]); };
    const ev = (uid, date, time, mins, name, extra) => out.push("BEGIN:VEVENT", "UID:" + uid + "@after-class", "DTSTAMP:" + now, "DTSTART" + zone + ":" + stampOf(date, time), "DTEND" + zone + ":" + stampOf(date, time, mins), ...extra,
      "SUMMARY:" + E(only ? "Chinese class" : "Mandarin with " + name), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + E(only ? "Chinese class" : "Mandarin with " + name), "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT");
    rows.forEach(({ data: s }) => {
      if (!s || s.example) return;
      const name = s.name || "a student", skips = (Array.isArray(s.skips) ? s.skips : []).filter(okDate);
      (Array.isArray(s.slots) ? s.slots : []).filter((x) => x && okTime(x.time) && [0, 1, 2, 3, 4, 5, 6].indexOf(+x.day) >= 0).forEach((x) => {
        let d = okDate(x.since) && x.since > from ? x.since : from;
        for (let i = 0; i < 7 && dayOf(d) !== +x.day; i++) d = plus(d, 1);
        // Every second or fourth week counts from the class's first day; an end date closes it.
        const every = +x.every === 2 || +x.every === 4 ? +x.every : 1, no = (k) => Math.round(Date.parse(k + "T00:00:00Z") / 864e5);
        if (every > 1 && okDate(x.since)) { let first = x.since; for (let i = 0; i < 7 && dayOf(first) !== +x.day; i++) first = plus(first, 1); const off = (no(d) - no(first)) % (7 * every); if (off) d = plus(d, 7 * every - off); }
        if (okDate(x.until) && x.until < d) return;
        const ex = skips.filter((k) => k >= from && dayOf(k) === +x.day).map((k) => "EXDATE" + zone + ":" + stampOf(k, x.time));
        ev(x.id, d, x.time, +x.mins || 60, name, ["RRULE:FREQ=WEEKLY" + (every > 1 ? ";INTERVAL=" + every : "") + ";BYDAY=" + BY[+x.day] + (okDate(x.until) ? ";UNTIL=" + (zone ? plus(x.until, 1) : x.until).replace(/-/g, "") + "T235959" + (zone ? "Z" : "") : "")].concat(ex, loc(x, s)));
        // A weekly class that meets somewhere else on one day: the same event, with that day's own place.
        Object.keys(s.spots && typeof s.spots === "object" ? s.spots : {}).filter((k) => okDate(k) && k >= d && dayOf(k) === +x.day && skips.indexOf(k) < 0 && typeof s.spots[k] === "string" && s.spots[k].trim()).sort().slice(-60)
          .forEach((k) => ev(x.id, k, x.time, +x.mins || 60, name, ["RECURRENCE-ID" + zone + ":" + stampOf(k, x.time)].concat(loc({ where: x.where, place: s.spots[k] }, s))));
      });
      (Array.isArray(s.extras) ? s.extras : []).filter((x) => x && okTime(x.time) && okDate(x.date) && x.date >= from)
        .forEach((x) => ev(x.id, x.date, x.time, +x.mins || 60, name, loc(x, s)));
    });
    out.push("END:VCALENDAR");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(out.join("\r\n") + "\r\n");
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
