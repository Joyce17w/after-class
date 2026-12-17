// PayPal payment requests, run against a small stand-in for PayPal's API on this machine, so the real requests, answers and failures are exercised.
const http = require("http"), path = require("path"), ROOT = path.join(__dirname, "../..");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
const ID = "A".repeat(40), SECRET = "S".repeat(40), BASIC = "Basic " + Buffer.from(ID + ":" + SECRET).toString("base64");
const pp = { tx: [], calls: [], inv: [], tokens: 0, mode: "ok", sendFails: false };
const srv = http.createServer((req, res) => { let raw = ""; req.on("data", (d) => raw += d); req.on("end", () => {
  const url = req.url, body = raw && /json/.test(req.headers["content-type"] || "") ? JSON.parse(raw) : raw; pp.calls.push({ m: req.method, url, body, auth: req.headers.authorization });
  const out = (code, j) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(typeof j === "string" ? j : JSON.stringify(j)); };
  if (pp.mode === "down") return out(500, "<html>oops</html>");
  if (pp.mode === "hang") return;
  if (url === "/v1/oauth2/token") { if (req.headers.authorization !== BASIC || body !== "grant_type=client_credentials") return out(401, { error: "invalid_client", error_description: "Client Authentication failed" });
    pp.tokens++; return out(200, { access_token: "tok" + pp.tokens, expires_in: 32400 }); }
  if (!/^Bearer tok\d+$/.test(req.headers.authorization || "")) return out(401, { name: "AUTHENTICATION_FAILURE" });
  if (pp.mode === "expired" && req.headers.authorization === "Bearer tok1") return out(401, { name: "AUTHENTICATION_FAILURE" });
  if (req.method === "POST" && url === "/v2/invoicing/invoices") {
    if (pp.inv.some((i) => i.detail.invoice_number === body.detail.invoice_number)) return out(422, { name: "UNPROCESSABLE_ENTITY", details: [{ issue: "DUPLICATE_INVOICE_NUMBER" }] });
    const inv = Object.assign(JSON.parse(JSON.stringify(body)), { id: "INV2-" + (pp.inv.length + 1), status: "DRAFT" }); pp.inv.push(inv); return out(201, inv); }
  if (req.method === "POST" && url.indexOf("/v2/invoicing/search-invoices") === 0) return out(200, { items: pp.inv.filter((i) => i.detail.invoice_number === body.invoice_number) });
  const m = /^\/v2\/invoicing\/invoices\/([^/?]+)(?:\/(send|remind|cancel))?/.exec(url), inv = m && pp.inv.find((i) => i.id === decodeURIComponent(m[1]));
  if (m && !inv) return out(404, { name: "RESOURCE_NOT_FOUND" });
  if (inv && m[2] === "send") { if (pp.sendFails) return out(500, { name: "INTERNAL_SERVER_ERROR" }); inv.status = "SENT"; inv.detail.metadata = { recipient_view_url: "https://www.paypal.com/invoice/p/#" + inv.id }; inv.sentWith = body; return out(200, { href: "x" }); }
  if (inv && m[2] === "remind") { inv.reminded = (inv.reminded || 0) + 1; return out(204, ""); }
  if (inv && m[2] === "cancel") { inv.status = "CANCELLED"; return out(204, ""); }
  if (inv && req.method === "GET") return out(200, inv);
  if (req.method === "GET" && url.indexOf("/v1/reporting/transactions?") === 0) { if (pp.noSearch) return out(403, { name: "NOT_AUTHORIZED", message: "Authorization failed due to insufficient permissions." });
    const pg = +new URL(url, "http://x").searchParams.get("page"); return out(200, { total_pages: pp.tx.length || 1, page: pg, transaction_details: pp.tx[pg - 1] || [] }); }
  if (req.method === "GET" && url.indexOf("/v2/invoicing/invoices?") === 0) return out(200, { items: pp.inv.slice(0, 1), total_items: pp.inv.length });
  out(404, { name: "nope" }); }); });
