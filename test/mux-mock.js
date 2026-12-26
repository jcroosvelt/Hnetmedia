// Faux Mux Video pour les essais (jamais de vrai compte ni de vraie clé).
"use strict";
const http = require("http");

const LIVE_PLAYBACK = "LiveLectureEssai0001";
const ASSET = "AssetEssai000000000001";
const ASSET_PLAYBACK = "ReplayLectureEssai01";

async function mockMux() {
  const state = { streams: [], status: "idle", assetReady: false, recorded: false, refuse: false, resets: 0, auth: [] };
  const view = (l) => ({ ...l, status: state.status,
    recent_asset_ids: state.recorded ? [ASSET] : [], active_asset_id: state.status === "active" && state.recorded ? ASSET : undefined });
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const send = (status, data) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(status < 400 ? { data } : { error: { messages: ["refusé"] } })); };
      state.auth.push(req.headers.authorization);
      if (state.refuse) return send(401);
      const path = new URL(req.url, "http://x").pathname.replace("/video/v1", "");
      if (path === "/live-streams" && req.method === "GET") return send(200, state.streams.map(view));
      if (path === "/live-streams" && req.method === "POST") {
        const body = JSON.parse(raw);
        state.created = body;
        state.streams.push({ id: "DirectEssai00000001", passthrough: body.passthrough, stream_key: "CLE-SECRETE-DE-DIFFUSION", playback_ids: [{ id: LIVE_PLAYBACK, policy: "public" }] });
        return send(201, view(state.streams[0]));
      }
      if (path.endsWith("/reset-stream-key")) { state.streams[0].stream_key = "CLE-SECRETE-NEUVE-" + ++state.resets; return send(201, view(state.streams[0])); }
      if (path === "/assets/" + ASSET) return send(200, { id: ASSET, status: state.assetReady ? "ready" : "preparing", duration: state.assetReady ? 42.4 : undefined, created_at: "1798300000", playback_ids: [{ id: ASSET_PLAYBACK, policy: "public" }] });
      return send(404);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { MUX_TOKEN_ID: "identifiant-d-essai", MUX_TOKEN_SECRET: "secret-d-essai", MUX_API_BASE: `http://127.0.0.1:${server.address().port}` });
  return { server, state, LIVE_PLAYBACK, ASSET, ASSET_PLAYBACK };
}
module.exports = { mockMux };
