"use strict";
/** HNet TV : moteur de diffusion (pur) et API de bout en bout sur PostgreSQL LOCAL (base hnet_tv, jamais Neon). */
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const path = require("path");
const { execFileSync } = require("child_process");
const engine = require("../server/tv-engine");
const { mockStream } = require("./cloudflare-mock");

const vid = (id, s) => ({ id, title: id, durationSec: s, isLive: false });
const live = { id: "live", title: "Direct", isLive: true, durationSec: null };
const slot = (o) => ({ id: o.id || "s", startDate: "2027-01-04", startTime: "20:00:00", durationSec: 3600, repeat: "none", weekdays: [], repeatUntil: null, skipped: [], createdAt: 0, items: [vid("journal", 3600)], ...o });
const at = (d, t) => engine.localToUtc(d, t);

test("moteur : heure d'Haïti, été comme hiver", () => {
  assert.equal(new Date(at("2027-01-04", "20:00")).toISOString(), "2027-01-05T01:00:00.000Z");
  assert.equal(new Date(at("2027-07-05", "20:00")).toISOString(), "2027-07-06T00:00:00.000Z");
});

test("moteur : répétitions, fin de série et date annulée", () => {
  const s = slot({ repeat: "days", weekdays: [1, 3], repeatUntil: "2027-03-31", skipped: ["2027-01-11"] });
  assert.ok(engine.airsOn(s, "2027-01-04") && engine.airsOn(s, "2027-01-06"));
  assert.ok(!engine.airsOn(s, "2027-01-05") && !engine.airsOn(s, "2027-01-11") && !engine.airsOn(s, "2027-04-05") && !engine.airsOn(s, "2026-12-28"));
  assert.ok(engine.airsOn(slot({ repeat: "weekly" }), "2027-12-27"), "chaque lundi, un an plus tard");
});

test("moteur : à l'antenne, au bon endroit, remplissage et mire", () => {
  const ch = { slots: [slot({})], filler: [vid("a", 600), vid("b", 300)] };
  const n = engine.nowAndNext(ch, at("2027-01-04", "20:25"));
  assert.equal(n.current.origin, "programme");
  assert.equal(n.current.mediaStart, at("2027-01-04", "20:00"), "on rejoint le programme en cours, pas au début");
  assert.equal(n.current.end, at("2027-01-04", "21:00"));
  assert.equal(n.next[0].origin, "remplissage");
  const f = engine.nowAndNext(ch, at("2027-01-04", "12:00"));
  assert.equal(f.current.origin, "remplissage");
  assert.ok(f.current.end > f.current.start && f.current.end - f.current.mediaStart <= 600000);
  assert.equal(engine.nowAndNext({ slots: [], filler: [] }, at("2027-01-04", "12:00")).current.origin, "mire");
});

test("moteur : un programme inséré coupe le long, qui reprend ensuite", () => {
  const long = slot({ id: "long", startTime: "18:00:00", durationSec: 4 * 3600, items: [vid("x", 1800), vid("y", 1800)] });
  const flash = slot({ id: "flash", startTime: "19:00:00", durationSec: 600, items: [vid("f", 600)] });
  const tl = engine.timeline({ slots: [long, flash], filler: [] }, at("2027-01-04", "18:00"), at("2027-01-04", "22:00"));
  assert.deepEqual(tl.map((s) => s.source.id).slice(0, 4), ["x", "y", "f", "x"]);
  assert.equal(engine.conflicts(flash, [long], at("2027-01-04", "00:00")).length, 1);
});

test("moteur : la régie passe devant tout, puis rend l'antenne", () => {
  const ch = { slots: [slot({})], filler: [], air: { source: live, since: at("2027-01-04", "20:10"), until: at("2027-01-04", "20:20") } };
  assert.equal(engine.nowAndNext(ch, at("2027-01-04", "20:15")).current.origin, "regie");
  assert.equal(engine.nowAndNext(ch, at("2027-01-04", "20:30")).current.source.id, "journal");
});

