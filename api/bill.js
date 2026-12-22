// Emails a payment request to a student when the tutor presses the button. Tutor only; never in the demo.
// GET                                   ->  { on, mercury, paypal }   whether emailing, Mercury invoices and PayPal requests are set up on this server
// GET ?paid=1                           ->  { paid }  requested classes Mercury or PayPal says are paid, by "<student>|<class>"
// GET ?received=1                       ->  { received, need }  payments the PayPal account received lately, for students who pay ahead
// A student who is invoiced gets a real Mercury invoice when Mercury is connected (see _mercury.js); one who pays by PayPal
// gets a real PayPal payment request when PayPal is connected (see _paypal.js); otherwise a plain email.
// POST { ..., cancel: true }            ->  { ok, via, cancelled | paid | processing | none }   takes back a Mercury invoice or PayPal request, there too
// POST { student, date, time, xid }     ->  { ok, to, amount }
// POST { ..., remind: true }            ->  { ok, to, amount }   a reminder for a class already requested and not yet paid: once a day at most
// It works only when MAIL_KEY (a coss.com key with sending access only, which can do nothing but send email) and MAIL_FROM (the address it sends from) are set.
// Who is billed, how much, and what the email says are all worked out here from what is saved: nothing in the request can
// change the recipient, the amount or the wording. Each class can be emailed once, and there is a cap on emails per day.
const crypto = require("crypto");
const { db, send, guard, live, isDemo, verified } = require("./_lib");

const { findCharge, EMAIL, stripeOn, usd, issueLink } = require("./_bill");
const merc = require("./_mercury");
const paypal = require("./_paypal");
const { compose } = require("./_words");
const talk = require("./_talk");
const PER_DAY = 40;
// Local testing only: MAIL_FAKE=1 pretends every email went, and is ignored on Vercel.
const fake = () => !process.env.VERCEL && process.env.MAIL_FAKE === "1";
const on = () => fake() || !!(process.env.MAIL_KEY && EMAIL.test(String(process.env.MAIL_FROM || "")));

