// Captures d'écran de l'application HNet TV (copie web de l'app, PostgreSQL LOCAL, contenus de démonstration).
//   (cd tv/app && flutter build web --release --base-href /app/ --no-web-resources-cdn --dart-define=API_BASE_URL=)
//   python3 tv/tools/demo_media.py /tmp/demo && DEMO=/tmp/demo SHOTS=/tmp/captures node tv/tools/captures.js
const path = require("path");
const fs = require("fs");
const ROOT = path.join(__dirname, "..", "..");
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: "postgres://postgres@127.0.0.1:5433/hnet_tvc",
  HASH_SECRET: "secret-de-test-0123456789abcdef0123456789", ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "http://127.0.0.1",
});
const { chromium } = require("playwright");
const { Client } = require(ROOT + "/node_modules/pg");
const { execFileSync } = require("child_process");
const { start } = require(ROOT + "/test/e2e-server.js");
const { seed } = require(ROOT + "/test/browser/tv-demo");
const { DEMO, SHOTS } = process.env;
const WEB = path.join(ROOT, "tv", "app", "build", "web");
const TYPES = { ".js": "application/javascript", ".wasm": "application/wasm", ".json": "application/json", ".png": "image/png", ".ttf": "font/ttf", ".otf": "font/otf", ".html": "text/html" };

(async () => {
  const c = new Client({ connectionString: "postgres://postgres@127.0.0.1:5433/postgres" }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tvc WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tvc"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: ROOT, env: process.env, stdio: "pipe" });
  const server = await start(ROOT + "/dist"); const base = `http://127.0.0.1:${server.address().port}`;
  const demo = await seed(base);
  const db = require(ROOT + "/server/db").getDb();
  await db.query("INSERT INTO articles (id, slug, status, category_slug, published_at) SELECT 'demo', 'demo', 'publie', slug, now() FROM categories ORDER BY position LIMIT 1");
  await db.query("INSERT INTO article_translations (article_id, lang, title, excerpt) VALUES ('demo', 'fr', 'Article de démonstration', 'Les articles publiés sur HNet Media apparaissent ici, dans l''application.')");
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();

  async function open(viewport, scale) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, baseURL: base, hasTouch: viewport.width < 700 });
    await ctx.route("https://demo.hnet.example/**", (route) => {
      const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      const headers = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
      const file = path.join(DEMO, name.endsWith(".png") ? name.slice(0, -4).split(" (")[0] + ".png" : "demo.webm");
      if (!fs.existsSync(file) || name.includes("m3u8")) return route.fulfill({ status: 404, headers, body: "" });
      const data = fs.readFileSync(file);
      const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || "");
      if (!range) return route.fulfill({ headers, contentType: name.endsWith(".png") ? "image/png" : "video/webm", body: data });
      const a = Number(range[1]), b = range[2] ? Number(range[2]) : data.length - 1;
      return route.fulfill({ status: 206, headers: { ...headers, "content-range": `bytes ${a}-${b}/${data.length}` }, contentType: "video/webm", body: data.subarray(a, b + 1) });
    });
    await ctx.route(/ytimg\.com|youtube/, (r) => r.fulfill({ status: 404, body: "" }));
    await ctx.route(base + "/app/**", (route) => {
      let f = new URL(route.request().url()).pathname.slice(5) || "index.html";
      f = path.join(WEB, decodeURIComponent(f));
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) });
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("ERREUR PAGE:", e.message));
    await page.goto("/app/index.html");
    await page.waitForTimeout(6000);
    return { ctx, page };
  }
  const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + ".png") });
  const tap = async (page, x, y, wait = 2500) => { await page.mouse.click(x, y); await page.waitForTimeout(wait); };

  // Téléphone (412×880) : la barre du bas a 5 onglets.
  const tel = await open({ width: 412, height: 880 }, 2);
  await shot(tel.page, "tel-1-direct");
  for (const [i, name] of [[1, "tel-2-guide"], [2, "tel-3-replay"], [3, "tel-4-actus"], [4, "tel-5-reglages"]]) {
    await tap(tel.page, 41 + i * 82.4, 840);
    await shot(tel.page, name);
  }
  await tel.ctx.close();

  // Téléviseur / tablette (1280×720) : menu latéral, puis plein écran.
  const tvs = await open({ width: 1280, height: 720 }, 1);
  await shot(tvs.page, "tv-1-direct");
  await tap(tvs.page, 400, 250, 2000);
  await shot(tvs.page, "tv-2-plein-ecran");
  await demo.call("POST", `tv/channels/${demo.channelId}/alert`, { text: "Flash de démonstration : ce message est envoyé par la régie, en direct.", minutes: 5 });
  await tvs.page.waitForTimeout(16500);
  await shot(tvs.page, "tv-3-flash");
  await tvs.page.keyboard.press("ArrowUp"); await tvs.page.waitForTimeout(3000);
  await shot(tvs.page, "tv-4-zapping");
  await tvs.page.keyboard.press("Escape"); await tvs.page.waitForTimeout(1500);
  await tap(tvs.page, 54, 190);
  await shot(tvs.page, "tv-5-guide");
  await tvs.ctx.close();

  await browser.close(); server.close(); await db.end();
  console.log("Captures dans", SHOTS);
})().catch((e) => { console.error(e); process.exit(1); });
