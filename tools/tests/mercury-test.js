// Mercury invoices, run against a small stand-in for Mercury's API on this machine, so the real requests, answers and failures are exercised.
const http = require("http"), path = require("path"), ROOT = path.join(__dirname, "../..");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
const bank = { calls: [], invoices: [], customers: 0, book: [], mode: "ok", accounts: [{ id: "sav", kind: "savings", status: "active" }, { id: "old", kind: "checking", status: "closed" }, { id: "chk", kind: "checking", status: "active" }] };
const srv = http.createServer((req, res) => { let raw = ""; req.on("data", (d) => raw += d); req.on("end", () => {
  const body = raw ? JSON.parse(raw) : null, url = req.url.replace(/^\/api\/v1/, ""); bank.calls.push({ m: req.method, url, body, auth: req.headers.authorization });
  const out = (code, j) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(typeof j === "string" ? j : JSON.stringify(j)); };
  if (bank.mode === "down") return out(500, "<html>oops</html>");
  if (bank.mode === "hang") return;                                           // never answers
  if (req.headers.authorization !== "Bearer secret-token:" + "k".repeat(30)) return out(401, { message: "No matching token found" });
  if (req.method === "GET" && url === "/accounts") return out(200, { accounts: bank.accounts });
  const book = (bank.book || []).concat(bank.known || []);                 // both tests' lists of customers Mercury already has
  if (req.method === "GET" && url.indexOf("/ar/customers") === 0) return bank.mode === "nolist" ? out(403, { errors: { message: "scope" } }) : out(200, { customers: book, page: {} });
  if (req.method === "POST" && url.indexOf("/ar/customers") === 0 && book.some((x) => !x.deletedAt && x.name === body.name && x.email === body.email)) return out(400, { errors: { message: "A customer with this email and name already exists for this organization." } });
  if (req.method === "POST" && url === "/ar/customers") return bank.mode === "nocust" ? out(403, { errors: { message: "scope" } }) : out(200, { id: "c" + (++bank.customers), name: body.name, email: body.email });
  if (req.method === "POST" && url.indexOf("/ar/customers/") === 0) return bank.mode === "pending" ? out(400, { errors: { message: "Customer has invoices with pending payments" } }) : out(200, { id: url.split("/")[3], name: body.name, email: body.email });
  if (req.method === "POST" && url === "/ar/invoices") { if (bank.mode === "nocard" && body.creditCardEnabled) return out(400, { errors: { message: "Stripe account is not connected" } });
    if (bank.invoices.some((i) => i.invoiceNumber === body.invoiceNumber)) return out(400, { errors: { message: "Invoice number already exists" } });
    const inv = { id: "i" + (bank.invoices.length + 1), slug: "slug" + (bank.invoices.length + 1), status: "Unpaid", invoiceNumber: body.invoiceNumber }; bank.invoices.push(inv); return out(200, inv); }
  const one = /^\/ar\/invoices\/([^/?]+)(\/cancel)?$/.exec(url), it = one && bank.invoices.find((i) => i.id === decodeURIComponent(one[1]));
  if (one && !it) return out(404, { errors: { message: "invoiceId not found" } });
  if (one && req.method === "POST" && one[2]) { if (it.status !== "Unpaid") return out(400, { errors: { message: "Only unpaid invoices can be canceled" } }); it.status = "Cancelled"; return out(200, {}); }
  if (one && req.method === "GET") return out(200, it);
  if (req.method === "GET" && url.indexOf("/ar/invoices") === 0) return out(200, { invoices: bank.invoices, page: {} });
  out(404, { message: "nope" }); }); });
