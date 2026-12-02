// Notifications to the iPhone app, sent through Apple. Quietly does nothing until the three APNS_* settings exist.
// A message never carries what was written, only that something is waiting.
const http2 = require("http2");
const crypto = require("crypto");

const TOPIC = "app.kewai.ios";
const ready = () => !!(process.env.APNS_KEY && process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID);
let made = { t: "", at: 0 };
function bearer() {
  if (made.t && Date.now() - made.at < 40 * 60000) return made.t;       // Apple wants the same one reused for up to an hour
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const text = b({ alg: "ES256", kid: process.env.APNS_KEY_ID }) + "." + b({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  const key = String(process.env.APNS_KEY).replace(/\\n/g, "\n");
  made = { t: text + "." + crypto.sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }).toString("base64url"), at: Date.now() };
  return made.t;
}
const post = (host, token, payload) => new Promise((done) => {
  let c, over = false; const end = (r) => { if (over) return; over = true; try { c && c.close(); } catch (e) {} done(r); };
  try {
    c = http2.connect("https://" + host); c.on("error", () => end({ status: 0 }));
    const rq = c.request({ ":method": "POST", ":path": "/3/device/" + token, authorization: "bearer " + bearer(), "apns-topic": TOPIC, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" });
    let status = 0, body = "";
    rq.on("response", (h) => { status = Number(h[":status"]) || 0; }); rq.on("data", (d) => { body += d; });
    rq.on("end", () => { let reason = ""; try { reason = JSON.parse(body).reason || ""; } catch (e) {} end({ status, reason }); });
    rq.on("error", () => end({ status: 0 })); rq.setTimeout(4000, () => end({ status: 0 }));
    rq.end(JSON.stringify(payload));
  } catch (e) { end({ status: 0 }); }
});
// who: "tutor" or "s:<student id>". Never throws and never takes more than a few seconds, so a save is not held up by it.
async function notify(pool, who, title, body) {
  if (!ready()) return;
  const work = (async () => {
    const { rows } = await pool.query("select token from push_tokens where who = $1 order by updated_at desc limit 8", [who]);
    const payload = { aps: { alert: { title: String(title).slice(0, 80), body: String(body).slice(0, 160) }, sound: "default" } };
    await Promise.all(rows.map(async ({ token }) => {
      let r = await post("api.push.apple.com", token, payload);
      if (r.status === 400 && r.reason === "BadDeviceToken") r = await post("api.sandbox.push.apple.com", token, payload);   // a build installed from Xcode
      if (r.status === 410 || (r.status === 400 && r.reason === "BadDeviceToken")) await pool.query("delete from push_tokens where token = $1", [token]);
    }));
  })().catch(() => {});
  await Promise.race([work, new Promise((r) => setTimeout(r, 6000))]);
}
module.exports = { notify, ready };
