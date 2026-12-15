// Mercury invoices: for a student who is invoiced, kewai asks Mercury to write the invoice and email it, and later
// asks whether it has been paid. Files starting with "_" are not routes; api/bill.js calls this.
//
// It works only when MERCURY_KEY is set: a Mercury API token with custom scopes for invoices and nothing that moves
// money. Mercury accepts invoice-writing calls only from listed addresses, so those calls go through FIXIE_URL (a proxy
// with fixed addresses) when it is set. MERCURY_ACCOUNT can name the account invoices pay into; otherwise the first
// checking account is used.
const crypto = require("crypto");

const BASE = () => String(process.env.MERCURY_API || "https://api.mercury.com/api/v1").replace(/\/+$/, "");
// Local testing only: MERCURY_FAKE=1 answers in Mercury's place, and is ignored on Vercel.
const fake = () => !process.env.VERCEL && process.env.MERCURY_FAKE === "1";
const mercuryOn = () => fake() || /^\S{20,400}$/.test(String(process.env.MERCURY_KEY || ""));
const owner = (me) => "merc:" + me;
const FAKE = { n: 0, inv: [] };

function pretend(method, path, body) {
  if (method === "GET" && path === "/accounts") return { accounts: [{ id: "acc-fake", kind: "checking", status: "active" }] };
  if (method === "POST" && path === "/ar/customers") { FAKE.cust = FAKE.cust || [];
    if (FAKE.cust.some((x) => x.name === body.name && x.email === body.email)) throw Object.assign(new Error("mercury 400: exists"), { mercury: true, status: 400, why: "A customer with this email and name already exists for this organization." });
    const cu = { id: "cust-fake-" + (++FAKE.n), name: body.name, email: body.email }; FAKE.cust.push(cu); return cu; }
  if (method === "GET" && path.indexOf("/ar/customers") === 0) return { customers: FAKE.cust || [], page: {} };
  if (method === "POST" && path.indexOf("/ar/customers/") === 0) return { id: path.split("/")[3], name: body.name, email: body.email };
  if (method === "POST" && path === "/ar/invoices") {
    if (FAKE.inv.some((i) => i.invoiceNumber === body.invoiceNumber)) throw Object.assign(new Error("mercury 400: invoice number already used"), { mercury: true, status: 400 });
    const inv = { id: "inv-fake-" + (++FAKE.n), slug: "slug" + FAKE.n, status: "Unpaid", invoiceNumber: body.invoiceNumber, amount: body.lineItems[0].unitPrice, sent: body }; FAKE.inv.push(inv); return inv; }
  const one = /^\/ar\/invoices\/([^/?]+)(\/cancel)?$/.exec(path), it = one && FAKE.inv.find((i) => i.id === decodeURIComponent(one[1]));
  if (one && !it) throw Object.assign(new Error("mercury 404: not found"), { mercury: true, status: 404, why: "invoiceId not found" });
  if (one && method === "POST" && one[2]) { it.status = "Cancelled"; return {}; }
  if (one && method === "GET") return it;
  if (method === "GET" && path.indexOf("/ar/invoices") === 0) return { invoices: FAKE.inv.map((i) => Object.assign({}, i, { status: "Paid" })), page: {} };   // the stand-in pays every invoice by the next look
  throw new Error("mercury fake: " + method + " " + path);
}

