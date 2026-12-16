// Tutor accounts: signing up and in, and above all that one tutor can never see or touch another tutor's students,
// sheets, messages, links, calendar or payments. Two new tutors (A and B) and the first tutor each set things up, then
// every way in is tried from the wrong side.
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), H = { Origin: B, "Content-Type": "application/json" };
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra).slice(0, 300) : "")); } };

// A tiny browser: keeps its own cookies.
function client(ip) {
  const jar = {};
  const call = async (method, path, body) => {
    const r = await fetch(B + path, { method, headers: Object.assign({}, H, ip ? { "x-real-ip": ip } : {}, { Cookie: Object.entries(jar).map(([k, v]) => k + "=" + v).join("; ") }), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((c) => { const [kv] = c.split(";"), i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; });
    let j = null; try { j = await r.json(); } catch (e) {}
    return { s: r.status, j: j || {} };
  };
  return { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b || {}), put: (p, b) => call("PUT", p, b || {}), del: (p) => call("DELETE", p), jar };
}
const rnd = () => Math.random().toString(36).slice(2, 10);
const student = (id, name) => ({ id, kind: "student", name, level: "hsk1", script: "simplified", pinyin: "all", slots: [{ day: 3, time: "10:00", mins: 50 }], bill: { rate: "40", per: "class", how: "invoice", email: "parent@example.com" } });
const lesson = (id, sid, title) => ({ id, kind: "lesson", studentId: sid, date: new Date().toISOString().slice(0, 10), shared: true, rawNotes: "secret notes " + title, review: { title, vocab: [{ hanzi: "咖啡", pinyin: "kāfēi", meaning: "coffee" }], sentences: [], grammar: [], practice: [] } });

(async () => {
  const run = rnd(), emailA = "a-" + run + "@example.com", emailB = "b-" + run + "@example.com", PW = "correct horse " + run;
  const a = client(), b = client(), first = client("10.7." + (run.charCodeAt(0) % 200) + "." + (run.charCodeAt(1) % 200));

  // --- signing up and in
  ok("a short password is refused", (await a.post("/api/account", { action: "signup", email: emailA, password: "short" })).j.error === "password_short");
  ok("a bad email is refused", (await a.post("/api/account", { action: "signup", email: "not-an-email", password: PW })).j.error === "bad_email");
  let r = await a.post("/api/account", { action: "signup", email: emailA, password: PW, name: "Tutor A" });
  ok("tutor A signs up and is signed in", r.s === 200 && r.j.signedIn === true, r);
  ok("the same email can't sign up twice", (await client().post("/api/account", { action: "signup", email: emailA.toUpperCase(), password: PW })).s === 409);
  ok("A is signed in", (await a.get("/api/session")).j.signedIn === true);
  ok("A's account says who they are", (await a.get("/api/account")).j.email === emailA);
  ok("A's name became their tutor name", ((await a.get("/api/docs")).j.docs || []).some((d) => d.id === "settings" && d.data.tutorName === "Tutor A"));
  r = await b.post("/api/account", { action: "signup", email: emailB, password: PW, name: "Tutor B" });
  ok("tutor B signs up", r.s === 200, r);
  const wrong = client();
  ok("a wrong password doesn't sign in", (await wrong.post("/api/account", { action: "signin", email: emailA, password: PW + "x" })).s === 401);
  ok("an unknown email doesn't sign in, with the same answer", (await wrong.post("/api/account", { action: "signin", email: "nobody-" + run + "@example.com", password: PW })).s === 401);
  const a2 = client();
  ok("the right password signs in on another device", (await a2.post("/api/account", { action: "signin", email: emailA, password: PW })).s === 200 && (await a2.get("/api/session")).j.signedIn === true);
  ok("the first tutor still signs in with the server password", (await first.post("/api/session", { password: process.env.TUTOR_PASSWORD })).s === 200);

  // --- each tutor sets up a student, a shared sheet and a message
  const sA = "s-a-" + run, sB = "s-b-" + run, sF = "s-f-" + run;
  for (const [c, s, n] of [[a, sA, "Amy"], [b, sB, "Bo"], [first, sF, "Fay"]]) {
    ok("a tutor saves their student " + n, (await c.put("/api/docs?id=" + s, { data: student(s, n) })).s === 200);
    ok("and a shared sheet for them", (await c.put("/api/docs?id=l-" + s, { data: lesson("l-" + s, s, "Sheet for " + n) })).s === 200);
  }
  const linkA = await a.post("/api/invite?student=" + sA);
  ok("A makes a link for their student", linkA.s === 200 && !!linkA.j.token, linkA);
  ok("A writes to their student", (await a.post("/api/talk", { student: sA, text: "Hello Amy from A" })).s === 200);

  // --- B tries everything against A's student
  const docsB = ((await b.get("/api/docs")).j.docs || []).map((d) => d.id);
  ok("B's records hold none of A's or the first tutor's", !docsB.some((id) => id === sA || id === "l-" + sA || id === sF || id === "l-" + sF), docsB);
  const docsF = ((await first.get("/api/docs")).j.docs || []).map((d) => d.id);
  ok("the first tutor's records hold none of A's or B's", !docsF.some((id) => id === sA || id === sB), docsF.filter((x) => /^s-|^l-s-/.test(x)));
  ok("B can't make a student with A's student's id", (await b.put("/api/docs?id=" + sA, { data: student(sA, "Stolen") })).s === 409);
  ok("A can't take the first tutor's student id either", (await a.put("/api/docs?id=" + sF, { data: student(sF, "Stolen") })).s === 409);
  ok("B can't read A's student's link", (await b.get("/api/invite?student=" + sA)).s === 404);
  ok("B can't make a new link for A's student", (await b.post("/api/invite?student=" + sA)).s === 404);
  ok("B can't switch off A's student's link", (await b.del("/api/invite?student=" + sA)).s === 404);
  ok("B can't open A's student's page", [401, 404].includes((await b.get("/api/student?as=" + encodeURIComponent(sA))).s));
  ok("B can't share or unshare A's sheet", [401, 404].includes((await b.put("/api/student?as=" + encodeURIComponent(sA) + "&doc=share", { data: { id: "l-" + sA, shared: false } })).s));
  ok("B can't read A's messages", (await b.get("/api/talk?student=" + encodeURIComponent(sA))).s === 404);
  ok("B can't write to A's student", (await b.post("/api/talk", { student: sA, text: "hi from B" })).s === 404);
  const allB = (await b.get("/api/talk?all=1")).j.threads || {};
  ok("B's message list doesn't include A's thread", !Object.keys(allB).includes(sA), Object.keys(allB));
  const notesB = (await b.get("/api/invite?student=_all")).j.notes || {};
  ok("B's notes from students don't include A's", !Object.keys(notesB).includes(sA), Object.keys(notesB));
  ok("B deleting A's sheet id deletes nothing of A's", (await b.del("/api/docs?id=l-" + sA)).s === 200 && ((await a.get("/api/docs")).j.docs || []).some((d) => d.id === "l-" + sA));
  ok("B deleting A's student id leaves A's student and link alone", (await b.del("/api/docs?id=" + sA)).s === 200 && (await a.get("/api/invite?student=" + sA)).j.token === linkA.j.token);

  // --- A's student sees A's things, and only A's
  const st = client();
  ok("A's student opens their page with A's link", (await st.post("/api/student", { token: linkA.j.token })).s === 200);
  const page = await st.get("/api/student");
  ok("their page shows A's sheet, under A's name", page.s === 200 && (page.j.sheets || []).some((x) => x.id === "l-" + sA) && page.j.tutor && page.j.tutor.name === "Tutor A", page.j.tutor);
  ok("and not B's or the first tutor's sheets", !(page.j.sheets || []).some((x) => x.id === "l-" + sB || x.id === "l-" + sF));
  ok("and A's message", (page.j.talk || []).some((x) => /Hello Amy from A/.test(x.text)));
  ok("the student never gets the tutor's class notes", !JSON.stringify(page.j).includes("secret notes"));
  ok("the student writes back", (await st.put("/api/student?doc=talk", { text: "Thanks A!" })).s === 200);
  const thA = await a.get("/api/talk?student=" + encodeURIComponent(sA));
  ok("A sees the reply", (thA.j.items || []).some((x) => /Thanks A!/.test(x.text)), thA.j);
  ok("B's message list still doesn't show it", !Object.keys((await b.get("/api/talk?all=1")).j.threads || {}).includes(sA));
  ok("a student signed in to A can't use ?as= to open B's student", [401, 404].includes((await st.get("/api/student?as=" + encodeURIComponent(sB))).s));

  // --- calendars: each tutor's feed has only their own classes
  const kA = (await a.get("/api/calendar?link=1")).j.k, kB = (await b.get("/api/calendar?link=1")).j.k, kF = (await first.get("/api/calendar?link=1")).j.k;
  ok("each tutor gets a different calendar address", kA && kB && kF && kA !== kB && kA !== kF, { kA, kB, kF });
  const calA = await fetch(B + "/api/calendar?k=" + encodeURIComponent(kA)).then((x) => x.text());
  ok("A's calendar has A's student and nobody else's", /Amy/.test(calA) && !/Bo|Fay/.test(calA));
  const calF = await fetch(B + "/api/calendar?k=" + encodeURIComponent(kF)).then((x) => x.text());
  ok("the first tutor's calendar has none of A's or B's students", !/Amy|Bo\b/.test(calF));
  ok("a made-up key for A finds nothing", (await fetch(B + "/api/calendar?k=" + kA.split(".")[0] + ".xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx")).status === 404);

  // --- payments: only the first tutor's own Mercury, PayPal and Stripe
  const billA = (await a.get("/api/bill")).j;
  ok("Mercury and PayPal are off for A", !billA.mercury && !billA.paypal, billA);
  ok("card payments are off for A", !(await a.get("/api/pay")).j.on);
  const billF = (await first.get("/api/bill")).j;
  ok("and still on for the first tutor (stand-in Mercury here)", billF.mercury === true, billF);

  // --- the first tutor adds an email sign-in of their own
  const fEmail = "first-" + run + "@example.com";
  ok("adding it needs the kewai password", (await first.post("/api/account", { action: "add-email", email: fEmail, next: PW, password: "not it" })).s === 401);
  ok("an email another account uses is refused", (await first.post("/api/account", { action: "add-email", email: emailB, next: PW, password: process.env.TUTOR_PASSWORD })).s === 409);
  ok("the first tutor adds an email sign-in", (await first.post("/api/account", { action: "add-email", email: fEmail, next: PW, password: process.env.TUTOR_PASSWORD })).s === 200);
  ok("Settings shows it", (await first.get("/api/account")).j.email === fEmail);
  const f2 = client();
  ok("signing in with that email works", (await f2.post("/api/account", { action: "signin", email: fEmail, password: PW })).s === 200);
  ok("and opens the first tutor's own records", ((await f2.get("/api/docs")).j.docs || []).some((d) => d.id === sF));
  ok("with Mercury still on", (await f2.get("/api/bill")).j.mercury === true);
  ok("the kewai password still works too", (await client().post("/api/session", { password: process.env.TUTOR_PASSWORD })).s === 200);
  ok("the first tutor's account can't be deleted from here", (await f2.post("/api/account", { action: "delete", password: PW })).s === 400);
  ok("removing it needs the kewai password", (await first.post("/api/account", { action: "remove-email", password: "nope" })).s === 401);
  ok("removing it works", (await first.post("/api/account", { action: "remove-email", password: process.env.TUTOR_PASSWORD })).s === 200 && !(await first.get("/api/account")).j.email);
  ok("and that email no longer signs in", (await client().post("/api/account", { action: "signin", email: fEmail, password: PW })).s === 401);

  // --- signing out everywhere, a new password, export, deleting
  ok("export gives A their records and their student's messages", await (async () => { const x = await a.get("/api/account?export=1"); return x.s === 200 && x.j.records.some((d) => d.id === sA) && x.j.students.some((d) => d.kind === "messages" && d.student === sA) && !JSON.stringify(x.j).includes(sB); })());
  ok("changing the password needs the current one", (await a.post("/api/account", { action: "password", password: "nope nope nope", next: PW + "2" })).s === 401);
  ok("a new password is saved", (await a.post("/api/account", { action: "password", password: PW, next: PW + "2" })).s === 200);
  ok("this device stays signed in", (await a.get("/api/session")).j.signedIn === true);
  ok("A's other device is signed out", (await a2.get("/api/session")).j.signedIn === false && (await a2.get("/api/docs")).s === 401);
  ok("the old password no longer works", (await client().post("/api/account", { action: "signin", email: emailA, password: PW })).s === 401);
  ok("deleting needs the password", (await a.post("/api/account", { action: "delete", password: PW })).s === 401);
  ok("A deletes their account", (await a.post("/api/account", { action: "delete", password: PW + "2" })).j.deleted === true);
  ok("A is signed out", (await a.get("/api/session")).j.signedIn === false);
  ok("A's student is signed out, their page gone", (await st.get("/api/student")).s === 401);
  ok("A's email can't sign in any more", (await client().post("/api/account", { action: "signin", email: emailA, password: PW + "2" })).s === 401);
  ok("B's student and sheet are untouched", ((await b.get("/api/docs")).j.docs || []).filter((d) => d.id === sB || d.id === "l-" + sB).length === 2);
  ok("the first tutor's are untouched", ((await first.get("/api/docs")).j.docs || []).filter((d) => d.id === sF || d.id === "l-" + sF).length === 2);
  ok("A's student id is free again for someone else", (await b.put("/api/docs?id=" + sA, { data: student(sA, "New Amy") })).s === 200);

  // tidy up what the first tutor and B made
  for (const [c, s] of [[first, sF], [b, sB], [b, sA]]) { await c.del("/api/docs?id=" + s); await c.del("/api/docs?id=l-" + s); }
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
