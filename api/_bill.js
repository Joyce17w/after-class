// Shared by bill.js (emailing a payment request) and pay.js (Apple Pay and card links): which class is being charged,
// for how much, and the card links themselves. Files starting with "_" are not routes.
//
// Card payments go through Stripe Checkout, the page Stripe hosts, which offers Apple Pay on an iPhone or Mac, Google Pay,
// and any card. Stripe pays out to the bank account set in Stripe (Mercury), so kewai never holds money or card details.
// It works only when STRIPE_KEY is set: a restricted key that can write Checkout Sessions and nothing else.
const crypto = require("crypto");

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MOST = 5000;
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""), okTime = (t) => /^\d{2}:\d{2}$/.test(t || "");
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63}){1,4}$/;
const line = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
// A typed amount: "45", "45.50", "45,50" (a comma keypad) and "1,200" all mean what they look like.
const money = (v) => { const t = String(v == null ? "" : v).replace(/[^0-9.,]/g, ""), i = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (i < 0) return parseFloat(t);
  const whole = t.slice(0, i).replace(/[.,]/g, ""), frac = t.slice(i + 1);
  return parseFloat(t[i] === "," && frac.length === 3 ? whole + frac : whole + "." + frac); };
const dayNo = (d) => Math.round(Date.parse(d + "T00:00:00Z") / 864e5), wd = (d) => new Date(Date.parse(d + "T00:00:00Z")).getUTCDay();
const fail = (status, error) => Object.assign(new Error(error), { status, error });

// Works out the charge for one finished class from what is saved. Nothing in the request can change who pays or how much.
// Throws { status, error } when the class can't be charged.
async function findCharge(pool, me, b) {
  b = obj(b);
  const sid = String(b.student || ""), date = String(b.date || ""), time = String(b.time || ""), xid = String(b.xid || "");
  if (!sid || sid.length > 200 || !okDate(date) || !okTime(time) || !/^[A-Za-z0-9-]{0,40}$/.test(xid)) throw fail(400, "bad_request");
  const today = dayNo(new Date().toISOString().slice(0, 10));
  if (dayNo(date) > today + 1 || dayNo(date) < today - 46) throw fail(400, "bad_date");
  const got = await pool.query("select id, data from docs where owner = $1 and id = any($2)", [me, [sid, "settings"]]);
  const s = obj((got.rows.find((r) => r.id === sid) || {}).data), st = obj((got.rows.find((r) => r.id === "settings") || {}).data);
  if (s.kind !== "student" || s.example === true) throw fail(404, "no_student");
  const bill = obj(s.bill);
  const cur = line(st.cur, 4) || "$", show = (n) => /^[A-Za-z]{2,}$/.test(cur) ? n.toFixed(2) + " " + cur.toUpperCase() : cur + n.toFixed(2);
  const when = DAYS[wd(date)] + " " + (+date.slice(8)) + " " + MONTHS[+date.slice(5, 7) - 1];
  const base = { sid, s, st, bill, date, time, when, tutor: line(st.tutorName, 60) || "Your tutor", first: line(s.name, 60).split(" ")[0] };
  // A one-off invoice the tutor wrote by hand ("c-…"): its amount and words are its own, not a class's.
  if (/^c-/.test(xid)) {
    const ch = (Array.isArray(s.charges) ? s.charges : []).find((x) => x && x.id === xid && x.date === date);
    if (!ch) throw fail(400, "no_class");
    const amount = Math.round(money(ch.amt) * 100) / 100;
    if (!(amount > 0) || amount > MOST) throw fail(400, "bad_amount");
    const label = line(ch.what, 200) || line(st.billWhat, 80) || "Mandarin lessons";
    return Object.assign(base, { mins: 0, amount, key: date + "|" + xid, shown: show(amount), what: label, label, charge: true });
  }
  // The class has to be one that is really on this student's timetable; its length comes from there.
  const cls = xid ? (Array.isArray(s.extras) ? s.extras : []).find((x) => x && x.id === xid && x.date === date && x.time === time)
    : (Array.isArray(s.skips) && s.skips.indexOf(date) >= 0) ? null : (Array.isArray(s.slots) ? s.slots : []).find((x) => x && +x.day === wd(date) && x.time === time && (!okDate(x.since) || x.since <= date) && (!okDate(x.until) || date <= x.until));
  if (!cls) throw fail(400, "no_class");
  const mins = Math.min(600, Math.max(5, +cls.mins || 60)), rate = money(bill.rate);
  if (!(rate > 0) || !okDate(bill.since) || date < bill.since) throw fail(400, "no_rate");
  // A student who pays ahead is never asked for a class that comes off their balance.
  if (bill.ahead === true && okDate(bill.aheadFrom) && date >= bill.aheadFrom) throw fail(400, "paid_ahead");
  const amount = Math.round((bill.per === "hour" ? rate * mins / 60 : rate) * 100) / 100;
  if (!(amount > 0) || amount > MOST) throw fail(400, "bad_amount");
  // A second weekly class on the same day is charged on its own.
  const key = date + (xid ? "|" + xid : b.second === true ? "@" + time : "");
  return Object.assign(base, { mins, amount, key, shown: show(amount), what: line(st.billWhat, 80) || "Mandarin class" });
}

