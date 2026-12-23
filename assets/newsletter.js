/* Inscription à la newsletter. Le formulaire n'est affiché (avec data-endpoint) que si l'envoi
   d'e-mails aux lecteurs est réellement configuré : aucune fausse confirmation. */
(function () {
  "use strict";
  var form = document.getElementById("newsletterForm");
  if (!form || !form.getAttribute("data-endpoint")) return;
  var emailInput = document.getElementById("nlEmail");
  var msg = document.getElementById("nlMsg");
  var shownAt = Date.now();
  var EN = document.documentElement.lang === "en";
  var TXT = EN
    ? { bad: "Please enter a valid e-mail address.", ok: "Thank you! Check your inbox to confirm your subscription.", fail: "Subscription failed. Please try again." }
    : { bad: "Merci de saisir une adresse e-mail valide.", ok: "Merci ! Vérifiez votre boîte mail pour confirmer votre inscription.", fail: "L'inscription a échoué. Merci de réessayer." };

  function showMsg(text, ok) {
    msg.textContent = text;
    msg.style.color = ok ? "#8FD8AA" : "#FFD79A";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var address = emailInput.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { showMsg(TXT.bad, false); return; }
    var button = form.querySelector(".nl-submit");
    button.disabled = true;
    fetch(form.getAttribute("data-endpoint"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: address, consent: true, lang: EN ? "en" : "fr", hp: form.elements.hp.value, ts: shownAt })
    })
      .then(function (r) {
        showMsg(r.ok ? TXT.ok : TXT.fail, r.ok);
        if (r.ok) form.reset();
      })
      .catch(function () { showMsg(TXT.fail, false); })
      .finally(function () { button.disabled = false; });
  });
})();
