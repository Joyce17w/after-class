// Emails a payment request to a student when the tutor presses the button. Tutor only; never in the demo.
// GET                                   ->  { on }   whether sending is set up on this server
// POST { student, date, time, xid }     ->  { ok, to, amount }
// It works only when MAIL_KEY (a Resend key, which can do nothing but send email) and MAIL_FROM (the address it sends from) are set.
// Who is billed, how much, and what the email says are all worked out here from what is saved: nothing in the request can
// change the recipient, the amount or the wording. Each class can be emailed once, and there is a cap on emails per day.
const crypto = require("crypto");
const { db, send, guard, live, isDemo } = require("./_lib");

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PER_DAY = 40, MOST = 5000;
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""), okTime = (t) => /^\d{2}:\d{2}$/.test(t || "");
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63}){1,4}$/;
const line = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const on = () => !!(process.env.MAIL_KEY && EMAIL.test(String(process.env.MAIL_FROM || "")));
// A typed amount: "45", "45.50", "45,50" (a comma keypad) and "1,200" all mean what they look like.
const money = (v) => { const t = String(v == null ? "" : v).replace(/[^0-9.,]/g, ""), i = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (i < 0) return parseFloat(t);
  const whole = t.slice(0, i).replace(/[.,]/g, ""), frac = t.slice(i + 1);
  return parseFloat(t[i] === "," && frac.length === 3 ? whole + frac : whole + "." + frac); };
const dayNo = (d) => Math.round(Date.parse(d + "T00:00:00Z") / 864e5), wd = (d) => new Date(Date.parse(d + "T00:00:00Z")).getUTCDay();

