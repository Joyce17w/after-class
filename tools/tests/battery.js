// Attack-and-abuse battery against a local copy. Usage: node battery.js <tutor password>
const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199), PW = process.argv[2] || process.env.TUTOR_PASSWORD;
let pass = 0, fail = 0; const bad = [];
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; bad.push(name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
const jar = () => ({ c: {} });
async function call(j, method, path, body, headers) {
  const h = Object.assign({}, headers || {});
  if (j && Object.keys(j.c).length) h.Cookie = Object.entries(j.c).map(([k, v]) => k + "=" + v).join("; ");
  if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = "application/json";
  const r = await fetch(B + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
  (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach((sc) => { const [kv] = sc.split(";"), i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1); if (j) { if (v) j.c[k] = v; else delete j.c[k]; } });
  let json = null, text = ""; try { text = await r.text(); json = JSON.parse(text); } catch (e) {}
  return { s: r.status, j: json, t: text };
}
(async () => {
  const T = jar(); let r = await call(T, "POST", "/api/session", { password: PW }, { "x-real-ip": "10.0.0.1" }); ok("tutor signs in", r.s === 200, r.s);
  const mk = async (id, name) => call(T, "PUT", "/api/docs?id=" + id, { data: { id, kind: "student", name, level: "hsk1", lang: "English", memory: [], script: "simplified", pinyin: "all" } });
  await mk("sa", "Ana"); await mk("sb", "Ben");
  await call(T, "PUT", "/api/docs?id=la", { data: { id: "la", kind: "lesson", studentId: "sa", date: "2026-11-01", shared: true, rawNotes: "TUTOR-SECRET-NOTES", review: { title: "A shared", vocab: [{ hanzi: "外", pinyin: "wài", meaning: "outside" }] } } });
  await call(T, "PUT", "/api/docs?id=la2", { data: { id: "la2", kind: "lesson", studentId: "sa", date: "2026-11-02", shared: false, review: { title: "A-UNSHARED" } } });
  await call(T, "PUT", "/api/docs?id=lb", { data: { id: "lb", kind: "lesson", studentId: "sb", date: "2026-11-01", shared: true, review: { title: "B-ONLY-SHEET" } } });
  const la = (await call(T, "POST", "/api/invite?student=sa", {})).j, lb = (await call(T, "POST", "/api/invite?student=sb", {})).j;
  ok("links made", la.token && la.code && la.slug && lb.token, la);

  // ---------- who can reach what ----------
  const A = jar(), anon = jar();
  r = await call(A, "POST", "/api/student", { token: la.token }); ok("student A opens link", r.s === 200);
  r = await call(A, "GET", "/api/student"); const txt = r.t;
  ok("A sees own shared sheet only", r.s === 200 && r.j.sheets.length === 1 && r.j.sheets[0].id === "la", r.j && r.j.sheets);
  ok("A's payload leaks nothing", !/TUTOR-SECRET|A-UNSHARED|B-ONLY|rawNotes|memory|Ben/.test(txt));
  for (const [m, p, b] of [["GET", "/api/docs"], ["PUT", "/api/docs?id=x", { data: { id: "x" } }], ["DELETE", "/api/docs?id=sa", {}], ["GET", "/api/invite?student=sb"], ["GET", "/api/invite?student=_all"], ["POST", "/api/invite?student=sb", {}], ["PUT", "/api/invite?student=sb", { slug: "zzz" }], ["DELETE", "/api/invite?student=sb", {}], ["POST", "/api/draft", { messages: [] }], ["GET", "/api/calendar?link=1"], ["GET", "/api/student?as=sb"], ["PUT", "/api/student?as=sb&doc=cards", { data: { items: [] } }], ["PUT", "/api/student?doc=share", { data: { id: "la2", shared: true } }], ["POST", "/api/duolingo?as=sb", {}]]) {
    const ra = await call(A, m, p, b), rn = await call(anon, m, p, b);
    ok("student A refused: " + m + " " + p, ra.s >= 400 && ra.s < 500, ra.s); ok("anonymous refused: " + m + " " + p, rn.s >= 400 && rn.s < 500, rn.s);
  }
  r = await call(anon, "GET", "/api/student"); ok("anonymous has no student side", r.s === 401);
  r = await call(anon, "GET", "/api/gdoc?url=https://docs.google.com/document/d/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/edit"); ok("anonymous can't use the Google reader", r.s === 401);
  r = await call(anon, "GET", "/api/calendar?k=" + "a".repeat(32)); ok("calendar needs the right key", r.s === 404);
  r = await call(A, "GET", "/api/student?slug=" + lb.slug); ok("A at B's address is asked for a code", r.s === 401 && r.j.error === "other_student", r.j);
  r = await call(A, "GET", "/api/student"); ok("...and stays signed in as A", r.s === 200);

  // ---------- forged and damaged cookies ----------
  const cookie = A.c.ac_student, parts = cookie.split(".");
  const forge = async (v) => (await call({ c: { ac_student: v } }, "GET", "/api/student")).s;
  ok("tampered signature refused", await forge(parts[0] + "." + parts[1] + "." + parts[2].slice(0, -2) + "xx") === 401);
  ok("swapped id refused", await forge(Buffer.from("sb").toString("base64url") + "~" + parts[0].split("~")[1] + "." + parts[1] + "." + parts[2]) === 401);
  ok("extended expiry refused", await forge(parts[0] + "." + (Number(parts[1]) + 1e9) + "." + parts[2]) === 401);
  ok("student cookie as tutor cookie refused", (await call({ c: { ac_session: cookie } }, "GET", "/api/docs")).s === 401);
  ok("made-up tutor cookie refused", (await call({ c: { ac_session: "tutor." + (Date.now() + 1e9) + ".AAAA" } }, "GET", "/api/docs")).s === 401);

  // ---------- writes: shape, size, origin ----------
  r = await call(A, "PUT", "/api/student?doc=cards", { data: { items: [{ id: "1", h: "外", p: "wài", m: "outside" }] } }); ok("A saves words", r.s === 200);
  for (const d of ["constructor", "__proto__", "toString", "hasOwnProperty", "duolink", "share", "settings", "../x", ""]) { r = await call(A, "PUT", "/api/student?doc=" + encodeURIComponent(d), { data: { a: 1 } }); ok("record name refused: " + d, r.s === 400, r.s); }
  r = await call(A, "PUT", "/api/student?doc=cards", { data: { items: "x".repeat(400000) } }); ok("words that aren't a list refused", r.s === 400, r.s);
  r = await call(A, "PUT", "/api/student?doc=duo", { data: { entries: [{ id: "big", junk: "z".repeat(4200000) }] } }); ok("4 MB request refused", r.s === 413, r.s);
  r = await call(A, "PUT", "/api/student?doc=progress", { data: { box: [], days: 5 } }); ok("garbled practice record refused", r.s === 400, r.s);
  r = await call(A, "PUT", "/api/student?doc=notes", { data: { items: [null, 7, "x", { id: "n1", kind: "<script>", date: "<b>", text: "hi", extra: { deep: 1 } }, { id: "", text: "no id" }] } }); ok("notes with junk entries accepted, cleaned", r.s === 200, r.s);
  r = await call(A, "PUT", "/api/student?doc=prefs", { data: { order: ["constructor", "duo", "<img>", "duo"], hidden: "x", x: "y".repeat(30000) } }); ok("prefs cleaned", r.s === 200, r.s);
  r = await call(A, "PUT", "/api/student?doc=duo", { data: { entries: [{ id: "d1", date: "2026-12-01", streak: "9e99", xp: -5, img: "https://evil.example/x.png" }, { id: "d2", streak: 3, img: "javascript:alert(1)" }] } }); ok("check-ins cleaned", r.s === 200, r.s);
  r = await call(A, "GET", "/api/student"); { const o = r.j.own, n = o.notes.items, e = o.duo.entries;
    ok("stored notes hold only clean entries", n.length === 1 && n[0].kind === "q" && n[0].date === "" && Object.keys(n[0]).sort().join() === "date,id,kind,sheet,text,title", n);
    ok("stored prefs hold only known cards", JSON.stringify(o.prefs) === '{"order":["duo"],"hidden":[],"talkSeen":0,"replySeen":0}', o.prefs);
    ok("stored check-ins hold no outside pictures or wild numbers", e.length === 2 && e.every((x) => x.img === "") && e[0].streak === 100000 && e[0].xp === 0, e); }
  r = await call(A, "PUT", "/api/student?doc=cards", "{not json"); ok("broken JSON refused", r.s === 400, r.s);
  r = await call(A, "PUT", "/api/student?doc=cards", [1, 2]); ok("array body refused", r.s === 400, r.s);
  r = await call(A, "PUT", "/api/student?doc=cards", "data=1", { "Content-Type": "application/x-www-form-urlencoded" }); ok("form post refused", r.s === 403, r.s);
  r = await call(A, "PUT", "/api/student?doc=cards", { data: { items: [] } }, { Origin: "https://evil.example" }); ok("other site's request refused", r.s === 403, r.s);
  r = await call(T, "PUT", "/api/docs?id=x1", { data: { id: "x1" } }, { Origin: "https://evil.example" }); ok("other site can't write as tutor", r.s === 403, r.s);
  r = await call(T, "POST", "/api/session", "password=x", { "Content-Type": "text/plain" }); ok("plain-text sign-in refused", r.s === 403, r.s);
  r = await call(A, "GET", "/api/student"); ok("A's words survived the abuse", r.j.own.cards.items.length === 1, r.j.own.cards);

  // ---------- replacing and turning off a link ends old sessions ----------
  const lb1 = lb, Bj = jar(); await call(Bj, "POST", "/api/student", { code: lb1.code });
  ok("B signed in by code", (await call(Bj, "GET", "/api/student")).s === 200);
  const lb2 = (await call(T, "POST", "/api/invite?student=sb", {})).j;
  ok("replacing the link ends B's old session", (await call(Bj, "GET", "/api/student")).s === 401);
  ok("...on the Duolingo endpoint too", (await call(Bj, "POST", "/api/duolingo", {})).s === 401);
  ok("old code dead", (await call(jar(), "POST", "/api/student", { code: lb1.code }, { "x-real-ip": "10.0.0.9" })).s === 401);
  ok("old link dead", (await call(jar(), "POST", "/api/student", { token: lb1.token })).s === 401);
  ok("address kept", lb2.slug === lb1.slug, [lb1.slug, lb2.slug]);
  const B2 = jar(); await call(B2, "POST", "/api/student", { token: lb2.token }); ok("new link works", (await call(B2, "GET", "/api/student")).s === 200);
  await call(T, "DELETE", "/api/invite?student=sb", {}); ok("turning the side off ends the session", (await call(B2, "GET", "/api/student")).s === 401);
  ok("B's cookie can't use the Google reader after the side is off", (await call(B2, "GET", "/api/gdoc?url=https://docs.google.com/document/d/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/edit")).s === 401);
  await call(T, "DELETE", "/api/docs?id=sa", {}); ok("deleting the student ends their session", (await call(A, "GET", "/api/student")).s === 401);
  r = await call(T, "GET", "/api/invite?student=_all"); ok("deleting the student removes their notes", !r.j.notes.sa, Object.keys(r.j.notes));
  r = await call(T, "GET", "/api/invite?student=sa"); ok("...and their link and words", (r.s === 404 && !r.j.token && !r.j.own) || (r.j.token === null && !r.j.own.cards), r.j);
  await mk("sa", "Ana"); const la3 = (await call(T, "POST", "/api/invite?student=sa", {})).j;

  // ---------- guessing limits are per address ----------
  let last = 0; for (let i = 0; i < 14; i++) last = (await call(jar(), "POST", "/api/student", { code: "ZZZZ" + String(1000 + i) }, { "x-real-ip": "10.9.9.9" })).s;
  ok("code guessing is cut off", last === 429, last);
  ok("...even with the right code from that address", (await call(jar(), "POST", "/api/student", { code: la3.code }, { "x-real-ip": "10.9.9.9" })).s === 429);
  ok("another address is unaffected", (await call(jar(), "POST", "/api/student", { code: la3.code }, { "x-real-ip": "10.1.1.1" })).s === 200);
  for (let i = 0; i < 9; i++) last = (await call(jar(), "POST", "/api/session", { password: "wrong" + i }, { "x-real-ip": "10.8.8.8" })).s;
  ok("password guessing is cut off", last === 429, last);
  const wave = await Promise.all(Array.from({ length: 60 }, (_, i) => call(jar(), "POST", "/api/session", { password: "burst" + i }, { "x-real-ip": "10.7.7.7" })));
  ok("a burst of 60 guesses at once gets only 8 real tries", wave.filter((x) => x.s === 401).length === 8 && wave.filter((x) => x.s === 429).length === 52, wave.map((x) => x.s).join(" "));
  const wave2 = await Promise.all(Array.from({ length: 60 }, (_, i) => call(jar(), "POST", "/api/student", { code: "QQQQ" + (1000 + i) }, { "x-real-ip": "10.6.6.6" })));
  ok("a burst of 60 code guesses gets only 12 real tries", wave2.filter((x) => x.s === 401).length === 12, wave2.map((x) => x.s).join(" "));
  ok("heavy guessing elsewhere doesn't block a student", (await call(jar(), "POST", "/api/student", { code: la3.code }, { "x-real-ip": "10.2.2.2" })).s === 200);
  ok("the tutor can still sign in from elsewhere", (await call(jar(), "POST", "/api/session", { password: PW }, { "x-real-ip": "10.0.0.1" })).s === 200);

  // ---------- load: many things at once ----------
  const S = jar(); await call(S, "POST", "/api/student", { token: la3.token });
  const t0 = Date.now(), burst = await Promise.all(Array.from({ length: 60 }, (_, i) => call(S, "PUT", "/api/student?doc=progress", { data: { box: { ["w:" + i]: { b: 1, due: 1 } }, days: {} } })));
  ok("60 saves at once all answered", burst.every((x) => x.s === 200), burst.map((x) => x.s).filter((x) => x !== 200));
  const reads = await Promise.all(Array.from({ length: 60 }, () => call(S, "GET", "/api/student")));
  ok("60 reads at once all answered", reads.every((x) => x.s === 200 && x.j && x.j.own.progress), reads.map((x) => x.s).filter((x) => x !== 200));
  const both = await Promise.all(Array.from({ length: 40 }, (_, i) => i % 2 ? call(T, "GET", "/api/docs") : call(T, "PUT", "/api/docs?id=bulk" + i, { data: { id: "bulk" + i, kind: "lesson", studentId: "sa", date: "2026-01-01", review: {} } })));
  ok("40 tutor reads and writes at once", both.every((x) => x.s === 200), both.map((x) => x.s));
  console.log("load took", Date.now() - t0, "ms");
  r = await call(T, "GET", "/api/calendar?link=1"); const feed = await call(null, "GET", "/api/calendar?k=" + r.j.k); ok("calendar feed valid", feed.s === 200 && /^BEGIN:VCALENDAR/.test(feed.t) && /END:VCALENDAR\r\n$/.test(feed.t));

  const oldK = r.j.k, k2 = (await call(T, "POST", "/api/calendar", {})).j.k;
  ok("resetting the calendar address retires the old one", k2 && k2 !== oldK && (await call(null, "GET", "/api/calendar?k=" + oldK)).s === 404 && (await call(null, "GET", "/api/calendar?k=" + k2)).s === 200);
  ok("a student can't reset the calendar address", (await call(S, "POST", "/api/calendar", {})).s === 401);

  // ---------- newer features: replies, the tidy step, the link's address ----------
  await call(T, "PUT", "/api/docs?id=sa", { data: { id: "sa", kind: "student", name: "Ana", level: "hsk1", lang: "English", memory: [], script: "simplified", pinyin: "all", about: "PRIVATE-ABOUT", replies: { n1: { text: "Sure <b>x</b>", seen: true, at: 5, secret: "LEAK" }, junk: "x" } } });
  r = await call(S, "GET", "/api/student"); ok("student gets replies, cleaned", r.j.replies && r.j.replies.n1 && r.j.replies.n1.text === "Sure <b>x</b>" && !("secret" in r.j.replies.n1) && !r.j.replies.junk, r.j.replies);
  ok("...and still nothing private", !/PRIVATE-ABOUT|LEAK/.test(r.t));
  r = await call(S, "PUT", "/api/student?doc=replies", { data: { n1: { text: "forged" } } }); ok("a student can't write replies", r.s === 400, r.s);
  r = await call(jar(), "POST", "/api/student", { token: la3.token }); ok("link sign-in reports the address", r.s === 200 && r.j.slug === la3.slug, r.j);
  r = await call(anon, "POST", "/api/tidy", { rows: [["外", "", ""]] }); ok("anonymous can't use the tidy step", r.s === 401, r.s);
  r = await call(S, "POST", "/api/tidy", { rows: "x" }); ok("tidy refuses a non-list", r.s === 400, r.s);
  r = await call(S, "POST", "/api/tidy", { rows: Array.from({ length: 101 }, () => ["外", "", ""]) }); ok("tidy refuses over 100 rows", r.s === 400, r.s);
  r = await call(S, "POST", "/api/tidy", { rows: [["外", "", ""]] }, { Origin: "https://evil.example" }); ok("tidy refuses another site", r.s === 403, r.s);
  if (process.env.TIDY_FAKE === "1") {
    r = await call(S, "POST", "/api/tidy", { rows: [["外", "", ""], ["第一课", "", ""], ["no chinese", "", ""], [null, 5, {}], ["苹果", "píngguǒ", "apple"]] });
    ok("tidy fills blanks, keeps given meanings, drops non-words", r.s === 200 && r.j.rows.length === 2 && r.j.rows[1].m === "apple" && r.j.rows[0].p, r.j);
    const lot = Array.from({ length: 100 }, (_, i) => [String.fromCharCode(0x4e00 + i), "", ""]);
    const many = await Promise.all(Array.from({ length: 30 }, () => call(S, "POST", "/api/tidy", { rows: lot })));
    const through = many.filter((x) => x.s === 200).length;
    ok("the daily allowance holds against 30 requests at once", through <= 15 && many.every((x) => x.s === 200 || x.s === 429), { through, codes: [...new Set(many.map((x) => x.s))] });
    r = await call(S, "GET", "/api/student"); ok("the allowance record never reaches the student", !("usage" in r.j.own));
  }

  // ---------- two devices: practice is joined, anything else is never saved over a newer copy ----------
  {
    const s1 = await call(S, "GET", "/api/student"), v0 = s1.j.ver || {};
    r = await call(S, "PUT", "/api/student?doc=progress", { data: { box: { "w:甲": { b: 2, due: 5, t: 100 }, "w:乙": { b: 1, due: 5, t: 300 } }, days: { "2026-12-01": 4 } } }); ok("practice saved from the phone", r.s === 200 && r.j.ver > 0, r.j);
    r = await call(S, "PUT", "/api/student?doc=progress", { base: 0, data: { box: { "w:甲": { b: 3, due: 9, t: 200 }, "w:乙": { b: 0, due: 1, t: 50 }, "w:丙": { b: 1, due: 2, t: 10 } }, days: { "2026-12-01": 2, "2026-12-02": 7 } } }); ok("practice saved from a stale laptop tab", r.s === 200, r.s);
    r = await call(S, "GET", "/api/student"); const pr = r.j.own.progress;
    ok("the two are joined: newest answer per word, larger day count", pr.box["w:甲"].b === 3 && pr.box["w:乙"].b === 1 && pr.box["w:丙"].b === 1 && pr.days["2026-12-01"] === 4 && pr.days["2026-12-02"] === 7, pr);
    r = await call(S, "PUT", "/api/student?doc=cards", { base: r.j.ver.cards || 0, data: { items: [{ id: "a1", h: "外", p: "wài", m: "outside" }] } }); ok("words saved with the current version", r.s === 200, r.s);
    const stale = (v0.cards || 0) - 100000;
    r = await call(S, "PUT", "/api/student?doc=cards", { base: stale > 0 ? stale : 1, data: { items: [] } }); ok("an out-of-date copy can't wipe newer words", r.s === 409, r.s);
    r = await call(S, "GET", "/api/student"); ok("...the words are still there", r.j.own.cards.items.length === 1, r.j.own.cards);
    r = await call(S, "PUT", "/api/student?doc=notes", { data: { items: [{ id: "__proto__", text: "x" }, { id: "ok-1A", text: "fine" }, { id: "has space", text: "y" }] } });
    r = await call(S, "GET", "/api/student"); ok("note ids are plain", r.j.own.notes.items.length === 1 && r.j.own.notes.items[0].id === "ok-1A", r.j.own.notes);
  }

  // ---------- sign out on every device ----------
  {
    const T2 = jar(); await call(T2, "POST", "/api/session", { password: PW }, { "x-real-ip": "10.0.0.2" });
    ok("a second device is signed in", (await call(T2, "GET", "/api/docs")).s === 200);
    ok("a student can't end the tutor's sessions", (await call(S, "POST", "/api/session", { everywhere: true })).s === 401);
    r = await call(T, "POST", "/api/session", { everywhere: true }); ok("the tutor signs out everywhere", r.s === 200, r.s);
    await new Promise((res) => setTimeout(res, 10500));           // other running copies of the server notice within ten seconds
    ok("the other device is signed out", (await call(T2, "GET", "/api/docs")).s === 401);
    ok("...on every tutor door", (await call(T2, "GET", "/api/invite?student=sa")).s === 401 && (await call(T2, "GET", "/api/student?as=sa")).s === 401 && (await call(T2, "GET", "/api/calendar?link=1")).s === 401 && (await call(T2, "POST", "/api/draft", { messages: [{ role: "user", content: "x" }] })).s === 401);
    ok("its status says so", (await call(T2, "GET", "/api/session")).j.signedIn === false);
    const T3 = jar(); await call(T3, "POST", "/api/session", { password: PW }, { "x-real-ip": "10.0.0.3" });
    ok("signing in again works", (await call(T3, "GET", "/api/docs")).s === 200);
    ok("students are untouched", (await call(S, "GET", "/api/student")).s === 200);
  }
  console.log("\n" + pass + " passed, " + fail + " failed"); bad.forEach((b) => console.log("FAILED:", b));
})().catch((e) => { console.error("battery crashed", e); process.exit(1); });
