// The words of a payment email: the tutor's own text is used as written, the way to pay is never lost, nothing typed becomes markup or a
// second header, and the preview in the app starts from the same wording as the server.
const fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "../..");
const { compose, ASK, REMIND, SUBJECT } = require(ROOT + "/api/_words.js");
let pass = 0, fail = 0; const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " -> " + JSON.stringify(extra) : "")); } };
const v = { name: "Ana", date: "Thursday 3 December", minutes: 50, amount: "$50.00", class: "Mandarin class", me: "Joyce" };
const pay = { url: "https://paypal.me/x/50", word: "Pay $50.00 with PayPal", line: "You can pay here:" };
const count = (s, sub) => s.split(sub).length - 1;

let m = compose({}, false, v, pay);
ok("usual request", m.subject === "Mandarin class, Thursday 3 December: $50.00" && /^Hi Ana,\n\nFor our class on Thursday 3 December \(50 minutes\): \$50\.00\.\n\nYou can pay here: https:\/\/paypal\.me\/x\/50\n\nThank you!\nJoyce\n\n--\nSent for Joyce/.test(m.text), m);
ok("usual request has one button, before the thanks", count(m.html, "<a href") === 1 && m.html.indexOf("<a href") < m.html.indexOf("Thank you"));
m = compose({}, true, v, pay);
ok("usual reminder", /^Reminder: /.test(m.subject) && /A quick reminder about our class/.test(m.text) && count(m.html, "<a href") === 1);
m = compose({}, false, v, null);
ok("with no way to pay online there is no button and no gap", !/<a href/.test(m.html) && !/\{button\}/.test(m.text + m.html) && !/\n\n\n/.test(m.text), m.text);
m = compose({}, false, Object.assign({}, v, { name: "" }), pay);
ok("a student with no name is greeted without a stray space", /^Hi,\n/.test(m.text) && /<p[^>]*>Hi,<\/p>/.test(m.html), m.text);

m = compose({ askMsg: "Dear {name}\r\n\r\n\r\n{amount} for {class} on {date}, {minutes} min.\r\nLove, {me}", askSubj: "  {amount}\n for  {date} " }, false, v, pay);
ok("own words, with the blanks filled", /^Dear Ana\n\n\$50\.00 for Mandarin class on Thursday 3 December, 50 min\.\nLove, Joyce\n\nYou can pay here: /.test(m.text), m.text);
ok("the button is added at the end when the message has none", count(m.html, "<a href") === 1 && m.html.indexOf("Love, Joyce") < m.html.indexOf("<a href"));
ok("the subject is one line", m.subject === "$50.00 for Thursday 3 December" && !/[\r\n]/.test(m.subject), m.subject);
m = compose({ askMsg: "Pay below {button} thanks\n\n{button}\n\nBye" }, false, v, pay);
ok("{button} inside a line keeps the words around it", /Pay below\s+thanks/.test(m.text) && count(m.html, "<a href") === 2 && !/\{button\}/.test(m.text + m.html), m.text);
m = compose({ askMsg: "{button}" }, false, v, null);
ok("a message that is only the button, with nothing to pay with, still sends the footer", /^--\nSent for Joyce/.test(m.text) && !/\{button\}/.test(m.html), m.text);
m = compose({ askMsg: '<script>alert(1)</script> <a href="x">x</a> & "q" {name}\n\n{nope} {amount}$& $1' }, false, Object.assign({}, v, { name: "<b>A</b>&" }), pay);
ok("nothing typed, and nothing in a name, becomes markup", !/<script|<b>|<a href="x"/.test(m.html) && /&lt;script&gt;/.test(m.html) && /&lt;b&gt;A&lt;\/b&gt;&amp;/.test(m.html), m.html);
ok("unknown blanks and dollar signs are left as typed", /\{nope\} \$50\.00\$& \$1/.test(m.text), m.text);
m = compose({ askMsg: "x".repeat(5000), askSubj: "s".repeat(500) }, false, v, pay);
ok("very long text is cut, not refused", m.text.length < 1800 && m.subject.length <= 200, [m.text.length, m.subject.length]);
m = compose({ askMsg: "   \n \n ", remindMsg: null, askSubj: 5 }, false, v, pay);
ok("blank or odd settings fall back to the usual wording", /For our class on/.test(m.text) && m.subject === "5", m.subject);
m = compose({ askMsg: "A", remindMsg: "B {amount}" }, true, v, pay);
ok("the reminder uses its own message", /^B \$50\.00\n/.test(m.text) && /^Reminder: /.test(m.subject), m.text);
m = compose({ askMsg: "Hi\u0000\u0007 {name} ok" }, false, v, pay);
ok("control characters are dropped", !/[\u0000-\u0008\u000b-\u001f]/.test(m.text), JSON.stringify(m.text));

// the app's preview starts from the same wording
const app = fs.readFileSync(ROOT + "/app.js", "utf8"), mw = /const MAILW = (\{[\s\S]*?\});\nfunction mailPreview/.exec(app);
let M = null; try { M = mw && Function("return " + mw[1])(); } catch (e) {}
ok("the app and the server start from the same wording", !!M && M.ask === ASK && M.remind === REMIND && M.subj === SUBJECT, M);
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