module.exports = async (req, res) => {
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    const ready = on() && !isDemo(req) && !pool.demo;
    if (req.method === "GET") return send(res, 200, { on: ready });
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (!ready) return send(res, 503, { error: "not_set_up" });

    const b = obj(req.body), sid = String(b.student || ""), date = String(b.date || ""), time = String(b.time || ""), xid = String(b.xid || "");
    if (!sid || sid.length > 200 || !okDate(date) || !okTime(time) || !/^[A-Za-z0-9-]{0,40}$/.test(xid)) return send(res, 400, { error: "bad_request" });
    const today = dayNo(new Date().toISOString().slice(0, 10));
    if (dayNo(date) > today + 1 || dayNo(date) < today - 46) return send(res, 400, { error: "bad_date" });

    const got = await pool.query("select id, data from docs where owner = $1 and id = any($2)", [me, [sid, "settings"]]);
    const s = obj((got.rows.find((r) => r.id === sid) || {}).data), st = obj((got.rows.find((r) => r.id === "settings") || {}).data);
    if (s.kind !== "student" || s.example === true) return send(res, 404, { error: "no_student" });
    const bill = obj(s.bill), to = String(bill.email || "").trim(), reply = String(st.replyTo || "").trim();
    if (bill.how !== "paypal" && bill.how !== "other") return send(res, 400, { error: "not_by_email" });
    if (!EMAIL.test(to)) return send(res, 400, { error: "no_email" });
    if (!EMAIL.test(reply)) return send(res, 400, { error: "no_reply" });

    // The class has to be one that is really on this student's timetable; its length comes from there.
    const cls = xid ? (Array.isArray(s.extras) ? s.extras : []).find((x) => x && x.id === xid && x.date === date && x.time === time)
      : (Array.isArray(s.skips) && s.skips.indexOf(date) >= 0) ? null : (Array.isArray(s.slots) ? s.slots : []).find((x) => x && +x.day === wd(date) && x.time === time && (!okDate(x.since) || x.since <= date) && (!okDate(x.until) || date <= x.until));
    if (!cls) return send(res, 400, { error: "no_class" });
    const mins = Math.min(600, Math.max(5, +cls.mins || 60)), rate = money(bill.rate);
    if (!(rate > 0) || !okDate(bill.since) || date < bill.since) return send(res, 400, { error: "no_rate" });
    const amount = Math.round((bill.per === "hour" ? rate * mins / 60 : rate) * 100) / 100;
    if (!(amount > 0) || amount > MOST) return send(res, 400, { error: "bad_amount" });

    // Claim the class before sending, in one step, so two taps or two devices can never send it twice.
    // A second weekly class on the same day is charged on its own.
    const key = date + (xid ? "|" + xid : b.second === true ? "@" + time : ""), mark = { on: new Date().toISOString().slice(0, 10), amt: amount, how: bill.how, mail: true };
    const claim = await pool.query(
      "update docs set data = jsonb_set(data, '{billed}', coalesce(data->'billed', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb)), updated_at = now() where owner = $1 and id = $2 and not (coalesce(data->'billed', '{}'::jsonb) ? $3::text) returning id",
      [me, sid, key, JSON.stringify(mark)]);
    if (!claim.rowCount) return send(res, 409, { error: "already" });
    const undo = () => pool.query("update docs set data = data #- array['billed', $3::text], updated_at = now() where owner = $1 and id = $2", [me, sid, key]).catch(() => {});

    const day = new Date().toISOString().slice(0, 10);
    const count = await pool.query(
      "insert into docs (owner, id, data) values ($1, 'mail', $2) on conflict (owner, id) do update set data = case when docs.data->>'d' = $3 then jsonb_build_object('d', $3::text, 'n', (docs.data->>'n')::int + 1) else excluded.data end, updated_at = now() returning (data->>'n')::int as n",
      ["log:" + me, JSON.stringify({ d: day, n: 1 }), day]);
    if (count.rows[0].n > PER_DAY) { await undo(); return send(res, 429, { error: "too_many" }); }

    const cur = line(st.cur, 4) || "$", money = /^[A-Za-z]{2,}$/.test(cur) ? amount.toFixed(2) + " " + cur.toUpperCase() : cur + amount.toFixed(2);
    const tutor = line(st.tutorName, 60) || "Your tutor", first = line(s.name, 60).split(" ")[0], what = line(st.billWhat, 80) || "Mandarin class";
    const when = DAYS[wd(date)] + " " + (+date.slice(8)) + " " + MONTHS[+date.slice(5, 7) - 1];
    const pp = /^(?:(?:https?:\/\/)?(?:www\.)?paypal\.me\/)?@?([A-Za-z0-9]{1,20})\/?$/i.exec(String(st.paypal || "").trim());
    const text = ["Hi" + (first ? " " + first : "") + ",", "", "For our class on " + when + " (" + mins + " minutes): " + money + ".",
      ...(bill.how === "paypal" && pp ? ["", "You can pay here: https://paypal.me/" + pp[1] + "/" + amount] : []),
      "", "Thank you!", tutor, "", "--", "Sent for " + tutor + " by kewai. Reply to this email and it goes straight to " + tutor + "."].join("\n");
    let sent = false;
    try {
      const r = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(9000),
        headers: { Authorization: "Bearer " + process.env.MAIL_KEY, "Content-Type": "application/json", "Idempotency-Key": "kewai-" + crypto.createHash("sha256").update(me + "|" + sid + "|" + key).digest("hex").slice(0, 40) },
        body: JSON.stringify({ from: tutor.replace(/[,;:@\\]/g, " ") + " via kewai <" + process.env.MAIL_FROM + ">", to: [to], reply_to: reply, subject: what + ", " + when + ": " + money, text }) });
      sent = r.ok;
    } catch (e) {}
    if (!sent) { await undo(); pool.query("update docs set data = jsonb_set(data, '{n}', to_jsonb(greatest((data->>'n')::int - 1, 0))) where owner = $1 and id = 'mail' and data->>'d' = $2", ["log:" + me, day]).catch(() => {});
      return send(res, 502, { error: "not_sent" }); }      // an email that was not sent does not use up the day's allowance
    return send(res, 200, { ok: true, to, amount, mark });
  } catch (e) { return send(res, e.code === "not_set_up" ? 503 : 500, { error: e.code === "not_set_up" ? "not_set_up" : "failed" }); }
};
