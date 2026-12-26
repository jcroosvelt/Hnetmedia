// Essai de la page publique /tv dans un vrai navigateur (base locale, contenus de démonstration, CSP de vercel.json).
"use strict";
const path = require("path"), fs = require("fs"), os = require("os");
const ROOT = path.join(__dirname, "..", "..");
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: "postgres://postgres@127.0.0.1:5433/hnet_tvw",
  HASH_SECRET: "secret-de-test-0123456789abcdef0123456789", ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "http://127.0.0.1",
});
const { chromium, devices } = require("playwright");
const { Client } = require("pg");
const { execFileSync } = require("child_process");
const { start } = require("../e2e-server");
const { seed } = require("./tv-demo");
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "hn-tvw-"));
const CSP = require(ROOT + "/vercel.json").headers.find((h) => h.source === "/tv").headers[0].value.replace("; upgrade-insecure-requests", "");
let failed = 0;
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) failed++; };

(async () => {
  const c = new Client({ connectionString: "postgres://postgres@127.0.0.1:5433/postgres" }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tvw WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tvw"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  execFileSync("node", ["build.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  const server = await start(ROOT + "/dist"); const base = `http://127.0.0.1:${server.address().port}`;
  const demo = await seed(base);
  const media = fs.mkdtempSync(path.join(os.tmpdir(), "hn-media-"));
  execFileSync("python3", ["tv/tools/demo_media.py", media], { cwd: ROOT });
  const browser = await chromium.launch();
  const tvUA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/6.0 TV Safari/537.36";
  const cases = [["ordinateur", { viewport: { width: 1280, height: 800 } }], ["mobile", { ...devices["Pixel 5"] }], ["televiseur", { viewport: { width: 1280, height: 720 }, userAgent: tvUA }]];
  for (const [name, opts] of cases) {
    console.log("\n=== " + name + " ===");
    const ctx = await browser.newContext({ ...opts, baseURL: base });
    await ctx.route("https://demo.hnet.example/**", (route) => {
      const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      const headers = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
      const full = path.join(media, file.endsWith(".png") ? file.slice(0, -4).split(" (")[0] + ".png" : "demo.webm");
      if (file.includes("m3u8") || !fs.existsSync(full)) return route.fulfill({ status: 404, headers, body: "" });
      const data = fs.readFileSync(full), type = file.endsWith(".png") ? "image/png" : "video/webm";
      const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || "");
      if (!range) return route.fulfill({ headers, contentType: type, body: data });
      const a = Number(range[1]), b = range[2] ? Number(range[2]) : data.length - 1;
      return route.fulfill({ status: 206, headers: { ...headers, "content-range": `bytes ${a}-${b}/${data.length}` }, contentType: type, body: data.subarray(a, b + 1) });
    });
    await ctx.route(/youtube|ytimg|facebook|fonts\.g/, (r) => r.fulfill({ status: 200, body: "" }));
    await ctx.route(base + "/tv", async (route) => { const r = await route.fetch(); route.fulfill({ response: r, headers: { ...r.headers(), "content-security-policy": CSP } }); });
    // Comme un vrai navigateur : le son est refusé tant que la personne n'a ni cliqué ni appuyé sur une touche.
    // (Simulé : les outils d'essai comptent eux-mêmes comme un appui.)
    await ctx.addInitScript(() => {
      let touched = false;
      ["click", "keydown"].forEach((t) => window.addEventListener(t, () => { touched = true; }, true));
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        return !this.muted && !touched ? Promise.reject(new DOMException("son refusé", "NotAllowedError")) : play.call(this);
      };
    });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) errs.push(m.text()); });
    const shot = (n) => page.screenshot({ path: `${SHOTS}/web-${name}-${n}.png` });
    await page.goto("/tv");
    await page.waitForFunction(() => { const v = document.querySelector("#player video"); return v && !v.paused && v.currentTime > 0; }, null, { timeout: 20000 });
    ok(true, "la vidéo démarre seule, sans aucun appui");
    ok(await page.evaluate(() => document.querySelector("#player video").muted) && await page.isVisible("#sound"), "son refusé par le navigateur : vidéo muette et bouton « Activer le son »");
    await page.waitForTimeout(1500); await shot("1-direct");
    ok((await page.textContent("#title")).includes("Grand Débat"), "programme en cours affiché");
    if (name !== "televiseur") {
      await page.click("#sound");
      ok(await page.evaluate(() => !document.querySelector("#player video").muted) && await page.isHidden("#sound"), "un appui active le son");
    }
    ok(await page.isVisible("#ticker"), "bandeau défilant");
    if (name === "televiseur") {
      ok(await page.evaluate(() => document.body.className === "cinema"), "téléviseur : plein écran dès l'ouverture");
      await page.keyboard.press("ArrowUp");
      await page.waitForFunction(() => document.querySelector("#osd-channel").textContent === "HNet Culture");
      ok(true, "télécommande : changement de chaîne"); await page.waitForTimeout(500); await shot("2-zapping");
      await page.keyboard.press("1"); await page.waitForTimeout(2500);
      ok((await page.textContent("#channels .on")).includes("HNet TV"), "numéro de chaîne tapé");
      await page.keyboard.press("Escape");
      ok(await page.evaluate(() => document.body.className === ""), "Retour : quitte le plein écran"); await shot("3-page");
    } else {
      await demo.call("POST", `tv/channels/${demo.channelId}/alert`, { text: "Flash de démonstration envoyé par la régie.", minutes: 5 });
      await page.waitForSelector("#flash:not([hidden])", { timeout: 20000 }); ok(true, "flash info de la régie");
      await demo.call("POST", `tv/channels/${demo.channelId}/alert`, { text: "" });
      await page.click("#tab-replay"); await page.waitForSelector(".card"); ok(true, "liste des replays"); await page.waitForTimeout(500); await shot("2-replay");
      await page.click(".card >> nth=0");
      await page.waitForFunction(() => { const v = document.querySelector("#player video"); return v && v.controls && !v.paused; }, null, { timeout: 20000 });
      ok(true, "un replay se lance");
      await page.click("#back-live"); ok(await page.isHidden("#replay"), "retour au direct");
    }
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "pas de débordement horizontal");
    ok(!errs.length, "aucune erreur JavaScript ni blocage CSP " + errs.join(" | "));
    await ctx.close();
  }
  console.log("\n=== aucun programme ===");
  const vide = await (await browser.newContext({ baseURL: base })).newPage();
  await vide.route("**/api/tv?r=now*", (r) => r.fulfill({ json: { serverTime: new Date().toISOString(), current: { title: null, origin: "mire", start: new Date().toISOString(), end: new Date(Date.now() + 1000).toISOString(), source: null }, next: [], ticker: [], alert: null } }));
  await vide.goto("/tv"); await vide.waitForSelector("text=Les programmes reprennent bientôt.");
  ok(await vide.isHidden("#pill") && await vide.isHidden("#bar") && !(await vide.textContent("#time")), "mire : ni « à l’antenne », ni horaire, ni progression");
  console.log("\n=== signal « En direct » du site ===");
  for (const [url, label] of [["/", "En direct"], ["/en", "Live"]]) {
    for (const live of [false, true]) {
      const ctx = await browser.newContext({ ...devices["Pixel 5"], baseURL: base });
      await ctx.route(/fonts\.g/, (r) => r.fulfill({ status: 200, body: "" }));
      await ctx.route("**/api/tv?r=live", (r) => r.fulfill({ json: { ok: true, live, title: null } }));
      const home = await ctx.newPage();
      const answered = home.waitForResponse(/r=live/);
      await home.goto(url); await answered;
      if (live) {
        const link = home.locator(".nav-inner .nav-live");
        await link.waitFor();
        ok((await link.innerText()).trim().toUpperCase() === label.toUpperCase() && (await link.getAttribute("href")) === "/tv" && (await link.isVisible()), `${url} : « ${label} » mène à /tv`);
        await home.screenshot({ path: path.join(SHOTS, `direct${label}.png`) });
      } else ok((await home.locator(".nav-live").count()) === 0, `${url} : rien sans direct`);
      await ctx.close();
    }
  }
  await browser.close(); server.close(); await require("../../server/db").getDb().end();
  console.log("Captures dans", SHOTS);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("ÉCHEC :", e.message); process.exit(1); });
