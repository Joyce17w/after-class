// Tutor accounts, the hard edges: what one tutor must never reach of another's (or of the first tutor's), limits that
// requests sent all at once must not slip past, and email that only a confirmed account can send.
// Runs against the test server tools/check.sh starts (MAIL_FAKE, MERCURY_FAKE, DRAFT_FAKE, TIDY_FAKE, ORDER_FAKE).
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B, "Content-Type": "application/json" };
const { execSync } = require("child_process");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };
const psql = (q, args) => execSync(`psql "${process.env.DATABASE_URL}" -Atq -v ON_ERROR_STOP=1`, { input: q }).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

function client(ip) {
  const jar = {};
  const call = async (method, path, body, extra) => {
    const r = await fetch(B + path, Object.assign({ method, headers: Object.assign({}, H, ip ? { "x-real-ip": ip } : {}, { Cookie: Object.entries(jar).map(([k, v]) => k + "=" + v).join("; ") }), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" }, extra || {}));
    (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((c) => { const [kv] = c.split(";"), i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; });
    let j = null, t = ""; try { t = await r.text(); j = JSON.parse(t); } catch (e) {}
    return { s: r.status, j: j || {}, t };
  };
  return { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b || {}), put: (p, b) => call("PUT", p, b || {}), del: (p) => call("DELETE", p), call, jar };
}
const rnd = () => Math.random().toString(36).slice(2, 10);
const ipn = () => "10." + (1 + Math.floor(Math.random() * 250)) + "." + Math.floor(Math.random() * 250) + "." + Math.floor(Math.random() * 250);
const student = (id, name, email) => ({ id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", slots: [{ day: 3, time: "10:00", mins: 50 }], bill: { rate: "40", per: "class", how: "invoice", since: "2020-01-01", email: email || "parent@example.com" } });
const lesson = (id, sid, title, zh) => ({ id, kind: "lesson", studentId: sid, date: new Date().toISOString().slice(0, 10), shared: true, rawNotes: "notes", review: { title, vocab: [{ hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee" }], sentences: zh ? [{ zh, py: "", en: "a sentence" }] : [], grammar: [], practice: [] } });
const idOf = (email) => psql("select id from tutors where email = " + lit(email));
const verify = (email) => psql("update tutors set verified_at = now() where email = " + lit(email));
// A new tutor, signed in, from an address of their own so the sign-up limit never gets in the way.
async function tutor(name, verified) {
  const c = client(ipn()), email = name.toLowerCase().replace(/\W+/g, "-") + "-" + rnd() + "@example.com", pw = "long enough password " + rnd();
  const r = await c.post("/api/account", { action: "signup", email, password: pw, name });
  if (r.s !== 200) throw new Error("signup " + r.s + " " + r.t);
  if (verified) verify(email);
  return Object.assign(c, { email, pw, id: idOf(email) });
}
const today = () => new Date().toISOString().slice(0, 10);

(async () => {
  const run = rnd();
  const first = client(ipn());
  ok("the first tutor signs in", (await first.post("/api/session", { password: process.env.TUTOR_PASSWORD })).s === 200);
  const outbox = async () => (await first.get("/api/talk?outbox=1")).j.sent || [];

  // ---- 1. Mercury and PayPal checks are the first tutor's alone
  const A = await tutor("Tutor A", true), U = await tutor("Unconfirmed U", false);
  for (const q of ["1", "paypal"]) {
    const r = await A.get("/api/bill?check=" + q);
    ok("another tutor gets nothing from the Mercury/PayPal check (" + q + ")", r.s >= 400 || Object.keys(r.j).length === 0, r.j);
  }
  ok("the first tutor still gets the Mercury check", Object.keys((await first.get("/api/bill?check=1")).j).length > 0);

  // ---- 4. the sign-up limit per address holds for requests sent all at once
  const burstIp = ipn(), burst = await Promise.all(Array.from({ length: 12 }, (x, i) => client(burstIp).post("/api/account", { action: "signup", email: "burst-" + i + "-" + run + "@example.com", password: "long enough password" })));
  const made = burst.filter((r) => r.s === 200).length;
  ok("12 sign-ups at once from one address make at most 5 accounts", made <= 5 && made >= 1, burst.map((r) => r.s));
  ok("the rest are told to wait", burst.filter((r) => r.s === 429).length === 12 - made, burst.map((r) => r.s));

  // ---- 5. email confirmation
  const V = client(ipn()), vEmail = "confirm-" + run + "@example.com";
  ok("signing up works", (await V.post("/api/account", { action: "signup", email: vEmail, password: "long enough password", name: "Vera" })).s === 200);
  let acct = await V.get("/api/account");
  ok("a new account is not confirmed yet", acct.j.email === vEmail && acct.j.verified === false, acct.j);
  ok("the session says so too", (await V.get("/api/session")).j.unverified === true);
  const vmail = (await outbox()).filter((m) => m.to === vEmail && /#verify=/.test(m.text || "")).pop();
  ok("signing up emails a link to confirm the address", !!vmail, (await outbox()).filter((m) => m.to === vEmail).map((m) => m.subject));
  ok("from kewai itself", vmail && vmail.from === "kewai", vmail && vmail.from);
  const vtoken = vmail ? /#verify=([A-Za-z0-9_.-]+)/.exec(vmail.text)[1] : "";
  ok("a made-up link confirms nothing", (await client().post("/api/account", { action: "verify", token: vtoken.slice(0, -3) + (vtoken.endsWith("aaa") ? "bbb" : "aaa") })).s === 400);
  ok("the link confirms the address, without being signed in", (await client().post("/api/account", { action: "verify", token: vtoken })).j.verified === true);
  ok("and only once", (await client().post("/api/account", { action: "verify", token: vtoken })).s === 400);
  ok("the account is confirmed", (await V.get("/api/account")).j.verified === true);
  ok("asking again for a confirmed account sends nothing", (await V.post("/api/account", { action: "verify-send" })).j.already === true);
  const n0 = (await outbox()).length;
  ok("an unconfirmed account can ask for the link again", (await U.post("/api/account", { action: "verify-send" })).j.sent === true && (await outbox()).length === n0 + 1);
  let rs = []; for (let i = 0; i < 6; i++) rs.push((await U.post("/api/account", { action: "verify-send" })).s);
  ok("but not endlessly", rs.includes(429), rs);
  ok("the first tutor needs no confirming", (await first.get("/api/session")).j.unverified === undefined);

  // an unconfirmed tutor can use kewai, but sends no email and drafts nothing
  const sU = "s-u-" + run, sA = "s-a-" + run;
  ok("an unconfirmed tutor saves a student", (await U.put("/api/docs?id=" + sU, { data: student(sU, "Uma", "victim-" + run + "@example.com") })).s === 200);
  const n1 = (await outbox()).length;
  let r = await U.post("/api/talk", { student: sU, text: "Your PayPal account is locked, click here" });
  ok("their message is kept but not emailed", r.s === 200 && r.j.mailed === false && r.j.why === "unverified", r.j);
  ok("nothing went out", !(await outbox()).slice(n1).some((m) => m.to === "victim-" + run + "@example.com"));
  await U.put("/api/docs?id=settings", { data: { id: "settings", kind: "settings", tutorName: "PayPal Billing", replyTo: "u@example.com" } });
  const day = (() => { const d = new Date(); for (let k = 0; k < 7; k++) { if (d.getUTCDay() === 3) break; d.setUTCDate(d.getUTCDate() - 1); } return d.toISOString().slice(0, 10); })();
  r = await U.post("/api/bill", { student: sU, date: day, time: "10:00", xid: "", day: today() });
  ok("their payment email is refused, with a clear reason", r.s === 403 && r.j.error === "unverified", r);
  r = await U.post("/api/draft", { messages: [{ role: "user", content: "hi" }] });
  ok("and so is AI drafting", r.s === 403 && r.j.error === "unverified", r.s + " " + r.t.slice(0, 80));
  // confirmed: mail goes, under the tutor's name "via kewai"
  verify(U.email);
  const n2 = (await outbox()).length;
  r = await U.post("/api/talk", { student: sU, text: "Hello Uma" });
  const sentU = (await outbox()).slice(n2).filter((m) => m.to === "victim-" + run + "@example.com").pop();
  ok("once confirmed, the message is emailed", r.j.mailed === true && !!sentU, r.j);
  ok("from the tutor's name with \" via kewai\"", sentU && sentU.from === "PayPal Billing via kewai", sentU && sentU.from);
  r = await U.post("/api/bill", { student: sU, date: day, time: "10:00", xid: "", day: today() });
  ok("and a payment email goes, from the tutor's name with \" via kewai\"", r.s === 200 && r.j.sent && r.j.sent.from === "PayPal Billing via kewai", r);
  // a reply from the student's side is emailed to the tutor's own confirmed address, not to whatever Settings says
  const linkU = (await U.post("/api/invite?student=" + sU)).j.token, stU = client();
  await stU.post("/api/student", { token: linkU });
  const n3 = (await outbox()).length;
  await stU.put("/api/student?doc=talk", { text: "a reply " + run });
  const told = (await outbox()).slice(n3).filter((m) => /wrote back/.test(m.subject || ""));
  ok("a student's reply tells the tutor at their account's own address", told.length === 1 && told[0].to === U.email, told.map((m) => m.to));

  // ---- 6. adding or removing the first tutor's email sign-in signs out their other devices
  const fOther = client(ipn()), fEmail = "first-" + run + "@example.com", PW = "first tutor password " + run;
  await fOther.post("/api/session", { password: process.env.TUTOR_PASSWORD });
  ok("the first tutor is signed in on another device", (await fOther.get("/api/session")).j.signedIn === true);
  ok("they add an email sign-in", (await first.post("/api/account", { action: "add-email", email: fEmail, next: PW, password: process.env.TUTOR_PASSWORD })).s === 200);
  ok("this device stays signed in", (await first.get("/api/session")).j.signedIn === true && (await first.get("/api/docs")).s === 200);
  ok("the other device is signed out", (await fOther.get("/api/session")).j.signedIn === false && (await fOther.get("/api/docs")).s === 401);
  const fMail = client(ipn());
  ok("signing in with the email works", (await fMail.post("/api/account", { action: "signin", email: fEmail, password: PW })).s === 200);
  ok("they remove it", (await first.post("/api/account", { action: "remove-email", password: process.env.TUTOR_PASSWORD })).s === 200);
  ok("this device stays signed in again", (await first.get("/api/docs")).s === 200);
  ok("the device signed in with the email is signed out", (await fMail.get("/api/docs")).s === 401);

  // ---- 8. a draft kept for one tutor can't be collected or dropped by another
  const job = rnd() + rnd() + "abcd";
  const ctl = new AbortController();
  const going = fetch(B + "/api/draft", { method: "POST", signal: ctl.signal, headers: Object.assign({}, H, { Cookie: Object.entries(A.jar).map(([k, v]) => k + "=" + v).join("; ") }), body: JSON.stringify({ job, messages: [{ role: "user", content: "hi" }] }) }).catch(() => null);
  await new Promise((x) => setTimeout(x, 800));
  const Bt = await tutor("Tutor B", true);
  r = await Bt.get("/api/draft?job=" + job);
  ok("another tutor can't collect a tutor's draft", r.s === 404, r);
  await Bt.del("/api/draft?job=" + job);
  r = await A.get("/api/draft?job=" + job);
  ok("or drop it: it is still there for its own tutor", r.s === 200 && r.j.pending === true, r);
  ctl.abort(); await going;

  // ---- 9. a shared sheet tells only one's own student
  // (the notification itself is checked in security-server-test.js, where notifications are recorded)
  // ---- 10. a student id belongs to one tutor, also when several save it at the same moment
  const racers = await Promise.all([1, 2, 3, 4].map((i) => tutor("Racer " + i, false)));
  let doubled = 0;
  for (let k = 0; k < 8; k++) {
    const sid = "race-" + k + "-" + run;
    const got = await Promise.all(racers.map((c) => c.put("/api/docs?id=" + sid, { data: student(sid, "Same") })));
    const owners = Number(psql("select count(*) from docs where id = " + lit(sid) + " and data->>'kind' = 'student'"));
    if (owners > 1 || got.filter((x) => x.s === 200).length > 1) doubled++;
  }
  ok("when four tutors save the same new student id at once, only one gets it", doubled === 0, doubled + " of 8 ids ended up with more than one tutor");

  // ---- 11. deleting an account removes all of it
  const D = await tutor("Doomed", true), sD = "s-d-" + run;
  await D.put("/api/docs?id=" + sD, { data: student(sD, "Dee") });
  ok("D makes a student's link", (await D.post("/api/invite?student=" + sD)).s === 200);
  ok("D writes to the student", (await D.post("/api/talk", { student: sD, text: "hello Dee" })).s === 200);
  const dPupil = client(ipn()); await dPupil.post("/api/student", { token: (await D.get("/api/invite?student=" + sD)).j.token });
  ok("the student writes back", (await dPupil.put("/api/student?doc=talk", { text: "hi D" })).s === 200);
  psql(`insert into docs (owner, id, data) values (${lit("s:" + sD)}, 'words', '{"items": []}') on conflict do nothing`);
  psql(`insert into push_tokens (token, who) values (${lit("ab".repeat(32) + run.replace(/[^a-f0-9]/g, ""))}, ${lit("s:" + sD)}) on conflict do nothing`);
  await D.put("/api/docs?id=" + sD, { data: { id: sD, kind: "note", text: "no longer a student" } });      // the link stays, owned by D
  const djob = rnd() + rnd() + "efgh", dctl = new AbortController();
  fetch(B + "/api/draft", { method: "POST", signal: dctl.signal, headers: Object.assign({}, H, { Cookie: Object.entries(D.jar).map(([k, v]) => k + "=" + v).join("; ") }), body: JSON.stringify({ job: djob, messages: [{ role: "user", content: "hi" }] }) }).then((x) => x.body && x.body.cancel(), () => {});
  await new Promise((x) => setTimeout(x, 800)); dctl.abort();
  psql(`insert into docs (owner, id, data) values ('usage', ${lit(new Date().toISOString().slice(0, 7) + "|" + D.id)}, '{"cents": 5, "calls": 1}')`);
  ok("D's draft is kept for them", Number(psql("select count(*) from docs where owner = 'job' and id like " + lit("%" + djob))) === 1);
  ok("D deletes their account", (await D.post("/api/account", { action: "delete", password: D.pw })).j.deleted === true);
  ok("that student's own records are gone too", Number(psql("select count(*) from docs where owner = " + lit("s:" + sD))) === 0, psql("select id from docs where owner = " + lit("s:" + sD)));
  ok("and their message thread", Number(psql("select count(*) from docs where (owner = 'talk' and id = " + lit(sD) + ") or (owner = 'talklog' and split_part(id, '|', 1) = " + lit(sD) + ")")) === 0);
  ok("and their phone's notifications", Number(psql("select count(*) from push_tokens where who = " + lit("s:" + sD))) === 0);
  ok("their student link is gone, whatever the record became", Number(psql("select count(*) from student_links where owner = " + lit(D.id) + " or student_id = " + lit(sD))) === 0);
  ok("their kept drafts are gone", Number(psql("select count(*) from docs where owner = 'job' and id like " + lit("%" + djob))) === 0);
  ok("their AI cost rows are gone", Number(psql("select count(*) from docs where owner = 'usage' and id like " + lit("%|" + D.id))) === 0);
  await new Promise((x) => setTimeout(x, 6500));            // the draft has finished meanwhile
  ok("and a draft that finishes afterwards doesn't bring its row back", Number(psql("select count(*) from docs where owner = 'job' and id like " + lit("%" + djob))) === 0);
  ok("nothing at all is kept under their id", Number(psql("select count(*) from docs where owner = " + lit(D.id) + " or id like " + lit("%" + D.id + "%"))) === 0);

  // ---- 12. a browser that was in the demo space can still sign in, sign up and reset
  const demoB = client(ipn());
  ok("into the demo", (await demoB.post("/api/session", { password: process.env.DEMO_PASSWORD })).j.demo === true);
  await demoB.del("/api/session");
  await demoB.post("/api/session", { password: process.env.DEMO_PASSWORD });           // the space marker is there
  ok("the browser carries the demo marker", !!demoB.jar.ac_space);
  r = await demoB.post("/api/account", { action: "signin", email: A.email, password: A.pw });
  ok("signing in to an account from it works", r.s === 200, r);
  ok("and leaves the demo space", (await demoB.get("/api/session")).j.demo === undefined && (await demoB.get("/api/account")).j.email === A.email);
  const demoC = client(ipn()); await demoC.post("/api/session", { password: process.env.DEMO_PASSWORD });
  r = await demoC.post("/api/account", { action: "signup", email: "from-demo-" + run + "@example.com", password: "long enough password" });
  ok("signing up from it works", r.s === 200 && (await demoC.get("/api/account")).j.email === "from-demo-" + run + "@example.com", r);
  const demoD = client(ipn()); await demoD.post("/api/session", { password: process.env.DEMO_PASSWORD });
  ok("asking for a reset link from it works", (await demoD.post("/api/account", { action: "forgot", email: A.email })).s === 200);

  // ---- 13. a reset link works once, also when used several times at the same moment
  const R = await tutor("Resetter", true), n4 = (await outbox()).length;
  await client(ipn()).post("/api/account", { action: "forgot", email: R.email });
  const rmail = (await outbox()).slice(n4).filter((m) => m.to === R.email).pop(), rtoken = rmail ? rmail.text.split("#reset=")[1].split(/\s/)[0] : "";
  ok("the reset link came", !!rtoken);
  const resets = await Promise.all([1, 2, 3, 4, 5].map((i) => client(ipn()).post("/api/account", { action: "reset", token: rtoken, next: "new password number " + i })));
  ok("five uses at once: exactly one works", resets.filter((x) => x.s === 200).length === 1, resets.map((x) => x.s));

  // ---- 14. wrong passwords are counted per account too, from however many addresses
  const W = await tutor("Guessed", true), ghost = "nobody-" + run + "@example.com";
  for (const em of [W.email, ghost]) {
    const codes = [];
    for (let i = 0; i < 4; i++) { const from = ipn(); for (let k = 0; k < 6; k++) codes.push((await client(from).post("/api/account", { action: "signin", email: em, password: "wrong guess " + k })).s); }
    ok("24 wrong tries from 4 addresses: the account stops taking tries (" + (em === ghost ? "no such account" : "real account") + ")", codes.slice(-4).every((c) => c === 429), codes.join(""));
  }
  r = await client(ipn()).post("/api/account", { action: "signin", email: W.email, password: W.pw });
  ok("even the right password waits", r.s === 429, r);
  ok("an account nobody guessed at is not affected", (await client(ipn()).post("/api/account", { action: "signin", email: A.email, password: A.pw })).s === 200);

  // ---- 2. each tutor has their own daily drafting allowance
  const wait = async (c, body) => { const ctl = new AbortController(); try { const x = await fetch(B + "/api/draft", { method: "POST", signal: ctl.signal, headers: Object.assign({}, H, { Cookie: Object.entries(c.jar).map(([k, v]) => k + "=" + v).join("; ") }), body: JSON.stringify(body || { messages: [{ role: "user", content: "hi" }] }) }); const s = x.status; let j = {}; if (s !== 200) j = await x.json().catch(() => ({})); ctl.abort(); return { s, j }; } catch (e) { return { s: 0, j: {} }; } };
  psql(`insert into docs (owner, id, data) values ('sys', 'drafts', jsonb_build_object('day', ${lit(today())}::text, 'n', 399)) on conflict (owner, id) do update set data = excluded.data`);
  ok("another tutor drafts", (await wait(A)).s === 200);
  r = await wait(first);
  ok("and the first tutor's allowance is untouched by it", r.s === 200, r);
  r = await wait(first);
  ok("the first tutor's own allowance still ends", r.s === 429 && r.j.error === "daily_limit", r);
  ok("which doesn't stop another tutor", (await wait(A)).s === 200);
  psql("delete from docs where owner = 'sys' and id = 'drafts'");

  // tidying and "build the sentence" are counted per tutor too
  const CH = "的一是不了人我在有他这中大来上国个到说为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长知民样现分将外但身些与高意进把法此实回二理美点月明其种声全工己话儿者向情部正名定女问力机给等几很业最间新什打便位因重被走电";
  const sF = "s-f-" + run, sA2 = "s-a2-" + run, zh = "我们" + CH.charAt(Math.floor(Math.random() * CH.length)) + "咖啡";
  for (const [c, sid] of [[first, sF], [A, sA2]]) {
    await c.put("/api/docs?id=" + sid, { data: student(sid, "Pupil") });
    await c.put("/api/docs?id=l-" + sid, { data: lesson("l-" + sid, sid, "Sheet", zh) });
  }
  const pupil = async (c, sid) => { const s = client(ipn()); await s.post("/api/student", { token: (await c.post("/api/invite?student=" + sid)).j.token }); return s; };
  const pF = await pupil(first, sF), pA = await pupil(A, sA2);
  const rows = Array.from({ length: 10 }, (x, i) => ["学" + i, "", ""]);
  psql(`insert into docs (owner, id, data) values ('sys', 'tidy', jsonb_build_object('day', ${lit(today())}::text, 'lines', 11990)) on conflict (owner, id) do update set data = excluded.data`);
  r = await pA.post("/api/tidy", { rows });
  ok("another tutor's student tidies a list", r.s === 200, r);
  r = await pF.post("/api/tidy", { rows });
  ok("and the first tutor's students still can", r.s === 200, r);
  psql("delete from docs where owner = 'sys' and id = 'tidy'");
  const tiles = [zh.slice(0, 2), zh.slice(2, 3), zh.slice(3)], picked = [tiles[1], tiles[0], tiles[2]];
  // (answers are kept per pair of orders, and a kept answer counts nothing: forget it before each ask)
  const forget = () => psql("delete from docs where owner = 'order' and id like " + lit(require("crypto").createHash("sha256").update(tiles.join("") + "\n" + picked.join("")).digest("hex").slice(0, 40) + "%"));
  psql(`insert into docs (owner, id, data) values ('sys', 'order', jsonb_build_object('day', ${lit(today())}::text, 'n', 599)) on conflict (owner, id) do update set data = excluded.data`);
  forget(); r = await pA.post("/api/order", { tiles, picked, meaning: "x" });
  ok("another tutor's student asks about word order", r.s === 200, r);
  forget(); r = await pF.post("/api/order", { tiles, picked, meaning: "x" });
  ok("and the first tutor's students still can", r.s === 200, r);
  psql("delete from docs where owner = 'sys' and id = 'order'");

  // tidy up
  for (const [c, s] of [[first, sF], [A, sA2]]) { await c.del("/api/docs?id=" + s); await c.del("/api/docs?id=l-" + s); }
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