// One call to Mercury. Writes go through the fixed-address proxy; reads try directly first, since they need no listed address.
async function mercury(method, path, body) {
  if (fake()) return pretend(method, path, body);
  const key = String(process.env.MERCURY_KEY || ""), auth = "Bearer " + (key.indexOf("secret-token:") === 0 ? key : "secret-token:" + key);
  const once = async (viaProxy) => {
    const opts = { method, signal: AbortSignal.timeout(12000), headers: Object.assign({ Authorization: auth, Accept: "application/json" }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined };
    if (viaProxy) { const { fetch: pfetch, ProxyAgent } = require("undici"); return pfetch(BASE() + path, Object.assign(opts, { dispatcher: new ProxyAgent(process.env.FIXIE_URL) })); }
    return fetch(BASE() + path, opts);
  };
  const proxy = !!process.env.FIXIE_URL;
  let r;
  try { r = await once(proxy && method !== "GET");
    if (proxy && method === "GET" && (r.status === 401 || r.status === 403)) r = await once(true); }
  catch (e) { console.error("mercury", method, path, "no answer", String(e && e.name || ""));      // no answer, or too slow: a Mercury failure like any other, so nothing is left half done
    throw Object.assign(new Error("mercury: no answer"), { mercury: true, status: 0, why: "Mercury didn't answer in time" }); }
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) { const msg = String((j && (j.message || (j.errors && (j.errors.message || JSON.stringify(j.errors))) || j.error)) || "").slice(0, 200);
    console.error("mercury", method, path, r.status, msg);
    throw Object.assign(new Error("mercury " + r.status + ": " + msg), { mercury: true, status: r.status, why: msg }); }
  return j;
}

const row = async (pool, me, id) => { const r = await pool.query("select data from docs where owner = $1 and id = $2", [owner(me), id]); return r.rows[0] ? r.rows[0].data : null; };
const keep = (pool, me, id, data) => pool.query("insert into docs (owner, id, data) values ($1, $2, $3) on conflict (owner, id) do update set data = excluded.data, updated_at = now()", [owner(me), id, JSON.stringify(data)]);