/* ── API ── */
const ADMIN_URL = process.env.TEST_PG_ADMIN_URL || "postgres://postgres@127.0.0.1:5433/postgres";
Object.assign(process.env, {
  DB_DRIVER: "pg", DATABASE_URL: ADMIN_URL.replace(/\/[^/]*$/, "/hnet_tv"), HASH_SECRET: "secret-de-test-0123456789abcdef0123456789",
  ADMIN_SETUP_TOKEN: "code-installation-test-0123456789", SITE_URL: "https://www.hnetmedia.com",
});
let server, base, cookie, csrf;
async function call(method, p, body, { auth = true, origin = base } = {}) {
  const headers = { origin };
  if (auth && cookie) { headers.cookie = cookie; headers["x-csrf-token"] = csrf; }
  if (body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
}

test.before(async () => {
  const { Client } = require("pg");
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query("DROP DATABASE IF EXISTS hnet_tv WITH (FORCE)"); await c.query("CREATE DATABASE hnet_tv"); await c.end();
  execFileSync("node", ["db/migrate.js"], { cwd: path.join(__dirname, ".."), env: process.env, stdio: "pipe" });
  const routes = { "/api/admin": require("../api/admin"), "/api/tv": require("../api/tv") };
  server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const key = Object.keys(routes).find((k) => u.pathname === k || u.pathname.startsWith(k + "/"));
    if (!key) { res.statusCode = 404; return res.end(); }
    return routes[key](req, res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server.close(); await require("../server/db").getDb().end(); });

test("API : droits, bibliothèque, grille, régie, flash, bandeau, téléspectateurs", async () => {
  assert.equal((await call("GET", "/api/admin/tv")).status, 401);
  const email = "regie@example.org", password = "un mot de passe solide 2026";
  assert.equal((await call("POST", "/api/admin/auth/setup", { setupToken: process.env.ADMIN_SETUP_TOKEN, name: "Régie", email, password })).status, 201);
  const login = await call("POST", "/api/admin/auth/login", { email, password });
  cookie = login.headers.get("set-cookie").split(";")[0]; csrf = login.json.csrfToken;

  let st = (await call("GET", "/api/admin/tv")).json;
  assert.equal(st.channels.length, 1);
  const channel = st.channels[0];
  assert.equal(channel.current.origin, "mire");

  const bad = await call("POST", "/api/admin/tv/sources", { title: "x", url: "http://youtube.com/watch?v=dQw4w9WgXcQ", durationSec: 60 });
  assert.equal(bad.status, 400, "http refusé");
  assert.equal((await call("POST", "/api/admin/tv/sources", { title: "x", url: "https://example.org/page", durationSec: 60 })).status, 400);
  assert.equal((await call("POST", "/api/admin/tv/sources", { title: "x", url: "https://youtu.be/dQw4w9WgXcQ" })).status, 400, "durée obligatoire");
  const mk = async (b) => { const r = await call("POST", "/api/admin/tv/sources", b); assert.equal(r.status, 201, JSON.stringify(r.json)); return r.json.id; };
  const v1 = await mk({ title: "<b>Reportage</b>", url: "https://youtu.be/dQw4w9WgXcQ", durationSec: 600, replay: true });
  const v2 = await mk({ title: "Magazine", url: "https://cdn.example.org/m.mp4", durationSec: 300 });
  const dir = await mk({ title: "Studio (OBS)", url: "https://live.example.org/hnet/index.m3u8", isLive: true });

  assert.equal((await call("POST", "/api/admin/tv/playlists", { name: "Boucle", items: [dir] })).status, 400, "pas de direct en playlist");
  const pl = (await call("POST", "/api/admin/tv/playlists", { name: "Boucle", items: [v1, v2] })).json.id;
  assert.equal((await call("PUT", `/api/admin/tv/channels/${channel.id}`, { name: "HNet TV", number: 1, fillerPlaylistId: pl })).status, 200);
  let now = (await call("GET", "/api/tv?r=now", undefined, { auth: false })).json;
  assert.equal(now.current.origin, "remplissage");
  assert.equal(now.next.length, 6);
  assert.equal((await call("DELETE", `/api/admin/tv/sources/${v1}`)).status, 409, "vidéo utilisée");

  const day = engine.localParts(Date.now()).date;
  const body = { channelId: channel.id, sourceId: v1, startDate: day, startTime: "00:00", durationSec: 86400, repeat: "daily", title: "Journée spéciale" };
  const s1 = await call("POST", "/api/admin/tv/slots", body);
  assert.equal(s1.status, 201, JSON.stringify(s1.json));
  const s2 = await call("POST", "/api/admin/tv/slots", { ...body, sourceId: v2, startTime: "03:00", durationSec: 600, repeat: "none", title: "Autre" });
  assert.ok(s2.json.overlaps.length >= 1, "chevauchement signalé");
  now = (await call("GET", "/api/tv?r=now&channel=hnet-tv", undefined, { auth: false })).json;
  assert.equal(now.current.title, "Journée spéciale");

  assert.equal((await call("POST", `/api/admin/tv/channels/${channel.id}/air`, { sourceId: dir })).status, 200);
  now = (await call("GET", "/api/tv?r=now", undefined, { auth: false })).json;
  assert.equal(now.current.origin, "regie"); assert.equal(now.current.source.live, true); assert.equal(now.current.end, null);
  assert.equal((await call("POST", `/api/admin/tv/channels/${channel.id}/air`, { sourceId: "" })).status, 200);

  assert.equal((await call("POST", `/api/admin/tv/channels/${channel.id}/alert`, { text: "Alerte <script>x</script>", minutes: 2 })).status, 200);
  assert.equal((await call("POST", "/api/admin/tv/ticker", { text: "Bienvenue sur HNet TV" })).status, 201);
  now = (await call("GET", "/api/tv?r=now", undefined, { auth: false })).json;
  assert.ok(now.alert.startsWith("Alerte") && !now.alert.includes("<"));
  assert.deepEqual(now.ticker, ["Bienvenue sur HNet TV"]);

  assert.equal((await call("POST", `/api/admin/tv/slots/${s1.json.id}/skip`, { date: day })).status, 200);
  const guide = (await call("GET", `/api/tv?r=guide&date=${day}`, undefined, { auth: false })).json;
  assert.ok(guide.programs.length > 1 && !guide.programs.some((p) => p.title === "Journée spéciale" && p.start >= new Date(engine.localToUtc(day)).toISOString()));
  assert.equal((await call("GET", "/api/tv?r=guide&date=2000-01-01", undefined, { auth: false })).status, 400);
  assert.equal((await call("GET", "/api/tv?r=replay", undefined, { auth: false })).json.items.length, 1);
  assert.equal((await call("GET", "/api/tv?r=news", undefined, { auth: false })).status, 200);
  const p = await call("POST", "/api/tv?r=presence", { channel: "hnet-tv", viewer: "appareil-de-test-000001" }, { auth: false });
  assert.equal(p.json.viewers, 1);
  assert.equal((await call("POST", "/api/tv?r=presence", { channel: "hnet-tv", viewer: "x" }, { auth: false })).status, 400);
  assert.equal((await call("DELETE", `/api/admin/tv/slots/${s1.json.id}`)).status, 200);
});

test("API : direct depuis le téléphone (faux Cloudflare), antenne prolongée, envoi du Replay", async () => {
  const email = "regie@example.org", password = "un mot de passe solide 2026";
  const login = await call("POST", "/api/admin/auth/login", { email, password });
  cookie = login.headers.get("set-cookie").split(";")[0]; csrf = login.json.csrfToken;
  const channel = (await call("GET", "/api/admin/tv")).json.channels[0].id;

  assert.equal((await call("GET", "/api/admin/tv/live", undefined, { auth: false })).status, 401);
  assert.equal((await call("GET", "/api/admin/tv/live")).json.configured, false);
  assert.equal((await call("POST", "/api/admin/tv/live/start", { channelId: channel })).status, 503, "sans clés Cloudflare");

  const cf = await mockStream();
  try {
    assert.equal((await call("GET", "/api/admin/tv/live")).json.configured, true);
    assert.equal((await call("POST", "/api/admin/tv/live/start", { channelId: channel }, { origin: "https://ailleurs.example" })).status, 403);
    const start = (await call("POST", "/api/admin/tv/live/start", { channelId: channel, title: "Conférence de presse" })).json;
    assert.ok(start.publishUrl.includes("SECRET-DE-DIFFUSION"));
    const again = (await call("POST", "/api/admin/tv/live/start", { channelId: channel, title: "Suite" })).json;
    assert.equal(again.sourceId, start.sourceId, "une seule source par chaîne");
    assert.equal(cf.state.inputs.length, 1, "une seule entrée de direct chez Cloudflare");
    assert.equal(cf.state.inputs[0].recording.mode, "off");

    // L'adresse de diffusion n'est enregistrée nulle part et jamais publique.
    const { getDb } = require("../server/db");
    const rows = await getDb().query("SELECT url FROM tv_sources");
    assert.ok(!rows.some((r) => r.url.includes("SECRET")));
    const air = await call("POST", `/api/admin/tv/channels/${channel}/air`, { sourceId: start.sourceId, minutes: 2 });
    assert.equal(air.status, 200);
    let now = (await call("GET", "/api/tv?r=now", undefined, { auth: false })).json;
    assert.equal(now.current.source.kind, "webrtc");
    assert.equal(now.current.source.live, true);
    assert.equal(now.current.end, null);
    assert.deepEqual(now.next, []);
    assert.ok(!JSON.stringify(now).includes("SECRET"));

    const body = { channelId: channel, sourceId: start.sourceId };
    await getDb().query("UPDATE tv_channels SET air_until = now() + interval '5 seconds' WHERE id = $1", [channel]);
    assert.equal((await call("POST", "/api/admin/tv/live/ping", body)).json.onAir, true);
    const until = (await getDb().query("SELECT extract(epoch FROM air_until - now())::float8 AS s FROM tv_channels WHERE id = $1", [channel]))[0].s;
    assert.ok(until > 100 && until <= 120, "antenne prolongée de 2 minutes");
    await getDb().query("UPDATE tv_channels SET air_until = now() - interval '1 second' WHERE id = $1", [channel]);
    now = (await call("GET", "/api/tv?r=now", undefined, { auth: false })).json;
    assert.notEqual(now.current.origin, "regie", "téléphone éteint : la chaîne reprend seule");

    assert.equal((await call("POST", "/api/admin/tv/live/off", body)).status, 200);
    assert.equal((await call("POST", "/api/admin/tv/live/ping", body)).json.onAir, false);

    assert.equal((await call("POST", "/api/admin/tv/live/upload", { bytes: 0, durationSec: 40 })).status, 400);
    const up = (await call("POST", "/api/admin/tv/live/upload", { bytes: 1234, durationSec: 40, title: "Conférence" })).json;
    assert.equal(up.uid, cf.VIDEO);
    assert.equal(cf.state.uploads[0].length, 1234);
    const pub = { uid: up.uid, title: "Conférence" };
    assert.equal((await call("POST", "/api/admin/tv/live/publish", pub)).json.ready, false);
    cf.state.ready = true;
    assert.equal((await call("POST", "/api/admin/tv/live/publish", pub)).json.ready, true);
    assert.equal((await call("POST", "/api/admin/tv/live/publish", pub)).json.ready, true);
    const replay = (await call("GET", "/api/tv?r=replay", undefined, { auth: false })).json.items.filter((i) => i.title === "Conférence");
    assert.equal(replay.length, 1, "ajouté une seule fois");
    assert.equal(replay[0].kind, "hls");
    assert.equal(replay[0].durationSec, 42);
    assert.equal((await call("POST", "/api/admin/tv/live/publish", { uid: "../x", title: "x" })).status, 400);

    cf.state.refuse = true;
    const ko = await call("POST", "/api/admin/tv/live/start", { channelId: channel });
    assert.equal(ko.status, 502);
    assert.ok(!JSON.stringify(ko.json).includes("jeton-d-essai"));
  } finally {
    cf.server.close();
    delete process.env.CLOUDFLARE_ACCOUNT_ID; delete process.env.CLOUDFLARE_STREAM_TOKEN; delete process.env.CLOUDFLARE_API_BASE;
  }
});
