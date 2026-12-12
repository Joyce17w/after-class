// The words of a payment email. The tutor can write their own (Money, "Rates and how they pay"); these are the ones used otherwise.
// A message is plain text with places for {name} {date} {minutes} {amount} {class} {me}, and {button} on a line of its own where the
// pay button goes. app.js has the same few lines for its preview: change both together.
const ASK = "Hi {name},\n\nFor our class on {date} ({minutes} minutes): {amount}.\n\n{button}\n\nThank you!\n{me}";
const REMIND = "Hi {name},\n\nA quick reminder about our class on {date} ({minutes} minutes): {amount}.\n\n{button}\n\nThank you!\n{me}";
const SUBJECT = "{class}, {date}: {amount}";
const clean = (v, max) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").slice(0, max);
const fill = (t, vars) => (vars.name ? t : t.replace(/[ \t]*\{name\}/g, "")).replace(/\{(name|date|minutes|amount|class|me)\}/g, (m, k) => String(vars[k] == null ? "" : vars[k]));
const h = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// vars: { name, date, minutes, amount, class, me }. pay: { url, word, line } or null. talk: the "Write back" page for this
// student, or "" (see _talk.js). Returns { subject, text, html }.
function compose(st, remind, vars, pay, talk) {
  const own = clean(remind ? st.remindMsg : st.askMsg, 1500).trim(), tpl = own || (remind ? REMIND : ASK);
  let parts = tpl.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  const has = parts.some((p) => p.indexOf("{button}") >= 0);
  if (pay && !has) parts.push("{button}");                                   // the way to pay is never left out
  parts = parts.map((p) => p.indexOf("{button}") >= 0 ? (pay ? { button: true, rest: p.replace(/\{button\}/g, "").trim() } : { rest: p.replace(/\{button\}/g, "").trim() }) : { rest: p })
    .filter((p) => p.button || p.rest);
  talk = /^https:\/\/[^\s"<>]+$/.test(String(talk || "")) ? String(talk) : "";
  const foot = talk ? "Sent for " + vars.me + " by kewai." : "Sent for " + vars.me + " by kewai. Reply to this email and it goes straight to " + vars.me + ".";
  const ask = talk ? "Questions about this? Write back to " + vars.me + ":" : "";
  const text = parts.map((p) => [p.rest ? fill(p.rest, vars) : "", p.button ? pay.line + " " + pay.url : ""].filter(Boolean).join("\n")).concat(talk ? [ask + " " + talk] : []).concat(["--\n" + foot]).join("\n\n");
  const P = 'style="margin:0 0 16px"';
  const html = '<div style="font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1b19;max-width:520px">'
    + parts.map((p) => (p.rest ? "<p " + P + ">" + h(fill(p.rest, vars)).replace(/\n/g, "<br>") + "</p>" : "")
      + (p.button ? "<p " + P + '><a href="' + h(pay.url) + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">' + h(pay.word) + "</a></p>" : "")).join("")
    + (talk ? '<p style="margin:8px 0 0;font-size:15px">' + h(ask) + ' <a href="' + h(talk) + '" style="color:#1c1b19;font-weight:600">Write back</a></p>' : "")
    + '<p style="margin:24px 0 0;font-size:13px;color:#77746c">' + h(foot) + "</p></div>";
  const subj = fill(clean(st.askSubj, 150).replace(/\s+/g, " ").trim() || SUBJECT, vars).replace(/\s+/g, " ").trim().slice(0, 200);
  return { subject: (remind ? "Reminder: " : "") + subj, text, html };
}
module.exports = { compose, ASK, REMIND, SUBJECT };
