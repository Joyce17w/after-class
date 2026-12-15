// Notifications to the iPhone app, sent through Apple. Quietly does nothing until the three APNS_* settings exist.
// A message never carries what was written, only that something is waiting.
const http2 = require("http2");
const crypto = require("crypto");

const TOPIC = "app.kewai.ios";
// Apple runs two services: one for apps from the App Store and TestFlight, one ("sandbox") for a build installed from Xcode.
// Each has its own key here, limited to this app.
const KEYS = { "api.push.apple.com": ["APNS_KEY", "APNS_KEY_ID"], "api.sandbox.push.apple.com": ["APNS_SANDBOX_KEY", "APNS_SANDBOX_KEY_ID"] };
const has = (host) => !!(process.env.APNS_TEAM_ID && process.env[KEYS[host][0]] && process.env[KEYS[host][1]]);
const ready = () => Object.keys(KEYS).some(has);
const made = {};
function bearer(host) {
  const m = made[host]; if (m && Date.now() - m.at < 40 * 60000) return m.t;       // Apple wants the same one reused for up to an hour
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const text = b({ alg: "ES256", kid: process.env[KEYS[host][1]] }) + "." + b({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  const key = String(process.env[KEYS[host][0]]).replace(/\\n/g, "\n");
  made[host] = { t: text + "." + crypto.sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }).toString("base64url"), at: Date.now() };
  return made[host].t;
}
const post = (host, token, payload) => new Promise((done) => {
  let c, over = false; const end = (r) => { if (over) return; over = true; try { c && c.close(); } catch (e) {} done(r); };
  try {
    c = http2.connect("https://" + host); c.on("error", () => end({ status: 0 }));
    const rq = c.request({ ":method": "POST", ":path": "/3/device/" + token, authorization: "bearer " + bearer(host), "apns-topic": TOPIC, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" });
    let status = 0, body = "";
    rq.on("response", (h) => { status = Number(h[":status"]) || 0; }); rq.on("data", (d) => { body += d; });
    rq.on("end", () => { let reason = ""; try { reason = JSON.parse(body).reason || ""; } catch (e) {} end({ status, reason }); });
    rq.on("error", () => end({ status: 0 })); rq.setTimeout(4000, () => end({ status: 0 }));
    rq.end(JSON.stringify(payload));
  } catch (e) { end({ status: 0 }); }
});
// Local testing only: PUSH_FAKE=1 keeps what would have been sent, for the tests, and is ignored on Vercel.
const fake = () => !process.env.VERCEL && process.env.PUSH_FAKE === "1";
const pushed = [];
// who: "tutor" or "s:<student id>". Never throws and never takes more than a few seconds, so a save is not held up by it.
async function notify(pool, who, title, body) {
  if (fake()) { pushed.push({ who, title: String(title), body: String(body) }); if (pushed.length > 100) pushed.shift(); return; }
  if (!ready()) return;
  const work = (async () => {
    const { rows } = await pool.query("select token from push_tokens where who = $1 order by updated_at desc limit 8", [who]);
    const payload = { aps: { alert: { title: String(title).slice(0, 80), body: String(body).slice(0, 160) }, sound: "default" } };
    return Promise.all(rows.map(async ({ token }) => {
      // A phone's address belongs to one of the two services; the wrong one answers BadDeviceToken, so the other is tried.
      const hosts = Object.keys(KEYS).filter(has); let r = { status: 0 }, bad = 0;
      for (const host of hosts) { r = await post(host, token, payload); if (r.status === 200) break; if (r.status === 410 || (r.status === 400 && r.reason === "BadDeviceToken")) bad++; else break; }
      if (r.status !== 200 && bad === Object.keys(KEYS).length) await pool.query("delete from push_tokens where token = $1", [token]);
      console.log("push", /^s:/.test(who) ? "student" : "tutor", r.status, r.reason || "", hosts.length);   // no names, addresses or text
      return r;
    }));
  })().catch((e) => { console.log("push failed", String((e && e.code) || (e && e.message) || e).slice(0, 120)); });
  return Promise.race([work, new Promise((r) => setTimeout(r, 6000))]);
}
module.exports = { notify, ready, pushed };
