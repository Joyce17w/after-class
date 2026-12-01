// Runs the app outside Claude: in a browser tab or added to a phone's home screen.
// Inside Claude the page is given `window.claude` and this file does nothing.
// Here it supplies the same two services the app asks for:
//   sample    - drafting, through the Anthropic API with the key saved on this device
//   downloads - saving or sharing a finished file
// Everything else (students, sheets, settings) is kept by the app in this browser's storage.
(function () {
  if (window.claude && window.claude.use) return;

  var KEY = "kehou-key", DATA = "kehou";
  var SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.15.0/+esm";
  var MODEL = "claude-opus-5-5";
  var EFFORT = { quick: "low", default: "medium", complex: "high" };

  function getKey() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function setKey(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) {} }

  var sdk = null;
  function loadSdk() {
    if (!sdk) sdk = import(SDK_URL).then(function (m) { return m.default; }, function () { sdk = null; throw { code: "offline" }; });
    return sdk;
  }

  function b64(blob) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1]); };
      r.onerror = function () { no({ code: "image_rejected" }); };
      r.readAsDataURL(blob);
    });
  }

  function mapError(e, Anthropic, signal) {
    if (e && e.code && !e.status && !(e instanceof Error)) return e;
    if ((signal && signal.aborted) || e instanceof Anthropic.APIUserAbortError) return { code: "cancelled" };
    var msg = String((e && e.message) || "");
    if (e instanceof Anthropic.AuthenticationError) return { code: "bad_key", message: msg };
    if (e instanceof Anthropic.PermissionDeniedError) return { code: "key_denied", message: msg };
    if (e instanceof Anthropic.RateLimitError) return { code: "rate_limited", message: msg };
    if (e instanceof Anthropic.BadRequestError) {
      if (/credit balance/i.test(msg)) return { code: "no_credit", message: msg };
      if (/too long|too large/i.test(msg)) return { code: "prompt_too_large", message: msg };
      if (/image/i.test(msg)) return { code: "image_rejected", message: msg };
      return { code: "bad_request", message: msg };
    }
    if (e instanceof Anthropic.APIConnectionError) return { code: "offline", message: msg };
    return { code: "failed", message: msg };
  }

  async function run(input, opts) {
    opts = opts || {};
    var key = getKey();
    if (!key) throw { code: "no_key" };
    var Anthropic = await loadSdk();
    var client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });

    var messages = typeof input === "string"
      ? [{ role: "user", content: input }]
      : input.map(function (m) { return { role: m.role, content: m.content }; });
    if (opts.images && opts.images.length) {
      var last = messages[messages.length - 1], parts = [];
      for (var i = 0; i < opts.images.length; i++) {
        var img = opts.images[i];
        parts.push({ type: "image", source: { type: "base64", media_type: img.type || "image/jpeg", data: await b64(img) } });
      }
      parts.push({ type: "text", text: String(last.content) });
      last.content = parts;
    }

    var text = "";
    try {
      var stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: EFFORT[opts.modelTier] || EFFORT.default },
        messages: messages
      }, { signal: opts.signal });
      stream.on("text", function (delta) {
        text += delta;
        if (opts.onText) { try { opts.onText({ text: text, delta: delta }); } catch (e) {} }
      });
      var msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") throw { code: "refused" };
      var out = msg.content.filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
      return { text: out, truncated: msg.stop_reason === "max_tokens" };
    } catch (e) {
      throw mapError(e, Anthropic, opts.signal);
    }
  }

  function parseJson(text) {
    var t = String(text).trim().replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(t); } catch (e) {}
    var a = t.search(/[{\[]/), b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
    throw { code: "invalid_json" };
  }

  var sample = function (input, opts) { return run(input, opts); };
  sample.json = async function (input, opts) { return parseJson((await run(input, opts)).text); };
  sample.limits = function () { return Promise.resolve({ images: true }); };

  var TYPES = { ics: "text/calendar", html: "text/html", pdf: "application/pdf", json: "application/json", txt: "text/plain",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  function link(blob, filename) {
    var a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  var downloads = {
    // On a phone this opens the share sheet, so a sheet can go straight to Messages, WeChat or Mail.
    save: async function (o) {
      var ext = (/\.([a-z0-9]+)$/i.exec(o.filename) || [])[1] || "";
      var type = TYPES[ext.toLowerCase()] || "application/octet-stream";
      var blob = o.data instanceof Blob ? (o.data.type ? o.data : new Blob([o.data], { type: type })) : new Blob([o.data], { type: type });
      var phone = window.matchMedia && matchMedia("(pointer: coarse)").matches;
      if (phone && navigator.canShare) {
        var file = new File([blob], o.filename, { type: blob.type });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; }
          catch (e) { if (e && e.name === "AbortError") throw { code: "declined" }; }
        }
      }
      link(blob, o.filename);
    }
  };

  var services = { sample: sample, downloads: downloads };
  window.claude = { use: function (name) { return Promise.resolve(services[name] || null); } };

  // ---------- "This device" card on the My style page ----------
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var note = "";
  function count() {
    try { var o = JSON.parse(localStorage.getItem(DATA) || "{}"), n = 0; for (var k in o) if (o[k] && o[k].kind === "lesson") n++; return n; } catch (e) { return 0; }
  }
  window.kehouLocal = {
    hasKey: function () { return !!getKey(); },
    card: function () {
      var k = getKey();
      return '<div class="card" id="local-card"><h2>This device</h2>' +
        '<label class="f">Anthropic API key, for drafting<input id="local-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (k ? "Saved. Paste a new key to replace it." : "sk-ant-…") + '"></label>' +
        '<p class="hint">' + (k ? "A key is saved on this device (ends in " + esc(k.slice(-4)) + "). " : "Drafting needs a key from console.anthropic.com. ") +
        "It is billed to that account as you use it, separately from a Claude subscription. The key stays on this device and is sent only to Anthropic.</p>" +
        (k ? '<div class="actions"><button class="btn sm" data-local="forget">Remove the key</button></div>' : "") +
        '<h2 style="margin-top:8px">Backup</h2>' +
        '<p class="hint">Students and sheets are kept on this device only. Save a backup now and then, and use it to move everything to another phone or laptop.</p>' +
        '<div class="actions"><button class="btn sm" data-local="backup">Save a backup</button>' +
        '<label class="btn sm" style="cursor:pointer">Restore from a backup<input id="local-restore" type="file" accept="application/json,.json" hidden></label></div>' +
        (note ? '<p class="hint" role="status">' + esc(note) + "</p>" : "") + "</div>";
    }
  };
  // Asks Anthropic for its model list: free, and it fails the same way drafting would.
  function checkKey(key) {
    return loadSdk().then(function (Anthropic) {
      var client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
      return client.models.list({ limit: 1 }).then(function () { return "Key saved, and Anthropic accepts it. You're ready to draft."; }, function (e) {
        if (e instanceof Anthropic.AuthenticationError) return "Key saved, but Anthropic doesn't recognise it. It may have been deleted or copied incompletely. Create a new key at console.anthropic.com and paste it here.";
        if (e instanceof Anthropic.PermissionDeniedError) return "Key saved, but Anthropic says it isn't allowed: " + String(e.message || "");
        return "Key saved. Couldn't check it just now; try drafting.";
      });
    }).catch(function () { return "Key saved. Couldn't check it just now; try drafting."; });
  }
  function repaint(msg) {
    note = msg || "";
    var el = document.getElementById("local-card");
    if (el) el.outerHTML = window.kehouLocal.card();
  }
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    if (el.id === "local-key") {
      var v = el.value.replace(/\s+/g, "");
      if (!v) return;
      if (/…|\.\.\./.test(v) || v.indexOf("sk-ant-") !== 0 || v.length < 80) {
        repaint("That isn't a whole key, so it wasn't saved. A key starts with sk-ant- and is about 100 characters long. The console shows it in full only once, when you create it; the shortened one in the list of keys won't work.");
        return;
      }
      setKey(v); repaint("Key saved. Checking it with Anthropic…");
      checkKey(v).then(function (r) { if (getKey() === v) repaint(r); });
    } else if (el.id === "local-restore" && el.files && el.files[0]) {
      el.files[0].text().then(function (t) {
        var inc = JSON.parse(t), cur = {};
        if (!inc || typeof inc !== "object" || Array.isArray(inc)) throw 0;
        try { cur = JSON.parse(localStorage.getItem(DATA) || "{}"); } catch (e) {}
        var n = 0;
        for (var k in inc) if (inc[k] && typeof inc[k] === "object" && (k === "settings" || inc[k].kind)) { cur[k] = inc[k]; n++; }
        if (!n) throw 0;
        localStorage.setItem(DATA, JSON.stringify(cur));
        location.reload();
      }).catch(function () { repaint("That file isn't a backup from this app."); });
    }
  });
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-local]");
    if (!b) return;
    var act = b.getAttribute("data-local");
    if (act === "forget") { setKey(""); repaint("Key removed from this device."); }
    if (act === "backup") {
      var d = new Date(), stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      downloads.save({ filename: "after-class backup " + stamp + ".json", data: localStorage.getItem(DATA) || "{}" })
        .then(function () { repaint("Backup saved (" + count() + " sheets)."); }, function () {});
    }
  });

  // Ask the browser not to clear this app's storage, and keep the app working offline.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
