// Apple Pay and card payments for a class, through Stripe Checkout. Money goes to Stripe, then out to the bank account
// set there (Mercury). kewai holds no card details and moves no money itself.
//
// GET ?p=<link>                       a student opening the link in a payment request: on to Stripe's payment page,
//                                     where Apple Pay shows on an iPhone or Mac. Open to anyone holding the link.
// GET                                 tutor: { on, paid: { "<student>|<class>": { at, amt } } }. Also asks Stripe about
//                                     links opened lately but not yet marked paid, so payments show without a webhook.
// POST { student, date, time, xid }   tutor: the link for that class, to send another way  ->  { url, amount }
const crypto = require("crypto");
const { db, send, guard, live, isDemo } = require("./_lib");
const { findCharge, stripeOn, usd, issueLink, readToken, payOwner, stripe, settle, base } = require("./_bill");

const go = (res, where) => { res.statusCode = 303; res.setHeader("Location", where); res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); res.end(); };

// A student following the link. Under a lock on the row, so two taps never open two payment pages that could both be paid.
async function open(req, res, token) {
  const t = readToken(token);
  if (!t || !stripeOn()) return go(res, base() + "/paid?s=gone");
  const pool = await db(req, "real");
  const id = t.sid + "|" + t.key, c = await pool.connect();
  let where = base() + "/paid?s=gone";
  try {
    await c.query("begin");
    const row = (await c.query("select data from docs where owner = $1 and id = $2 for update", [payOwner(t.me), id])).rows[0];
    const d = row && row.data;
    // The link must be the one most recently sent for that class: a changed amount retires the old link.
    if (!d || d.token !== token || +d.cents !== t.cents) where = base() + "/paid?s=gone";
    else if (d.paid === true) where = base() + "/paid?s=done";
    else if (d.url && d.exp && d.exp * 1000 > Date.now() + 5 * 60e3) where = d.url;      // the page Stripe already made, while it has time left
    else {
      const n = (+d.n || 0) + 1;
      const form = {
        mode: "payment", submit_type: "pay",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(t.cents),
        "line_items[0][price_data][product_data][name]": String(d.label || "Class").slice(0, 250),
        "line_items[0][price_data][product_data][description]": ("With " + (d.tutor || "your tutor")).slice(0, 250),
        "metadata[kewai]": token,
        "payment_intent_data[metadata][kewai]": token,
        "payment_intent_data[description]": ("kewai: " + (d.label || "class")).slice(0, 250),
        "payment_intent_data[statement_descriptor_suffix]": String(process.env.STRIPE_DESCRIPTOR || "KEWAI").replace(/[^A-Za-z0-9 .-]/g, "").slice(0, 10) || "KEWAI",
        success_url: base() + "/paid?s=ok",
        cancel_url: base() + "/paid?s=back&p=" + encodeURIComponent(token),
      };
      if (d.email) form.customer_email = d.email;
      const cs = await stripe("checkout/sessions", form, "kewai-" + crypto.createHash("sha256").update(token + "|" + n).digest("hex").slice(0, 40));
      await c.query("update docs set data = data || $3::jsonb, updated_at = now() where owner = $1 and id = $2",
        [payOwner(t.me), id, JSON.stringify({ sess: cs.id, url: cs.url, exp: cs.expires_at, n })]);
      where = cs.url;
    }
    await c.query("commit");
  } catch (e) { try { await c.query("rollback"); } catch (e2) {} console.error("pay open", e.message); where = base() + "/paid?s=error"; }
  finally { c.release(); }
  return go(res, where);
}

module.exports = async (req, res) => {
  if (req.query && req.query.route === "stripe") return require("./_stripe")(req, res);      // /api/stripe arrives here (vercel.json): the plan allows twelve functions
  if (req.method === "GET" && req.query && req.query.p) {
    try { return await open(req, res, String(req.query.p)); } catch (e) { return go(res, base() + "/paid?s=error"); }
  }
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    const ready = stripeOn() && !isDemo(req) && !pool.demo && me === "tutor";      // Stripe pays out to the first tutor's account only
    if (req.method === "GET") {
      if (!ready) return send(res, 200, { on: false, paid: {} });
      const { rows } = await pool.query("select id, data from docs where owner = $1 and updated_at > now() - interval '120 days'", [payOwner(me)]);
      // Links opened in the last day or so and not yet paid: ask Stripe, a few at a time.
      const ask = rows.filter((r) => r.data.paid !== true && r.data.sess && r.data.exp && r.data.exp * 1000 > Date.now() - 2 * 864e5).slice(0, 8);
      const now = await Promise.all(ask.map((r) => settle(pool, r.data.sess).then((ok) => ok && r.id, () => null)));
      const paid = {};
      rows.forEach((r) => { if (r.data.paid === true || now.indexOf(r.id) >= 0) paid[r.id] = { at: String(r.data.at || new Date().toISOString()).slice(0, 10), amt: (+r.data.cents || 0) / 100 }; });
      return send(res, 200, { on: true, paid });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (!ready) return send(res, 503, { error: "not_set_up" });
    const c = await findCharge(pool, me, req.body);
    if (c.bill.how !== "card") return send(res, 400, { error: "not_card" });
    if (!usd(c.st)) return send(res, 400, { error: "not_usd" });
    const link = await issueLink(pool, me, c);
    return send(res, 200, { ok: true, url: link.url, amount: c.amount, shown: c.shown, when: c.when, first: c.first });
  } catch (e) {
    if (e.status) return send(res, e.status, { error: e.error });
    return send(res, e.code === "not_set_up" ? 503 : 500, { error: e.code === "not_set_up" ? "not_set_up" : "failed" });
  }
};
