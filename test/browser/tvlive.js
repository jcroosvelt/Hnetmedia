// Test navigateur du direct depuis le téléphone (caméra factice, vraie liaison WebRTC en boucle locale,
// faux Cloudflare, PostgreSQL LOCAL). Lancer : node test/browser/tvlive.js — captures dans SHOTS.
const path = require("path");
const fs = require("fs");
const ROOT = path.join(__dirname, "..", "..");
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: "postgres://postgres@127.0.0.1:5433/hnet_tvl",
  HASH_SECRET: "secret-de-test-0123456789abcdef0123456789", ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "http://127.0.0.1",
});
const { chromium, devices } = require("playwright");
const { Client } = require("pg");
const { execFileSync } = require("child_process");
const { start } = require(ROOT + "/test/e2e-server.js");
const { mockStream } = require(ROOT + "/test/cloudflare-mock");
const { seed } = require("./tv-demo");
const SHOTS = process.env.SHOTS || require("os").tmpdir();
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) process.exitCode = 1; };

/* Les vrais en-têtes de sécurité de vercel.json : la caméra et les envois doivent passer avec eux. */
const headers = JSON.parse(fs.readFileSync(ROOT + "/vercel.json", "utf8")).headers;
const headersFor = (source) => Object.fromEntries(headers.filter((h) => h.source === source).flatMap((h) => h.headers).map((h) => [h.key.toLowerCase(), h.value]));
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,HEAD,DELETE", "access-control-expose-headers": "Location,Upload-Offset" };

const waitIce = `(pc) => new Promise((r) => { if (pc.iceGatheringState === "complete") return r(); pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && r(); setTimeout(r, 1500); })`;