/* ---------- Apple Pay and card links ---------- */
const stripeOn = () => /^(rk|sk)_(live|test)_[A-Za-z0-9]{10,}$/.test(String(process.env.STRIPE_KEY || ""));
const base = () => String(process.env.PUBLIC_URL || "https://kewai.app").replace(/\/+$/, "");
// Card payments are in US dollars: a card link is offered only when the tutor's currency is dollars.
const usd = (st) => { const c = line(obj(st).cur, 4); return !c || c === "$" || /^usd$/i.test(c); };
// The link in a payment request names the class and the amount in cents, signed, so it can't be edited into another charge.
const secret = () => process.env.SESSION_SECRET || "";
const mac = (p) => crypto.createHmac("sha256", secret()).update("pay-link:" + p).digest("base64url").slice(0, 24);
const tokenFor = (me, sid, key, cents) => { const p = Buffer.from([me, sid, key, cents].join("\n"), "utf8").toString("base64url"); return p + "." + mac(p); };
function readToken(t) {
  const [p, m] = String(t || "").split(".");
  if (!p || !m || p.length > 600 || !secret()) return null;
  const want = mac(p), a = Buffer.from(m), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const [me, sid, key, cents] = Buffer.from(p, "base64url").toString("utf8").split("\n");
  return me && sid && key && +cents > 0 ? { me, sid, key, cents: +cents } : null;
}
const linkFor = (token) => base() + "/api/pay?p=" + token;
// Each card link has a row of its own (owner "pay:<tutor>"), apart from the student's page, so the app saving a student
// never overwrites what Stripe reported. Its id is the student and the class.
const payOwner = (me) => "pay:" + me;
// Makes (or refreshes) the link for a class. Refuses a class that has already been paid by card.
async function issueLink(pool, me, c) {
  const cents = Math.round(c.amount * 100), token = tokenFor(me, c.sid, c.key, cents), email = String(obj(c.bill).email || "").trim();
  const data = { cents, token, label: c.label || c.what + ", " + c.when + " (" + c.mins + " minutes)", tutor: c.tutor, email: EMAIL.test(email) ? email : "", made: new Date().toISOString() };
  // A new amount starts a fresh Stripe page; the same amount keeps the one that is open.
  const r = await pool.query(
    `insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update
       set data = case when (docs.data->>'cents')::int = $4 then docs.data || (excluded.data - 'made') else excluded.data end, updated_at = now()
       where coalesce(docs.data->>'paid', '') <> 'true' returning id`,
    [payOwner(me), c.sid + "|" + c.key, JSON.stringify(data), cents]);
  if (!r.rowCount) throw fail(409, "paid");
  return { url: linkFor(token), cents };
}
// One call to Stripe's API. Never retried blindly: a POST carries an idempotency key.
async function stripe(path, form, idem) {
  const r = await fetch("https://api.stripe.com/v1/" + path, { method: form ? "POST" : "GET", signal: AbortSignal.timeout(9000),
    headers: Object.assign({ Authorization: "Bearer " + process.env.STRIPE_KEY }, form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}, idem ? { "Idempotency-Key": idem } : {}),
    body: form ? new URLSearchParams(form).toString() : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw Object.assign(new Error("stripe " + r.status + ": " + ((j.error && j.error.message) || "")), { stripe: true });
  return j;
}
// Records a Checkout Session as paid, after reading it back from Stripe: what a webhook or a page says is never taken on trust.
async function settle(pool, sessionId) {
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(String(sessionId || ""))) return false;
  const cs = await stripe("checkout/sessions/" + encodeURIComponent(sessionId));
  if (cs.payment_status !== "paid" || cs.currency !== "usd") return false;
  const t = readToken(cs.metadata && cs.metadata.kewai);
  if (!t || cs.amount_total !== t.cents) return false;
  const r = await pool.query(
    "update docs set data = data || $3::jsonb, updated_at = now() where owner = $1 and id = $2 and coalesce(data->>'paid', '') <> 'true' and (data->>'cents')::int = $4 returning id",
    [payOwner(t.me), t.sid + "|" + t.key, JSON.stringify({ paid: true, at: new Date().toISOString(), sess: cs.id, pi: String(cs.payment_intent || "") }), t.cents]);
  return r.rowCount > 0;
}

module.exports = { findCharge, fail, EMAIL, line, obj, stripeOn, usd, issueLink, readToken, linkFor, payOwner, stripe, settle, base };
