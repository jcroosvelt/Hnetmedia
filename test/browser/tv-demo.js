// Contenus de DÉMONSTRATION pour les essais de HNet TV (base locale uniquement, jamais en production).
"use strict";
const engine = require("../../server/tv-engine");

async function seed(base, request) {
  const email = "regie@example.org", password = "un mot de passe solide 2026";
  let cookie = "", csrf = "";
  const call = async (method, path, body) => {
    const r = await fetch(base + "/api/admin/" + path, { method, headers: { origin: base, cookie, "x-csrf-token": csrf, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    const j = await r.json();
    if (r.status >= 400) throw new Error(path + " : " + j.error);
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    return j;
  };
  await call("POST", "auth/setup", { setupToken: process.env.ADMIN_SETUP_TOKEN, name: "Régie", email, password });
  csrf = (await call("POST", "auth/login", { email, password })).csrfToken;

  const media = "https://demo.hnet.example/";
  const add = async (title, category, sec, extra) => (await call("POST", "tv/sources", { title, category, durationSec: sec, url: media + "demo.webm", image: media + encodeURIComponent(title) + ".png", ...extra })).id;
  const journal = await add("Le Journal HNet", "Journal", 1800, { replay: true });
  const debat = await add("Le Grand Débat", "Débat", 3600, { replay: true });
  const culture = await add("Culture Ayiti", "Culture", 1500, { replay: true });
  const sport = await add("Sport Week-end", "Sport", 1200, { replay: true });
  const studio = await add("Direct studio (régie / OBS)", "Direct", null, { url: media + "live/index.m3u8", isLive: true });
  await add("HNet sur YouTube Live", "Direct", null, { url: "https://www.youtube.com/live/dQw4w9WgXcQ", isLive: true, image: "" });
  const loop = (await call("POST", "tv/playlists", { name: "Rediffusions 24 h/24", items: [culture, sport, journal, debat] })).id;
  const state = await call("GET", "tv");
  const ch = state.channels[0].id;
  await call("PUT", "tv/channels/" + ch, { name: "HNet TV", number: 1, description: "La chaîne de HNet Media", fillerPlaylistId: loop });
  await call("POST", "tv/channels", { name: "HNet Culture", number: 2, description: "Culture et magazines", fillerPlaylistId: loop });

  // Grille autour de l'heure actuelle pour que les captures montrent une journée remplie.
  const now = engine.localParts(Date.now());
  const h = Number(now.time.slice(0, 2));
  const hh = (n) => String((n + 24) % 24).padStart(2, "0") + ":00";
  const day = now.date;
  await call("POST", "tv/slots", { channelId: ch, sourceId: debat, startDate: day, startTime: hh(h), durationSec: 3600, repeat: "daily", title: "Le Grand Débat" });
  await call("POST", "tv/slots", { channelId: ch, sourceId: journal, startDate: day, startTime: hh(h + 1), durationSec: 1800, repeat: "daily" });
  await call("POST", "tv/slots", { channelId: ch, sourceId: culture, startDate: day, startTime: hh(h + 2), durationSec: 1500, repeat: "weekly" });
  await call("POST", "tv/slots", { channelId: ch, sourceId: studio, startDate: day, startTime: hh(h + 4), durationSec: 3600, repeat: "days", weekdays: [1, 2, 3, 4, 5], title: "Matinale en direct" });
  await call("POST", "tv/ticker", { text: "Démonstration : le bandeau défilant affiche les messages de la rédaction" });
  await call("POST", "tv/ticker", { text: "HNet TV — L'actualité sans frontières" });
  return { email, password, call, channelId: ch, studio };
}
module.exports = { seed };
