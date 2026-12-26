// Test navigateur du direct depuis le téléphone (faux Mux, PostgreSQL LOCAL). La diffusion de Larix est
// simulée par le faux Mux ; /tv lit un vrai flux HLS fabriqué avec ffmpeg.
// Lancer : node test/browser/tvlive.js — captures dans SHOTS.
const path = require("path");
const fs = require("fs");
const os = require("os");
const ROOT = path.join(__dirname, "..", "..");
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: "postgres://postgres@127.0.0.1:5433/hnet_tvl",
  HASH_SECRET: "secret-de-test-0123456789abcdef0123456789", ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "http://127.0.0.1",
});
const { chromium, devices } = require("playwright");
const { Client } = require("pg");
const { execFileSync } = require("child_process");
const { start } = require(ROOT + "/test/e2e-server.js");
const { mockMux } = require(ROOT + "/test/mux-mock");
const stream = require(ROOT + "/server/stream");
const { seed } = require("./tv-demo");
const SHOTS = process.env.SHOTS || os.tmpdir();
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) process.exitCode = 1; };

/* Les vrais en-têtes de sécurité de vercel.json : la page doit fonctionner avec eux. */
const headers = JSON.parse(fs.readFileSync(ROOT + "/vercel.json", "utf8")).headers;
const headersFor = (source) => Object.fromEntries(headers.filter((h) => h.source === source).flatMap((h) => h.headers).map((h) => [h.key.toLowerCase(), h.value]));
const CORS = { "access-control-allow-origin": "*" };

/* Un vrai flux HLS d'essai, en portrait (9:16), comme l'enverrait un téléphone. */
function makeHls() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hn-hls-"));
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x0A1F44:s=360x640:d=20:r=25", "-f", "lavfi", "-i", "sine=duration=20",
    "-vf", "drawbox=x=30:y=300:w=300:h=6:color=0xFF6B00:t=fill,drawtext=text='Image du telephone':fontcolor=white:fontsize=28:x=(w-tw)/2:y=330",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-hls_time", "4", "-hls_playlist_type", "vod", path.join(dir, "v.m3u8")]);
  return dir;
}