// The account invoices are paid into: named in MERCURY_ACCOUNT, or the first active checking account.
async function account(pool, me) {
  if (process.env.MERCURY_ACCOUNT) return String(process.env.MERCURY_ACCOUNT);
  const had = await row(pool, me, "account"); if (had && had.id) return had.id;
  const list = (await mercury("GET", "/accounts")).accounts || [], live = list.filter((a) => !a.status || /active/i.test(a.status));
  const a = live.find((a) => /checking/i.test(String(a.kind || a.type || ""))) || live[0];
  if (!a || !a.id) throw Object.assign(new Error("no account"), { mercury: true, why: "No Mercury account to pay invoices into." });
  await keep(pool, me, "account", { id: a.id }); return a.id;
}
// Each student is a customer in Mercury, made the first time they are invoiced and again if their email changes.
// The customer's name is what the invoice is made out to: the name the tutor gave for invoices, or else the student's name.
// When that name changes, the customer Mercury already has is renamed (invoices already sent stay as they were); if
// Mercury won't rename it, which it refuses while a payment is on its way, a new customer is made under the new name.
// Mercury also refuses a second customer with the same name and email, for instance one made by hand in Mercury or for
// another student of the same family; then the one it already has is looked up and used from then on.
async function known(name, email) {
  const same = (a, b) => String(a || "").replace(/\s+/g, " ").trim().toLowerCase() === String(b || "").replace(/\s+/g, " ").trim().toLowerCase();
  return ((await mercury("GET", "/ar/customers?limit=1000&order=desc")).customers || []).find((c) => c && c.id && !c.deletedAt && same(c.email, email) && same(c.name, name)) || null;
}
async function customer(pool, me, sid, name, email, usual) {
  name = name || email;
  const had = await row(pool, me, "cust:" + sid), was = had && (had.name == null ? usual || email : had.name);      // customers made before names were kept were made with the student's name
  if (had && had.id && had.email === email) {
    if (was === name) return had.id;
    try { await mercury("POST", "/ar/customers/" + encodeURIComponent(had.id), { name, email, resendOpenInvoices: false });
      await keep(pool, me, "cust:" + sid, { id: had.id, email, name }); return had.id; }
    catch (e) { if (!e.mercury || !e.status || e.status === 401 || e.status === 403 || e.status >= 500) throw e; }
  }
  let c = null;
  try { c = await mercury("POST", "/ar/customers", { name, email }); }
  catch (e) { if (!e.mercury || e.status < 400 || e.status >= 500 || !/already exists/i.test(e.why || "")) throw e;
    c = await known(name, email).catch(() => null); if (!c) throw e; }      // not in sight: Mercury's own reason says more than ours would
  if (!c || !c.id) throw Object.assign(new Error("no customer"), { mercury: true, why: "Mercury didn't make the customer." });
  await keep(pool, me, "cust:" + sid, { id: c.id, email, name }); return c.id;
}
const tidy = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
const plus = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// Writes and sends the invoice for one class (c is what findCharge returned). Returns { id, slug, number }.
async function invoice(pool, me, c, email, day) {
  const acct = await account(pool, me), usual = tidy(c.s.name), cust = await customer(pool, me, c.sid, tidy((c.bill || c.s.bill || {}).name) || usual, email, usual);
  const days = Math.min(90, Math.max(0, Math.round(+c.st.invDays >= 0 && c.st.invDays !== "" && c.st.invDays != null ? +c.st.invDays : 7)));
  const base = "K" + crypto.createHash("sha256").update(me + "|" + c.sid + "|" + c.key + "|" + Math.round(c.amount * 100)).digest("hex").slice(0, 10).toUpperCase();
  const body = (n, card) => ({ customerId: cust, destinationAccountId: acct, invoiceDate: day, dueDate: plus(day, days),
    lineItems: [{ name: (c.label || c.what + ", " + c.when + " (" + c.mins + " minutes)").slice(0, 290), quantity: 1, unitPrice: c.amount }],
    ccEmails: [], creditCardEnabled: card, achDebitEnabled: true, useRealAccountNumber: false, invoiceNumber: n, sendEmailOption: "SendNow" });
  // The number is the same for the same class and amount, so a second try can never make a second invoice. When Mercury
  // says the number is taken, the invoice that has it is looked up: if it is live, an earlier try got through and that
  // invoice is the one; if it was cancelled, nothing is owed on it, so a fresh invoice goes out under the next number.
  // The invoice can be paid by card as well as from a bank account, like a payment link made in Mercury by hand. Cards need
  // Stripe connected to the Mercury account; if Mercury refuses the invoice with cards on, it goes out for bank payment only.
  let inv = null, number = base, list = null, card = true;
  const all = async () => (await mercury("GET", "/ar/invoices?limit=200&order=desc")).invoices || [];
  // A class invoiced before is looked up first, so a resend after a cancelled invoice asks Mercury twice, not once per old number.
  if ((await row(pool, me, c.sid + "|" + c.key) || {}).number) list = await all();
  for (let n = 1; !inv; n++) {
    number = n === 1 ? base : base + "-" + n;
    const had = list && list.find((i) => i.invoiceNumber === number);
    if (had) { if (!/cancel/i.test(String(had.status || ""))) inv = had; else if (n >= 20) throw Object.assign(new Error("too many"), { mercury: true, status: 400, why: "This class has been invoiced and cancelled too many times." }); continue; }
    try { inv = await mercury("POST", "/ar/invoices", body(number, card)); }
    catch (e) { const taken = e.mercury && e.status === 400 && /number/i.test(e.why || e.message);
      if (card && e.mercury && e.status === 400 && !taken) { card = false; n--; continue; }
      if (!taken || list) throw e;                              // taken, but not by anything in sight: say so rather than guess
      list = await all(); n--; }
  }
  await keep(pool, me, c.sid + "|" + c.key, { inv: String(inv.id || ""), slug: String(inv.slug || ""), number, cents: Math.round(c.amount * 100), made: new Date().toISOString() });
  return { id: String(inv.id || ""), slug: String(inv.slug || ""), number };
}
const payPage = async (pool, me, sid, key) => { const r = await row(pool, me, sid + "|" + key); return r && /^[A-Za-z0-9_-]{4,80}$/.test(r.slug || "") ? "https://app.mercury.com/pay/" + r.slug : ""; };

