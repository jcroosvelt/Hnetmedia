"use strict";
/**
 * API publique de l'application HNet TV (lecture seule, sans compte).
 *   GET  /api/tv?r=channels                      chaînes et programme en cours
 *   GET  /api/tv?r=now&channel=hnet-tv           à l'antenne, à suivre, flash info, bandeau, téléspectateurs
 *   GET  /api/tv?r=guide&channel=…&date=AAAA-MM-JJ   grille d'une journée
 *   GET  /api/tv?r=live                          un direct est-il à l'antenne ? (menu du site)
 *   GET  /api/tv?r=replay                        vidéos à revoir
 *   GET  /api/tv?r=news                          derniers articles publiés
 *   POST /api/tv?r=presence { channel, viewer }  signale qu'un appareil regarde (identifiant aléatoire)
 * L'application n'est pas un navigateur : aucun cookie, donc pas de contrôle d'origine.
 */
const { handler, send, readBody, getQuery, HttpError } = require("../server/http");
const { publicApi } = require("../server/tv");
const { clientIp, fingerprint } = require("../server/security");
const { limit } = require("../server/ratelimit");

const siteUrl = () => String(process.env.SITE_URL || "https://hnetmedia.vercel.app").replace(/\/+$/, "");

module.exports = handler(["GET", "POST"], async (req, res) => {
  const q = getQuery(req);
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method === "POST") {
    if (q.r !== "presence") throw new HttpError(404, "Route inconnue.");
    await limit(`tv:presence:${fingerprint(clientIp(req))}`, 600, 600);
    const body = await readBody(req);
    return send(res, 200, { ok: true, viewers: await publicApi.presence(body.channel, body.viewer) });
  }
  if (q.r === "live") {
    // Signal « En direct » du site d'actualité : mis en cache une minute pour ménager la base.
    const { current } = await publicApi.now();
    const live = !!(current && current.source && current.source.live);
    return send(res, 200, { ok: true, live, title: live ? current.title : null }, { "Cache-Control": "public, max-age=30, s-maxage=60" });
  }
  if (q.r === "channels") return send(res, 200, { ok: true, channels: await publicApi.channels() });
  if (q.r === "now") return send(res, 200, { ok: true, ...(await publicApi.now(q.channel)) });
  if (q.r === "guide") return send(res, 200, { ok: true, ...(await publicApi.guide(q.channel, q.date)) });
  if (q.r === "replay") return send(res, 200, { ok: true, items: await publicApi.replay() });
  if (q.r === "news") return send(res, 200, { ok: true, items: await publicApi.news(siteUrl()) });
  throw new HttpError(404, "Route inconnue.");
});
