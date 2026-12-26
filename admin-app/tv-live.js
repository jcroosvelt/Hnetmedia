/* HNet TV — direct depuis le téléphone (/admin › HNet TV › Direct téléphone).
   Le téléphone diffuse avec l'application Larix Broadcaster vers Mux ; la régie met ce signal à l'antenne,
   puis ajoute l'enregistrement (fait par Mux) au Replay. Tout passe par textContent (jamais innerHTML). */
(function () {
  "use strict";
  var POLL = 5000;
  var timer = 0;

  function card(box, ctx) {
    var ui = ctx.ui, h = ui.h, id = ctx.channel.id;
    clearTimeout(timer);
    function post(action, body) {
      var b = { channelId: id };
      for (var k in body) b[k] = body[k];
      return ui.api("POST", "tv/live/" + action, b);
    }
    function btn(label, kind, onclick) { return h("button", { type: "button", class: "hn-btn hn-btn-" + kind, text: label, onclick: onclick }); }
    function step(title) { var n = h("div", { class: "live-step" }, h("h3", { text: title })); box.appendChild(n); return n; }
    function fail(x) { ui.toast(x.message, true); }

    ui.api("GET", "tv/live").then(function (r) {
      ui.clear(box);
      if (!r.configured) {
        box.appendChild(h("div", { class: "hn-alert", role: "status" }, h("strong", { text: "Pas encore connecté. " }),
          "Il faut un compte Mux Video payant, puis MUX_TOKEN_ID et MUX_TOKEN_SECRET dans les variables Vercel."));
        return;
      }
      box.appendChild(h("p", { class: "hn-muted", text: "Le téléphone filme avec l'application gratuite Larix Broadcaster ; la chaîne « " + ctx.channel.name + " » diffuse ce qu'il envoie. Mux facture chaque direct et chaque minute regardée." }));

      /* 1. Réglage de Larix (une seule fois). */
      var one = step("1. Régler Larix (une seule fois)");
      one.appendChild(h("p", { class: "hn-hint", text: "Installez « Larix Broadcaster » (Play Store ou App Store). Dans ses réglages, ajoutez une connexion et collez l'adresse ci-dessous. Vidéo : 1280 × 720. Orientation Paysage pour 16:9, Portrait pour 9:16." }));
      var key = h("div", null);
      one.appendChild(key);
      var show = btn("Afficher l'adresse de diffusion", "ghost", function () {
        show.disabled = true;
        post("key").then(function (k) {
          var field = h("input", { type: "text", readonly: true, class: "live-url", value: k.url, "aria-label": "Adresse de diffusion" });
          field.addEventListener("focus", function () { field.select(); });
          ui.clear(key);
          key.appendChild(field);
          key.appendChild(h("p", { class: "hn-hint", text: "Secrète : toute personne qui l'a peut diffuser sur votre chaîne." }));
          key.appendChild(h("div", { class: "hn-actions" },
            btn("Copier", "navy", function () {
              field.select();
              (navigator.clipboard ? navigator.clipboard.writeText(k.url) : Promise.reject()).then(function () { ui.toast("Adresse copiée."); }, function () { ui.toast("Copiez le texte sélectionné.", true); });
            }),
            btn("Changer la clé", "ghost", function () {
              ui.confirm("Changer la clé de diffusion ? L'ancienne adresse ne fonctionnera plus.", { confirm: "Changer" }).then(function (ok) {
                if (ok) post("reset").then(function () { show.disabled = false; show.hidden = false; ui.clear(key); ui.toast("Clé changée : réaffichez l'adresse et mettez Larix à jour."); }).catch(fail);
              });
            })));
          show.hidden = true;
        }).catch(function (x) { show.disabled = false; fail(x); });
      });
      one.appendChild(h("div", { class: "hn-actions" }, show));

      /* 2. Antenne. */
      var two = step("2. Passer en direct");
      var state = h("p", { class: "live-status", role: "status", "aria-live": "polite", text: "Vérification du signal…" });
      var screen = h("div", { class: "tv-screen", hidden: true });
      var title = h("input", { type: "text", maxlength: 150, class: "live-title", placeholder: "Titre du direct", "aria-label": "Titre du direct" });
      var goBtn = btn("Mettre à l'antenne", "primary", function () {
        goBtn.disabled = true;
        post("on", { title: title.value }).then(function () { ui.toast("Vous êtes à l'antenne."); return ctx.refresh(); }).catch(function (x) { goBtn.disabled = false; fail(x); });
      });
      var stopBtn = btn("Arrêter le direct", "primary", function () {
        ui.confirm("Arrêter le direct et revenir à la programmation ?", { confirm: "Arrêter" }).then(function (ok) {
          if (ok) post("off").then(function () { ui.toast("Retour au programme. Arrêtez aussi la diffusion dans Larix."); return ctx.refresh(); }).catch(fail);
        });
      });
      goBtn.disabled = true; stopBtn.hidden = true;
      two.appendChild(state); two.appendChild(screen); two.appendChild(title);
      two.appendChild(h("div", { class: "hn-actions" }, goBtn, stopBtn));
      two.appendChild(h("p", { class: "hn-hint", text: "Si le téléphone cesse d'envoyer pendant plus d'une minute, la programmation reprend toute seule." }));

      /* 3. Replay. */
      var three = step("3. Replay");
      var list = h("div", null, h("p", { class: "hn-muted", text: "Chargement…" }));
      three.appendChild(list);
      function recordings() {
        post("recordings").then(function (res) {
          ui.clear(list);
          if (!res.items.length) { list.appendChild(h("p", { class: "hn-muted", text: "Aucun direct enregistré pour l'instant." })); return; }
          list.appendChild(h("ul", { class: "tv-list" }, res.items.map(function (a) {
            var when = new Date(a.date).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Port-au-Prince" });
            var action = a.added ? h("small", { text: "Dans le Replay" }) : !a.ready ? h("small", { text: "Préparation…" }) : btn("Ajouter au Replay", "ghost", function () {
              var name = window.prompt("Titre dans le Replay :", title.value || "Direct du " + when);
              if (name) post("publish", { assetId: a.id, title: name }).then(function () { ui.toast("Ajouté au Replay."); recordings(); }).catch(fail);
            });
            return h("li", null, h("b", { text: Math.max(1, Math.round(a.durationSec / 60)) + " min" }), h("span", { text: when }), h("span", { class: "tv-acts" }, action));
          })));
        }).catch(function (x) { ui.clear(list); list.appendChild(h("div", { class: "hn-alert", text: x.message })); });
      }
      recordings();

      var shown = "", had = false;
      function poll() {
        if (!box.isConnected) return;
        if (document.hidden) { timer = setTimeout(poll, POLL); return; }
        post("status").then(function (s) {
          if (!box.isConnected) return;
          state.textContent = s.onAir ? (s.signal ? "● Vous êtes à l'antenne." : "À l'antenne, mais le signal est coupé…") : s.signal ? "Signal reçu : prêt à passer à l'antenne." : "Aucun signal reçu. Lancez la diffusion dans Larix.";
          state.classList.toggle("bad", s.onAir && !s.signal);
          goBtn.hidden = s.onAir; goBtn.disabled = !s.signal;
          stopBtn.hidden = !s.onAir; title.hidden = s.onAir;
          var id2 = s.signal ? s.playbackId : "";
          if (id2 !== shown) {
            shown = id2; screen.hidden = !id2; ui.clear(screen);
            if (id2) screen.appendChild(h("iframe", { src: "https://player.mux.com/" + encodeURIComponent(id2) + "?autoplay=muted", title: "Image reçue du téléphone", allow: "autoplay; encrypted-media" }));
          }
          if (had && !s.signal) recordings(); // le direct vient de finir
          had = s.signal;
          timer = setTimeout(poll, POLL);
        }).catch(function (x) { state.textContent = x.message; state.classList.add("bad"); timer = setTimeout(poll, POLL * 2); });
      }
      poll();
    }).catch(function (x) { ui.clear(box); box.appendChild(h("div", { class: "hn-alert", text: x.message })); });
  }

  window.HNetDirect = { card: card };
})();