// a pool that keeps rows in memory and understands the statements _paypal.js uses
const rows = new Map(), pool = { query: async (sql, a) => {
  if (/^select data from docs/.test(sql)) { const r = rows.get(a[0] + "\n" + a[1]); return { rows: r ? [{ data: r.data }] : [] }; }
  if (/^insert into docs/.test(sql)) { rows.set(a[0] + "\n" + a[1], { data: JSON.parse(a[2]) }); return { rows: [] }; }
  if (/^delete from docs/.test(sql)) { rows.delete(a[0] + "\n" + a[1]); return { rows: [] }; }
  if (/^select id, data from docs/.test(sql)) return { rows: [...rows].filter(([k]) => k.indexOf(a[0] + "\n") === 0 && k.indexOf("|") > 0).map(([k, r]) => ({ id: k.split("\n")[1], data: r.data })) };
  throw new Error("pool: " + sql); } };
const forget = () => { const k = "pp:tutor1\nchecked"; rows.delete(k); };
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  process.env.PAYPAL_API = "http://127.0.0.1:" + srv.address().port + "/"; process.env.PAYPAL_CLIENT_ID = ID; process.env.PAYPAL_SECRET = SECRET; delete process.env.PAYPAL_FAKE; delete process.env.VERCEL;
  const P = require(ROOT + "/api/_paypal.js"), me = "tutor1";
  const c = (over) => Object.assign({ sid: "s1", key: "2026-12-04|x1", amount: 37.5, mins: 50, what: "Mandarin class", when: "Friday 4 December", tutor: "Joyce", s: { name: "  Bill   Smith " }, st: {} }, over);

  ok("PayPal counts as connected with both keys, not with one missing", P.paypalOn() === true && (() => { const k = process.env.PAYPAL_SECRET; process.env.PAYPAL_SECRET = ""; const off = P.paypalOn(); process.env.PAYPAL_SECRET = k; return off === false; })());

  // ---- one request: made, then sent by PayPal, with the details right
  const one = await P.request(pool, me, c(), "bill@example.com", "2026-12-05");
  const inv1 = pp.inv[0];
  ok("a request is made and PayPal is told to send it", pp.inv.length === 1 && inv1.status === "SENT" && inv1.sentWith.send_to_recipient === true && inv1.sentWith.send_to_invoicer === false, inv1 && inv1.status);
  ok("it goes to the student's PayPal email, made out to their name", inv1.primary_recipients[0].billing_info.email_address === "bill@example.com" && inv1.primary_recipients[0].billing_info.name.given_name === "Bill" && inv1.primary_recipients[0].billing_info.name.surname === "Smith", inv1.primary_recipients);
  ok("the amount is exact, in dollars, with no tip and no part payment", inv1.items[0].unit_amount.value === "37.50" && inv1.items[0].unit_amount.currency_code === "USD" && inv1.detail.currency_code === "USD" && inv1.configuration.allow_tip === false && inv1.configuration.partial_payment.allow_partial_payment === false, inv1.items);
  ok("it says which class it is for", inv1.items[0].name === "Mandarin class" && /Friday 4 December \(50 minutes\)/.test(inv1.items[0].description), inv1.items[0]);
  ok("it is due a week later unless the tutor says otherwise", inv1.detail.invoice_date === "2026-12-05" && inv1.detail.payment_term.due_date === "2026-12-12", inv1.detail);
  ok("the link to the request is kept", one.url === "https://www.paypal.com/invoice/p/#INV2-1" && (await P.sent(pool, me, "s1", "2026-12-04|x1")).url === one.url, one);
  ok("the keys are only ever sent to get a token", pp.calls.filter((x) => x.auth === BASIC).every((x) => x.url === "/v1/oauth2/token"));
  ok("one token serves several calls", pp.tokens === 1, pp.tokens);
  ok("with no Write back page, the note is just thanks", inv1.detail.note === "Thank you, Joyce.", inv1.detail.note);

  // ---- the same class twice never makes a second request
  const again = await P.request(pool, me, c(), "bill@example.com", "2026-12-05");
  ok("asking again for the same class finds the request already sent, and sends nothing new", pp.inv.length === 1 && again.id === one.id && !pp.calls.slice(-3).some((x) => /\/send$/.test(x.url)), pp.inv.length);

  // ---- PayPal made the draft but failed to send it: the next try sends that same draft
  pp.sendFails = true; let e = null;
  try { await P.request(pool, me, c({ key: "2026-12-07|x2" }), "bill@example.com", "2026-12-08"); } catch (x) { e = x; }
  ok("a failed send is a PayPal error, and nothing is kept", e && e.paypal && e.status === 500 && !(await P.sent(pool, me, "s1", "2026-12-07|x2")), e && e.message);
  pp.sendFails = false;
  const retry = await P.request(pool, me, c({ key: "2026-12-07|x2" }), "bill@example.com", "2026-12-08");
  ok("the retry sends the draft the first try left, rather than making another", pp.inv.length === 2 && retry.id === "INV2-2" && pp.inv[1].status === "SENT", pp.inv.map((i) => i.status));

  // ---- reminders and cancelling
  await P.remind(pool, me, "s1", "2026-12-04|x1");
  ok("a reminder is sent by PayPal, for the same request", pp.inv[0].reminded === 1);
  e = null; try { await P.remind(pool, me, "s1", "nothing|here"); } catch (x) { e = x; }
  ok("a reminder for a class PayPal never had is refused", e && e.paypal && e.status === 404);
  let r = await P.cancel(pool, me, "s1", "2026-12-07|x2");
  ok("cancelling cancels it in PayPal and forgets it here", r.cancelled && pp.inv[1].status === "CANCELLED" && !(await P.sent(pool, me, "s1", "2026-12-07|x2")), r);
  const fresh = await P.request(pool, me, c({ key: "2026-12-07|x2" }), "bill@example.com", "2026-12-09");
  ok("after a cancel, asking again sends a new request under the next number", pp.inv.length === 3 && fresh.number === retry.number + "-2" && pp.inv[2].status === "SENT", fresh);

  // ---- paid
  forget(); let paid = await P.paid(pool, me);
  ok("nothing is paid until PayPal says so", Object.keys(paid).length === 0, paid);
  pp.inv[0].status = "PAID"; paid = await P.paid(pool, me);
  ok("PayPal isn't asked again within 20 minutes", Object.keys(paid).length === 0, paid);
  forget(); paid = await P.paid(pool, me);
  ok("once PayPal says paid, the class shows as paid with its amount", paid["s1|2026-12-04|x1"] && paid["s1|2026-12-04|x1"].amt === 37.5 && Object.keys(paid).length === 1, paid);
  pp.inv[2].status = "MARKED_AS_PAID"; forget(); paid = await P.paid(pool, me);
  ok("one marked paid in PayPal by hand counts too", !!paid["s1|2026-12-07|x2"], paid);
  r = await P.cancel(pool, me, "s1", "2026-12-04|x1");
  ok("a paid request is never cancelled", r.paid === true && pp.inv[0].status === "PAID", r);

  // ---- failures
  pp.mode = "down"; e = null;
  try { await P.request(pool, me, c({ key: "z|1" }), "bill@example.com", "2026-12-05"); } catch (x) { e = x; }
  ok("when PayPal is down, sending fails as a PayPal error and keeps nothing", e && e.paypal && e.status === 500 && !(await P.sent(pool, me, "s1", "z|1")), e && e.message);
  forget(); pp.inv[1].status = "SENT"; rows.set("pp:tutor1\ns1|2026-12-07|x2", { data: { inv: "INV2-2", number: "x", cents: 100, made: "2026-12-09" } });
  paid = await P.paid(pool, me);
  ok("PayPal being down doesn't break the paid check; what is known stays known", !!paid["s1|2026-12-04|x1"], paid);
  pp.mode = "ok"; process.env.PAYPAL_SECRET = "W".repeat(40); e = null;
  try { await P.request(pool, me, c({ key: "z|2" }), "bill@example.com", "2026-12-05"); } catch (x) { e = x; }
  ok("wrong keys are reported plainly", e && e.paypal && e.status === 401 && /didn't accept/.test(e.why), e && e.why);
  process.env.PAYPAL_SECRET = SECRET;
  pp.mode = "expired"; const before = pp.tokens;
  await P.remind(pool, me, "s1", "2026-12-07|x2");
  ok("a token PayPal stops accepting early is replaced once, and the call goes through", pp.tokens === before + 1, pp.tokens - before);
  pp.mode = "hang"; e = null; const t0 = Date.now();
  try { await P.remind(pool, me, "s1", "2026-12-07|x2"); } catch (x) { e = x; }
  ok("no answer at all is a PayPal failure too, not a crash", e && e.paypal && e.status === 0 && Date.now() - t0 < 20000, e && e.message);
  pp.mode = "ok";
  const chk = await P.check();
  ok("the check says whether PayPal answers, without showing the keys", chk.token.ok && chk.invoices.ok && !JSON.stringify(chk).includes(SECRET) && !JSON.stringify(chk).includes(ID), chk);

  // ---- the Write back page in the note (last, so it doesn't move the requests counted above)
  pp.mode = "ok";
  await P.request(pool, me, c({ key: "talk|1", talk: "https://kewai.app/m#abcdefghijklmnopqrstuvwx" }), "bill@example.com", "2026-12-05");
  ok("the note points to the Write back page when there is one", pp.inv[pp.inv.length - 1].detail.note === "Thank you, Joyce. Questions? Write to Joyce here: https://kewai.app/m#abcdefghijklmnopqrstuvwx", pp.inv[pp.inv.length - 1].detail.note);
  await P.request(pool, me, c({ key: "talk|2", talk: "javascript:alert(1)" }), "bill@example.com", "2026-12-05");
  ok("anything that isn't a web address is left out of the note", pp.inv[pp.inv.length - 1].detail.note === "Thank you, Joyce.", pp.inv[pp.inv.length - 1].detail.note);
  // payments received, for students who pay ahead
  pp.mode = "ok"; pp.sendFails = false; const T = (id, v, o, who) => ({ transaction_info: Object.assign({ transaction_id: id, transaction_event_code: "T0000", transaction_status: "S", transaction_initiation_date: "2026-12-17T03:10:00+0000", transaction_amount: { currency_code: "USD", value: v }, fee_amount: { currency_code: "USD", value: "-2.82" } }, o), payer_info: Object.assign({ account_id: "PAYER1BILL", email_address: "bill@example.com", payer_name: { given_name: "Bill", surname: "Smith", alternate_full_name: "Bill Smith" } }, who) });
  const askAfresh = () => rows.delete("pp:tutor1\nreceived");
  pp.tx = [[T("TX00000001", "80.00"), T("TX00000002", "-25.00", { transaction_event_code: "T0400" }), T("TX00000003", "50.00", { invoice_id: "K0123456789" }), T("TX00000004", "40.00", { transaction_amount: { currency_code: "EUR", value: "40.00" } }), T("TX00000005", "30.00", { transaction_status: "P" })], [T("TX00000006", "60.00", { transaction_initiation_date: "2026-12-10T03:10:00+0000" }), T("TX00000001", "80.00")]];
  let rc = await P.received(pool, me);
  ok("payments in are listed, newest first, across pages; money out, other currencies, pending ones, kewai's own requests and repeats are not", rc.received.map((x) => x.id).join() === "TX00000001,TX00000006" && !rc.need, rc);
  ok("the amount is what was sent, before PayPal's fee, with who sent it", rc.received[0].amt === 80 && rc.received[0].name === "Bill Smith" && rc.received[0].email === "bill@example.com" && rc.received[0].payer === "PAYER1BILL", rc.received[0]);
  let n0 = pp.calls.length; await P.received(pool, me); ok("PayPal isn't asked again straight away", pp.calls.length === n0);
  pp.mode = "down"; rows.get("pp:tutor1\nreceived").data.at = "2020-01-01T00:00:00Z"; rc = await P.received(pool, me); ok("with PayPal down, the last answer stands", rc.received.length === 2, rc); pp.mode = "ok";
  askAfresh(); pp.noSearch = true; rc = await P.received(pool, me); ok("without Transaction Search, it says so instead of failing", rc.need === "permission" && !rc.received.length, rc);
  pp.noSearch = false; const tk = pp.tokens; askAfresh(); rc = await P.received(pool, me); ok("once it is switched on, a fresh token is used and the payments come", rc.received.length === 2 && pp.tokens === tk + 1, [rc, pp.tokens, tk]);

  console.log(pass + " passed, " + fail + " failed");
  srv.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("crash", e); process.exit(1); });
