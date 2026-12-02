// The tutor's classes as a calendar a phone can subscribe to, so changes made in the app reach the calendar on their own.
// GET ?link=1   (tutor, signed in)  the key that goes in the subscription address
// GET ?k=<key>  (the calendar app)  every class: weekly ones repeating, cancelled days left out, one-off classes added
// Times carry no time zone, so the calendar shows them at the same clock time the tutor typed.
const crypto = require("crypto");
const { db, send, who, same } = require("./_lib");

const key = () => crypto.createHmac("sha256", process.env.SESSION_SECRET || "").update("calendar-feed").digest("base64url").slice(0, 32);
const p2 = (n) => String(n).padStart(2, "0");
const E = (t) => String(t).replace(/([\;,])/g, "\\$1").replace(/\n/g, "\\n");
const okTime = (t) => /^\d{2}:\d{2}$/.test(t || ""), okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const stampOf = (date, time, addMins) => {
  const [y, mo, da] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number), d = new Date(Date.UTC(y, mo - 1, da, h, mi + (addMins || 0)));
  return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + "T" + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + "00";
};
const dayOf = (date) => { const [y, mo, da] = date.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, da)).getUTCDay(); };
const plus = (date, n) => { const [y, mo, da] = date.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, da + n)).toISOString().slice(0, 10); };

module.exports = async (req, res) => {
  if (!process.env.SESSION_SECRET) return send(res, 503, { error: "not_set_up" });
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (req.query && req.query.link) return who(req) ? send(res, 200, { k: key() }) : send(res, 401, { error: "signed_out" });
  if (!same(String((req.query && req.query.k) || ""), key())) return send(res, 404, { error: "not_found" });
  try {
    const pool = await db();
    const { rows } = await pool.query("select data from docs where owner = 'tutor' and data->>'kind' = 'student'");
    const from = plus(new Date().toISOString().slice(0, 10), -1), BY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    const now = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//After-Class//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Mandarin classes", "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M"];
    const ev = (uid, date, time, mins, name, extra) => out.push("BEGIN:VEVENT", "UID:" + uid + "@after-class", "DTSTAMP:" + now, "DTSTART:" + stampOf(date, time), "DTEND:" + stampOf(date, time, mins), ...extra,
      "SUMMARY:" + E("Mandarin with " + name), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + E("Mandarin with " + name), "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT");
    rows.forEach(({ data: s }) => {
      if (!s || s.example) return;
      const name = s.name || "a student", skips = (Array.isArray(s.skips) ? s.skips : []).filter(okDate);
      (Array.isArray(s.slots) ? s.slots : []).filter((x) => x && okTime(x.time)).forEach((x) => {
        let d = okDate(x.since) && x.since > from ? x.since : from;
        for (let i = 0; i < 7 && dayOf(d) !== +x.day; i++) d = plus(d, 1);
        const ex = skips.filter((k) => k >= from && dayOf(k) === +x.day).map((k) => "EXDATE:" + stampOf(k, x.time));
        ev(x.id, d, x.time, +x.mins || 60, name, ["RRULE:FREQ=WEEKLY;BYDAY=" + BY[+x.day]].concat(ex));
      });
      (Array.isArray(s.extras) ? s.extras : []).filter((x) => x && okTime(x.time) && okDate(x.date) && x.date >= from)
        .forEach((x) => ev(x.id, x.date, x.time, +x.mins || 60, name, []));
    });
    out.push("END:VCALENDAR");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(out.join("\r\n") + "\r\n");
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