// a pool that keeps rows in memory and understands the three statements _mercury.js uses
const rows = new Map(), pool = { query: async (sql, a) => {
  if (/^select data from docs/.test(sql)) { const r = rows.get(a[0] + "\n" + a[1]); return { rows: r ? [{ data: r.data }] : [] }; }
  if (/^insert into docs/.test(sql)) { rows.set(a[0] + "\n" + a[1], { data: JSON.parse(a[2]), at: Date.now() }); return { rows: [] }; }
  if (/^select id, data from docs/.test(sql)) return { rows: [...rows].filter(([k]) => k.indexOf(a[0] + "\n") === 0 && k.indexOf("|") > 0).map(([k, r]) => ({ id: k.split("\n")[1], data: r.data })) };
  if (/^delete from docs/.test(sql)) { rows.delete(a[0] + "\n" + a[1]); return { rows: [] }; }
  throw new Error("pool: " + sql); } };
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  process.env.MERCURY_API = "http://127.0.0.1:" + srv.address().port + "/api/v1/"; process.env.MERCURY_KEY = "k".repeat(30); delete process.env.MERCURY_FAKE; delete process.env.FIXIE_URL; delete process.env.MERCURY_ACCOUNT;
  const M = require(ROOT + "/api/_mercury.js"), me = "tutor1";
  const c = (over) => Object.assign({ sid: "s1", key: "2026-12-04|x1", amount: 37.5, mins: 50, what: "Mandarin class", when: "Friday 4 December", s: { name: "  Ana   Lee " }, st: {} }, over);
  ok("Mercury counts as connected when a key is set, not when it is missing", M.mercuryOn() === true && (() => { const k = process.env.MERCURY_KEY; process.env.MERCURY_KEY = ""; const off = M.mercuryOn(); process.env.MERCURY_KEY = k; return off === false; })());

  const one = await M.invoice(pool, me, c(), "ana@example.com", "2026-12-06"), sent = bank.calls.filter((x) => x.url === "/ar/invoices" && x.m === "POST")[0].body;
  ok("the invoice pays into the open checking account, not savings or a closed one", sent.destinationAccountId === "chk", sent.destinationAccountId);
  ok("it carries the class, the amount, and a due date a week on", sent.lineItems.length === 1 && sent.lineItems[0].unitPrice === 37.5 && sent.lineItems[0].quantity === 1 && /Mandarin class, Friday 4 December \(50 minutes\)/.test(sent.lineItems[0].name) && sent.invoiceDate === "2026-12-06" && sent.dueDate === "2026-12-13" && sent.sendEmailOption === "SendNow", sent);
  ok("the customer is the student, with a tidy name", bank.calls.find((x) => x.url === "/ar/customers").body.name === "Ana Lee" && bank.calls.find((x) => x.url === "/ar/customers").body.email === "ana@example.com");
  ok("what Mercury gave back is kept, for the link and the paid check", one.slug === "slug1" && (await M.payPage(pool, me, "s1", "2026-12-04|x1")) === "https://app.mercury.com/pay/slug1", one);
  const n = bank.calls.length; await M.invoice(pool, me, c({ key: "2026-12-05|x2" }), "ana@example.com", "2026-12-06");
  ok("a second invoice reuses the account and the customer", bank.calls.length === n + 1 && bank.customers === 1, bank.calls.slice(n).map((x) => x.m + " " + x.url));
  await M.invoice(pool, me, c({ key: "2026-12-06|x3" }), "new@example.com", "2026-12-06");
  ok("a changed email makes a new customer", bank.customers === 2);
  const custs = () => bank.calls.filter((x) => x.m === "POST" && x.url.indexOf("/ar/customers") === 0), last = () => custs()[custs().length - 1];
  let cn = custs().length; await M.invoice(pool, me, c({ key: "n|1", bill: { name: "  Ana Maria  Lee Ltd " } }), "new@example.com", "2026-12-06");
  ok("a name given for invoices renames the customer Mercury has, without resending old invoices", custs().length === cn + 1 && bank.customers === 2 && last().url === "/ar/customers/c2" && last().body.name === "Ana Maria Lee Ltd" && last().body.email === "new@example.com" && last().body.resendOpenInvoices === false, last());
  cn = custs().length; await M.invoice(pool, me, c({ key: "n|2", bill: { name: "Ana Maria Lee Ltd" } }), "new@example.com", "2026-12-06");
  ok("the same name again asks nothing of Mercury about the customer", custs().length === cn);
  bank.mode = "pending"; await M.invoice(pool, me, c({ key: "n|3", bill: { name: "Lee Holdings" } }), "new@example.com", "2026-12-06"); bank.mode = "ok";
  ok("when Mercury won't rename (a payment is on its way), a new customer carries the new name", bank.customers === 3 && last().url === "/ar/customers" && last().body.name === "Lee Holdings", last());
  cn = custs().length; await M.invoice(pool, me, c({ key: "n|4", bill: { name: "" } }), "new@example.com", "2026-12-06");
  ok("clearing the name goes back to the student's own", custs().length === cn + 1 && last().body.name === "Ana Lee", last());
  await M.invoice(pool, me, c({ sid: "s7", key: "n|5", bill: { name: "Bo Chen" } }), "bo@example.com", "2026-12-06");
  ok("a new student's first invoice is made out to the name for invoices", last().url === "/ar/customers" && last().body.name === "Bo Chen", last());
  // a customer Mercury already has under that name and email, made by hand or by an earlier try
  bank.book = [{ id: "gone", name: "Dan Petra", email: "dan@example.com", deletedAt: "2026-12-01T00:00:00Z" }, { id: "other", name: "Dan", email: "dan@example.com" }, { id: "hand", name: "Dan Petra", email: "dan@example.com" }];
  const inv = () => bank.calls.filter((x) => x.m === "POST" && x.url === "/ar/invoices").pop().body;
  await M.invoice(pool, me, c({ sid: "s8", key: "x|1", s: { name: "Dan" } }), "dan@example.com", "2026-12-06").catch((x) => x);
  ok("a customer Mercury already has is used, not refused", inv().customerId === "other", inv());
  await M.invoice(pool, me, c({ sid: "s8", key: "x|2", s: { name: "Dan" }, bill: { name: "Dan Petra" } }), "dan@example.com", "2026-12-06").catch((x) => x);
  ok("a new name that another customer already carries switches to that customer, not a deleted one", inv().customerId === "hand", inv());
  cn = bank.calls.length; await M.invoice(pool, me, c({ sid: "s8", key: "x|3", s: { name: "Dan" }, bill: { name: "Dan Petra" } }), "dan@example.com", "2026-12-06");
  ok("and is remembered, so the next invoice asks nothing about the customer", bank.calls.length === cn + 1 && inv().customerId === "hand");
  bank.mode = "nolist"; let no = null; try { await M.invoice(pool, me, c({ sid: "s10", key: "x|4", s: { name: "Dan" } }), "dan@example.com", "2026-12-06"); } catch (x) { no = x; } bank.mode = "ok"; bank.book = [];
  ok("if it can't be looked up, Mercury's own reason is what is shown", no && no.status === 400 && /already exists/.test(no.why), no && no.why);
  ok("an invoice can be paid by card or from a bank account", sent.creditCardEnabled === true && sent.achDebitEnabled === true, sent);
  bank.mode = "nocard"; const plain = await M.invoice(pool, me, c({ key: "card|1" }), "new@example.com", "2026-12-06"); bank.mode = "ok";
  ok("when Mercury won't take cards, the invoice still goes out, for bank payment", !!plain.id && bank.calls[bank.calls.length - 1].body.creditCardEnabled === false && bank.calls[bank.calls.length - 1].body.invoiceNumber === plain.number, plain);
  const days = async (v) => { await M.invoice(pool, me, c({ key: "d" + Math.random() + "|x", st: { invDays: v } }), "new@example.com", "2026-12-06"); return bank.calls[bank.calls.length - 1].body.dueDate; };
  ok("the due date follows the setting, and odd settings fall back to a week", (await days("0")) === "2026-12-06" && (await days(30)) === "2027-01-05" && (await days("")) === "2026-12-13" && (await days("abc")) === "2026-12-13" && (await days(-5)) === "2026-12-13" && (await days(9999)) === "2027-03-06", [await days("abc")]);

  let e = null; const nInv = bank.invoices.length, again = await M.invoice(pool, me, c(), "ana@example.com", "2026-12-06");
  ok("sending the very same invoice again makes no second one: the one Mercury has is it", bank.invoices.length === nInv && again.number === one.number && again.id === one.id && again.slug === one.slug, again);
  bank.invoices.find((i) => i.invoiceNumber === one.number).status = "Cancelled";
  const fresh = await M.invoice(pool, me, c(), "ana@example.com", "2026-12-06");
  ok("after that invoice is cancelled in Mercury, sending again really sends a new one, under the next number", bank.invoices.length === nInv + 1 && fresh.number === one.number + "-2" && fresh.id !== one.id && (await M.payPage(pool, me, "s1", "2026-12-04|x1")) === "https://app.mercury.com/pay/" + fresh.slug, fresh);
  bank.invoices.find((i) => i.invoiceNumber === fresh.number).status = "Cancelled";
  ok("and again after a second cancelling", (await M.invoice(pool, me, c(), "ana@example.com", "2026-12-06")).number === one.number + "-3");
  bank.invoices = bank.invoices.filter((i) => i.invoiceNumber.indexOf(one.number + "-") !== 0); bank.invoices.find((i) => i.invoiceNumber === one.number).status = "Unpaid";
  const other = await M.invoice(pool, me, c({ amount: 40 }), "ana@example.com", "2026-12-06").catch((x) => x);
  ok("the same class at a different amount is a different invoice", other && other.number && other.number !== one.number, other);
  ok("another tutor's invoice for the same class has its own number", (await M.invoice(pool, "tutor2", c(), "ana@example.com", "2026-12-06")).number !== one.number);

  // ---- a customer Mercury already has under this name and email (made by hand, or by an earlier try) is used, not refused
  bank.known = [{ id: "gone", name: "Evelyn Park", email: "mum@example.com", deletedAt: "2026-01-01T00:00:00Z" }, { id: "other", name: "Evelyn Park", email: "else@example.com" }, { id: "cEve", name: "Evelyn Park", email: "mum@example.com" }];
  const ev = await M.invoice(pool, me, c({ sid: "s4", key: "2026-12-14|e", s: { name: "Evelyn" }, bill: { name: "Evelyn Park" } }), "mum@example.com", "2026-12-14").catch((x) => x);
  const evPost = bank.calls.filter((x) => x.m === "POST" && x.url === "/ar/invoices").pop();
  ok("Mercury already has the customer: kewai uses that one and the invoice goes out", ev && ev.number && evPost.body.customerId === "cEve", ev && (ev.message || ev));
  bank.known = [{ id: "nope", name: "Someone Else", email: "mum@example.com" }];
  const ev2 = await M.invoice(pool, me, c({ sid: "s3", key: "2026-12-14|f", s: { name: "Evelyn" }, bill: { name: "Evelyn Park" } }), "mum@example.com", "2026-12-14").catch((x) => x);
  ok("a different person at the same email is never used in its place", ev2 && ev2.number && bank.calls.filter((x) => x.m === "POST" && x.url === "/ar/invoices").pop().body.customerId !== "nope", ev2 && (ev2.message || ev2));
  bank.known = []; for (const k of [...rows.keys()]) if (/\ns[34]\|/.test(k)) rows.delete(k);

  // ---- Undo: cancelling the invoice in Mercury
  const u = await M.invoice(pool, me, c({ sid: "s9", key: "2026-12-09|u" }), "eve@example.com", "2026-12-09"), uInv = () => bank.invoices.find((i) => i.id === u.id);
  let r = await M.cancel(pool, me, "s9", "2026-12-09|u");
  ok("Undo cancels the invoice in Mercury and forgets it here", r.cancelled && uInv().status === "Cancelled" && !(await M.sent(pool, me, "s9", "2026-12-09|u")) && bank.calls.some((x) => x.m === "POST" && x.url === "/ar/invoices/" + u.id + "/cancel"), r);
  const u2 = await M.invoice(pool, me, c({ sid: "s9", key: "2026-12-09|u" }), "eve@example.com", "2026-12-09");
  ok("after Undo, sending again writes a new invoice, under the next number", u2.id !== u.id && u2.number === u.number + "-2" && bank.invoices.find((i) => i.id === u2.id).status === "Unpaid", u2);
  ok("cancelling something never invoiced does nothing", (await M.cancel(pool, me, "s9", "nope|x")).none === true);
  bank.invoices.find((i) => i.id === u2.id).status = "Processing"; r = await M.cancel(pool, me, "s9", "2026-12-09|u");
  ok("an invoice whose payment is on its way is not cancelled", r.processing && bank.invoices.find((i) => i.id === u2.id).status === "Processing" && !!(await M.sent(pool, me, "s9", "2026-12-09|u")), r);
  bank.invoices.find((i) => i.id === u2.id).status = "Paid"; r = await M.cancel(pool, me, "s9", "2026-12-09|u");
  ok("a paid invoice is never cancelled, and is kept as paid", r.paid && bank.invoices.find((i) => i.id === u2.id).status === "Paid" && (await M.sent(pool, me, "s9", "2026-12-09|u")).paid === true, r);
  const u3 = await M.invoice(pool, me, c({ sid: "s8", key: "2026-12-09|v" }), "eve@example.com", "2026-12-09"); bank.invoices.find((i) => i.id === u3.id).status = "Cancelled";
  const nCancel = bank.calls.filter((x) => /\/cancel$/.test(x.url)).length; r = await M.cancel(pool, me, "s8", "2026-12-09|v");
  ok("one already cancelled in Mercury by hand just comes off the list", r.cancelled && bank.calls.filter((x) => /\/cancel$/.test(x.url)).length === nCancel, r);
  // Undo when Mercury can't or won't: nothing is forgotten here, so the tutor can try again
  const w = await M.invoice(pool, me, c({ sid: "s7", key: "2026-12-10|w" }), "eve@example.com", "2026-12-10"), wInv = () => bank.invoices.find((i) => i.id === w.id);
  bank.mode = "down"; let err = await M.cancel(pool, me, "s7", "2026-12-10|w").then(() => null, (x) => x); bank.mode = "ok";
  ok("Mercury down during Undo: a Mercury error, the invoice stays open and remembered", err && err.mercury && err.status === 500 && wInv().status === "Unpaid" && !!(await M.sent(pool, me, "s7", "2026-12-10|w")), err && err.message);
  bank.mode = "hang"; err = await M.cancel(pool, me, "s7", "2026-12-10|w").then(() => null, (x) => x); bank.mode = "ok";
  ok("Mercury silent during Undo: a Mercury error too, nothing forgotten", err && err.mercury && err.status === 0 && !!(await M.sent(pool, me, "s7", "2026-12-10|w")), err && err.message);
  const realKey = process.env.MERCURY_KEY; process.env.MERCURY_KEY = "x".repeat(30); err = await M.cancel(pool, me, "s7", "2026-12-10|w").then(() => null, (x) => x); process.env.MERCURY_KEY = realKey;
  ok("a refused key during Undo carries Mercury's reason, nothing forgotten", err && err.mercury && err.status === 401 && /No matching token/.test(err.why) && !!(await M.sent(pool, me, "s7", "2026-12-10|w")), err && err.why);
  r = await M.cancel(pool, me, "s7", "2026-12-10|w");
  ok("and once Mercury answers again, Undo goes through", r.cancelled && wInv().status === "Cancelled" && !(await M.sent(pool, me, "s7", "2026-12-10|w")), r);
  // an invoice kept from before ids were kept, or whose id Mercury no longer knows, is found by its number
  const x1 = await M.invoice(pool, me, c({ sid: "s6", key: "2026-12-11|x" }), "eve@example.com", "2026-12-11"), kept = await M.sent(pool, me, "s6", "2026-12-11|x");
  await pool.query("insert into docs", ["merc:" + me, "s6|2026-12-11|x", JSON.stringify(Object.assign({}, kept, { inv: "gone-id" }))]);
  r = await M.cancel(pool, me, "s6", "2026-12-11|x");
  ok("an id Mercury doesn't know: found by number and cancelled", r.cancelled && bank.invoices.find((i) => i.id === x1.id).status === "Cancelled", r);
  const x2 = await M.invoice(pool, me, c({ sid: "s6", key: "2026-12-12|y" }), "eve@example.com", "2026-12-12"), kept2 = await M.sent(pool, me, "s6", "2026-12-12|y");
  await pool.query("insert into docs", ["merc:" + me, "s6|2026-12-12|y", JSON.stringify({ number: kept2.number, slug: kept2.slug, cents: kept2.cents })]);
  r = await M.cancel(pool, me, "s6", "2026-12-12|y");
  ok("no id kept at all: found by number and cancelled", r.cancelled && bank.invoices.find((i) => i.id === x2.id).status === "Cancelled", r);
  await pool.query("insert into docs", ["merc:" + me, "s6|2026-12-13|z", JSON.stringify({ number: "KNOTHERE", cents: 100 })]);
  const nBefore = bank.calls.filter((x) => /\/cancel$/.test(x.url)).length; r = await M.cancel(pool, me, "s6", "2026-12-13|z");
  ok("a number Mercury has never heard of: nothing to cancel there, it just comes off", r.cancelled && bank.calls.filter((x) => /\/cancel$/.test(x.url)).length === nBefore && !(await M.sent(pool, me, "s6", "2026-12-13|z")), r);
  // marked paid here already (by the paid check): Mercury isn't even asked
  await pool.query("insert into docs", ["merc:" + me, "s6|2026-12-14|p", JSON.stringify({ inv: "i1", number: "KP", paid: true })]);
  const nCalls = bank.calls.length; r = await M.cancel(pool, me, "s6", "2026-12-14|p");
  ok("one kewai already knows is paid is kept as paid without asking Mercury", r.paid && bank.calls.length === nCalls, r);
  // two tutors: one tutor's Undo never touches the other's invoice for the same student and class
  const t2 = await M.invoice(pool, "tutor3", c({ sid: "s5", key: "2026-12-15|q" }), "eve@example.com", "2026-12-15");
  r = await M.cancel(pool, me, "s5", "2026-12-15|q");
  ok("another tutor's invoice is never cancelled", r.none && bank.invoices.find((i) => i.id === t2.id).status === "Unpaid", r);
  // the cancel call is exactly what Mercury documents: POST, no body, through the key
  const cc = bank.calls.filter((x) => /\/cancel$/.test(x.url));
  ok("cancel is a POST with no body, signed with the key", cc.length > 0 && cc.every((x) => x.m === "POST" && x.body === null && x.auth === "Bearer secret-token:" + "k".repeat(30)), cc);
  bank.invoices.find((i) => i.id === t2.id).status = "Cancelled";
  for (const k of [...rows.keys()]) if (/\ns[5-9]\|/.test(k) || k.indexOf("merc:tutor3") === 0) rows.delete(k);
  for (const k of [...rows.keys()]) if (/\ns[89]\|/.test(k)) rows.delete(k);
  bank.invoices.filter((i) => i.id === u.id || i.id === u2.id || i.id === u3.id).forEach((i) => { i.status = "Cancelled"; });

  ok("nothing is paid yet", JSON.stringify(await M.paid(pool, me)) === "{}");
  bank.invoices.find((i) => i.invoiceNumber === other.number).status = "Paid"; bank.invoices[1].status = "Cancelled"; const before = bank.calls.length;
  ok("Mercury is not asked again within twenty minutes", JSON.stringify(await M.paid(pool, me)) === "{}" && bank.calls.length === before);
  rows.delete("merc:" + me + "\nchecked");
  const p = await M.paid(pool, me);
  ok("a paid invoice is reported for its class, with the amount, and only that one", Object.keys(p).length === 1 && p["s1|2026-12-04|x1"] && p["s1|2026-12-04|x1"].amt === 40 && /^\d{4}-\d\d-\d\d$/.test(p["s1|2026-12-04|x1"].at), p);
  ok("another tutor never sees it", JSON.stringify(await M.paid(pool, "tutor2")) === "{}");
  bank.mode = "down"; rows.delete("merc:" + me + "\nchecked");
  ok("when Mercury is down, what was already paid is still reported", Object.keys(await M.paid(pool, me)).length === 1);
  e = null; try { await M.invoice(pool, me, c({ key: "z|1" }), "ana@example.com", "2026-12-06"); } catch (x) { e = x; }
  ok("when Mercury is down, sending fails as a Mercury error and keeps nothing", e && e.mercury && e.status === 500 && !(await M.payPage(pool, me, "s1", "z|1")), e && e.message);
  bank.mode = "nocust"; e = null; try { await M.invoice(pool, me, c({ sid: "s9", key: "z|2" }), "x@example.com", "2026-12-06"); } catch (x) { e = x; }
  ok("a refusal carries Mercury's reason", e && e.mercury && e.status === 403 && e.why === "scope", e && e.why);
  bank.mode = "ok"; process.env.MERCURY_KEY = "w".repeat(30); e = null; try { await M.invoice(pool, me, c({ key: "z|3" }), "ana@example.com", "2026-12-06"); } catch (x) { e = x; }
  ok("a wrong key is reported as Mercury's refusal", e && e.mercury && e.status === 401 && /No matching token/.test(e.why), e && e.why);
  const chk = await M.check();
  ok("the connection check tells of the key only its shape", chk.key.length === 30 && chk.accounts.ok === false && JSON.stringify(chk).indexOf("w".repeat(30)) < 0, chk);
  ok("the key never appears in an error", !bank.calls.some(() => false) && !(e.message + e.why).includes("w".repeat(30)));
  process.env.MERCURY_KEY = "k".repeat(30); await new Promise((r) => { srv.closeAllConnections && srv.closeAllConnections(); srv.close(r); });
  e = null; try { await M.invoice(pool, me, c({ key: "z|4" }), "ana@example.com", "2026-12-06"); } catch (x) { e = x; }
  ok("no answer at all is a Mercury failure too, not a crash", e && e.mercury && e.status === 0, e && e.message);
  rows.delete("merc:" + me + "\nchecked");
  ok("and the paid check still answers with what it knows", Object.keys(await M.paid(pool, me)).length === 1);
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
