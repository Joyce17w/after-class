// Stripe tells kewai here when a card payment has gone through (the checkout.session.completed and
// checkout.session.async_payment_succeeded events). Nothing in the message is trusted: kewai reads the payment back from
// Stripe with its own key, checks the signed link and the amount, and only then marks the class paid.
// Optional: without it, the app still learns of payments when it opens (GET /api/pay asks Stripe).
const { db, send } = require("./_lib");
const { stripeOn, settle } = require("./_bill");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!stripeOn()) return send(res, 503, { error: "not_set_up" });
  let ev = req.body;
  if (typeof ev === "string") { try { ev = JSON.parse(ev); } catch (e) { ev = null; } }
  const type = ev && ev.type, o = ev && ev.data && ev.data.object;
  if (!o || (type !== "checkout.session.completed" && type !== "checkout.session.async_payment_succeeded")) return send(res, 200, { received: true });
  try {
    const pool = await db(req, "real");
    await settle(pool, o.id);
    return send(res, 200, { received: true });
  } catch (e) { console.error("stripe hook", e.message); return send(res, 500, { error: "failed" }); }      // Stripe tries again later
};
