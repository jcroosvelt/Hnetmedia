// Faux Cloudflare Stream pour les essais (jamais de vrai compte ni de vraie clé).
"use strict";
const http = require("http");

const ACCOUNT = "0".repeat(32);
const INPUT = "a".repeat(32);
const VIDEO = "b".repeat(32);
const HOST = "https://customer-essai.cloudflarestream.com";

async function mockStream() {
  const state = { inputs: [], uploads: [], ready: false, refuse: false, auth: [] };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const send = (status, result, headers = {}) => {
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ message: "refusé" }] }));
      };
      state.auth.push(req.headers.authorization);
      if (state.refuse) return send(403, null);
      const u = new URL(req.url, "http://x");
      const path = u.pathname.replace(`/accounts/${ACCOUNT}/stream`, "");
      if (path === "/live_inputs" && req.method === "GET") return send(200, state.inputs.map(({ uid, meta }) => ({ uid, meta })));
      const detail = (i) => ({ ...i, webRTC: { url: `${HOST}/SECRET-DE-DIFFUSION/webRTC/publish` }, webRTCPlayback: { url: `${HOST}/${i.uid}/webRTC/play` } });
      if (path === "/live_inputs" && req.method === "POST") {
        const input = { uid: INPUT, meta: JSON.parse(raw).meta, recording: JSON.parse(raw).recording };
        state.inputs.push(input);
        return send(200, detail(input));
      }
      if (path === "/live_inputs/" + INPUT) return send(200, detail(state.inputs[0]));
      if (u.searchParams.get("direct_user") === "true" && req.method === "POST") {
        state.uploads.push({ length: Number(req.headers["upload-length"]), metadata: req.headers["upload-metadata"] });
        return send(201, null, { location: "https://upload.videodelivery.net/tus/essai", "stream-media-id": VIDEO });
      }
      if (path === "/" + VIDEO) {
        return send(200, state.ready
          ? { uid: VIDEO, readyToStream: true, duration: 42.4, thumbnail: `${HOST}/${VIDEO}/thumbnails/thumbnail.jpg`, playback: { hls: `${HOST}/${VIDEO}/manifest/video.m3u8` } }
          : { uid: VIDEO, readyToStream: false, duration: -1 });
      }
      return send(404, null);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_STREAM_TOKEN: "jeton-d-essai", CLOUDFLARE_API_BASE: `http://127.0.0.1:${server.address().port}` });
  return { server, state, HOST, INPUT, VIDEO };
}
module.exports = { mockStream };