(async () => {
  const c = new Client({ connectionString: "postgres://postgres@127.0.0.1:5433/postgres" }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tvl WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tvl"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  execFileSync("node", ["build.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  const server = await start(ROOT + "/dist"); const base = `http://127.0.0.1:${server.address().port}`;
  const demo = await seed(base);
  const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--disable-features=WebRtcHideLocalIpsWithMdns", "--autoplay-policy=no-user-gesture-required"] });
  /* « Cloudflare » côté WebRTC : une page qui reçoit le direct (WHIP) et le renvoie aux spectateurs (WHEP). */
  const peer = await (await browser.newContext()).newPage();
  await peer.setContent("<video autoplay muted playsinline></video>");

  let cf = null;
  async function visit(name, opts, source) {
    const ctx = await browser.newContext({ ...opts, baseURL: base, permissions: ["camera", "microphone"] });
    await ctx.route(/youtube|ytimg|facebook|fonts\.g|demo\.hnet/, (r) => r.fulfill({ status: 200, body: "" }));
    await ctx.route(new RegExp(`^${base}/(admin|tv)$`), async (route) => {
      const res = await route.fetch();
      const extra = route.request().url().endsWith("/admin") ? headersFor("/admin(.*)") : { ...headersFor("/tv"), ...headersFor("/((?!admin(?:/|$)).*)") };
      return route.fulfill({ response: res, headers: { ...res.headers(), ...extra } });
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (/Content Security Policy|Permissions policy/i.test(m.text())) errs.push(m.text()); });
    return { ctx, page, errs, shot: (n) => page.screenshot({ path: `${SHOTS}/direct-${name}-${n}.png` }) };
  }
  async function cloudflare(ctx, log) {
    await ctx.route("https://customer-essai.cloudflarestream.com/**", async (route) => {
      const req = route.request(), url = req.url(), method = req.method();
      log.push(method + " " + new URL(url).pathname);
      if (method === "DELETE") return route.fulfill({ status: 200, headers: CORS });
      if (url.endsWith("/publish")) {
        const answer = await peer.evaluate(async ([offer, wait]) => {
          const pc = new RTCPeerConnection(); window.ingest = pc; window.got = new MediaStream();
          pc.ontrack = (e) => { window.got.addTrack(e.track); document.querySelector("video").srcObject = window.got; };
          await pc.setRemoteDescription({ type: "offer", sdp: offer });
          await pc.setLocalDescription(await pc.createAnswer());
          await eval(wait)(pc);
          return pc.localDescription.sdp;
        }, [req.postData(), waitIce]);
        return route.fulfill({ status: 201, headers: { ...CORS, location: "/SECRET-DE-DIFFUSION/webRTC/publish/session" }, contentType: "application/sdp", body: answer });
      }
      if (url.endsWith("/play")) {
        const answer = await peer.evaluate(async ([offer, wait]) => {
          const pc = new RTCPeerConnection(); window.egress = pc;
          const cv = document.createElement("canvas"); cv.width = 720; cv.height = 1280;
          const g = cv.getContext("2d");
          setInterval(() => { g.fillStyle = "#132B5E"; g.fillRect(0, 0, 720, 1280); g.fillStyle = "#FF6B00"; g.fillRect(60, 560, 600, 12); g.fillStyle = "#fff"; g.font = "700 64px serif"; g.textAlign = "center"; g.fillText("Image du téléphone", 360, 660); g.font = "40px sans-serif"; g.fillText(new Date().toLocaleTimeString("fr-FR"), 360, 740); }, 100);
          await pc.setRemoteDescription({ type: "offer", sdp: offer });
          const stream = cv.captureStream(15);
          pc.addTrack(stream.getVideoTracks()[0], stream);
          await pc.setLocalDescription(await pc.createAnswer());
          await eval(wait)(pc);
          return pc.localDescription.sdp;
        }, [req.postData(), waitIce]);
        return route.fulfill({ status: 201, headers: CORS, contentType: "application/sdp", body: answer });
      }
      return route.fulfill({ status: 200, contentType: "image/png", headers: CORS, body: "" });
    });
    let cut = true;
    await ctx.route("https://upload.videodelivery.net/**", async (route) => {
      const req = route.request(), method = req.method();
      log.push(method + " envoi");
      if (method === "HEAD") return route.fulfill({ status: 200, headers: { ...CORS, "upload-offset": "0" } });
      if (cut) { cut = false; return route.abort("connectionreset"); } // coupure réseau : l'envoi doit reprendre
      const total = cf.state.uploads[cf.state.uploads.length - 1].length;
      const offset = Math.min(total, Number(req.headers()["upload-offset"]) + 10 * 1024 * 1024);
      return route.fulfill({ status: 204, headers: { ...CORS, "upload-offset": String(offset) } });
    });
  }
  const login = async (page) => {
    await page.goto("/admin"); await page.fill("#l-email", demo.email); await page.fill("#l-pw", demo.password); await page.click("button[type=submit]");
    await page.waitForSelector("text=Lectures par jour"); // sinon le tableau de bord, encore en chargement, reprend la page
    await page.goto("/admin#/tv/direct");
  };

  console.log("\n=== sans clés Cloudflare ===");
  {
    const { ctx, page, errs, shot } = await visit("mobile", devices["Pixel 5"]);
    await login(page);
    await page.waitForSelector("text=Pas encore connecté");
    ok(!(await page.$("text=Ouvrir la caméra")), "annoncé comme non connecté, pas de bouton");
    await shot("0-non-connecte");
    ok(!errs.length, "aucune erreur " + errs.join(" | "));
    await ctx.close();
  }
  cf = await mockStream();

  for (const [name, opts, format] of [["mobile", devices["Pixel 5"], "9:16"], ["paysage", { viewport: { width: 1280, height: 720 } }, "16:9"]]) {
    console.log(`\n=== ${name} (${format}) ===`);
    cf.state.ready = false;
    const log = [];
    const { ctx, page, errs, shot } = await visit(name, opts);
    await cloudflare(ctx, log);
    await login(page);
    await page.waitForSelector("text=Ouvrir la caméra", { timeout: 15000 }).catch(async (e) => { await shot("echec"); console.log((await page.textContent("body")).slice(0, 600), errs); throw e; }); await shot("1-onglet");
    await page.click("text=Ouvrir la caméra");
    await page.waitForSelector(".tv-live .hn-btn-primary:not([disabled])");
    const size = () => page.$eval(".live-canvas", (cv) => [cv.width, cv.height].join("x"));
    ok((await size()) === (format === "9:16" ? "720x1280" : "1280x720"), "format proposé selon l'écran : " + (await size()));
    await page.click(format === "9:16" ? "text=16:9 Paysage" : "text=9:16 Portrait");
    ok((await size()) === (format === "9:16" ? "1280x720" : "720x1280"), "changement de format");
    await page.click(format === "9:16" ? "text=9:16 Portrait" : "text=16:9 Paysage");
    await page.fill(".live-title", "Conférence de presse");
    await page.waitForTimeout(700); await shot("2-camera");
    await page.click('button:text-is("Passer en direct")');
    await page.waitForSelector(".live-badge:not([hidden])", { timeout: 25000 });
    ok(true, "à l'antenne");
    await page.waitForTimeout(3000);
    const got = await peer.$eval("video", (v) => [v.videoWidth, v.videoHeight]);
    ok(got[0] > 0 && (format === "9:16" ? got[1] > got[0] : got[0] > got[1]), `image reçue au bon format (${got.join("x")})`);
    const now = async () => (await (await fetch(base + "/api/tv?r=now")).json());
    ok((await now()).current.source.kind === "webrtc", "la chaîne diffuse le téléphone");
    await shot("3-en-direct");

    /* Un spectateur sur /tv, pendant le direct. */
    const tv = await visit(name + "-spectateur", opts);
    await cloudflare(tv.ctx, log);
    await tv.page.goto("/tv");
    await tv.page.waitForFunction(() => { const v = document.querySelector("#player video"); return v && v.videoWidth > 0 && !v.paused; }, null, { timeout: 25000 });
    ok((await tv.page.textContent("#pill")).includes("EN DIRECT"), "/tv : direct reçu et annoncé");
    ok(await tv.page.isHidden("#mire"), "/tv : pas de mire");
    await tv.page.waitForTimeout(800); await tv.shot("tv");
    ok(!tv.errs.length, "/tv : aucune erreur " + tv.errs.join(" | "));
    await tv.ctx.close();

    await page.click('button:text-is("Arrêter le direct")'); await page.click('.hn-dlg button:text-is("Arrêter")');
    await page.waitForSelector("text=Cloudflare prépare la vidéo", { timeout: 40000 });
    await shot("4-envoi");
    ok(log.some((l) => l === "HEAD envoi"), "coupure pendant l'envoi : reprise");
    ok(cf.state.uploads[cf.state.uploads.length - 1].length > 1000, "enregistrement envoyé (" + cf.state.uploads[cf.state.uploads.length - 1].length + " octets)");
    ok(log.some((l) => l.startsWith("DELETE /SECRET")), "diffusion fermée chez Cloudflare");
    ok((await now()).current.origin !== "regie", "retour au programme");
    cf.state.ready = true;
    await page.waitForSelector("text=Le Replay est en ligne", { timeout: 20000 });
    await shot("5-replay");
    await page.click(".tv-live >> text=Fermer");
    await page.waitForSelector(".tv-live", { state: "detached" });
    const replay = (await (await fetch(base + "/api/tv?r=replay")).json()).items;
    ok(replay.some((i) => i.title === "Conférence de presse"), "visible dans Replay");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "pas de débordement horizontal");
    ok(!errs.filter((e) => !/ERR_CONNECTION_RESET/.test(e)).length, "aucune erreur (CSP comprise) " + errs.join(" | "));
    await ctx.close();
  }
  await browser.close(); server.close(); cf.server.close(); await require(ROOT + "/server/db").getDb().end();
})().catch((e) => { console.error(e); process.exit(1); });
