/* HNet TV — régie et programmation (onglet « HNet TV » de l'espace rédaction).
   JavaScript sans dépendance ; toute donnée passe par textContent (jamais innerHTML). */
(function () {
  "use strict";

  var SECTIONS = [["regie", "Régie"], ["direct", "Direct téléphone"], ["grille", "Programmation"], ["videos", "Bibliothèque"], ["playlists", "Playlists"], ["chaines", "Chaînes"], ["bandeau", "Bandeau"]];
  var KIND = { youtube: "YouTube", facebook: "Facebook", hls: "Flux HLS (OBS / régie)", mp4: "Fichier vidéo" };
  var ORIGIN = { regie: "Régie", programme: "Grille", remplissage: "Remplissage", mire: "Mire" };
  var DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  var TZ = "America/Port-au-Prince";
  var picked = { channel: null, date: null };
  var ui, h, S, root, timer;

  function hm(iso) { return iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "—"; }
  function dur(sec) {
    if (!sec) return "—";
    var s = Math.round(sec), a = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (a ? a + ":" + String(m).padStart(2, "0") : m) + ":" + String(r).padStart(2, "0");
  }
  // « 1:30:00 », « 26:40 » ou un nombre de minutes → secondes (NaN si incompris).
  function seconds(text) {
    var t = String(text || "").trim().replace(",", ".");
    if (!t) return NaN;
    if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60);
    if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(t)) return NaN;
    return t.split(":").reduce(function (n, x) { return n * 60 + Number(x); }, 0);
  }
  function addDays(date, n) { return new Date(Date.parse(date + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
  function longDate(date) { return new Date(date + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function sourceName(id) { var s = byId(S.sources, id); return s ? s.title : "—"; }

  function fail(x) { ui.toast(x.message, true); }
  function send(method, path, body, message) {
    return ui.api(method, path, body).then(function (r) { if (message) ui.toast(message); return refresh().then(function () { return r; }); }).catch(function (x) { fail(x); return null; });
  }
  function load() {
    return ui.api("GET", "tv").then(function (r) {
      S = r;
      if (!byId(S.channels, picked.channel)) picked.channel = S.channels.length ? S.channels[0].id : null;
      if (!picked.date) picked.date = S.today;
    });
  }
  function refresh() { return load().then(draw); }

  /* ───────── Petits éléments ───────── */
  function btn(label, kind, onclick) { return h("button", { type: "button", class: "hn-btn hn-btn-" + (kind || "ghost") + " hn-btn-sm", text: label, onclick: onclick }); }
  function card(title) { var c = h("div", { class: "hn-card" }, title ? h("h2", { text: title }) : null); Array.prototype.slice.call(arguments, 1).forEach(function (x) { if (x) c.appendChild(x); }); return c; }
  function empty(t) { return h("p", { class: "hn-muted", text: t }); }
  function field(label, input, hint) { return [h("label", { text: label, for: input.id || null }), input, hint ? h("p", { class: "hn-hint", text: hint }) : null]; }
  var uid = 0;
  function input(type, value, extra) { var p = { id: "tv-f" + (++uid), type: type, value: value == null ? "" : value }; for (var k in extra) p[k] = extra[k]; return h("input", p); }
  function select(options, value) { return h("select", { id: "tv-f" + (++uid), value: value || "" }, options.map(function (o) { return h("option", { value: o[0], text: o[1] }); })); }
  function check(label, on) { var i = h("input", { type: "checkbox", checked: on }); return { input: i, node: h("div", { class: "hn-checks" }, h("label", null, i, label)) }; }

  /* Fenêtre avec formulaire libre : build(form) renvoie une fonction « submit() » qui retourne une promesse. */
  function formDialog(title, build, submitLabel, wide) {
    return ui.dialog(function (box, close) {
      var err = h("div", { class: "hn-alert", hidden: true, role: "alert" });
      var form = h("form", { class: "hn-form", novalidate: true }, h("h2", { text: title }));
      var submit = build(form);
      var ok = h("button", { type: "submit", class: "hn-btn hn-btn-primary", text: submitLabel || "Enregistrer" });
      form.appendChild(err);
      form.appendChild(h("div", { class: "hn-actions" }, h("button", { type: "button", class: "hn-btn hn-btn-ghost", text: "Annuler", onclick: function () { close(null); } }), ok));
      form.addEventListener("submit", function (e) {
        e.preventDefault(); err.hidden = true; ok.disabled = true;
        Promise.resolve().then(submit).then(function (r) { close(r || true); })
          .catch(function (x) { err.textContent = x.message; err.hidden = false; ok.disabled = false; });
      });
      box.appendChild(form);
    }, wide).then(function (r) { return r ? refresh().then(function () { return r; }) : null; });
  }
  function need(cond, msg) { if (!cond) throw new Error(msg); }

  /* ───────── Aperçu de ce qui passe ───────── */
  function preview(p) {
    var s = p && p.source;
    var box = h("div", { class: "tv-screen" });
    if (!s) box.appendChild(h("div", { class: "tv-mire" }, h("img", { src: "/assets/logo.png", alt: "" }), h("span", { text: "Aucun programme : les téléspectateurs voient la mire." })));
    else if (s.kind === "youtube") box.appendChild(h("iframe", { src: "https://www.youtube-nocookie.com/embed/" + s.youtubeId + "?mute=1&autoplay=1&playsinline=1", title: "Aperçu", allow: "autoplay; encrypted-media", referrerpolicy: "strict-origin-when-cross-origin" }));
    else if (s.kind === "facebook") box.appendChild(h("iframe", { src: "https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&mute=1&href=" + encodeURIComponent(s.url), title: "Aperçu", allow: "autoplay; encrypted-media" }));
    else if (s.kind === "hls" && s.url.indexOf("https://stream.mux.com/") === 0) box.appendChild(h("iframe", { src: "https://player.mux.com/" + s.url.slice(23).replace(/\.m3u8$/, "") + "?autoplay=muted", title: "Aperçu", allow: "autoplay; encrypted-media" }));
    else if (s.kind === "mp4") { var v = h("video", { src: s.url, controls: true, playsinline: true, muted: true, autoplay: true }); v.muted = true; box.appendChild(v); }
    else box.appendChild(h("div", { class: "tv-mire" }, s.image ? h("img", { src: s.image, alt: "" }) : null, h("span", { text: "Flux HLS : l'image se voit dans l'application (ce navigateur ne le lit pas)." })));
    return box;
  }

  /* ───────── Régie ───────── */
  function channelPicker() {
    var s = select(S.channels.map(function (c) { return [c.id, c.number + " · " + c.name]; }), picked.channel);
    s.setAttribute("aria-label", "Chaîne");
    s.addEventListener("change", function () { picked.channel = s.value; draw(); });
    return h("div", { class: "hn-filters" }, s);
  }
  function current() { return byId(S.channels, picked.channel); }

  function takeAir(c, sourceId) {
    var src = select([["", "— Choisir —"]].concat(S.sources.map(function (s) { return [s.id, (s.isLive ? "● " : "") + s.title]; })), sourceId);
    var min = input("number", "", { min: 1, max: 1440 });
    formDialog("Prendre l'antenne — " + c.name, function (form) {
      [field("Direct ou vidéo à diffuser", src), field("Durée en minutes (vide = jusqu'à « Rendre l'antenne »)", min)].forEach(function (x) { x.forEach(function (n) { if (n) form.appendChild(n); }); });
      return function () { need(src.value, "Choisissez ce qui doit passer à l'antenne."); return ui.api("POST", "tv/channels/" + c.id + "/air", { sourceId: src.value, minutes: min.value }).then(function () { ui.toast("À l'antenne."); }); };
    }, "Diffuser maintenant");
  }
  function flash(c) {
    var t = input("text", c.alertText || "", { maxlength: 200 }), m = input("number", 5, { min: 1, max: 1440 });
    formDialog("Flash info — " + c.name, function (form) {
      [field("Texte affiché par-dessus l'image", t), field("Pendant (minutes)", m)].forEach(function (x) { x.forEach(function (n) { if (n) form.appendChild(n); }); });
      return function () { need(t.value.trim(), "Écrivez le texte du flash."); return ui.api("POST", "tv/channels/" + c.id + "/alert", { text: t.value, minutes: m.value }).then(function () { ui.toast("Flash diffusé."); }); };
    }, "Diffuser");
  }

  function viewRegie() {
    var c = current();
    if (!c) return [card(null, empty("Créez d'abord une chaîne."))];
    var now = c.current || {};
    var alertOn = c.alertText && (!c.alertUntil || new Date(c.alertUntil) > new Date());
    var onAir = h("div", { class: "tv-onair" },
      h("div", null, preview(now)),
      h("div", { class: "tv-info" },
        h("span", { class: "tv-tag tv-" + (now.origin || "mire"), text: now.origin === "regie" ? "● Régie à l'antenne" : ORIGIN[now.origin || "mire"] }),
        h("h2", { text: now.title || "Aucun programme" }),
        h("p", { class: "hn-muted", text: now.start ? hm(now.start) + (now.end ? " – " + hm(now.end) : " – jusqu'à nouvel ordre") + " (heure d'Haïti)" : "Programmez une grille ou une playlist de remplissage." }),
        h("p", { class: "tv-viewers", text: c.viewers + " téléspectateur" + (c.viewers > 1 ? "s" : "") + " en ce moment" }),
        h("div", { class: "hn-actions" },
          h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "Prendre l'antenne", onclick: function () { takeAir(c); } }),
          now.origin === "regie" ? h("button", { type: "button", class: "hn-btn hn-btn-navy", text: "Rendre l'antenne", onclick: function () { send("POST", "tv/channels/" + c.id + "/air", { sourceId: "" }, "Retour au programme."); } }) : null,
          h("button", { type: "button", class: "hn-btn hn-btn-ghost", text: "Flash info", onclick: function () { flash(c); } })),
        alertOn ? h("div", { class: "hn-ok" }, h("strong", { text: "Flash en cours : " }), c.alertText, " ", btn("Retirer", "ghost", function () { send("POST", "tv/channels/" + c.id + "/alert", { text: "" }, "Flash retiré."); })) : null));
    var next = c.next.length ? h("ul", { class: "tv-list" }, c.next.map(function (p) { return h("li", null, h("b", { text: hm(p.start) }), h("span", { text: p.title }), h("small", { text: ORIGIN[p.origin] })); })) : empty("Rien de prévu ensuite.");
    var lives = S.sources.filter(function (s) { return s.isLive; });
    var quick = lives.length ? h("div", { class: "tv-grid" }, lives.map(function (s) {
      return h("div", { class: "tv-tile" }, h("strong", { text: s.title }), h("small", { text: KIND[s.kind] }), btn("À l'antenne", "navy", function () { takeAir(c, s.id); }));
    })) : empty("Aucun direct enregistré. Ajoutez votre YouTube Live, Facebook Live ou le flux de votre régie dans la Bibliothèque (case « Direct »).");
    return [channelPicker(), card(null, onAir), card("Mes directs", quick), card("À suivre", next)];
  }

  /* ───────── Direct depuis le téléphone ───────── */
  function viewDirect() {
    var c = current();
    if (!c) return [card(null, empty("Créez d'abord une chaîne."))];
    var box = h("div", null, empty("Vérification…"));
    window.HNetDirect.card(box, { ui: ui, channel: c, refresh: refresh });
    return [channelPicker(), card("Passer en direct avec un téléphone", box)];
  }

  /* ───────── Programmation ───────── */
  function slotDialog(slot) {
    var c = current();
    var what = select([["", "— Choisir —"]]
      .concat(S.playlists.map(function (p) { return ["p:" + p.id, "Playlist · " + p.name + " (" + dur(p.durationSec) + ")"]; }))
      .concat(S.sources.map(function (s) { return ["s:" + s.id, (s.isLive ? "● Direct · " : "") + s.title + (s.durationSec ? " (" + dur(s.durationSec) + ")" : "")]; })),
      slot ? (slot.playlistId ? "p:" + slot.playlistId : "s:" + slot.sourceId) : "");
    var title = input("text", slot && slot.title, { maxlength: 150 });
    var date = input("date", slot ? slot.startDate : picked.date), time = input("time", slot ? slot.startTime.slice(0, 5) : "20:00");
    var length = input("text", slot ? dur(slot.durationSec) : "", { placeholder: "ex. 1:00:00 ou 60" });
    var repeat = select([["none", "Une seule fois"], ["daily", "Tous les jours"], ["weekly", "Chaque semaine (même jour)"], ["days", "Certains jours de la semaine"]], slot ? slot.repeat : "none");
    var days = DAYS.map(function (d, i) { return check(d, slot && slot.weekdays.indexOf(i + 1) >= 0); });
    var daysBox = h("div", { class: "tv-days" }, days.map(function (d) { return d.node; }));
    var until = input("date", slot && slot.repeatUntil || "");
    var untilBox = h("div", null, field("Jusqu'au (vide = sans fin)", until));
    function sync() { daysBox.hidden = repeat.value !== "days"; untilBox.hidden = repeat.value === "none"; }
    repeat.addEventListener("change", sync);
    what.addEventListener("change", function () {
      var id = what.value.slice(2);
      var x = what.value[0] === "p" ? byId(S.playlists, id) : byId(S.sources, id);
      if (x && x.durationSec) length.value = dur(x.durationSec);
    });
    formDialog(slot ? "Modifier le programme" : "Programmer — " + c.name, function (form) {
      [field("Contenu", what), field("Titre affiché (facultatif)", title)].forEach(function (x) { x.forEach(function (n) { if (n) form.appendChild(n); }); });
      form.appendChild(h("div", { class: "hn-grid3" }, h("div", null, field("Date", date)), h("div", null, field("Heure (Haïti)", time)), h("div", null, field("Durée", length))));
      form.appendChild(h("p", { class: "hn-hint", text: "Si la durée dépasse la vidéo ou la playlist, elle recommence jusqu'à la fin du créneau." }));
      field("Répétition", repeat).forEach(function (n) { if (n) form.appendChild(n); });
      form.appendChild(daysBox); form.appendChild(untilBox); sync();
      return function () {
        need(what.value, "Choisissez le contenu.");
        var sec = seconds(length.value);
        need(sec > 0, "Indiquez la durée (ex. 1:00:00, 26:40 ou un nombre de minutes).");
        var body = { channelId: c.id, title: title.value, startDate: date.value, startTime: time.value, durationSec: sec, repeat: repeat.value, repeatUntil: until.value,
          weekdays: days.map(function (d, i) { return d.input.checked ? i + 1 : 0; }).filter(Boolean) };
        body[what.value[0] === "p" ? "playlistId" : "sourceId"] = what.value.slice(2);
        return ui.api(slot ? "PUT" : "POST", "tv/slots" + (slot ? "/" + slot.id : ""), body).then(function (r) {
          ui.toast(r.overlaps.length ? "Enregistré. Attention : chevauche « " + r.overlaps[0].title + " » (" + r.overlaps[0].time + "). Le programme qui commence le plus tard l'emporte." : "Programme enregistré.", r.overlaps.length > 0);
        });
      };
    });
  }
  function removeSlot(slot, date) {
    if (slot.repeat === "none") return ui.confirm("Retirer ce programme de la grille ?", { danger: true, confirm: "Retirer" }).then(function (ok) { if (ok) send("DELETE", "tv/slots/" + slot.id, undefined, "Programme retiré."); });
    var scope = select([["one", "Seulement le " + longDate(date)], ["all", "Toute la série"]], "one");
    formDialog("Retirer un programme répété", function (form) {
      field("Que retirer ?", scope).forEach(function (n) { if (n) form.appendChild(n); });
      return function () { return ui.api(scope.value === "one" ? "POST" : "DELETE", "tv/slots/" + slot.id + (scope.value === "one" ? "/skip" : ""), scope.value === "one" ? { date: date } : undefined).then(function () { ui.toast("Retiré."); }); };
    }, "Retirer");
  }
  function repeatText(s) {
    var t = s.repeat === "none" ? "Une fois" : s.repeat === "daily" ? "Tous les jours" : s.repeat === "weekly" ? "Chaque semaine" : s.weekdays.map(function (d) { return DAYS[d - 1]; }).join(", ");
    return t + (s.repeatUntil ? " jusqu'au " + new Date(s.repeatUntil + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "");
  }

  function viewGrille() {
    var c = current();
    if (!c) return [card(null, empty("Créez d'abord une chaîne."))];
    var strip = h("div", { class: "tv-strip" });
    for (var i = 0; i < 7; i++) (function (d) {
      strip.appendChild(h("button", { type: "button", class: d === picked.date ? "on" : "", onclick: function () { picked.date = d; draw(); } },
        h("small", { text: new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }) }),
        h("strong", { text: new Date(d + "T12:00:00Z").getUTCDate() })));
    })(addDays(S.today, i));
    var date = input("date", picked.date);
    date.setAttribute("aria-label", "Autre date (jusqu'à un an)");
    date.addEventListener("change", function () { if (date.value) { picked.date = date.value; draw(); } });
    var listBox = h("div", null, empty("Chargement de la journée…"));
    var day = picked.date;
    fetch("/api/tv?r=guide&channel=" + encodeURIComponent(c.slug) + "&date=" + day).then(function (r) { return r.json(); }).then(function (g) {
      if (day !== picked.date) return;
      ui.clear(listBox);
      if (!g.ok) { listBox.appendChild(empty(c.active ? g.error : "Chaîne désactivée : activez-la pour voir sa grille.")); return; }
      if (!g.programs.length) { listBox.appendChild(empty("Aucun programme ce jour-là.")); return; }
      // Les vidéos consécutives d'un même créneau (ou du remplissage) sont regroupées.
      var rows = [];
      g.programs.forEach(function (p) {
        var last = rows[rows.length - 1];
        if (last && last.slotId === p.slotId && last.origin === p.origin && (p.slotId || p.origin === "remplissage") && last.end === p.start) { last.end = p.end; last.count++; }
        else rows.push({ slotId: p.slotId, origin: p.origin, start: p.start, end: p.end, title: p.title, count: 1 });
      });
      listBox.appendChild(h("ul", { class: "tv-list" }, rows.map(function (r) {
        var slot = r.slotId && byId(S.slots, r.slotId);
        return h("li", { class: "tv-row-" + r.origin }, h("b", { text: hm(r.start) + " – " + hm(r.end) }),
          h("span", null, r.origin === "remplissage" ? "Remplissage (" + r.count + " diffusion" + (r.count > 1 ? "s" : "") + ")" : r.title, slot ? h("small", { text: repeatText(slot) }) : null),
          slot ? h("span", { class: "tv-acts" }, btn("Modifier", "ghost", function () { slotDialog(slot); }), btn("Retirer", "ghost", function () { removeSlot(slot, day); })) : h("small", { text: ORIGIN[r.origin] }));
      })));
    }).catch(function () { ui.clear(listBox); listBox.appendChild(empty("Grille indisponible.")); });
    return [channelPicker(), card(null, strip, h("div", { class: "hn-filters" }, date,
      h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "+ Programmer", onclick: function () { slotDialog(null); } }))),
      card(longDate(picked.date), listBox)];
  }

  /* ───────── Bibliothèque ───────── */
  function probe(url) { // durée d'un fichier vidéo, quand le serveur qui l'héberge le permet
    return new Promise(function (resolve) {
      var v = document.createElement("video");
      var done = function (n) { resolve(n); v.removeAttribute("src"); };
      v.preload = "metadata"; v.onloadedmetadata = function () { done(isFinite(v.duration) ? Math.round(v.duration) : 0); }; v.onerror = function () { done(0); };
      setTimeout(function () { done(0); }, 8000); v.src = url;
    });
  }
  function sourceDialog(s) {
    var url = input("url", s && s.url, { placeholder: "https://…" }), title = input("text", s && s.title, { maxlength: 150 });
    var live = check("Direct (OBS, régie, YouTube Live, Facebook Live) : pas de durée", s && s.isLive);
    var length = input("text", s && s.durationSec ? dur(s.durationSec) : "", { placeholder: "ex. 26:40 ou 1:02:00" });
    var lengthBox = h("div", null, field("Durée de la vidéo", length, "Elle sert à la programmation : recopiez-la depuis YouTube ou Facebook. Pour un fichier .mp4, elle se remplit toute seule quand c'est possible."));
    var desc = h("textarea", { id: "tv-desc", maxlength: 600 }); desc.value = s && s.description || "";
    var cat = input("text", s && s.category, { maxlength: 60 }), img = input("url", s && s.image, { placeholder: "https://…" });
    var replay = check("Proposer dans « Replay » (à revoir à la demande)", s && s.replay);
    function sync() { lengthBox.hidden = live.input.checked; replay.node.hidden = live.input.checked; }
    live.input.addEventListener("change", sync);
    url.addEventListener("change", function () {
      if (/\.(mp4|m4v|webm|mov)(\?|$)/i.test(url.value) && !length.value) probe(url.value).then(function (n) { if (n && !length.value) length.value = dur(n); });
      if (/\/live\//i.test(url.value)) { live.input.checked = true; sync(); }
    });
    formDialog(s ? "Modifier" : "Ajouter une vidéo ou un direct", function (form) {
      field("Lien (YouTube, Facebook, .m3u8 ou .mp4)", url).forEach(function (n) { if (n) form.appendChild(n); });
      field("Titre", title).forEach(function (n) { if (n) form.appendChild(n); });
      form.appendChild(live.node); form.appendChild(lengthBox);
      [field("Description (facultatif)", desc), field("Catégorie (ex. Journal, Débat, Culture)", cat), field("Image (facultatif ; YouTube : automatique)", img)].forEach(function (x) { x.forEach(function (n) { if (n) form.appendChild(n); }); });
      form.appendChild(replay.node); sync();
      return function () {
        var sec = seconds(length.value);
        need(url.value.trim(), "Collez le lien."); need(title.value.trim(), "Donnez un titre.");
        need(live.input.checked || sec > 0, "Indiquez la durée, ou cochez « Direct ».");
        return ui.api(s ? "PUT" : "POST", "tv/sources" + (s ? "/" + s.id : ""), { url: url.value.trim(), title: title.value, isLive: live.input.checked, durationSec: sec || null, description: desc.value, category: cat.value, image: img.value.trim(), replay: replay.input.checked }).then(function () { ui.toast("Enregistré."); });
      };
    });
  }
  function viewVideos() {
    var list = S.sources.length ? h("div", { class: "tv-grid" }, S.sources.map(function (s) {
      return h("div", { class: "tv-tile" },
        h("div", { class: "tv-thumb" }, s.thumbnail ? h("img", { src: s.thumbnail, alt: "", loading: "lazy" }) : h("img", { class: "logo", src: "/assets/logo.png", alt: "" }), h("span", { text: s.isLive ? "● DIRECT" : dur(s.durationSec) })),
        h("strong", { text: s.title }), h("small", { text: KIND[s.kind] + (s.category ? " · " + s.category : "") + (s.replay ? " · Replay" : "") }),
        h("div", { class: "tv-acts" }, btn("Modifier", "ghost", function () { sourceDialog(s); }), btn("Supprimer", "ghost", function () {
          ui.confirm("Supprimer « " + s.title + " » ?", { danger: true, confirm: "Supprimer" }).then(function (ok) { if (ok) send("DELETE", "tv/sources/" + s.id, undefined, "Supprimé."); });
        })));
    })) : empty("Aucune vidéo. Ajoutez vos vidéos YouTube, Facebook, vos fichiers .mp4 et vos directs.");
    return [h("div", { class: "hn-filters" }, h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "+ Ajouter", onclick: function () { sourceDialog(null); } })), card(null, list)];
  }

  /* ───────── Playlists ───────── */
  function playlistDialog(p) {
    var name = input("text", p && p.name, { maxlength: 100 });
    var items = p ? p.items.slice() : [];
    var videos = S.sources.filter(function (s) { return !s.isLive; });
    var pick = select([["", "— Ajouter une vidéo —"]].concat(videos.map(function (s) { return [s.id, s.title + " (" + dur(s.durationSec) + ")"]; })), "");
    var listBox = h("ol", { class: "tv-order" });
    var total = h("p", { class: "hn-hint" });
    function draw() {
      ui.clear(listBox);
      items.forEach(function (id, i) {
        function move(d) { var j = i + d; if (j < 0 || j >= items.length) return; var x = items[i]; items[i] = items[j]; items[j] = x; draw(); }
        listBox.appendChild(h("li", null, h("span", { text: sourceName(id) }), btn("↑", "ghost", function () { move(-1); }), btn("↓", "ghost", function () { move(1); }), btn("✕", "ghost", function () { items.splice(i, 1); draw(); })));
      });
      total.textContent = items.length + " vidéo(s) · durée totale " + dur(items.reduce(function (n, id) { var s = byId(S.sources, id); return n + (s && s.durationSec || 0); }, 0));
    }
    pick.addEventListener("change", function () { if (pick.value) { items.push(pick.value); pick.value = ""; draw(); } });
    formDialog(p ? "Modifier la playlist" : "Nouvelle playlist", function (form) {
      field("Nom", name).forEach(function (n) { if (n) form.appendChild(n); });
      form.appendChild(listBox); form.appendChild(total); form.appendChild(pick); draw();
      return function () { need(name.value.trim(), "Donnez un nom."); return ui.api(p ? "PUT" : "POST", "tv/playlists" + (p ? "/" + p.id : ""), { name: name.value, items: items }).then(function () { ui.toast("Playlist enregistrée."); }); };
    });
  }
  function viewPlaylists() {
    var list = S.playlists.length ? h("ul", { class: "tv-list" }, S.playlists.map(function (p) {
      return h("li", null, h("b", { text: dur(p.durationSec) }), h("span", null, p.name, h("small", { text: p.items.length + " vidéo(s)" })),
        h("span", { class: "tv-acts" }, btn("Modifier", "ghost", function () { playlistDialog(p); }), btn("Supprimer", "ghost", function () {
          ui.confirm("Supprimer la playlist « " + p.name + " » ?", { danger: true, confirm: "Supprimer" }).then(function (ok) { if (ok) send("DELETE", "tv/playlists/" + p.id, undefined, "Supprimée."); });
        })));
    })) : empty("Aucune playlist. Une playlist enchaîne des vidéos : pour une soirée, ou pour remplir la chaîne 24 h/24.");
    return [h("div", { class: "hn-filters" }, h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "+ Nouvelle playlist", onclick: function () { playlistDialog(null); } })), card(null, list)];
  }

  /* ───────── Chaînes ───────── */
  function channelDialog(c) {
    var name = input("text", c && c.name, { maxlength: 60 }), number = input("number", c ? c.number : S.channels.length + 1, { min: 1, max: 999 });
    var desc = input("text", c && c.description, { maxlength: 300 });
    var filler = select([["", "— Aucune (mire) —"]].concat(S.playlists.map(function (p) { return [p.id, p.name + " (" + dur(p.durationSec) + ")"]; })), c && c.fillerPlaylistId);
    var active = check("Visible dans l'application", c ? c.active : true);
    formDialog(c ? "Modifier la chaîne" : "Nouvelle chaîne", function (form) {
      [field("Nom", name), field("Numéro (zapping)", number), field("Description", desc), field("Playlist de remplissage", filler, "Diffusée en boucle quand aucun programme n'est prévu : la chaîne ne s'arrête jamais.")].forEach(function (x) { x.forEach(function (n) { if (n) form.appendChild(n); }); });
      form.appendChild(active.node);
      return function () { need(name.value.trim(), "Donnez un nom."); return ui.api(c ? "PUT" : "POST", "tv/channels" + (c ? "/" + c.id : ""), { name: name.value, number: number.value, description: desc.value, fillerPlaylistId: filler.value, active: active.input.checked }).then(function () { ui.toast("Chaîne enregistrée."); }); };
    });
  }
  function viewChaines() {
    var list = h("ul", { class: "tv-list" }, S.channels.map(function (c) {
      var p = byId(S.playlists, c.fillerPlaylistId);
      return h("li", null, h("b", { text: "Chaîne " + c.number }), h("span", null, c.name + (c.active ? "" : " (masquée)"), h("small", { text: p ? "Remplissage : " + p.name : "Sans remplissage" })),
        h("span", { class: "tv-acts" }, btn("Modifier", "ghost", function () { channelDialog(c); }), S.channels.length > 1 ? btn("Supprimer", "ghost", function () {
          ui.confirm("Supprimer la chaîne « " + c.name + " » et toute sa grille ?", { danger: true, typed: c.name, confirm: "Supprimer" }).then(function (ok) { if (ok) send("DELETE", "tv/channels/" + c.id, undefined, "Chaîne supprimée."); });
        }) : null));
    }));
    return [h("div", { class: "hn-filters" }, h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "+ Nouvelle chaîne", onclick: function () { channelDialog(null); } })), card(null, list)];
  }

  /* ───────── Bandeau défilant ───────── */
  function viewBandeau() {
    var t = input("text", "", { maxlength: 200, placeholder: "Message qui défile en bas de l'écran" }), hours = input("number", "", { min: 1, max: 720, placeholder: "Heures" });
    t.setAttribute("aria-label", "Message"); hours.setAttribute("aria-label", "Durée en heures (vide = permanent)");
    var add = h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "Ajouter", onclick: function () {
      if (!t.value.trim()) return ui.toast("Écrivez le message.", true);
      send("POST", "tv/ticker", { text: t.value, hours: hours.value }, "Message ajouté.");
    } });
    var list = S.ticker.length ? h("ul", { class: "tv-list" }, S.ticker.map(function (m) {
      return h("li", null, h("b", { text: m.endsAt ? (new Date(m.endsAt) > new Date() ? "jusqu'à " + hm(m.endsAt) : "terminé") : "permanent" }), h("span", { text: m.text }), h("span", { class: "tv-acts" }, btn("Retirer", "ghost", function () { send("DELETE", "tv/ticker/" + m.id, undefined, "Retiré."); })));
    })) : empty("Aucun message. Le bandeau n'apparaît que s'il y a quelque chose à dire.");
    return [card("Nouveau message", h("div", { class: "hn-filters" }, t, hours, add)), card("Messages du bandeau", list)];
  }

  /* ───────── Page ───────── */
  var VIEWS = { regie: viewRegie, direct: viewDirect, grille: viewGrille, videos: viewVideos, playlists: viewPlaylists, chaines: viewChaines, bandeau: viewBandeau };
  var section = "regie";
  function draw() {
    if (!root || !root.isConnected) return;
    ui.clear(root);
    root.appendChild(ui.heading("HNet TV", "Votre télévision : régie, programmation et bibliothèque. Les changements arrivent dans l'application en quelques secondes."));
    root.appendChild(h("div", { class: "hn-tabsl", role: "tablist" }, SECTIONS.map(function (s) {
      return h("button", { type: "button", class: s[0] === section ? "on" : "", text: s[1], onclick: function () { location.hash = "#/tv/" + s[0]; } });
    })));
    VIEWS[section]().forEach(function (n) { root.appendChild(n); });
  }

  window.HNetRegie = {
    render: function (view, helpers) {
      ui = helpers; h = ui.h; root = view; section = VIEWS[ui.section] ? ui.section : "regie";
      clearInterval(timer);
      // La régie se met à jour toute seule (programme en cours, téléspectateurs), sauf si une fenêtre est ouverte
      // ou si l'aperçu joue déjà la même chose.
      timer = setInterval(function () {
        if (section !== "regie" || document.querySelector(".hn-ov")) return;
        var before = current();
        var key = JSON.stringify(before && [before.current && before.current.title, before.current && before.current.start, before.alertText]);
        load().then(function () {
          var c = current();
          if (JSON.stringify(c && [c.current && c.current.title, c.current && c.current.start, c.alertText]) !== key) draw();
          else { var n = root.querySelector(".tv-viewers"); if (n && c) n.textContent = c.viewers + " téléspectateur" + (c.viewers > 1 ? "s" : "") + " en ce moment"; }
        }).catch(function () {});
      }, 20000);
      ui.onLeave(function () { clearInterval(timer); });
      return load().then(draw);
    },
  };
})();