(async () => {
  const c = new Client({ connectionString: "postgres://postgres@127.0.0.1:5433/postgres" }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tvl WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tvl"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  execFileSync("node", ["build.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  const hls = makeHls();
  const server = await start(ROOT + "/dist"); const base = `http://127.0.0.1:${server.address().port}`;
  const demo = await seed(base);
  /* Chromium de test ne lit pas le H.264 avec toutes les constructions : on essaie et on le dit. */
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });

  let cf = null;
  async function visit(name, opts) {
    const ctx = await browser.newContext({ ...opts, baseURL: base });
    await ctx.route(/youtube|ytimg|facebook|fonts\.g|demo\.hnet/, (r) => r.fulfill({ status: 200, body: "" }));
    await ctx.route("https://player.mux.com/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: '<body style="margin:0;background:#0A1F44;color:#fff;font:700 16px sans-serif;display:grid;place-items:center;height:100vh">Aperçu (lecteur Mux simulé)</body>' }));
    await ctx.route("https://image.mux.com/**", (r) => r.fulfill({ status: 200, body: "" }));
    await ctx.route("https://stream.mux.com/**", (r) => {
      const file = new URL(r.request().url()).pathname.slice(1);
      const local = /^v\d+\.ts$/.test(file) ? path.join(hls, file) : path.join(hls, "v.m3u8");
      return r.fulfill({ headers: CORS, contentType: local.endsWith(".ts") ? "video/mp2t" : "application/vnd.apple.mpegurl", body: fs.readFileSync(local) });
    });
    await ctx.route(new RegExp(`^${base}/(admin|tv)$`), async (route) => {
      const res = await route.fetch();
      const extra = route.request().url().endsWith("/admin") ? headersFor("/admin(.*)") : { ...headersFor("/tv"), ...headersFor("/((?!admin(?:/|$)).*)") };
      return route.fulfill({ response: res, headers: { ...res.headers(), ...extra } });
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => { if (/Content Security Policy|Permissions policy/i.test(m.text())) errs.push(m.text()); });
    return { ctx, page, errs, shot: (n, full) => page.screenshot({ path: `${SHOTS}/direct-${name}-${n}.png`, fullPage: full }) };
  }
  const login = async (page) => {
    await page.goto("/admin"); await page.fill("#l-email", demo.email); await page.fill("#l-pw", demo.password); await page.click("button[type=submit]");
    await page.waitForSelector("text=Lectures par jour"); // sinon le tableau de bord, encore en chargement, reprend la page
    await page.goto("/admin#/tv/direct");
  };

  console.log("\n=== sans jeton Mux ===");
  {
    const { ctx, page, errs, shot } = await visit("mobile", devices["Pixel 5"]);
    await login(page);
    await page.waitForSelector("text=Pas encore connecté");
    ok(!(await page.$("text=Afficher l'adresse de diffusion")), "annoncé comme non connecté, pas de bouton");
    await shot("0-non-connecte");
    ok(!errs.length, "aucune erreur " + errs.join(" | "));
    await ctx.close();
  }
  cf = await mockMux();

  for (const [name, opts] of [["mobile", devices["Pixel 5"]], ["ordinateur", { viewport: { width: 1280, height: 800 } }]]) {
    console.log(`\n=== ${name} ===`);
    Object.assign(cf.state, { status: "idle", recorded: false, assetReady: false }); stream.forget();
    const { ctx, page, errs, shot } = await visit(name, opts);
    await login(page);
    await page.waitForSelector("text=Aucun signal reçu");
    ok(await page.isDisabled('button:text-is("Mettre à l\'antenne")'), "pas d'antenne sans signal");
    ok(!(await page.content()).includes("CLE-SECRETE"), "la clé n'est pas affichée d'office");
    await page.click('button:text-is("Afficher l\'adresse de diffusion")');
    await page.waitForSelector(".live-url");
    ok((await page.inputValue(".live-url")).startsWith("rtmps://global-live.mux.com:443/app/CLE-SECRETE"), "adresse à coller dans Larix");
    await shot("1-reglage", true);

    cf.state.status = "active"; cf.state.recorded = true; stream.forget(); // « Larix diffuse »
    await page.waitForSelector("text=Signal reçu : prêt", { timeout: 15000 });
    await page.fill(".live-title", "Conférence de presse");
    await shot("2-signal", true);
    await page.click('button:text-is("Mettre à l\'antenne")');
    await page.waitForSelector("text=Vous êtes à l'antenne.", { timeout: 15000 });
    ok((await (await fetch(base + "/api/tv?r=now")).json()).current.title === "Conférence de presse", "la chaîne diffuse le téléphone");

    const tv = await visit(name + "-spectateur", opts);
    await tv.page.goto("/tv");
    await tv.page.waitForSelector("text=Conférence de presse");
    ok((await tv.page.textContent("#pill")).includes("EN DIRECT"), "/tv : direct annoncé");
    const played = await tv.page.waitForFunction(() => { const v = document.querySelector("#player video"); return v && v.videoWidth > 0 && v.currentTime > 0.5; }, null, { timeout: 20000 }).then(() => true, () => false);
    const h264 = await tv.page.evaluate(() => window.MediaSource && MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'));
    ok(played || !h264, played ? "/tv : le flux HLS est lu (image en portrait)" : "/tv : lecture non vérifiable, ce navigateur d'essai ne décode pas le H.264");
    await tv.page.waitForTimeout(800); await tv.shot("tv");
    ok(!tv.errs.length, "/tv : aucune erreur " + tv.errs.join(" | "));
    await tv.ctx.close();

    await page.waitForSelector('button:text-is("Arrêter le direct")');
    await shot("3-antenne", true);
    await page.click('button:text-is("Arrêter le direct")'); await page.click('.hn-ov button:text-is("Arrêter")');
    await page.waitForSelector("text=Signal reçu : prêt", { timeout: 15000 });
    ok((await (await fetch(base + "/api/tv?r=now")).json()).current.origin !== "regie", "retour au programme");

    cf.state.status = "idle"; cf.state.assetReady = true; stream.forget(); // « Larix arrêté »
    await page.waitForSelector('button:text-is("Ajouter au Replay")', { timeout: 20000 });
    page.once("dialog", (d) => d.accept("Conférence de presse (Replay)"));
    await page.click('button:text-is("Ajouter au Replay")');
    await page.waitForSelector("text=Dans le Replay", { timeout: 15000 });
    await shot("4-replay", true);
    const replay = (await (await fetch(base + "/api/tv?r=replay")).json()).items;
    ok(replay.some((i) => i.title === "Conférence de presse (Replay)"), "visible dans Replay");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "pas de débordement horizontal");
    ok(!errs.length, "aucune erreur (CSP comprise) " + errs.join(" | "));
    await ctx.close();
    // La seconde passe repart sans cette vidéo dans le Replay.
    await require(ROOT + "/server/db").getDb().query("DELETE FROM tv_sources WHERE title = 'Conférence de presse (Replay)'");
  }
  await browser.close(); server.close(); cf.server.close(); await require(ROOT + "/server/db").getDb().end();
  fs.rmSync(hls, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
