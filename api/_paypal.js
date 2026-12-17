// PayPal payment requests: for a student who pays by PayPal, kewai asks PayPal to send them a request for the class from
// the tutor's PayPal business account, the same as Request Payment in PayPal itself. PayPal emails it, it waits in the
// student's own PayPal, and they pay it there. Later kewai asks PayPal whether it has been paid, can have PayPal send a
// reminder, and can cancel it. Files starting with "_" are not routes; api/bill.js calls this.
//
// It works only when PAYPAL_CLIENT_ID and PAYPAL_SECRET are set: the two halves of a REST app made at
// developer.paypal.com under the business account. kewai never sees the student's payment, and the money goes straight
// to that PayPal account. PAYPAL_API can point at PayPal's sandbox (https://api-m.sandbox.paypal.com) for trying it out.
const crypto = require("crypto");

const BASE = () => String(process.env.PAYPAL_API || "https://api-m.paypal.com").replace(/\/+$/, "");
// Local testing only: PAYPAL_FAKE=1 answers in PayPal's place, and is ignored on Vercel.
const fake = () => !process.env.VERCEL && process.env.PAYPAL_FAKE === "1";
const paypalOn = () => fake() || (/^\S{20,200}$/.test(String(process.env.PAYPAL_CLIENT_ID || "")) && /^\S{20,200}$/.test(String(process.env.PAYPAL_SECRET || "")));
const owner = (me) => "pp:" + me;
const FAKE = { n: 0, inv: [] };

function pretend(method, path, body) {
  path = path.split("?")[0];
  if (method === "POST" && path === "/v2/invoicing/invoices") {
    if (FAKE.inv.some((i) => i.detail.invoice_number === body.detail.invoice_number)) throw Object.assign(new Error("paypal 422: DUPLICATE_INVOICE_NUMBER"), { paypal: true, status: 422, why: "DUPLICATE_INVOICE_NUMBER" });
    const inv = Object.assign({}, body, { id: "INV2-FAKE-" + (++FAKE.n), status: "DRAFT" }); FAKE.inv.push(inv); return inv; }
  if (method === "POST" && path === "/v2/invoicing/search-invoices") return { items: FAKE.inv.filter((i) => i.detail.invoice_number === body.invoice_number) };
  if (method === "GET" && path === "/v1/reporting/transactions") return { total_pages: 1, transaction_details: JSON.parse(process.env.PAYPAL_FAKE_TX || "[]") };
  const m = /^\/v2\/invoicing\/invoices\/([^/]+)(?:\/(send|remind|cancel))?$/.exec(path), inv = m && FAKE.inv.find((i) => i.id === decodeURIComponent(m[1]));
  if (inv && method === "POST" && m[2] === "send") { inv.status = "SENT"; inv.at = Date.now(); inv.detail.metadata = { recipient_view_url: "https://www.paypal.com/invoice/p/#" + inv.id }; return {}; }
  if (inv && method === "POST" && m[2] === "remind") return {};
  if (inv && method === "POST" && m[2] === "cancel") { inv.status = "CANCELLED"; return {}; }
  if (inv && method === "GET" && !m[2]) return Object.assign({}, inv, { status: inv.status === "SENT" && Date.now() - inv.at > 8000 ? "PAID" : inv.status });      // the stand-in pays a request 8 seconds after it is sent
  throw new Error("paypal fake: " + method + " " + path);
}