module.exports = async (req, res) => {
  const me = guard(req, res); if (!me) return;
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    // Mercury, PayPal and Stripe are connected with the first tutor's own keys, so only that tutor can bill through them.
    // Other tutors mark payments by hand until they can connect accounts of their own.
    const mine = me === "tutor", real = !isDemo(req) && !pool.demo, ready = on() && real, bank = merc.mercuryOn() && real && mine, ppOn = paypal.paypalOn() && real && mine, cardOn = stripeOn() && mine;
    // The live check of the Mercury and PayPal connections is about the first tutor's own accounts: nobody else sees it.
    if (req.method === "GET") { if (req.query && req.query.check) return send(res, 200, real && mine ? (req.query.check === "paypal" ? await paypal.check() : await merc.check()) : {});
      if (req.query && req.query.paid) { const out = {};
        // One side being unreachable doesn't hide what the other says.
        if (bank) Object.assign(out, await merc.paid(pool, me).catch(() => ({})));
        if (ppOn) Object.assign(out, await paypal.paid(pool, me).catch(() => ({})));
        return send(res, 200, { paid: out }); }
      if (req.query && req.query.received) return send(res, 200, ppOn ? await paypal.received(pool, me).catch(() => ({ received: [] })) : { received: [] });
      return send(res, 200, { on: ready, mercury: bank, paypal: ppOn, unverified: ready && !(await verified(pool, me)) }); }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (!ready && !bank && !ppOn) return send(res, 503, { error: "not_set_up" });
    // A tutor with a new account sends no payment emails until they have confirmed their own email address.
    if (!(req.body && req.body.cancel === true) && !(await verified(pool, me))) return send(res, 403, { error: "unverified" });

    const c = await findCharge(pool, me, req.body), { s, st, bill, sid, key, amount, mins } = c;
    // Taking back a Mercury invoice or a PayPal request cancels it there too, whatever the student's details say now.
    // Which one it was is what kewai kept when it was sent, not anything in the request.
    if (req.body && req.body.cancel === true) {
      if (bank && await merc.sent(pool, me, sid, key)) {
        try { const r = await merc.cancel(pool, me, sid, key); return send(res, 200, Object.assign({ ok: true, via: "mercury" }, r)); }
        catch (e) { if (e.mercury) return send(res, 502, { error: "mercury", why: String(e.why || "").slice(0, 160) }); throw e; }
      }
      if (!ppOn) return send(res, 200, { ok: true, none: true });
      try { const r = await paypal.cancel(pool, me, sid, key); return send(res, 200, Object.assign({ ok: true, via: "paypal" }, r)); }
      catch (e) { if (e.paypal) return send(res, 502, { error: "paypal", why: String(e.why || "").slice(0, 160) }); throw e; }
    }
    const to = String(bill.email || "").trim(), reply = String(st.replyTo || "").trim();
    // A one-off invoice written by hand goes out from Mercury, whatever way the student usually pays.
    if (c.charge && !bank) return send(res, 400, { error: "no_mercury" });
    const how = c.charge ? "invoice" : ["paypal", "other", "card", "cash"].indexOf(bill.how) >= 0 ? bill.how : "invoice", remind = !!(req.body && req.body.remind === true);
    if (how === "cash") return send(res, 400, { error: "not_by_email" });
    if (how === "card" && (!cardOn || !usd(st))) return send(res, 400, { error: cardOn ? "not_usd" : "no_card" });
    if (!EMAIL.test(to)) return send(res, 400, { error: "no_email" });
    // An invoiced student gets a Mercury invoice, written and emailed by Mercury, when it is connected. A reminder is still an email from kewai.
    const viaBank = bank && how === "invoice" && !remind;
    // A PayPal student gets a request from PayPal itself. A reminder goes through PayPal too when PayPal sent the request.
    const had = ppOn && how === "paypal" ? await paypal.sent(pool, me, sid, key) : null;
    const viaPayPal = ppOn && how === "paypal" && (!remind || !!had);
    if ((viaBank || viaPayPal) && !usd(st)) return send(res, 400, { error: "not_usd" });
    if (!viaBank && !viaPayPal && !ready) return send(res, 503, { error: "not_set_up" });
    if (!viaBank && !viaPayPal && !EMAIL.test(reply)) return send(res, 400, { error: "no_reply" });
    // For Apple Pay and card, the link to Stripe's payment page is made before anything is claimed or sent.
    const card = how === "card" ? await issueLink(pool, me, c) : null;
    // "Today" is the tutor's own day when the app says which it is (and it is within a day of the server's), so that
    // "one reminder a day" means the same day here as on the tutor's phone, also in the evening when the two dates differ.
    const utc = new Date().toISOString().slice(0, 10), theirs = String((req.body && req.body.day) || "");
    const day = /^\d{4}-\d{2}-\d{2}$/.test(theirs) && Math.abs(Date.parse(theirs) - Date.parse(utc)) <= 864e5 ? theirs : utc;

    // Claim the class before sending, in one step, so two taps or two devices can never send it twice.
    const mark = Object.assign({ on: day, amt: amount, how, mail: true }, viaBank ? { bank: true } : {}, viaPayPal ? { pp: true } : {});
    // A reminder needs a request that is still waiting, and goes once a day at most.
    const claim = remind ? await pool.query(
      "update docs set data = jsonb_set(data, array['billed', $3::text, 'reminded'], to_jsonb($4::text)), updated_at = now() where owner = $1 and id = $2 and (data->'billed') ? $3::text and data->'billed'->$3::text->>'skip' is null and data->'billed'->$3::text->>'paid' is null and coalesce(data->'billed'->$3::text->>'reminded', '') <> $4 returning id",
      [me, sid, key, day]) : await pool.query(
      "update docs set data = jsonb_set(data, '{billed}', coalesce(data->'billed', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb)), updated_at = now() where owner = $1 and id = $2 and not (coalesce(data->'billed', '{}'::jsonb) ? $3::text) returning id",
      [me, sid, key, JSON.stringify(mark)]);
    if (!claim.rowCount) return send(res, 409, { error: remind ? "reminded" : "already" });
    const undo = () => pool.query("update docs set data = data #- " + (remind ? "array['billed', $3::text, 'reminded']" : "array['billed', $3::text]") + ", updated_at = now() where owner = $1 and id = $2", [me, sid, key]).catch(() => {});

    // The student's "Write back" page, so a question about the bill comes back into kewai instead of the tutor's inbox.
    const back = await talk.linkFor(pool, sid).catch(() => "");
    if (viaPayPal) {
      c.talk = back;
      try { if (remind) await paypal.remind(pool, me, sid, key); else await paypal.request(pool, me, c, to, day); }
      // A request an earlier try already got through is found by its number in _paypal.js and counts as sent.
      catch (e) { await undo(); if (e.paypal) return send(res, 502, { error: "paypal", why: String(e.why || "").slice(0, 160) }); throw e; }
      return send(res, 200, remind ? { ok: true, to, amount, reminded: day, via: "paypal" } : { ok: true, to, amount, mark, via: "paypal" });
    }
    if (viaBank) {
      try { await merc.invoice(pool, me, c, to, day); }
      // An invoice an earlier try already got through is found by its number in _mercury.js and counts as sent.
      catch (e) { await undo(); if (e.mercury) return send(res, 502, { error: "mercury", why: String(e.why || "").slice(0, 160) }); throw e; }
      return send(res, 200, { ok: true, to, amount, mark, via: "mercury" });
    }
    const bankUrl = remind && how === "invoice" && bank ? await merc.payPage(pool, me, sid, key).catch(() => "") : "";
    const count = await pool.query(
      "insert into docs (owner, id, data) values ($1, 'mail', $2) on conflict (owner, id) do update set data = case when docs.data->>'d' = $3 then jsonb_build_object('d', $3::text, 'n', (docs.data->>'n')::int + 1) else excluded.data end, updated_at = now() returning (data->>'n')::int as n",
      ["log:" + me, JSON.stringify({ d: utc, n: 1 }), utc]);
    if (count.rows[0].n > PER_DAY) { await undo(); return send(res, 429, { error: "too_many" }); }

    const money = c.shown, tutor = c.tutor, first = c.first, what = c.what, when = c.when;
    const pp = /^(?:(?:https?:\/\/)?(?:www\.)?paypal\.me\/)?@?([A-Za-z0-9]{1,20})\/?$/i.exec(String(st.paypal || "").trim());
    const payUrl = how === "paypal" && pp ? "https://paypal.me/" + pp[1] + "/" + amount : card ? card.url : bankUrl;
    const payWord = card ? "Pay " + money + " with Apple Pay or a card" : bankUrl ? "Open the invoice for " + money : "Pay " + money + " with PayPal";
    const payLine = card ? "You can pay here with Apple Pay or a card:" : bankUrl ? "The invoice is here:" : "You can pay here:";
    // The words are the tutor's own if they have written some (see _words.js). The message goes as a web page too, so the link shows as a short
    // button: some mail apps (Outlook) rewrite a bare link in plain text into a very long one.
    const { subject, text, html } = compose(st, remind, { name: first, date: when, minutes: mins, amount: money, class: what, me: tutor }, payUrl ? { url: payUrl, word: payWord, line: payLine } : null, back);
    // Always the tutor's name "via kewai", so a name like "PayPal Billing" can't pass for another company's own email.
    const from = tutor.replace(/[,;:@\\<>"]/g, " ").replace(/\s+/g, " ").trim() + " via kewai";
    let sent = false;
    if (fake()) sent = true;
    else try {
      const r = await fetch("https://api.coss.com/v1/emails", { method: "POST", signal: AbortSignal.timeout(9000),
        headers: { Authorization: "Bearer " + process.env.MAIL_KEY, "Content-Type": "application/json", "Idempotency-Key": "kewai-" + crypto.createHash("sha256").update(me + "|" + sid + "|" + key + "|" + to + "|" + (remind ? day + "|" : "") + html).digest("hex").slice(0, 40) },
        body: JSON.stringify({ from: from + " <" + process.env.MAIL_FROM + ">", to: [to], reply_to: reply, subject, text, html }) });
      sent = r.ok;
    } catch (e) {}
    if (!sent) { await undo(); pool.query("update docs set data = jsonb_set(data, '{n}', to_jsonb(greatest((data->>'n')::int - 1, 0))) where owner = $1 and id = 'mail' and data->>'d' = $2", ["log:" + me, utc]).catch(() => {});
      return send(res, 502, { error: "not_sent" }); }      // an email that was not sent does not use up the day's allowance
    const was = fake() ? { sent: { from, subject, text, html } } : {};      // the local stand-in hands back what it would have sent, for the tests
    return send(res, 200, Object.assign(remind ? { ok: true, to, amount, reminded: day } : { ok: true, to, amount, mark }, was));
  } catch (e) { if (e.status) return send(res, e.status, { error: e.error });
    return send(res, e.code === "not_set_up" ? 503 : 500, { error: e.code === "not_set_up" ? "not_set_up" : "failed" }); }
};
