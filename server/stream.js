"use strict";
/**
 * Mux Video (direct depuis le téléphone et Replay).
 * Le téléphone diffuse avec une application (Larix) en RTMPS ; Mux enregistre chaque direct.
 * Le jeton d'API reste dans les variables d'environnement Vercel ; la clé de diffusion (secrète)
 * n'est jamais enregistrée ni journalisée : elle est redemandée à Mux quand la régie l'affiche.
 */
const { HttpError } = require("./http");

const API = () => process.env.MUX_API_BASE || "https://api.mux.com";
const tokenId = () => String(process.env.MUX_TOKEN_ID || "").trim();
const secret = () => String(process.env.MUX_TOKEN_SECRET || "").trim();
const configured = () => Boolean(tokenId() && secret());

const RTMPS_SERVER = "rtmps://global-live.mux.com:443/app";
const PLAY = "https://stream.mux.com/";
const playbackUrl = (id) => `${PLAY}${id}.m3u8`;
const thumbnailUrl = (id) => `https://image.mux.com/${id}/thumbnail.jpg`;
const publicId = (o) => ((o && o.playback_ids) || []).filter((p) => p.policy === "public").map((p) => p.id)[0] || null;

async function api(path, { method = "GET", body } = {}) {
  if (!configured()) throw new HttpError(503, "Direct non connecté : ajoutez MUX_TOKEN_ID et MUX_TOKEN_SECRET dans Vercel, puis redéployez.");
  let res;
  try {
    res = await fetch(`${API()}/video/v1${path}`, {
      method,
      headers: { Authorization: "Basic " + Buffer.from(`${tokenId()}:${secret()}`).toString("base64"), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new HttpError(502, "Mux est injoignable. Réessayez dans un instant.");
  }
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new HttpError(502, res.status === 401 || res.status === 403
    ? "Mux refuse la demande : vérifiez le jeton (droits Mux Video en lecture et écriture)."
    : `Mux refuse la demande (${res.status}) : vérifiez l'abonnement Mux.`);
  return (await res.json().catch(() => ({}))).data;
}

/* La liste des directs est gardée 10 s : elle est consultée à chaque lecture publique pendant un direct. */
let cache = null;
const forget = () => { cache = null; };
async function liveStreams(fresh = false) {
  if (!fresh && cache && Date.now() - cache.at < 10000) return cache.list;
  cache = { at: Date.now(), list: api("/live-streams?limit=100").then((l) => l || []) };
  return cache.list;
}
const nameFor = (slug) => "hnet-tv-" + slug;
const findStream = async (slug, fresh) => (await liveStreams(fresh)).find((l) => l.passthrough === nameFor(slug)) || null;

/** Le direct d'une chaîne (créé au premier usage). */
async function liveStream(slug) {
  let live = await findStream(slug, true);
  if (!live) {
    live = await api("/live-streams", { method: "POST", body: {
      passthrough: nameFor(slug), playback_policies: ["public"], new_asset_settings: { playback_policies: ["public"] },
      latency_mode: "reduced", reconnect_window: 60,
    } });
    forget();
  }
  return live;
}

/** Vrai seulement si Mux dit que ce direct ne reçoit plus rien (dans le doute, on garde l'antenne). */
async function idle(url) {
  if (!configured()) return false;
  try {
    const live = (await liveStreams()).find((l) => (l.playback_ids || []).some((p) => playbackUrl(p.id) === url));
    return Boolean(live) && live.status === "idle";
  } catch {
    return false;
  }
}

const resetKey = (id) => api(`/live-streams/${encodeURIComponent(id)}/reset-stream-key`, { method: "POST" }).then(forget);
const asset = (id) => api(`/assets/${encodeURIComponent(id)}`);

module.exports = { configured, liveStream, findStream, resetKey, asset, idle, forget, publicId, playbackUrl, thumbnailUrl, PLAY, RTMPS_SERVER };
