// Shows the one message that fits where Stripe (or kewai) sent the student back.
(function () {
  var q = new URLSearchParams(location.search), s = q.get("s"), p = q.get("p");
  var el = document.querySelector('[data-s="' + (/^(ok|done|back|gone|error)$/.test(s || "") ? s : "error") + '"]');
  if (el) el.style.display = "block";
  var again = document.getElementById("again");
  if (again) { if (p && /^[A-Za-z0-9_.-]{10,700}$/.test(p)) again.href = "/api/pay?p=" + encodeURIComponent(p); else again.style.display = "none"; }
})();
