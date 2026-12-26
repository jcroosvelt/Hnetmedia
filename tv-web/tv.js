/* HNet TV dans le navigateur (téléviseurs connectés, téléphones, ordinateurs).
   Écrit en JavaScript ancien (var, XMLHttpRequest) : beaucoup de téléviseurs ont un navigateur âgé. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var isTv = /SmartTV|SMART-TV|Tizen|Web0S|webOS\.TV|NetCast|HbbTV|BRAVIA|AFT[A-Z]|GoogleTV|Android TV|TV Safari/i.test(navigator.userAgent);
  var channels = [], slug = read("tv.channel"), now = null, skew = 0, playingKey = "", video = null, hls = null, peer = null, frame = null;
  var vod = null, soundWanted = false, typed = "", digitTimer = null, osdTimer = null, fetching = false, replayLoaded = false;

  function read(k) { try { return window.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function write(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* navigation privée */ } }

  function api(query, body, done) {
    var x = new XMLHttpRequest();
    x.open(body ? "POST" : "GET", "/api/tv?" + query);
    x.timeout = 12000;
    if (body) x.setRequestHeader("Content-Type", "application/json");
    x.onload = function () {
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { /* réponse illisible */ }
      done(x.status === 200 && j ? null : new Error("api"), j);
    };
    x.onerror = x.ontimeout = function () { done(new Error("réseau")); };
    x.send(body ? JSON.stringify(body) : null);
  }

  function serverNow() { return Date.now() + skew; }
  function hm(iso) { var d = new Date(iso); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function show(id, on) { $(id).hidden = !on; }

  /* ───────── Lecteur ───────── */
  function mire(text) {
    $("mire-text").textContent = text;
    show("mire", true); show("bug", false); show("sound", false);
  }

  function clearPlayer() {
    if (hls) { hls.destroy(); hls = null; }
    if (peer) { peer.onconnectionstatechange = null; peer.close(); peer = null; }
    if (video) { video.srcObject = null; video.removeAttribute("src"); video.load(); }
    video = null; frame = null; playingKey = "";
    $("player").innerHTML = "";
  }

  /* La vidéo démarre seule. Avec le son si l'appareil l'accepte, sinon muette avec le bouton « Activer le son ». */
  function start() {
    var v = video;
    if (!v) return;
    v.muted = false;
    var p = v.play();
    var muted = function () { v.muted = true; var q = v.play(); if (q && q.catch) q.catch(function () {}); show("sound", true); };
    if (p && p.then) p.then(function () { show("sound", false); }, function (e) { if (v === video && e && e.name === "NotAllowedError") muted(); });
  }

  function unmute() {
    soundWanted = true;
    if (video) { video.muted = false; var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    if (frame && frame.getAttribute("data-kind") === "youtube") {
      ["unMute", "playVideo"].forEach(function (f) { frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: f, args: [] }), "https://www.youtube-nocookie.com"); });
    }
    show("sound", false);
  }

  function offset() {
    if (!now || !now.current) return 0;
    var s = now.current.source;
    var t = Math.max(0, Math.floor((serverNow() - new Date(now.current.mediaStart).getTime()) / 1000));
    return s.durationSec ? t % s.durationSec : t;
  }

  function loadHls(done) {
    if (window.Hls) return done();
    var s = document.createElement("script");
    s.src = "/tv/vendor/hls.light.min.js";
    s.onload = done;
    s.onerror = function () { mire("Impossible de charger le lecteur."); };
    document.head.appendChild(s);
  }

  /* Direct envoyé depuis un téléphone (Cloudflare Stream, protocole « WHEP »). */
  function whep(v, url) {
    var lost = function () { if (v === video) { mire("Signal momentanément interrompu. Nouvel essai…"); playingKey = ""; } };
    var pc, media;
    try {
      pc = new window.RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" });
      media = new window.MediaStream();
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });
    } catch (e) { if (pc) pc.close(); return mire("Cet appareil ne sait pas lire ce direct."); }
    peer = pc;
    v.srcObject = media;
    pc.ontrack = function (e) { media.addTrack(e.track); };
    pc.onconnectionstatechange = function () { if (pc.connectionState === "failed") lost(); };
    start();
    pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).then(function () {
      return new Promise(function (resolve) { // attend les adresses réseau, 2 s au plus
        if (pc.iceGatheringState === "complete") return resolve();
        pc.onicegatheringstatechange = function () { if (pc.iceGatheringState === "complete") resolve(); };
        setTimeout(resolve, 2000);
      });
    }).then(function () {
      if (pc !== peer) return;
      var x = new XMLHttpRequest();
      x.open("POST", url);
      x.timeout = 12000;
      x.setRequestHeader("Content-Type", "application/sdp");
      x.onload = function () {
        if (pc !== peer) return;
        if (x.status !== 200 && x.status !== 201) return lost();
        pc.setRemoteDescription({ type: "answer", sdp: x.responseText })["catch"](lost);
      };
      x.onerror = x.ontimeout = function () { if (pc === peer) lost(); };
      x.send(pc.localDescription.sdp);
    })["catch"](lost);
  }

  /* source : la vidéo à jouer ; live : suivre l'heure de la chaîne (sinon depuis le début). */
  function play(source, key, live) {
    if (key === playingKey) return;
    clearPlayer();
    playingKey = key;
    show("mire", false); show("bug", true);
    if (source.kind === "youtube" || source.kind === "facebook") {
      var f = document.createElement("iframe");
      var at = live && !source.live ? offset() : 0;
      f.src = source.kind === "youtube"
        ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(source.youtubeId) + "?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1" + (at ? "&start=" + at : "")
        : "https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&href=" + encodeURIComponent(source.url);
      f.title = source.title;
      f.setAttribute("data-kind", source.kind);
      f.setAttribute("allow", "autoplay; encrypted-media; fullscreen; picture-in-picture");
      f.setAttribute("allowfullscreen", "");
      f.onload = function () { if (soundWanted) setTimeout(unmute, 1500); };
      $("player").appendChild(f);
      frame = f;
      show("sound", source.kind === "youtube" && !soundWanted);
      return;
    }
    var v = document.createElement("video");
    v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.autoplay = true;
    if (!live) v.controls = true;
    v.loop = live && !source.live;
    v.addEventListener("loadedmetadata", function () { if (live && !source.live) { try { v.currentTime = offset(); } catch (e) { /* non positionnable */ } } });
    v.addEventListener("error", function () { if (v === video) { mire("Signal momentanément interrompu. Nouvel essai…"); playingKey = ""; } });
    $("player").appendChild(v);
    video = v;
    if (source.kind === "webrtc") return whep(v, source.url);
    if (source.kind === "hls" && !v.canPlayType("application/vnd.apple.mpegurl")) {
      loadHls(function () {
        if (v !== video) return;
        if (!window.Hls.isSupported()) return mire("Cet appareil ne sait pas lire ce direct.");
        hls = new window.Hls();
        hls.on(window.Hls.Events.ERROR, function (_, data) { if (data.fatal && v === video) { mire("Signal momentanément interrompu. Nouvel essai…"); playingKey = ""; } });
        hls.loadSource(source.url); hls.attachMedia(v); start();
      });
    } else {
      v.src = source.url;
      start();
    }
  }

  /* ───────── Affichage ───────── */
  function render() {
    var s = now && now.current && now.current.source;
    var c = s ? now.current : null; // mire : rien à l’antenne, donc ni horaire ni progression
    if (vod) play(vod, "vod|" + vod.id, false);
    else if (s) play(s, s.id + "|" + s.url + "|" + c.mediaStart, true);
    else { clearPlayer(); mire(now ? "Les programmes reprennent bientôt." : "Connexion à la chaîne…"); }

    var live = c && (s && s.live || c.origin === "regie");
    show("pill", !vod && !!c);
    $("pill").textContent = live ? "● EN DIRECT" : c && c.origin === "remplissage" ? "REDIFFUSION" : "À L’ANTENNE";
    $("pill").className = "pill" + (live ? " live" : "");
    $("title").textContent = vod ? vod.title : c ? c.title : "HNet TV";
    $("time").textContent = vod || !c ? "" : c.end ? hm(c.start) + " – " + hm(c.end) : "Depuis " + hm(c.start);
    $("desc").textContent = (vod || s || {}).description || "";
    show("back-live", !!vod);
    progress();

    var list = $("next");
    list.innerHTML = "";
    ((now && now.next) || []).forEach(function (p) {
      var li = el("li"); li.appendChild(el("time", "", hm(p.start))); li.appendChild(el("span", "", p.title)); list.appendChild(li);
    });
    if (!list.firstChild) list.appendChild(el("li", "", "Rien d’annoncé pour le moment."));

    show("flash", !!(now && now.alert && !vod));
    $("flash-text").textContent = (now && now.alert) || "";
    var text = ((now && now.ticker) || []).join("     •     ");
    show("ticker", !!text && !vod);
    if ($("ticker-text").textContent !== text) $("ticker-text").textContent = text;
  }

  function progress() {
    var c = now && now.current && now.current.source ? now.current : null;
    show("bar", !vod && !!(c && c.end));
    if (!c || !c.end) return;
    var from = new Date(c.start).getTime(), to = new Date(c.end).getTime();
    $("bar-fill").style.width = Math.max(0, Math.min(100, (serverNow() - from) * 100 / (to - from))) + "%";
  }

  function drawChannels() {
    var box = $("channels");
    var focused = document.activeElement && document.activeElement.getAttribute("data-slug");
    box.innerHTML = "";
    show("channels", channels.length > 1);
    channels.forEach(function (c) {
      var b = el("button", c.slug === slug ? "on" : "", c.number + "  " + c.name);
      b.type = "button";
      b.setAttribute("data-slug", c.slug);
      b.onclick = function () { select(c.slug); };
      box.appendChild(b);
      if (c.slug === focused) b.focus();
    });
  }

  function refresh() {
    if (fetching) return;
    fetching = true;
    var asked = slug;
    api("r=now&channel=" + encodeURIComponent(asked), null, function (err, data) {
      fetching = false;
      if (asked !== slug) return refresh();
      if (err) { if (!now) mire("Connexion impossible. Nouvel essai…"); return; }
      now = data;
      skew = new Date(data.serverTime).getTime() - Date.now();
      render();
    });
  }

  function loadChannels() {
    api("r=channels", null, function (err, data) {
      if (err) return mire("Connexion impossible. Nouvel essai…");
      channels = data.channels;
      if (!channels.some(function (c) { return c.slug === slug; })) slug = channels.length ? channels[0].slug : "";
      drawChannels();
      if (slug) refresh(); else mire("Aucune chaîne pour le moment.");
    });
  }

  function osd() {
    var c = channels.filter(function (x) { return x.slug === slug; })[0];
    if (!c) return;
    $("osd-number").textContent = c.number;
    $("osd-channel").textContent = c.name;
    $("osd-title").textContent = c.current ? c.current.title : "";
    show("osd", true);
    clearTimeout(osdTimer);
    osdTimer = setTimeout(function () { show("osd", false); }, 5000);
  }

  function select(next) {
    vod = null; slug = next; now = null;
    write("tv.channel", slug);
    drawChannels(); osd(); refresh();
  }

  function zap(step) {
    if (channels.length < 2) return osd();
    var i = 0;
    channels.forEach(function (c, n) { if (c.slug === slug) i = n; });
    select(channels[(i + step + channels.length) % channels.length].slug);
  }

  function digit(d) {
    typed = (typed + d).slice(-3);
    $("osd-number").textContent = typed; $("osd-channel").textContent = ""; $("osd-title").textContent = ""; show("osd", true);
    clearTimeout(digitTimer);
    digitTimer = setTimeout(function () {
      var c = channels.filter(function (x) { return x.number === Number(typed); })[0];
      typed = ""; show("osd", false);
      if (c) select(c.slug);
    }, 1500);
  }

  /* ───────── Plein écran, onglets, télécommande ───────── */
  function cinema(on) {
    document.body.className = on ? "cinema" : "";
    var root = document.documentElement;
    if (!isTv) {
      var go = on ? root.requestFullscreen || root.webkitRequestFullscreen : document.exitFullscreen || document.webkitExitFullscreen;
      var active = document.fullscreenElement || document.webkitFullscreenElement;
      if (go && (on || active)) { var p = go.call(on ? root : document); if (p && p.catch) p.catch(function () {}); }
    }
    if (on) osd(); else $("full").focus();
  }

  function tab(replay) {
    $("tab-replay").className = replay ? "on" : ""; $("tab-live").className = replay ? "" : "on";
    show("replay", replay); show("next-box", !replay);
    if (replay && !replayLoaded) loadReplay();
    if (!replay) { vod = null; render(); window.scrollTo(0, 0); }
    else $("replay").scrollIntoView();
  }

  function loadReplay() {
    var box = $("cards");
    api("r=replay", null, function (err, data) {
      box.innerHTML = "";
      if (err) { box.appendChild(el("p", "empty", "Connexion impossible.")); return; }
      replayLoaded = true;
      if (!data.items.length) { box.appendChild(el("p", "empty", "Aucune émission à revoir pour le moment.")); return; }
      data.items.forEach(function (s) {
        var b = el("button", "card"); b.type = "button";
        var t = el("span", "thumb");
        if (s.image) { var img = el("img"); img.alt = ""; img.src = s.image; img.onerror = function () { t.removeChild(img); }; t.appendChild(img); }
        b.appendChild(t); b.appendChild(el("small", "", s.category || "Replay")); b.appendChild(el("strong", "", s.title));
        b.onclick = function () { vod = s; soundWanted = true; render(); window.scrollTo(0, 0); };
        box.appendChild(b);
      });
    });
  }

  function focusables() {
    var all = document.querySelectorAll("button, a[href]");
    return Array.prototype.filter.call(all, function (e) { return e.offsetWidth > 0 && !e.hidden; });
  }

  document.addEventListener("keydown", function (e) {
    var k = e.keyCode, full = document.body.className === "cinema";
    var back = k === 27 || k === 8 || k === 461 || k === 10009;
    if (k >= 48 && k <= 57) return digit(String(k - 48));
    if (k >= 96 && k <= 105) return digit(String(k - 96));
    if (k === 427 || k === 33) { e.preventDefault(); return zap(1); }
    if (k === 428 || k === 34) { e.preventDefault(); return zap(-1); }
    if (full) {
      e.preventDefault();
      if (back) return cinema(false);
      if (k === 38) return zap(1);
      if (k === 40) return zap(-1);
      if (!$("sound").hidden) unmute();
      return osd();
    }
    /* Hors plein écran : les flèches déplacent la sélection (télécommandes sans pointeur). */
    if (k < 37 || k > 40) return;
    var list = focusables(), i = list.indexOf(document.activeElement);
    var next = list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (k === 37 || k === 38 ? -1 : 1)))];
    if (next && isTv) { e.preventDefault(); next.focus(); }
  });

  $("sound").onclick = function (e) { e.stopPropagation(); unmute(); };
  $("full").onclick = function () { unmute(); cinema(true); };
  $("back-live").onclick = function () { tab(false); };
  $("tab-live").onclick = function () { tab(false); };
  $("tab-replay").onclick = function () { tab(true); };
  $("stage").onclick = function () {
    if (vod) return;
    if (!$("sound").hidden) return unmute();
    if (document.body.className === "cinema") cinema(false); else cinema(true);
  };
  function leftFullscreen() { if (!isTv && !(document.fullscreenElement || document.webkitFullscreenElement)) document.body.className = ""; }
  document.addEventListener("fullscreenchange", leftFullscreen);
  document.addEventListener("webkitfullscreenchange", leftFullscreen);
  /* On retrouve toujours le direct en revenant sur la page. */
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { tab(false); refresh(); } });

  /* ───────── Rythme ───────── */
  var viewer = read("tv.viewer");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(viewer)) { viewer = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 14) + "0000"; write("tv.viewer", viewer); }
  function presence() { if (slug && !document.hidden) api("r=presence", { channel: slug, viewer: viewer }, function () {}); }

  setInterval(function () { if (channels.length) refresh(); else loadChannels(); }, 15000);
  setInterval(presence, 45000);
  setTimeout(presence, 3000);
  setInterval(function () {
    progress();
    var c = now && now.current;
    if (c && c.end && serverNow() >= new Date(c.end).getTime()) refresh();
    /* Plus de 15 s d'écart avec l'antenne : on se recale. */
    if (!vod && video && c && c.source && !c.source.live && video.readyState > 1 && !video.paused && Math.abs(video.currentTime - offset()) > 15) video.currentTime = offset();
  }, 1000);

  loadChannels();
  if (isTv) cinema(true);
})();
