/* Confirmation et désinscription de la newsletter : un clic est exigé (un antivirus qui visite le lien ne valide rien). */
(function () {
  "use strict";
  var box = document.getElementById("nlAction");
  if (!box) return;
  var out = document.getElementById("nlResult");
  var btn = document.getElementById("nlButton");
  var token = new URLSearchParams(location.search).get("token") || "";
  if (!token) { out.textContent = box.getAttribute("data-missing"); btn.hidden = true; return; }
  btn.addEventListener("click", function () {
    btn.disabled = true;
    fetch("/api/newsletter/" + box.getAttribute("data-action"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token })
    })
      .then(function (r) {
        out.textContent = box.getAttribute(r.ok ? "data-done" : "data-fail");
        btn.hidden = r.ok;
        btn.disabled = false;
      })
      .catch(function () { out.textContent = box.getAttribute("data-fail"); btn.disabled = false; });
  });
})();
