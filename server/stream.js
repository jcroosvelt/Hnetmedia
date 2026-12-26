"use strict";
/**
 * Cloudflare Stream (direct depuis le téléphone et Replay).
 * Le jeton d'API reste dans les variables d'environnement Vercel ; l'adresse de diffusion (secrète)
 * n'est jamais enregistrée ni journalisée : elle est redemandée à Cloudflare à chaque direct.
 */
const { HttpError } = require("./http");

const API = () => process.env.CLOUDFLARE_API_BASE || "https://api.cloudflare.com/client/v4";
const account = () => String(process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
const token = () => String(process.env.CLOUDFLARE_STREAM_TOKEN || "").trim();
const configured = () => /^[a-f0-9]{32}$/i.test(account()) && token().length > 0;

async function call(method, path, { body, headers } = {}) {
  if (!configured()) throw new HttpError(503, "Direct non connecté : ajoutez CLOUDFLARE_ACCOUNT_ID et CLOUDFLARE_STREAM_TOKEN dans Vercel, puis redéployez.");
  let res;
  try {
    res = await fetch(`${API()}/accounts/${account()}/stream${path}`, {
      method, signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + token(), ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new HttpError(502, "Cloudflare ne répond pas. Réessayez."); }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new HttpError(502, "Cloudflare refuse la clé : vérifiez le jeton (droit « Stream : Edit ») et l'abonnement Stream.");
    const why = json && json.errors && json.errors[0] && json.errors[0].message;
    throw new HttpError(502, "Cloudflare : " + String(why || "erreur " + res.status).slice(0, 200));
  }
  return { result: json && json.result, headers: res.headers };
}

/** Entrée de direct d'une chaîne : retrouvée par son nom, créée la première fois. */
async function liveInput(slug) {
  const name = "hnet-tv-" + slug;
  const list = (await call("GET", "/live_inputs")).result;
  const found = (Array.isArray(list) ? list : (list && list.liveInputs) || []).find((x) => x.meta && x.meta.name === name);
  const input = found
    ? (await call("GET", "/live_inputs/" + encodeURIComponent(found.uid))).result
    : (await call("POST", "/live_inputs", { body: { meta: { name }, recording: { mode: "off" } } })).result;
  const publish = input && input.webRTC && input.webRTC.url, play = input && input.webRTCPlayback && input.webRTCPlayback.url;
  if (!publish || !play) throw new HttpError(502, "Cloudflare n'a pas fourni les adresses du direct.");
  return { publishUrl: publish, playbackUrl: play };
}

/** Adresse d'envoi à usage unique (protocole « tus ») : le téléphone y envoie l'enregistrement sans connaître le jeton. */
async function createUpload(bytes, maxSeconds, name) {
  const b64 = (s) => Buffer.from(String(s)).toString("base64");
  const r = await call("POST", "?direct_user=true", { headers: {
    "Tus-Resumable": "1.0.0", "Upload-Length": String(bytes),
    "Upload-Metadata": `name ${b64(name)},maxDurationSeconds ${b64(maxSeconds)}`,
  } });
  const uploadUrl = r.headers.get("location"), uid = r.headers.get("stream-media-id");
  if (!uploadUrl || !uid) throw new HttpError(502, "Cloudflare n'a pas ouvert l'envoi (stockage Stream disponible ?).");
  return { uploadUrl, uid };
}

const video = async (uid) => (await call("GET", "/" + encodeURIComponent(uid))).result;

/** Adresse de lecture d'un direct envoyé par navigateur (WHEP). */
const WEBRTC_PLAY = /^https:\/\/customer-[a-z0-9]+\.cloudflarestream\.com\/[a-f0-9]{32}\/webRTC\/play$/i;

module.exports = { configured, liveInput, createUpload, video, WEBRTC_PLAY };
