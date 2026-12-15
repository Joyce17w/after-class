// Tests for the demo space and today's server fixes, against the scratch server.
const fs = require("fs"); const B = "http://localhost:" + (process.env.KEWAI_TEST_PORT || 4199);
const env = {}; fs.readFileSync(__dirname + "/../.env.test", "utf8").split("\n").forEach((l) => { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2]; });
if (process.env.DATABASE_URL) env.DATABASE_URL = process.env.DATABASE_URL;      // tools/check.sh may point the run at another scratch database
if (!/(localhost|127\.0\.0\.1).*(stress|test)/.test(env.DATABASE_URL || "")) { console.error("Refusing: DATABASE_URL is not a local scratch database."); process.exit(2); }      // as tools/check.sh
process.env.SESSION_SECRET = env.SESSION_SECRET;
const { demoCode } = require("../../api/_demo.js");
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
  // Whatever an earlier suite left in the demo space is made to look two hours old, so signing in puts it back to the
  // starting state (a space someone used in the last half hour is deliberately left alone).
  try { require("child_process").execSync(`psql "${env.DATABASE_URL}" -qc "update demo_docs set updated_at = updated_at - interval '2 hours'"`, { stdio: "ignore" }); } catch (e) {}
  const code = demoCode(); let r;
  // real tutor with one private student, to prove the demo never sees it
  const R = jar(); r = await call(R, "POST", "/api/session", { password: env.TUTOR_PASSWORD }); ok("real tutor signs in", r.s === 200, r.s);
  await call(R, "PUT", "/api/docs?id=real-secret", { data: { id: "real-secret", kind: "student", name: "REAL-PRIVATE-PERSON", memory: [] } });
  const T = jar(); r = await call(T, "POST", "/api/session", { password: env.DEMO_PASSWORD }); ok("demo tutor signs in", r.s === 200 && r.j.demo === true, r);
  r = await call(T, "GET", "/api/docs"); ok("demo tutor sees the seeded students, nothing real", r.s === 200 && r.j.docs.some((d) => d.id === "demo-ana") && !/REAL-PRIVATE/.test(r.t), r.s);
  const A = jar(); r = await call(A, "POST", "/api/student", { code }); ok("demo code opens the student side", r.s === 200, r);
  r = await call(A, "GET", "/api/student"); ok("Ana's page loads", r.s === 200 && r.j.student.name === "Ana" && r.j.sheets.length === 2, r.s);

  // the code written in the review notes survives anything a visitor does to Ana
  r = await call(T, "POST", "/api/invite?student=demo-ana", {}); ok("demo tutor replaces Ana's link", r.s === 200 && r.j.code !== code, r.s);
  let A2 = jar(); r = await call(A2, "POST", "/api/student", { code }); ok("...the review code still works", r.s === 200, r);
  r = await call(A2, "GET", "/api/student"); ok("...and shows Ana", r.s === 200 && r.j.student.name === "Ana", r.s);
  r = await call(T, "DELETE", "/api/invite?student=demo-ana", {}); ok("demo tutor turns Ana's side off", r.s === 200, r.s);
  A2 = jar(); r = await call(A2, "POST", "/api/student", { code }); ok("...the review code still works", r.s === 200, r);
  r = await call(T, "DELETE", "/api/docs?id=demo-ana", {}); ok("demo tutor deletes Ana", r.s === 200, r.s);
  const burst = await Promise.all(Array.from({ length: 20 }, () => call(jar(), "POST", "/api/student", { code }, { "x-real-ip": "10.9.9.9" })));
  ok("...20 people typing the code at once all get in", burst.every((x) => x.s === 200), burst.map((x) => x.s));
  r = await call(T, "GET", "/api/docs"); const ids = r.j.docs.map((d) => d.id).sort();
  ok("the demo is whole again after the burst", r.s === 200 && ["demo-ana", "demo-ben", "demo-l1", "demo-l2", "demo-l3", "settings"].every((x) => ids.includes(x)) && ids.length === 6, ids);
  r = await call(T, "GET", "/api/invite?student=demo-ben"); ok("Ben's link is back too", r.s === 200 && !!r.j.code, r.j);
  r = await call(jar(), "POST", "/api/student", { code: "ZZZZZZZ9" }, { "x-real-ip": "10.9.9.8" }); ok("a wrong code is still refused", r.s === 401, r.s);
  r = await call(R, "GET", "/api/docs"); ok("the real space is untouched by all that", r.s === 200 && /REAL-PRIVATE/.test(r.t) && !/demo-ana/.test(r.t), r.s);

  // signing out one side of the demo leaves the other
  const D = jar(); await call(D, "POST", "/api/session", { password: env.DEMO_PASSWORD }); await call(D, "POST", "/api/student", { code });
  r = await call(D, "GET", "/api/student"); ok("one browser: demo tutor and demo student together", r.s === 200, r.s);
  r = await call(D, "DELETE", "/api/student", {}); ok("student sign-out answers", r.s === 200, r.s); r = await call(D, "GET", "/api/session"); ok("student signs out, tutor stays in", r.j.signedIn === true && r.j.demo === true, r.j);
  r = await call(D, "GET", "/api/docs"); ok("...and can still read the demo", r.s === 200 && /demo-ana/.test(r.t), r.s);
  await call(D, "POST", "/api/student", { code }); r = await call(D, "DELETE", "/api/session", {}); ok("tutor sign-out answers", r.s === 200, r.s);
  r = await call(D, "GET", "/api/student"); ok("tutor signs out, student stays in", r.s === 200 && r.j.student.name === "Ana", r.s);
  r = await call(D, "GET", "/api/docs"); ok("...and the tutor side is closed", r.s === 401, r.s);
  await call(D, "DELETE", "/api/student", {}); r = await call(D, "GET", "/api/session"); ok("both out: browser has left the demo", !r.j.signedIn && !r.j.demo && !D.c.ac_space, [r.j, Object.keys(D.c)]);

  // "sign out on every device" in the demo ends only that browser
  const T2 = jar(); await call(T2, "POST", "/api/session", { password: env.DEMO_PASSWORD });
  r = await call(T2, "POST", "/api/session", { everywhere: true }); ok("demo sign-out-everywhere answers", r.s === 200, r.s);
  r = await call(T2, "GET", "/api/docs"); ok("...that browser is out", r.s === 401, r.s);
  r = await call(T, "GET", "/api/docs"); ok("...another demo visitor is not", r.s === 200, r.s);
  r = await call(R, "GET", "/api/docs"); ok("...nor the real tutor", r.s === 200, r.s);

  // the demo holds small things, and not many
  r = await call(T, "PUT", "/api/docs?id=big", { data: { id: "big", kind: "lesson", rawNotes: "x".repeat(400e3) } }); ok("demo refuses a 400 KB document", r.s === 413, r.s);
  r = await call(R, "PUT", "/api/docs?id=big", { data: { id: "big", kind: "lesson", studentId: "real-secret", rawNotes: "x".repeat(400e3) } }); ok("the real tutor can still save one", r.s === 200, r.s);
  await call(R, "DELETE", "/api/docs?id=big", {});
  const many = await Promise.all(Array.from({ length: 320 }, (_, i) => call(T, "PUT", "/api/docs?id=fill-" + i, { data: { id: "fill-" + i, kind: "lesson", studentId: "demo-ana", date: "2026-01-01", review: {} } })));
  r = await call(T, "GET", "/api/docs"); ok("demo stops near 300 documents", r.j.docs.length <= 303 && many.some((x) => x.s === 413), [r.j.docs.length, many.filter((x) => x.s === 413).length]);
  r = await call(T, "PUT", "/api/docs?id=demo-ben", { data: (r.j.docs.find((d) => d.id === "demo-ben") || {}).data }); ok("...but existing ones can still be saved", r.s === 200, r.s);

  // drafting: no key on this server, so a clear answer and no hang
  r = await call(T, "POST", "/api/draft", { messages: [{ role: "user", content: "hi" }] }); ok("draft without a key answers no_key", process.env.DRAFT_FAKE ? r.s === 200 : r.s === 503 && r.j.error === "no_key", r.s);
  r = await call(T, "POST", "/api/draft", { messages: "nope" }); ok("draft refuses a bad body", r.s === 400 || r.s === 503, r.s);

  // damaged cookie: not a crash
  r = await fetch(B + "/api/docs", { headers: { Cookie: "x=%E0%A4%A; ac_session=%" } }); ok("a damaged cookie is a sign-out, not an error", r.status === 401, r.status);
  r = await fetch(B + "/api/session", { headers: { Cookie: "ac_space=%E0%A4%A" } }); ok("...on the session check too", r.status === 200, r.status);

  // calendar: a class that ends on a date keeps its last evening
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), wd = new Date(Date.now() + 2 * 864e5).getUTCDay();
  await call(R, "PUT", "/api/docs?id=settings", { data: { id: "settings", kind: "settings", tz: "America/New_York", noSample: true } });
  await call(R, "PUT", "/api/docs?id=cal1", { data: { id: "cal1", kind: "student", name: "Cal", memory: [], usual: "C:\\new; place", slots: [{ id: "k1", day: wd, time: "19:30", mins: 50, since: day(-20), until: day(16), where: "person" }, { id: "kbad", day: "x", time: "10:00", mins: 50 }, { id: "kbad2", day: 9, time: "10:00" }] } });
  const lk = (await call(R, "POST", "/api/invite?student=cal1", {})).j; const C = jar(); await call(C, "POST", "/api/student", { token: lk.token });
  const me = (await call(C, "GET", "/api/student")).j; r = await call(null, "GET", "/api/calendar?u=cal1&sk=" + me.cal);
  const until = (/UNTIL=(\d{8})T235959Z/.exec(r.t) || [])[1], want = day(17).replace(/-/g, "");
  ok("student feed: the end date covers the last evening class", r.s === 200 && until === want, [until, want]);
  ok("student feed: no broken weekday", !/BYDAY=undefined/.test(r.t) && (r.t.match(/BEGIN:VEVENT/g) || []).length === 1, (r.t.match(/BYDAY=\w+/g) || []));
  ok("student feed: backslash in a place is escaped", r.t.includes("LOCATION:C:" + String.fromCharCode(92, 92) + "new" + String.fromCharCode(92) + "; place"), (/LOCATION:.*/.exec(r.t) || [])[0]);
  const tk = (await call(R, "GET", "/api/calendar?link=1")).j.k; r = await call(null, "GET", "/api/calendar?k=" + tk);
  ok("tutor feed: floating end date unchanged", new RegExp("UNTIL=" + day(16).replace(/-/g, "") + "T235959(;|\\r|$)", "m").test(r.t), (/UNTIL=\S+/.exec(r.t) || [])[0]);

  // shapes: arrays posing as strings are dropped
  r = await call(C, "PUT", "/api/student?doc=notes", { data: { items: [{ id: ["a"], date: ["2026-01-01"], kind: "q", text: "x" }, { id: "ok1", date: ["2026-01-01"], kind: "q", text: "kept" }] } });
  const nn = (await call(C, "GET", "/api/student")).j.own.notes.items; ok("note ids and dates are always plain text", r.s === 200 && nn.length === 1 && nn[0].id === "ok1" && nn[0].date === "", nn);
  await call(R, "DELETE", "/api/docs?id=cal1", {}); await call(R, "DELETE", "/api/docs?id=real-secret", {});

  console.log("\n" + pass + " passed, " + fail + " failed"); bad.forEach((b) => console.log("  FAIL " + b)); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
