// Address suggestions while the tutor types where a class is. Tutor only.
// GET ?q=<what was typed>&near=<lat,lon>   ->   { items: [{ label, lat, lon }] }
// The typed text goes to Photon (photon.komoot.io, built on OpenStreetMap) from here, so the tutor's device never talks to it
// and nothing about her or her students is sent with it. No key is needed. If it is slow or down, the answer is an empty list.
const { db, send, guard, live } = require("./_lib");

const US = { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY" };
const clean = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

// One suggestion as a line a person would write on an envelope: "Joe Coffee Company, 9 East 13th Street, New York, NY 10003".
function label(p) {
  const name = clean(p.name), street = clean(p.street), no = clean(p.housenumber), city = clean(p.city || p.town || p.village || p.district || p.county), state = clean(p.state), zip = clean(p.postcode), us = p.countrycode === "US";
  const road = street ? (us || /^(GB|CA|AU|NZ|IE|SG|HK|IN)$/.test(p.countrycode || "") ? [no, street] : [street, no]).filter(Boolean).join(" ") : "";
  const parts = [];
  if (name && name !== street) parts.push(name);
  if (road) parts.push(road);
  if (us) { if (city) parts.push(city); const tail = [US[state] || state, zip].filter(Boolean).join(" "); if (tail) parts.push(tail); }
  else { const town = [zip, city].filter(Boolean).join(" "); if (town) parts.push(town); if (state && state !== city) parts.push(state); const c = clean(p.country); if (c) parts.push(c); }
  return parts.join(", ").slice(0, 300);
}
const coords = (lat, lon) => (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null);

module.exports = async (req, res) => {
  if (!guard(req, res)) return;
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  try {
    const pool = await db(req);
    if (!(await live(pool, req))) return send(res, 401, { error: "signed_out" });
    const q = clean(req.query && req.query.q);
    if (q.length < 3 || /^https?:/i.test(q)) return send(res, 200, { items: [] });
    // Lean towards places near where she last picked one; failing that, near where the request came from.
    const n = String((req.query && req.query.near) || "").split(","), h = req.headers || {};
    const near = (n.length === 2 && coords(+n[0], +n[1])) || coords(parseFloat(h["x-vercel-ip-latitude"]), parseFloat(h["x-vercel-ip-longitude"]));
    const u = "https://photon.komoot.io/api/?limit=6&lang=en&q=" + encodeURIComponent(q) + (near ? "&lat=" + near[0].toFixed(3) + "&lon=" + near[1].toFixed(3) : "");
    let items = [];
    if (process.env.PLACES_FAKE === "1") items = [{ label: q + " Street 1, Testville, NY 10001", lat: 40.7, lon: -74 }];
    else try {
      const r = await fetch(u, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "kewai.app address suggestions" } });
      if (r.ok) {
        const j = await r.json(), seen = new Set();
        (Array.isArray(j && j.features) ? j.features : []).forEach((f) => {
          const p = f && f.properties, g = f && f.geometry && f.geometry.coordinates;
          if (!p || typeof p !== "object") return;
          const l = label(p), at = Array.isArray(g) ? coords(+g[1], +g[0]) : null;
          if (l.length < 6 || seen.has(l)) return; seen.add(l);
          items.push({ label: l, lat: at ? +at[0].toFixed(3) : null, lon: at ? +at[1].toFixed(3) : null });
        });
      }
    } catch (e) {}
    return send(res, 200, { items: items.slice(0, 5) });
  } catch (e) { return send(res, 500, { error: "failed" }); }
};