// PayPal's API wants a short-lived access token, made from the app's two keys. One is kept while it lasts.
let tok = { v: "", until: 0, for: "" };
async function token() {
  const id = String(process.env.PAYPAL_CLIENT_ID || ""), secret = String(process.env.PAYPAL_SECRET || ""), who = BASE() + "|" + id + "|" + crypto.createHash("sha256").update(secret).digest("hex");      // new keys mean a new token
  if (tok.v && tok.for === who && Date.now() < tok.until) return tok.v;
  let r, j = {};
  try { r = await fetch(BASE() + "/v1/oauth2/token", { method: "POST", signal: AbortSignal.timeout(12000),
    headers: { Authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials" }); }
  catch (e) { throw Object.assign(new Error("paypal: no answer"), { paypal: true, status: 0, why: "PayPal didn't answer in time" }); }
  try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j.access_token) { console.error("paypal token", r.status, String(j.error || "")); throw Object.assign(new Error("paypal token " + r.status), { paypal: true, status: r.status, why: r.status === 401 ? "PayPal didn't accept kewai's keys" : String(j.error_description || j.error || "").slice(0, 160) }); }
  tok = { v: j.access_token, until: Date.now() + Math.max(60, (+j.expires_in || 300) - 120) * 1000, for: who };
  return tok.v;
}

// One call to PayPal. An answer that isn't a success becomes { paypal: true, status, why } with PayPal's own reason.
async function paypal(method, path, body, again) {
  if (fake()) return pretend(method, path, body);
  const t = await token();
  let r;
  try { r = await fetch(BASE() + path, { method, signal: AbortSignal.timeout(12000),
    headers: Object.assign({ Authorization: "Bearer " + t, Accept: "application/json", Prefer: "return=representation" }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); }
  catch (e) { console.error("paypal", method, path, "no answer");
    throw Object.assign(new Error("paypal: no answer"), { paypal: true, status: 0, why: "PayPal didn't answer in time" }); }
  if (r.status === 401 && !again) { tok = { v: "", until: 0, for: "" }; return paypal(method, path, body, true); }      // a token PayPal has let lapse early: one fresh try
  let j = {}; try { const text = await r.text(); j = text ? JSON.parse(text) : {}; } catch (e) {}
  if (!r.ok) { const issue = (Array.isArray(j.details) && j.details[0] && (j.details[0].issue || j.details[0].description)) || "";
    const msg = String(issue || j.message || j.name || "").slice(0, 200);
    console.error("paypal", method, path, r.status, msg);
    throw Object.assign(new Error("paypal " + r.status + ": " + msg), { paypal: true, status: r.status, why: msg }); }
  return j;
}

const row = async (pool, me, id) => { const r = await pool.query("select data from docs where owner = $1 and id = $2", [owner(me), id]); return r.rows[0] ? r.rows[0].data : null; };
const keep = (pool, me, id, data) => pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [owner(me), id, JSON.stringify(data)]);
const tidy = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, n || 200);
const plus = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const PAID = /^(PAID|MARKED_AS_PAID)$/;

// Writes and sends the request for one class (c is what findCharge returned). Returns { id, number, url }.
async function request(pool, me, c, email, day) {
  const days = Math.min(90, Math.max(0, Math.round(+c.st.invDays >= 0 && c.st.invDays !== "" && c.st.invDays != null ? +c.st.invDays : 7)));
  const base = "K" + crypto.createHash("sha256").update("pp|" + me + "|" + c.sid + "|" + c.key + "|" + Math.round(c.amount * 100)).digest("hex").slice(0, 10).toUpperCase();
  const name = tidy((c.bill || c.s.bill || {}).name) || tidy(c.s.name), parts = name.split(" ");
  const body = (n) => ({
    detail: { invoice_number: n, invoice_date: day, currency_code: "USD", payment_term: { due_date: plus(day, days) },
      note: tidy("Thank you" + (c.tutor ? ", " + c.tutor : "") + "." + (/^https:\/\/\S+$/.test(String(c.talk || "")) ? " Questions? Write to " + (c.tutor || "your tutor") + " here: " + c.talk : ""), 1000) },
    primary_recipients: [{ billing_info: Object.assign({ email_address: email }, name ? { name: parts.length > 1 ? { given_name: parts[0], surname: parts.slice(1).join(" ") } : { given_name: parts[0] } } : {}) }],
    items: [{ name: tidy(c.what, 200) || "Class", description: tidy(c.when + " (" + c.mins + " minutes)", 1000), quantity: "1", unit_amount: { currency_code: "USD", value: (Math.round(c.amount * 100) / 100).toFixed(2) }, unit_of_measure: "QUANTITY" }],
    configuration: { allow_tip: false, tax_inclusive: false, partial_payment: { allow_partial_payment: false } } });
  // The number is the same for the same class and amount, so a second try can never make a second request. When PayPal
  // says the number is taken, the request that has it is looked up: a draft an earlier try made is sent now; one already
  // sent is the one; one that was cancelled owes nothing, so a fresh request goes out under the next number.
  let inv = null, number = base;
  for (let n = 1; !inv; n++) {
    if (n > 20) throw Object.assign(new Error("too many"), { paypal: true, status: 400, why: "This class has been requested and cancelled too many times." });
    number = n === 1 ? base : base + "-" + n;
    try { inv = await paypal("POST", "/v2/invoicing/invoices", body(number)); }
    catch (e) {
      if (!(e.paypal && (e.status === 422 || e.status === 400) && /DUPLICATE/i.test(e.why || ""))) throw e;
      const had = ((await paypal("POST", "/v2/invoicing/search-invoices?page=1&page_size=5", { invoice_number: number })).items || []).find((i) => i.detail && i.detail.invoice_number === number);
      if (!had) throw e;                                       // taken, but not by anything in sight: say so rather than guess
      if (/CANCEL/i.test(String(had.status || ""))) continue;
      inv = had;
    }
  }
  if (!inv.id) throw Object.assign(new Error("no id"), { paypal: true, status: 0, why: "PayPal didn't make the request." });
  if (String(inv.status || "DRAFT") === "DRAFT") await paypal("POST", "/v2/invoicing/invoices/" + encodeURIComponent(inv.id) + "/send", { send_to_invoicer: false, send_to_recipient: true });
  let url = "";
  try { const now = await paypal("GET", "/v2/invoicing/invoices/" + encodeURIComponent(inv.id)); url = String((now.detail && now.detail.metadata && now.detail.metadata.recipient_view_url) || ""); } catch (e) {}
  await keep(pool, me, c.sid + "|" + c.key, { inv: String(inv.id), number, url: /^https:\/\/[^\s"<>]+$/.test(url) ? url : "", cents: Math.round(c.amount * 100), made: new Date().toISOString() });
  return { id: String(inv.id), number, url };
}

// The request kewai sent for this class, if PayPal has one: { inv, number, url, paid? }.
const sent = async (pool, me, sid, key) => { const r = await row(pool, me, sid + "|" + key); return r && r.inv ? r : null; };
// PayPal emails the student a reminder of the same request.
async function remind(pool, me, sid, key) {
  const r = await sent(pool, me, sid, key); if (!r) throw Object.assign(new Error("none"), { paypal: true, status: 404, why: "There's no PayPal request for this class." });
  await paypal("POST", "/v2/invoicing/invoices/" + encodeURIComponent(r.inv) + "/remind", { send_to_invoicer: false, send_to_recipient: true });
}
// Cancels the request in PayPal, so it can no longer be paid. One that is already paid is left alone and says so.
async function cancel(pool, me, sid, key) {
  const r = await sent(pool, me, sid, key); if (!r) return { none: true };
  const now = await paypal("GET", "/v2/invoicing/invoices/" + encodeURIComponent(r.inv));
  if (PAID.test(String(now.status || ""))) return { paid: true };
  if (!/CANCEL/i.test(String(now.status || ""))) await paypal("POST", "/v2/invoicing/invoices/" + encodeURIComponent(r.inv) + "/cancel", { send_to_invoicer: false, send_to_recipient: true, subject: "Payment request cancelled", note: "No need to pay this one." });
  await pool.query("delete from docs where owner = $1 and id = $2", [owner(me), sid + "|" + key]);
  return { cancelled: true };
}

// Which requested classes PayPal says are paid: { "<student>|<class>": { at, amt } }. PayPal is asked at most every
// 20 minutes, only while something is unpaid, and about the 25 newest open requests at most.
async function paid(pool, me) {
  const { rows } = await pool.query("select id, data from docs where owner = $1 and id like '%|%' and updated_at > now() - interval '400 days'", [owner(me)]);
  const open = rows.filter((r) => r.data.paid !== true && r.data.inv).sort((a, b) => String(b.data.made).localeCompare(String(a.data.made))).slice(0, 25);
  if (open.length) {
    const seen = await row(pool, me, "checked"), last = seen ? Date.parse(seen.at) : 0;
    if (!(Date.now() - last < 20 * 60000)) {
      await keep(pool, me, "checked", { at: new Date().toISOString() });
      for (const r of open) {
        try { const inv = await paypal("GET", "/v2/invoicing/invoices/" + encodeURIComponent(r.data.inv));
          if (PAID.test(String(inv.status || ""))) { r.data = Object.assign({}, r.data, { paid: true, at: new Date().toISOString() }); await keep(pool, me, r.id, r.data); } }
        catch (e) { if (!e.paypal) throw e; if (e.status === 0 || e.status >= 500 || e.status === 401) break; }      // PayPal down or keys wrong: try again next time
      }
    }
  }
  const out = {}; rows.forEach((r) => { if (r.data.paid === true) out[r.id] = { at: String(r.data.at || "").slice(0, 10), amt: (+r.data.cents || 0) / 100 }; });
  return out;
}

// The payments this PayPal account has received in the last 30 days, for students who pay ahead: { received: [{ id, at, amt, name,
// email, payer }] }. Only money in, in dollars and finished; payments of kewai's own requests are left out, since those are
// already matched to their class. The amount is what was sent, before PayPal's fee. It needs Transaction Search switched on for
// the app at developer.paypal.com; without it the answer is { received: [], need: "permission" }. Asked at most every 20 minutes.
async function received(pool, me) {
  const had = await row(pool, me, "received");
  if (had && Array.isArray(had.list) && Date.now() - Date.parse(had.at) < (had.need ? 2 : 20) * 60000) return Object.assign({ received: had.list }, had.need ? { need: had.need } : {});
  const z = (t) => new Date(t).toISOString().slice(0, 19) + "Z", list = [];
  const q = "start_date=" + encodeURIComponent(z(Date.now() - 30 * 864e5)) + "&end_date=" + encodeURIComponent(z(Date.now())) + "&transaction_status=S&balance_affecting_records_only=Y&fields=transaction_info,payer_info&page_size=100&page=";
  try {
    for (let page = 1, pages = 1; page <= pages && page <= 5; page++) {
      const j = await paypal("GET", "/v1/reporting/transactions?" + q + page); pages = +j.total_pages || 1;
      (Array.isArray(j.transaction_details) ? j.transaction_details : []).forEach((d) => {
        const t = (d && d.transaction_info) || {}, p = (d && d.payer_info) || {}, a = t.transaction_amount || {}, amt = Math.round(+a.value * 100) / 100, n = p.payer_name || {};
        if (!/^[A-Za-z0-9]{5,40}$/.test(String(t.transaction_id || "")) || !(amt > 0) || a.currency_code !== "USD" || !/^T00/.test(String(t.transaction_event_code || "")) || (t.transaction_status && t.transaction_status !== "S")) return;
        if (/^K[0-9A-F]{10}(-\d+)?$/.test(String(t.invoice_id || "")) || isNaN(Date.parse(t.transaction_initiation_date)) || list.some((x) => x.id === t.transaction_id)) return;
        list.push({ id: String(t.transaction_id), at: new Date(t.transaction_initiation_date).toISOString(), amt, name: tidy(n.alternate_full_name || [n.given_name, n.surname].filter(Boolean).join(" "), 80), email: tidy(p.email_address, 200), payer: tidy(p.account_id || t.paypal_account_id, 40) });
      });
    }
  } catch (e) {
    if (!e.paypal) throw e;
    if (e.status !== 403) return { received: (had && had.list) || [] };      // PayPal down: what was known last time, and another try next time
    tok = { v: "", until: 0, for: "" };                                      // a token carries the permissions it was made with, so the next try gets a new one
    await keep(pool, me, "received", { at: new Date().toISOString(), list: [], need: "permission" }); return { received: [], need: "permission" };
  }
  list.sort((a, b) => b.at.localeCompare(a.at));
  await keep(pool, me, "received", { at: new Date().toISOString(), list }); return { received: list };
}

// For the tutor's own look at whether PayPal is reachable: says nothing of the keys but their shape.
async function check() {
  const id = String(process.env.PAYPAL_CLIENT_ID || ""), s = String(process.env.PAYPAL_SECRET || "");
  const out = { id: id ? { length: id.length } : "none", secret: s ? { length: s.length } : "none", api: BASE(), sandbox: /sandbox/.test(BASE()) };
  if (!paypalOn()) return out;
  try { await token(); out.token = { ok: true }; } catch (e) { out.token = { ok: false, status: e.status || 0, why: String(e.why || "").slice(0, 200) }; return out; }
  try { const l = await paypal("GET", "/v2/invoicing/invoices?page=1&page_size=1&total_required=true"); out.invoices = { ok: true, total: l.total_items }; }
  catch (e) { out.invoices = { ok: false, status: e.status || 0, why: String(e.why || "").slice(0, 200) }; }
  return out;
}

module.exports = { paypalOn, request, remind, cancel, paid, received, sent, check };
