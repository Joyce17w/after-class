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
  if (method === "POST" && path === "/ar/customers") return { id: "cust-fake-" + (++FAKE.n), name: body.name, email: body.email };
  if (method === "POST" && path === "/ar/invoices") {
    if (FAKE.inv.some((i) => i.invoiceNumber === body.invoiceNumber)) throw Object.assign(new Error("mercury 400: invoice number already used"), { mercury: true, status: 400 });
    const inv = { id: "inv-fake-" + (++FAKE.n), slug: "slug" + FAKE.n, status: "Unpaid", invoiceNumber: body.invoiceNumber, amount: body.lineItems[0].unitPrice, sent: body }; FAKE.inv.push(inv); return inv; }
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
async function customer(pool, me, sid, name, email) {
  const had = await row(pool, me, "cust:" + sid); if (had && had.id && had.email === email) return had.id;
  const c = await mercury("POST", "/ar/customers", { name: name || email, email });
  if (!c || !c.id) throw Object.assign(new Error("no customer"), { mercury: true, why: "Mercury didn't make the customer." });
  await keep(pool, me, "cust:" + sid, { id: c.id, email }); return c.id;
}
const plus = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// Writes and sends the invoice for one class (c is what findCharge returned). Returns { id, slug, number }.
async function invoice(pool, me, c, email, day) {
  const acct = await account(pool, me), cust = await customer(pool, me, c.sid, String(c.s.name || "").replace(/\s+/g, " ").trim().slice(0, 200), email);
  const days = Math.min(90, Math.max(0, Math.round(+c.st.invDays >= 0 && c.st.invDays !== "" && c.st.invDays != null ? +c.st.invDays : 7)));
  const number = "K" + crypto.createHash("sha256").update(me + "|" + c.sid + "|" + c.key + "|" + Math.round(c.amount * 100)).digest("hex").slice(0, 10).toUpperCase();
  const inv = await mercury("POST", "/ar/invoices", { customerId: cust, destinationAccountId: acct, invoiceDate: day, dueDate: plus(day, days),
    lineItems: [{ name: (c.what + ", " + c.when + " (" + c.mins + " minutes)").slice(0, 290), quantity: 1, unitPrice: c.amount }],
    ccEmails: [], creditCardEnabled: false, achDebitEnabled: true, useRealAccountNumber: false, invoiceNumber: number, sendEmailOption: "SendNow" });
  await keep(pool, me, c.sid + "|" + c.key, { inv: String(inv.id || ""), slug: String(inv.slug || ""), number, cents: Math.round(c.amount * 100), made: new Date().toISOString() });
  return { id: String(inv.id || ""), slug: String(inv.slug || ""), number };
}
const payPage = async (pool, me, sid, key) => { const r = await row(pool, me, sid + "|" + key); return r && /^[A-Za-z0-9_-]{4,80}$/.test(r.slug || "") ? "https://app.mercury.com/pay/" + r.slug : ""; };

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

module.exports = { mercuryOn, invoice, paid, payPage, check };
