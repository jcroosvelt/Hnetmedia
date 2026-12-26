/* HNet TV — direct depuis le téléphone (/admin › HNet TV › Direct téléphone).
   La caméra est recadrée en 16:9 ou 9:16 sur un canevas, envoyée à Cloudflare Stream (WebRTC, « WHIP »)
   et enregistrée sur le téléphone ; à la fin, l'enregistrement est envoyé à Cloudflare pour le Replay.
   Tout passe par textContent (jamais innerHTML). */
(function () {
  "use strict";
  var SIZES = { "16:9": [1280, 720], "9:16": [720, 1280] };
  var CHUNK = 10 * 1024 * 1024; // morceaux d'envoi (multiple de 256 Kio exigé par Cloudflare)
  var MAX_RECORD = 2 * 3600; // secondes : au-delà, la mémoire du téléphone ne suit plus
  var open = false;

  function card(box, ctx) {
    var ui = ctx.ui, h = ui.h;
    ui.api("GET", "tv/live").then(function (r) {
      ui.clear(box);
      if (!r.configured) {
        box.appendChild(h("div", { class: "hn-alert", role: "status" }, h("strong", { text: "Pas encore connecté. " }),
          "Il faut un abonnement Cloudflare Stream, puis CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_STREAM_TOKEN dans les variables Vercel."));
        return;
      }
      if (!(navigator.mediaDevices && window.RTCPeerConnection && HTMLCanvasElement.prototype.captureStream)) {
        box.appendChild(h("p", { class: "hn-muted", text: "Ce navigateur ne permet pas le direct. Ouvrez l'administration dans Chrome ou Safari sur le téléphone." }));
        return;
      }
      box.appendChild(h("p", { class: "hn-muted", text: "La chaîne « " + ctx.channel.name + " » passe en direct avec la caméra de cet appareil, en paysage (16:9) ou en portrait (9:16). Gardez l'écran allumé et cette page ouverte." }));
      box.appendChild(h("p", { class: "hn-hint", text: "Cloudflare facture chaque minute regardée. Le Replay est envoyé par ce téléphone à la fin du direct." }));
      box.appendChild(h("div", { class: "hn-actions" }, h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "Ouvrir la caméra", onclick: function () { studio(ctx); } })));
    }).catch(function (x) { ui.clear(box); box.appendChild(h("div", { class: "hn-alert", text: x.message })); });
  }

  /* ───────── Studio plein écran ───────── */
  function studio(ctx) {
    if (open) return;
    open = true;
    var ui = ctx.ui, h = ui.h;
    var format = window.innerHeight > window.innerWidth ? "9:16" : "16:9", facing = "environment";
    var camera = null, mic = null, output = null, raf = 0, lock = null;
    var pc = null, resource = "", sourceId = "", publishUrl = "", state = "preview";
    var recorder = null, chunks = [], recorded = 0, startedAt = 0, clock = 0, pinger = 0, retries = 0;

    var feed = h("video", { playsinline: true, muted: true, autoplay: true });
    feed.muted = true;
    var canvas = h("canvas", { class: "live-canvas" });
    var badge = h("div", { class: "live-badge", hidden: true });
    var status = h("p", { class: "live-status", role: "status", "aria-live": "polite" });
    var title = h("input", { type: "text", maxlength: 150, class: "live-title", placeholder: "Titre du direct", "aria-label": "Titre du direct" });
    var keep = h("input", { type: "checkbox", checked: true });
    var formats = ["16:9", "9:16"].map(function (f) {
      return h("button", { type: "button", text: f === "16:9" ? "16:9 Paysage" : "9:16 Portrait", onclick: function () { setFormat(f); } });
    });
    var goBtn = h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "Passer en direct", onclick: goLive });
    var stopBtn = h("button", { type: "button", class: "hn-btn hn-btn-primary", text: "Arrêter le direct", hidden: true, onclick: function () {
      ui.confirm("Arrêter le direct ?", { confirm: "Arrêter" }).then(function (ok) { if (ok) finish(); });
    } });
    var flip = h("button", { type: "button", class: "hn-btn hn-btn-ghost", text: "Changer de caméra", onclick: function () { facing = facing === "environment" ? "user" : "environment"; openCamera(); } });
    var muteBtn = h("button", { type: "button", class: "hn-btn hn-btn-ghost", text: "Couper le micro", onclick: function () {
      if (!mic) return;
      mic.enabled = !mic.enabled;
      muteBtn.textContent = mic.enabled ? "Couper le micro" : "Réactiver le micro";
    } });
    var closeBtn = h("button", { type: "button", class: "hn-btn hn-btn-ghost", text: "Fermer", onclick: close });
    var after = h("div", { class: "live-after" });
    var setup = h("div", { class: "live-setup" }, h("div", { class: "live-formats" }, formats), title,
      h("div", { class: "hn-checks" }, h("label", null, keep, "Proposer ensuite dans Replay")));
    var stage = h("div", { class: "live-stage" }, canvas, badge);
    var root = h("div", { class: "tv-live", role: "dialog", "aria-label": "Direct depuis le téléphone" }, stage,
      h("div", { class: "live-panel" }, setup, status, after, h("div", { class: "live-buttons" }, goBtn, stopBtn, muteBtn, flip, closeBtn)));
    document.body.appendChild(root);
    document.documentElement.classList.add("tv-live-open");

    function say(text, bad) { status.textContent = text || ""; status.classList.toggle("bad", !!bad); }

    function setFormat(f) {
      if (state !== "preview") return;
      format = f;
      canvas.width = SIZES[f][0]; canvas.height = SIZES[f][1];
      stage.classList.toggle("portrait", f === "9:16");
      formats.forEach(function (b, i) { var on = ["16:9", "9:16"][i] === f; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      openCamera();
    }

    /* Image de la caméra, recadrée pour remplir exactement le format choisi. */
    function paint() {
      raf = requestAnimationFrame(paint);
      var w = feed.videoWidth, hh = feed.videoHeight;
      if (!w || !hh) return;
      var g = canvas.getContext("2d"), scale = Math.max(canvas.width / w, canvas.height / hh);
      g.drawImage(feed, (canvas.width - w * scale) / 2, (canvas.height - hh * scale) / 2, w * scale, hh * scale);
    }

    function openCamera() {
      var long = { ideal: 1280 }, short = { ideal: 720 };
      var video = { facingMode: facing, width: long, height: short, frameRate: { ideal: 30 } };
      goBtn.disabled = state === "preview";
      if (camera) camera.getTracks().forEach(function (t) { t.stop(); });
      return navigator.mediaDevices.getUserMedia({ video: video, audio: mic ? false : { echoCancellation: true, noiseSuppression: true } }).then(function (media) {
        if (!open) return media.getTracks().forEach(function (t) { t.stop(); });
        camera = new MediaStream(media.getVideoTracks());
        mic = mic || media.getAudioTracks()[0];
        feed.srcObject = camera;
        var p = feed.play(); if (p && p.catch) p.catch(function () {});
        if (!raf) paint();
        goBtn.disabled = false;
      }).catch(function () { say("Caméra ou micro refusé. Autorisez-les dans les réglages du navigateur pour ce site.", true); });
    }

    function wake() {
      if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (l) { lock = l; }).catch(function () {});
    }
    function onVisibility() {
      if (document.hidden) return;
      if (state === "live") { wake(); say("Écran revenu : vérifiez que l'image du direct a bien repris.", true); }
    }
    function onUnload(e) { if (state === "live" || state === "sending") { e.preventDefault(); e.returnValue = ""; } }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onUnload);

    /* ───────── Envoi vers Cloudflare (WHIP) ───────── */
    function connect() {
      var conn = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" });
      pc = conn;
      output.getTracks().forEach(function (t) { conn.addTransceiver(t, { direction: "sendonly" }); });
      return conn.createOffer().then(function (offer) { return conn.setLocalDescription(offer); }).then(function () {
        return new Promise(function (resolve) {
          if (conn.iceGatheringState === "complete") return resolve();
          conn.addEventListener("icegatheringstatechange", function () { if (conn.iceGatheringState === "complete") resolve(); });
          setTimeout(resolve, 2000);
        });
      }).then(function () {
        return fetch(publishUrl, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: conn.localDescription.sdp });
      }).then(function (res) {
        if (!res.ok) throw new Error("Cloudflare refuse le direct (" + res.status + ").");
        var where = res.headers.get("Location");
        resource = where ? new URL(where, publishUrl).toString() : "";
        return res.text();
      }).then(function (sdp) { return conn.setRemoteDescription({ type: "answer", sdp: sdp }); }).then(function () {
        return new Promise(function (resolve, reject) {
          var timer = setTimeout(function () { reject(new Error("Connexion au direct impossible : vérifiez le réseau.")); }, 15000);
          function check() {
            if (conn.connectionState === "connected") { clearTimeout(timer); resolve(); }
            if (conn.connectionState === "failed") { clearTimeout(timer); reject(new Error("Connexion au direct impossible : vérifiez le réseau.")); }
          }
          conn.addEventListener("connectionstatechange", check);
          check();
        });
      }).then(function () {
        conn.addEventListener("connectionstatechange", function () { if (conn === pc && conn.connectionState === "failed" && state === "live") reconnect(); });
      });
    }
    function hangUp() {
      var conn = pc; pc = null;
      if (resource) { fetch(resource, { method: "DELETE" }).catch(function () {}); resource = ""; }
      if (conn) conn.close();
    }
    function reconnect() {
      if (state !== "live") return;
      retries++;
      say("Réseau coupé. Reconnexion (essai " + retries + ")…", true);
      hangUp();
      connect().then(function () { retries = 0; say("Le direct a repris."); }).catch(function () { setTimeout(reconnect, 4000); });
    }

    /* ───────── Direct ───────── */
    function goLive() {
      if (!camera || state !== "preview") return;
      state = "starting";
      goBtn.disabled = true; closeBtn.disabled = true; setup.hidden = true;
      say("Connexion au direct…");
      output = canvas.captureStream(30);
      if (mic) output.addTrack(mic);
      var name = title.value.trim();
      ui.api("POST", "tv/live/start", { channelId: ctx.channel.id, title: name }).then(function (r) {
        publishUrl = r.publishUrl; sourceId = r.sourceId;
        return connect();
      }).then(function () {
        return ui.api("POST", "tv/channels/" + ctx.channel.id + "/air", { sourceId: sourceId, minutes: 2 });
      }).then(function () {
        state = "live";
        startedAt = Date.now();
        record();
        wake();
        goBtn.hidden = true; stopBtn.hidden = false; badge.hidden = false;
        tick(); clock = setInterval(tick, 1000);
        pinger = setInterval(ping, 30000);
        say("Vous êtes à l'antenne.");
      }).catch(function (x) {
        state = "preview"; hangUp();
        goBtn.disabled = false; closeBtn.disabled = false; setup.hidden = false;
        say(x.message, true);
      });
    }
    function elapsed() { return Math.max(0, Math.round((Date.now() - startedAt) / 1000)); }
    function hms(s) { return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (n) { return String(n).padStart(2, "0"); }).join(":"); }
    function tick() {
      badge.textContent = "● EN DIRECT " + hms(elapsed());
      if (recorder && recorder.state === "recording" && elapsed() >= MAX_RECORD) { recorder.stop(); recorded = MAX_RECORD; say("Le Replay gardera les 2 premières heures. Le direct continue."); }
    }
    function ping() {
      ui.api("POST", "tv/live/ping", { channelId: ctx.channel.id, sourceId: sourceId }).then(function (r) {
        if (!r.onAir && state === "live") say("Attention : la régie a mis autre chose à l'antenne. Votre image n'est plus diffusée.", true);
      }).catch(function (x) { say("L'administration ne répond pas : " + x.message, true); });
    }
    function record() {
      if (!keep.checked || !window.MediaRecorder) return;
      var type = ["video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
      if (!type) return;
      recorder = new MediaRecorder(output, { mimeType: type, videoBitsPerSecond: 2000000, audioBitsPerSecond: 128000 });
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.start(5000);
    }

    function finish() {
      if (state !== "live") return;
      var seconds = recorded || elapsed();
      state = "sending";
      clearInterval(clock); clearInterval(pinger);
      stopBtn.hidden = true; muteBtn.hidden = true; flip.hidden = true; badge.hidden = true;
      say("Fin du direct…");
      var stopped = new Promise(function (resolve) {
        if (!recorder || recorder.state === "inactive") return setTimeout(resolve, 300);
        recorder.onstop = resolve;
        recorder.stop();
      });
      var off = ui.api("POST", "tv/live/off", { channelId: ctx.channel.id, sourceId: sourceId }).catch(function (x) { ui.toast("L'antenne se libérera seule dans 2 minutes (" + x.message + ").", true); });
      Promise.all([stopped, off]).then(function () {
        hangUp(); stopCamera();
        if (!chunks.length) return done("Direct terminé.");
        var blob = new Blob(chunks, { type: recorder.mimeType });
        chunks = [];
        send(blob, seconds, title.value.trim() || "Direct du " + new Date().toLocaleDateString("fr-FR"));
      });
    }

    /* ───────── Replay ───────── */
    function send(blob, seconds, name) {
      var bar = h("progress", { max: 100, value: 0 });
      var link = h("a", { class: "hn-btn hn-btn-ghost hn-btn-sm", text: "Garder une copie sur le téléphone", href: URL.createObjectURL(blob), download: "direct-hnet-tv." + (blob.type.indexOf("mp4") >= 0 ? "mp4" : "webm") });
      var retry = h("button", { type: "button", class: "hn-btn hn-btn-primary hn-btn-sm", text: "Réessayer", hidden: true });
      ui.clear(after);
      after.appendChild(bar); after.appendChild(h("div", { class: "hn-actions" }, link, retry));
      state = "sending";
      var target = null, uploaded = false;
      function attempt() {
        retry.hidden = true; closeBtn.disabled = true; state = "sending";
        say("Envoi du Replay : gardez cette page ouverte.");
        var ready = target ? Promise.resolve() : ui.api("POST", "tv/live/upload", { bytes: blob.size, durationSec: Math.max(1, seconds), title: name }).then(function (r) { target = r; });
        ready.then(function () { return uploaded ? null : tus(target.uploadUrl, blob, function (p) { bar.value = p; }); }).then(function () {
          uploaded = true;
          bar.removeAttribute("value");
          say("Cloudflare prépare la vidéo…");
          return publish(target.uid, name, 60);
        }).then(function () {
          bar.hidden = true;
          done("Le Replay est en ligne.");
        }).catch(function (x) {
          state = "failed"; retry.hidden = false; closeBtn.disabled = false;
          say("Replay non publié : " + x.message, true);
        });
      }
      retry.onclick = attempt;
      attempt();
    }
    function publish(uid, name, left) {
      return ui.api("POST", "tv/live/publish", { uid: uid, title: name }).then(function (r) {
        if (r.ready) return;
        if (!left) throw new Error("la préparation est longue. Réessayez dans quelques minutes.");
        return new Promise(function (resolve) { setTimeout(resolve, 5000); }).then(function () { return publish(uid, name, left - 1); });
      });
    }

    function done(message) {
      state = "done"; closeBtn.disabled = false; goBtn.hidden = true;
      say(message);
    }
    function stopCamera() {
      cancelAnimationFrame(raf); raf = 0;
      if (camera) camera.getTracks().forEach(function (t) { t.stop(); });
      if (mic) mic.stop();
      if (lock) { lock.release().catch(function () {}); lock = null; }
      camera = null; mic = null;
    }
    function close() {
      var leave = state === "failed" ? ui.confirm("Fermer sans publier le Replay ? L'enregistrement sera perdu.", { danger: true, confirm: "Fermer" }) : Promise.resolve(true);
      leave.then(function (ok) {
        if (!ok) return;
        open = false;
        stopCamera(); hangUp();
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("beforeunload", onUnload);
        root.remove();
        document.documentElement.classList.remove("tv-live-open");
        ctx.refresh();
      });
    }

    setFormat(format);
  }

  /* Envoi reprenable (protocole « tus ») : après une coupure, on repart où Cloudflare s'est arrêté. */
  function tus(url, blob, progress) {
    var offset = 0, failures = 0;
    function patch() {
      return new Promise(function (resolve, reject) {
        var x = new XMLHttpRequest();
        x.open("PATCH", url);
        x.setRequestHeader("Tus-Resumable", "1.0.0");
        x.setRequestHeader("Upload-Offset", String(offset));
        x.setRequestHeader("Content-Type", "application/offset+octet-stream");
        x.upload.onprogress = function (e) { progress(Math.round((offset + e.loaded) * 100 / blob.size)); };
        x.onload = function () {
          if (x.status !== 204 && x.status !== 200) return reject(new Error("envoi refusé (" + x.status + ")"));
          resolve(Number(x.getResponseHeader("Upload-Offset")));
        };
        x.onerror = function () { reject(new Error("réseau coupé pendant l'envoi")); };
        x.send(blob.slice(offset, offset + CHUNK));
      });
    }
    function resync() {
      return fetch(url, { method: "HEAD", headers: { "Tus-Resumable": "1.0.0" } }).then(function (r) {
        var at = Number(r.headers.get("Upload-Offset"));
        if (r.ok && at >= 0) offset = at;
      }).catch(function () {});
    }
    function next() {
      if (offset >= blob.size) return Promise.resolve();
      return patch().then(function (at) {
        failures = 0;
        offset = at > offset ? at : Math.min(blob.size, offset + CHUNK);
        return next();
      }).catch(function (e) {
        if (++failures > 5) throw e;
        return new Promise(function (resolve) { setTimeout(resolve, 2000 * failures); }).then(resync).then(next);
      });
    }
    return next();
  }

  window.HNetDirect = { card: card };
})();