// The invoice kewai wrote for this class, if Mercury has one: { inv, slug, number, paid? }.
const sent = async (pool, me, sid, key) => { const r = await row(pool, me, sid + "|" + key); return r && (r.inv || r.number) ? r : null; };
// Cancels the invoice in Mercury, so it can no longer be paid, and forgets it here, so sending again writes a new one
// (to the name and amount saved by then). One that is paid, or whose payment is on its way, is left alone and says so.
async function cancel(pool, me, sid, key) {
  const r = await sent(pool, me, sid, key); if (!r) return { none: true };
  if (r.paid === true) return { paid: true };
  let inv = null;
  if (r.inv) { try { inv = await mercury("GET", "/ar/invoices/" + encodeURIComponent(r.inv)); } catch (e) { if (!(e.mercury && e.status === 404)) throw e; } }
  if (!inv) inv = ((await mercury("GET", "/ar/invoices?limit=200&order=desc")).invoices || []).find((i) => i.invoiceNumber === r.number) || null;
  const status = String((inv && inv.status) || "");
  if (/^paid$/i.test(status)) { await keep(pool, me, sid + "|" + key, Object.assign({}, r, { paid: true, at: new Date().toISOString() })); return { paid: true }; }
  if (/processing/i.test(status)) return { processing: true };
  if (inv && inv.id && !/cancel/i.test(status)) await mercury("POST", "/ar/invoices/" + encodeURIComponent(inv.id) + "/cancel");
  await pool.query("delete from docs where owner = $1 and id = $2", [owner(me), sid + "|" + key]);
  return { cancelled: true };
}

// Which invoiced classes Mercury says are paid: { "<student>|<class>": { at, amt } }. Mercury is asked at most every 20 minutes, and only while something is unpaid.
async function paid(pool, me) {
  const { rows } = await pool.query("select id, data from docs where owner = $1 and id like '%|%' and updated_at > now() - interval '400 days'", [owner(me)]);
  const open = rows.filter((r) => r.data.paid !== true && r.data.number);
  if (open.length) {
    const seen = await row(pool, me, "checked"), last = seen ? Date.parse(seen.at) : 0;
    if (!(Date.now() - last < 20 * 60000)) {
      await keep(pool, me, "checked", { at: new Date().toISOString() });
      try {
        const list = (await mercury("GET", "/ar/invoices?limit=200&order=desc")).invoices || [];
        for (const r of open) { const inv = list.find((i) => (r.data.inv && i.id === r.data.inv) || i.invoiceNumber === r.data.number);
          if (inv && inv.status === "Paid") { r.data = Object.assign({}, r.data, { paid: true, at: new Date().toISOString() }); await keep(pool, me, r.id, r.data); } }
      } catch (e) { if (!e.mercury) throw e; }
    }
  }
  const out = {}; rows.forEach((r) => { if (r.data.paid === true) out[r.id] = { at: String(r.data.at || "").slice(0, 10), amt: (+r.data.cents || 0) / 100 }; });
  return out;
}

// For the tutor's own look at whether Mercury is reachable: says nothing of the key but its shape, and nothing of the accounts but how many.
async function check() {
  const k = String(process.env.MERCURY_KEY || "");
  const out = { key: !k ? "none" : { length: k.length, prefix: k.indexOf("secret-token:") === 0, plain: /^[A-Za-z0-9:_\-]+$/.test(k), looksLikeCommand: /pbpaste|vercel|envadd/i.test(k) }, proxy: !!process.env.FIXIE_URL };
  if (!mercuryOn()) return out;
  try { const a = (await mercury("GET", "/accounts")).accounts || []; out.accounts = { ok: true, count: a.length, kinds: a.map((x) => String(x.kind || x.type || "") + "/" + String(x.status || "")) }; }
  catch (e) { out.accounts = { ok: false, status: e.status || 0, why: String(e.why || e.message || "").slice(0, 200) }; }
  try { const l = await mercury("GET", "/ar/invoices?limit=200&order=desc"), list = (l && l.invoices) || [];      // the same question paid() asks
    out.invoices = { ok: true, keys: Object.keys(l || {}), count: list.length, fields: list[0] ? Object.keys(list[0]).sort() : [], statuses: [...new Set(list.map((i) => String(i.status)))] }; }
  catch (e) { out.invoices = { ok: false, status: e.status || 0, why: String(e.why || e.message || "").slice(0, 200) }; }
  return out;
}

module.exports = { mercuryOn, invoice, cancel, sent, paid, payPage, check };
