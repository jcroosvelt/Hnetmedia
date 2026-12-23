// Test navigateur de la régie HNet TV (/admin › HNet TV), sur PostgreSQL LOCAL (jamais Neon).
// Lancer : node test/browser/tv.js   — captures dans SHOTS (dossier temporaire par défaut).
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: "postgres://postgres@127.0.0.1:5433/hnet_tvb",
  HASH_SECRET: "secret-de-test-0123456789abcdef0123456789", ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "http://127.0.0.1",
});
const { chromium, devices } = require("playwright");
const { Client } = require("pg");
const { execFileSync } = require("child_process");
const { start } = require(ROOT + "/test/e2e-server.js");
const { seed } = require("./tv-demo");
const SHOTS = process.env.SHOTS || require("os").tmpdir();
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) process.exitCode = 1; };

(async () => {
  const c = new Client({ connectionString: "postgres://postgres@127.0.0.1:5433/postgres" }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tvb WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tvb"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  execFileSync("node", ["build.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  const server = await start(ROOT + "/dist"); const base = `http://127.0.0.1:${server.address().port}`;
  const demo = await seed(base);
  const browser = await chromium.launch();
  // Vignettes de démonstration fabriquées localement (le domaine n'existe pas).
  const art = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const posters = new Map();
  let queue = Promise.resolve();
  const poster = (title) => (queue = queue.then(async () => {
    if (!posters.has(title)) {
      await art.setContent(`<body style="margin:0;width:640px;height:360px;background:#132B5E;font-family:Georgia,serif;color:#fff;display:flex;align-items:flex-end"><div style="padding:34px;border-left:10px solid #FF6B00;margin:34px"><div style="color:#00C8F0;font:700 20px Arial">DÉMO</div><div style="font-size:46px;font-weight:700">${title}</div></div></body>`);
      posters.set(title, await art.screenshot());
    }
    return posters.get(title);
  }));
  for (const [name, opts] of [["ordinateur", { viewport: { width: 1280, height: 900 } }], ["mobile", { ...devices["Pixel 5"] }]]) {
    console.log("\n=== " + name + " ===");
    const ctx = await browser.newContext({ ...opts, baseURL: base });
    await ctx.route("https://demo.hnet.example/**", async (route) => {
      const file = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      if (file.endsWith(".png")) return route.fulfill({ contentType: "image/png", body: await poster(file.slice(0, -4)) });
      return route.fulfill({ status: 404, body: "" });
    });
    await ctx.route(/youtube|ytimg|facebook|fonts\.g/, (r) => r.fulfill({ status: 200, body: "" }));
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    const shot = (n) => page.screenshot({ path: `${SHOTS}/regie-${name}-${n}.png` });
    await page.goto("/admin"); await page.fill("#l-email", demo.email); await page.fill("#l-pw", demo.password); await page.click("button[type=submit]");
    await page.waitForSelector(".hn-tabs a");
    await page.goto("/admin#/tv"); await page.waitForSelector(".tv-onair");
    ok((await page.textContent(".tv-info h2")).includes("Grand Débat"), "programme en cours affiché");
    await page.waitForTimeout(800); await shot("1-regie");
    await page.click("button:text-is(\"Prendre l'antenne\")"); await page.selectOption(".hn-dlg select", demo.studio); await shot("2-antenne");
    await page.click(".hn-dlg button[type=submit]"); await page.waitForSelector(".tv-tag.tv-regie"); ok(true, "régie à l'antenne");
    await page.click("button:text-is(\"Rendre l'antenne\")"); await page.waitForSelector(".tv-tag.tv-programme"); ok(true, "retour au programme");
    await page.goto("/admin#/tv/grille"); await page.waitForSelector(".tv-list li"); ok(true, "grille du jour"); await page.waitForTimeout(300); await shot("3-grille");
    await page.click("text=+ Programmer");
    await page.selectOption(".hn-dlg select >> nth=0", { index: 1 });
    await page.selectOption(".hn-dlg select >> nth=1", "days");
    await page.check(".tv-days input >> nth=0");
    await page.fill(".hn-dlg input[type=time]", "05:00");
    await shot("4-programmer");
    await page.click(".hn-dlg button[type=submit]"); await page.waitForSelector(".hn-ov", { state: "detached" }); ok(true, "programme répété enregistré");
    await page.goto("/admin#/tv/videos"); await page.waitForSelector(".tv-tile"); await page.waitForTimeout(800); await shot("5-bibliotheque");
    await page.click("text=+ Ajouter");
    await page.fill(".hn-dlg input[type=url]", "http://youtube.com/watch?v=x"); await page.fill(".hn-dlg input[type=text] >> nth=0", "Essai");
    await page.fill(".hn-dlg input[type=text] >> nth=1", "10:00"); await page.click(".hn-dlg button[type=submit]");
    await page.waitForSelector(".hn-dlg .hn-alert:not([hidden])"); ok(/https/.test(await page.textContent(".hn-dlg .hn-alert")), "lien refusé avec un message clair");
    await page.click(".hn-dlg >> text=Annuler");
    for (const s of ["playlists", "chaines", "bandeau"]) { await page.goto("/admin#/tv/" + s); await page.waitForSelector(".tv-list li"); ok(true, "section " + s); }
    await shot("6-bandeau");
    ok(!errs.length, "aucune erreur JavaScript " + errs.join(" | "));
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "pas de débordement horizontal");
    await ctx.close();
  }
  await browser.close(); server.close(); await require(ROOT + "/server/db").getDb().end();
})().catch((e) => { console.error(e); process.exit(1); });
