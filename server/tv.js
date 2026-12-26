"use strict";
/**
 * HNet TV : lecture publique (application) et gestion (administration).
 * Textes enregistrés en texte brut ; liens en https ; aucune clé de diffusion n'est stockée.
 */
const { getDb } = require("./db");
const { HttpError } = require("./http");
const v = require("./validate");
const { plainText } = require("./sanitize");
const { audit } = require("./auth");
const { fingerprint } = require("./security");
const engine = require("./tv-engine");
const stream = require("./stream");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const PRESENCE_SECONDS = 90;

/* ── validations ── */
function text(val, max, label, required = false) {
  const t = plainText(v.clean(val, true));
  if (!t) { if (required) throw new HttpError(400, `Le champ « ${label} » est obligatoire.`); return null; }
  if (t.length > max) throw new HttpError(400, `Le champ « ${label} » est trop long (${max} caractères maximum).`);
  return t;
}
function uuid(val, label, required = true) {
  const s = v.clean(val);
  if (!s && !required) return null;
  if (!UUID_RE.test(s)) throw new HttpError(400, `Choix invalide pour « ${label} ».`);
  return s.toLowerCase();
}
function parseUrl(raw) {
  let u;
  try { u = new URL(v.clean(raw)); } catch { throw new HttpError(400, "Lien invalide."); }
  if (u.protocol !== "https:") throw new HttpError(400, "Le lien doit commencer par https://");
  return u;
}
function youtubeId(u) {
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  let id = null;
  if (host === "youtu.be") id = u.pathname.slice(1);
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = u.pathname === "/watch" ? u.searchParams.get("v") : (u.pathname.match(/^\/(?:live|embed|shorts)\/([^/]+)/) || [])[1];
  }
  return id && YT_ID.test(id) ? id : null;
}
/** Lien collé par l'administrateur → { kind, url, youtubeId }. */
function parseSource(raw) {
  const u = parseUrl(raw);
  const host = u.hostname.replace(/^(www\.|m\.|web\.)/, "");
  if (["youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) {
    const id = youtubeId(u);
    if (!id) throw new HttpError(400, "Lien YouTube non reconnu : utilisez l'adresse d'une vidéo ou d'un direct.");
    return { kind: "youtube", url: `https://www.youtube.com/watch?v=${id}`, youtubeId: id };
  }
  if (host === "facebook.com" || host === "fb.watch") return { kind: "facebook", url: u.toString(), youtubeId: null };
  if (stream.WEBRTC_PLAY.test(u.toString())) return { kind: "hls", url: u.toString(), youtubeId: null }; // direct du téléphone
  if (/\.m3u8$/i.test(u.pathname)) return { kind: "hls", url: u.toString(), youtubeId: null };
  if (/\.(mp4|m4v|webm|mov)$/i.test(u.pathname)) return { kind: "mp4", url: u.toString(), youtubeId: null };
  throw new HttpError(400, "Lien non reconnu. Acceptés : YouTube, Facebook, flux .m3u8 (OBS / régie) ou fichier vidéo .mp4.");
}

/* ── lecture des données ── */
const SOURCE_COLS = `s.id, s.title, s.description, s.kind, s.url, s.youtube_id AS "youtubeId", s.is_live AS "isLive",
  s.duration_sec AS "durationSec", s.image_url AS image, s.category, s.replay`;
const image = (s) => s.image || (s.youtubeId ? `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg` : null);

async function loadAll() {
  const db = getDb();
  const [channels, sources, items, slots] = await Promise.all([
    db.query(`SELECT id, number, slug, name, description, active, filler_playlist_id AS "fillerPlaylistId",
        air_source_id AS "airSourceId", air_since AS "airSince", air_until AS "airUntil",
        alert_text AS "alertText", alert_until AS "alertUntil" FROM tv_channels ORDER BY number`),
    db.query(`SELECT ${SOURCE_COLS} FROM tv_sources s ORDER BY s.created_at DESC`),
    db.query(`SELECT playlist_id AS pid, source_id AS sid FROM tv_playlist_items ORDER BY playlist_id, position`),
    db.query(`SELECT id, channel_id AS "channelId", source_id AS "sourceId", playlist_id AS "playlistId", title,
        to_char(start_date, 'YYYY-MM-DD') AS "startDate", to_char(start_time, 'HH24:MI:SS') AS "startTime",
        duration_sec AS "durationSec", repeat, weekdays, to_char(repeat_until, 'YYYY-MM-DD') AS "repeatUntil",
        array(SELECT to_char(d, 'YYYY-MM-DD') FROM unnest(skipped) d) AS skipped,
        extract(epoch FROM created_at)::float8 AS "createdAt" FROM tv_slots ORDER BY start_date, start_time`),
  ]);
  // Le direct du téléphone est enregistré comme un flux ; les lecteurs, eux, doivent le reconnaître.
  for (const s of sources) if (stream.WEBRTC_PLAY.test(s.url)) s.kind = "webrtc";
  const byId = new Map(sources.map((s) => [s.id, s]));
  const lists = new Map();
  for (const it of items) { if (!lists.has(it.pid)) lists.set(it.pid, []); lists.get(it.pid).push(byId.get(it.sid)); }
  return { channels, sources, byId, lists, slots };
}

/** Données d'une chaîne au format attendu par le moteur. */
function forEngine(data, ch) {
  const air = ch.airSourceId && data.byId.get(ch.airSourceId);
  return {
    filler: data.lists.get(ch.fillerPlaylistId) || [],
    air: air ? { source: air, since: new Date(ch.airSince).getTime(), until: ch.airUntil ? new Date(ch.airUntil).getTime() : null } : null,
    slots: data.slots.filter((s) => s.channelId === ch.id).map((s) => ({
      ...s, items: s.sourceId ? [data.byId.get(s.sourceId)] : data.lists.get(s.playlistId) || [],
    })),
  };
}

const iso = (ms) => new Date(ms).toISOString();
function program(seg) {
  if (!seg) return null;
  const s = seg.source;
  return {
    title: seg.title, origin: seg.origin, slotId: seg.slotId || null, start: iso(seg.start),
    // Une régie sans heure de fin reste à l'antenne jusqu'à nouvel ordre.
    // Le direct du téléphone est prolongé toutes les 30 s : son heure de fin n'a pas de sens pour le public.
    end: seg.open || (seg.origin === "regie" && s && s.kind === "webrtc") ? null : iso(seg.end),
    mediaStart: iso(seg.mediaStart),
    source: s ? { id: s.id, title: s.title, description: s.description, kind: s.kind, url: s.url, youtubeId: s.youtubeId,
      live: s.isLive, durationSec: s.durationSec, image: image(s), category: s.category } : null,
  };
}

/* ═════════ PUBLIC (application) ═════════ */
async function findChannel(data, slug) {
  const active = data.channels.filter((c) => c.active);
  const ch = slug ? active.find((c) => c.slug === slug) : active[0];
  if (!ch) throw new HttpError(404, "Chaîne introuvable.");
  return ch;
}
async function viewers(channelId) {
  const r = await getDb().query(`SELECT count(*)::int AS n FROM tv_presence WHERE channel_id = $1 AND last_seen > now() - make_interval(secs => $2)`, [channelId, PRESENCE_SECONDS]);
  return r[0].n;
}
async function ticker() {
  const rows = await getDb().query("SELECT text FROM tv_ticker WHERE ends_at IS NULL OR ends_at > now() ORDER BY created_at DESC LIMIT 20");
  return rows.map((r) => r.text);
}

const publicApi = {
  async channels(at = Date.now()) {
    const data = await loadAll();
    return data.channels.filter((c) => c.active).map((c) => {
      const { current } = engine.nowAndNext(forEngine(data, c), at, 0);
      return { slug: c.slug, number: c.number, name: c.name, description: c.description, current: program(current) };
    });
  },
  async now(slug, at = Date.now()) {
    const data = await loadAll();
    const ch = await findChannel(data, slug);
    const { current, next } = engine.nowAndNext(forEngine(data, ch), at, 6);
    const alert = ch.alertText && (!ch.alertUntil || new Date(ch.alertUntil).getTime() > at) ? ch.alertText : null;
    return {
      serverTime: iso(at), channel: { slug: ch.slug, number: ch.number, name: ch.name },
      // Pendant un direct du téléphone, l'heure de fin est inconnue : on n'annonce pas la suite.
      current: program(current), next: current && current.origin === "regie" && current.source.kind === "webrtc" ? [] : next.map(program), alert, ticker: await ticker(), viewers: await viewers(ch.id),
    };
  },
  async guide(slug, date) {
    const data = await loadAll();
    const ch = await findChannel(data, slug);
    const day = date || engine.localParts(Date.now()).date;
    if (!DATE_RE.test(day) || Number.isNaN(Date.parse(day))) throw new HttpError(400, "Date invalide.");
    if (Math.abs(Date.parse(day) - Date.now()) > 400 * engine.DAY) throw new HttpError(400, "Date trop éloignée.");
    const from = engine.localToUtc(day), to = engine.localToUtc(engine.addDays(day, 1));
    return { date: day, channel: { slug: ch.slug, number: ch.number, name: ch.name },
      programs: engine.timeline(forEngine(data, ch), from, to).filter((s) => s.origin !== "mire").map(program) };
  },
  /** Vidéos marquées « Replay » et déjà diffusées (ou hors grille). */
  async replay() {
    const rows = await getDb().query(`SELECT ${SOURCE_COLS} FROM tv_sources s WHERE s.replay AND NOT s.is_live ORDER BY s.created_at DESC LIMIT 100`);
    return rows.map((s) => ({ id: s.id, title: s.title, description: s.description, kind: s.kind, url: s.url, youtubeId: s.youtubeId,
      live: false, durationSec: s.durationSec, image: image(s), category: s.category }));
  },
  /** Derniers articles publiés sur HNet Media. */
  async news(siteUrl) {
    const rows = await getDb().query(`SELECT a.slug, t.title, t.excerpt, c.label AS category, a.published_at AS date, m.url AS image
      FROM articles a JOIN article_translations t ON t.article_id = a.id AND t.lang = 'fr'
      LEFT JOIN categories c ON c.slug = a.category_slug LEFT JOIN media m ON m.id = a.main_media_id
      WHERE a.status = 'publie' AND a.published_at <= now() ORDER BY a.published_at DESC LIMIT 20`);
    const abs = (u) => (u && u.startsWith("/") ? siteUrl + u : u);
    return rows.map((r) => ({ title: r.title, excerpt: r.excerpt, category: r.category, date: r.date, image: abs(r.image), url: `${siteUrl}/article/${r.slug}` }));
  },
  async presence(slug, viewerId) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(viewerId || ""))) throw new HttpError(400, "Identifiant invalide.");
    const db = getDb();
    const ch = (await db.query("SELECT id FROM tv_channels WHERE active AND slug = $1", [String(slug || "")]))[0];
    if (!ch) throw new HttpError(404, "Chaîne introuvable.");
    const hash = fingerprint(viewerId);
    await db.query(`INSERT INTO tv_presence (channel_id, viewer_hash) VALUES ($1, $2)
      ON CONFLICT (channel_id, viewer_hash) DO UPDATE SET last_seen = now()`, [ch.id, hash]);
    await db.query("DELETE FROM tv_presence WHERE viewer_hash = $1 AND channel_id <> $2", [hash, ch.id]); // on ne regarde qu'une chaîne
    if (Math.random() < 0.02) await db.query("DELETE FROM tv_presence WHERE last_seen < now() - interval '1 day'");
    return viewers(ch.id);
  },
};

/* ═════════ ADMINISTRATION ═════════ */
async function exists(table, id, label) {
  if (!(await getDb().query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])).length) throw new HttpError(404, `${label} introuvable.`);
}
const inUse = (e) => { if (e.code === "23503" || /violates foreign key|viole la contrainte de clé étrangère/.test(e.message)) throw new HttpError(409, "Impossible : cet élément est utilisé dans une playlist ou dans la grille. Retirez-le d'abord."); throw e; };

async function state() {
  const data = await loadAll();
  const db = getDb();
  const [playlists, tickerRows] = await Promise.all([
    db.query("SELECT id, name FROM tv_playlists ORDER BY name"),
    db.query(`SELECT id, text, ends_at AS "endsAt" FROM tv_ticker ORDER BY created_at DESC`),
  ]);
  const at = Date.now();
  const channels = [];
  for (const c of data.channels) {
    const { current, next } = engine.nowAndNext(forEngine(data, c), at, 3);
    channels.push({ ...c, current: program(current), next: next.map(program), viewers: await viewers(c.id) });
  }
  return {
    serverTime: iso(at), timezone: engine.TZ, today: engine.localParts(at).date, channels,
    sources: data.sources.map((s) => ({ ...s, thumbnail: image(s) })),
    playlists: playlists.map((p) => {
      const list = data.lists.get(p.id) || [];
      return { ...p, items: list.map((s) => s.id), durationSec: list.reduce((n, s) => n + (s.durationSec || 0), 0) };
    }),
    slots: data.slots.map(({ createdAt, ...s }) => s),
    ticker: tickerRows,
  };
}

const sources = {
  values(b) {
    const link = parseSource(b.url);
    const isLive = b.isLive === true || b.isLive === "true";
    let duration = null;
    if (!isLive) {
      duration = Math.round(Number(b.durationSec));
      if (!(duration >= 5 && duration <= 86400)) throw new HttpError(400, "Indiquez la durée de la vidéo (entre 5 secondes et 24 heures), ou cochez « Direct ».", { field: "durationSec" });
    }
    const img = v.clean(b.image) ? parseUrl(b.image).toString() : null;
    return [text(b.title, 150, "Titre", true), text(b.description, 600, "Description"), link.kind, link.url, link.youtubeId,
      isLive, duration, img, text(b.category, 60, "Catégorie"), !isLive && (b.replay === true || b.replay === "true")];
  },
  async create(s, b) {
    const rows = await getDb().query(`INSERT INTO tv_sources (title, description, kind, url, youtube_id, is_live, duration_sec, image_url, category, replay)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, this.values(b));
    await audit(s.user.id, "tv.source.creation", "tv_source", rows[0].id);
    return { id: rows[0].id };
  },
  async update(s, id, b) {
    await exists("tv_sources", id, "Vidéo");
    const values = this.values(b);
    const db = getDb();
    if (values[5]) { // devient un direct : impossible au milieu d'une playlist (il la bloquerait)
      if ((await db.query("SELECT 1 FROM tv_playlist_items WHERE source_id = $1 LIMIT 1", [id])).length) throw new HttpError(409, "Cette vidéo est dans une playlist : un direct ne peut pas y figurer.");
    }
    await db.query(`UPDATE tv_sources SET title=$2, description=$3, kind=$4, url=$5, youtube_id=$6, is_live=$7, duration_sec=$8, image_url=$9, category=$10, replay=$11 WHERE id=$1`, [id, ...values]);
    await audit(s.user.id, "tv.source.modification", "tv_source", id);
  },
  async remove(s, id) {
    await getDb().query("DELETE FROM tv_sources WHERE id = $1", [id]).catch(inUse);
    await audit(s.user.id, "tv.source.suppression", "tv_source", id);
  },
};

const playlists = {
  async save(s, id, b) {
    const name = text(b.name, 100, "Nom", true);
    const items = Array.isArray(b.items) ? b.items.map((x) => uuid(x, "Vidéo")) : [];
    if (items.length > 500) throw new HttpError(400, "500 vidéos maximum par playlist.");
    const db = getDb();
    if (items.length) {
      const found = await db.query("SELECT id, is_live FROM tv_sources WHERE id = ANY($1::uuid[])", [items]);
      if (found.length !== new Set(items).size) throw new HttpError(400, "Une vidéo de la liste n'existe plus.");
      if (found.some((f) => f.is_live)) throw new HttpError(400, "Une playlist ne contient que des vidéos enregistrées : un direct se programme dans la grille ou en régie.");
    }
    if (id) await exists("tv_playlists", id, "Playlist");
    else id = (await db.query("INSERT INTO tv_playlists (name) VALUES ($1) RETURNING id", [name]))[0].id;
    await db.transaction([
      { text: "UPDATE tv_playlists SET name = $2 WHERE id = $1", params: [id, name] },
      { text: "DELETE FROM tv_playlist_items WHERE playlist_id = $1", params: [id] },
      ...items.map((sid, i) => ({ text: "INSERT INTO tv_playlist_items (playlist_id, position, source_id) VALUES ($1, $2, $3)", params: [id, i, sid] })),
    ]);
    await audit(s.user.id, "tv.playlist.enregistrement", "tv_playlist", id, { videos: items.length });
    return { id };
  },
  async remove(s, id) {
    await getDb().query("DELETE FROM tv_playlists WHERE id = $1", [id]).catch(inUse);
    await audit(s.user.id, "tv.playlist.suppression", "tv_playlist", id);
  },
};

const slugify = (x) => String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
const channels = {
  async save(s, id, b) {
    const name = text(b.name, 60, "Nom", true);
    const number = Math.round(Number(b.number));
    if (!(number >= 1 && number <= 999)) throw new HttpError(400, "Numéro de chaîne : de 1 à 999.");
    const filler = uuid(b.fillerPlaylistId, "Remplissage", false);
    if (filler) await exists("tv_playlists", filler, "Playlist");
    const values = [name, number, text(b.description, 300, "Description"), filler, b.active === undefined ? true : b.active === true || b.active === "true"];
    const db = getDb();
    try {
      if (id) {
        await exists("tv_channels", id, "Chaîne");
        await db.query("UPDATE tv_channels SET name=$2, number=$3, description=$4, filler_playlist_id=$5, active=$6 WHERE id=$1", [id, ...values]);
      } else {
        const slug = slugify(name) || `chaine-${number}`;
        id = (await db.query("INSERT INTO tv_channels (name, number, description, filler_playlist_id, active, slug) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [...values, slug]))[0].id;
      }
    } catch (e) {
      if (e.code === "23505") throw new HttpError(409, "Ce numéro ou ce nom de chaîne est déjà pris.");
      throw e;
    }
    await audit(s.user.id, "tv.chaine.enregistrement", "tv_channel", id);
    return { id };
  },
  async remove(s, id) {
    await getDb().query("DELETE FROM tv_channels WHERE id = $1", [id]);
    await audit(s.user.id, "tv.chaine.suppression", "tv_channel", id);
  },
  /** Régie : « prendre l'antenne » (tout de suite, avec ou sans durée) ou la rendre (sourceId vide). */
  async air(s, id, b) {
    await exists("tv_channels", id, "Chaîne");
    const source = uuid(b.sourceId, "Source", false);
    let minutes = null;
    if (source) {
      await exists("tv_sources", source, "Source");
      if (b.minutes !== undefined && b.minutes !== "" && b.minutes !== null) {
        minutes = Math.round(Number(b.minutes));
        if (!(minutes >= 1 && minutes <= 1440)) throw new HttpError(400, "Durée : de 1 à 1440 minutes.");
      }
    }
    await getDb().query(`UPDATE tv_channels SET air_source_id = $2::uuid, air_since = CASE WHEN $2::uuid IS NULL THEN NULL ELSE now() END,
      air_until = CASE WHEN $3::int IS NULL THEN NULL ELSE now() + make_interval(mins => $3::int) END WHERE id = $1`, [id, source, minutes]);
    await audit(s.user.id, source ? "tv.regie.antenne" : "tv.regie.retour", "tv_channel", id, source ? { source, minutes } : null);
  },
  /** Flash info affiché par-dessus l'image ; texte vide = retiré. */
  async alert(s, id, b) {
    await exists("tv_channels", id, "Chaîne");
    const t = text(b.text, 200, "Flash info");
    const minutes = t ? Math.round(Number(b.minutes || 5)) : null;
    if (t && !(minutes >= 1 && minutes <= 1440)) throw new HttpError(400, "Durée : de 1 à 1440 minutes.");
    await getDb().query(`UPDATE tv_channels SET alert_text = $2::text, alert_until = CASE WHEN $3::int IS NULL THEN NULL ELSE now() + make_interval(mins => $3::int) END WHERE id = $1`, [id, t, minutes]);
    await audit(s.user.id, t ? "tv.flash.diffusion" : "tv.flash.retrait", "tv_channel", id);
  },
};

const slots = {
  async values(b) {
    const channelId = uuid(b.channelId, "Chaîne");
    await exists("tv_channels", channelId, "Chaîne");
    const sourceId = uuid(b.sourceId, "Vidéo", false), playlistId = uuid(b.playlistId, "Playlist", false);
    if (Boolean(sourceId) === Boolean(playlistId)) throw new HttpError(400, "Choisissez une vidéo (ou un direct) OU une playlist.");
    if (sourceId) await exists("tv_sources", sourceId, "Vidéo");
    if (playlistId) await exists("tv_playlists", playlistId, "Playlist");
    const startDate = v.clean(b.startDate), startTime = v.clean(b.startTime), until = v.clean(b.repeatUntil) || null;
    if (!DATE_RE.test(startDate) || Number.isNaN(Date.parse(startDate))) throw new HttpError(400, "Date de début invalide.");
    if (!TIME_RE.test(startTime)) throw new HttpError(400, "Heure de début invalide.");
    const duration = Math.round(Number(b.durationSec));
    if (!(duration >= 5 && duration <= 86400)) throw new HttpError(400, "Durée du programme : de 5 secondes à 24 heures.");
    const repeat = v.oneOf({ repeat: b.repeat || "none" }, "repeat", ["none", "daily", "weekly", "days"], { label: "Répétition" });
    const weekdays = repeat === "days" ? [...new Set((b.weekdays || []).map(Number))].filter((n) => n >= 1 && n <= 7).sort() : [];
    if (repeat === "days" && !weekdays.length) throw new HttpError(400, "Choisissez au moins un jour de la semaine.");
    if (repeat !== "none" && until && (!DATE_RE.test(until) || until < startDate)) throw new HttpError(400, "La date de fin doit suivre la date de début.");
    return { channelId, params: [channelId, sourceId, playlistId, text(b.title, 150, "Titre"), startDate, startTime, duration, repeat, weekdays, repeat === "none" ? null : until] };
  },
  async save(s, id, b) {
    const { channelId, params } = await this.values(b);
    const db = getDb();
    if (id) {
      await exists("tv_slots", id, "Programme");
      await db.query(`UPDATE tv_slots SET channel_id=$2, source_id=$3, playlist_id=$4, title=$5, start_date=$6, start_time=$7, duration_sec=$8, repeat=$9, weekdays=$10::int[], repeat_until=$11 WHERE id=$1`, [id, ...params]);
    } else {
      id = (await db.query(`INSERT INTO tv_slots (channel_id, source_id, playlist_id, title, start_date, start_time, duration_sec, repeat, weekdays, repeat_until)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::int[],$10) RETURNING id`, params))[0].id;
    }
    await audit(s.user.id, "tv.grille.enregistrement", "tv_slot", id);
    const data = await loadAll();
    const all = forEngine(data, data.channels.find((c) => c.id === channelId)).slots;
    const mine = all.find((x) => x.id === id);
    const hits = engine.conflicts(mine, all.filter((x) => x.id !== id), Date.now() - engine.DAY);
    return { id, overlaps: hits.map((h) => {
      const other = all.find((x) => x.id === h.slotId);
      return { date: h.date, title: other.title || (other.items[0] && other.items[0].title) || "Programme", time: other.startTime.slice(0, 5) };
    }) };
  },
  async remove(s, id) {
    await getDb().query("DELETE FROM tv_slots WHERE id = $1", [id]);
    await audit(s.user.id, "tv.grille.suppression", "tv_slot", id);
  },
  /** Annule une seule date d'une série (les autres restent). */
  async skip(s, id, b) {
    await exists("tv_slots", id, "Programme");
    const date = v.clean(b.date);
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date))) throw new HttpError(400, "Date invalide.");
    await getDb().query("UPDATE tv_slots SET skipped = array_append(array_remove(skipped, $2::date), $2::date) WHERE id = $1", [id, date]);
    await audit(s.user.id, "tv.grille.annulation_date", "tv_slot", id, { date });
  },
};

const tickerAdmin = {
  async add(s, b) {
    const t = text(b.text, 200, "Message", true);
    const hours = b.hours ? Math.round(Number(b.hours)) : null;
    if (hours !== null && !(hours >= 1 && hours <= 720)) throw new HttpError(400, "Durée : de 1 à 720 heures.");
    const id = (await getDb().query("INSERT INTO tv_ticker (text, ends_at) VALUES ($1, CASE WHEN $2::int IS NULL THEN NULL ELSE now() + make_interval(hours => $2::int) END) RETURNING id", [t, hours]))[0].id;
    await audit(s.user.id, "tv.bandeau.ajout", "tv_ticker", id);
    return { id };
  },
  async remove(s, id) {
    await getDb().query("DELETE FROM tv_ticker WHERE id = $1", [id]);
    await audit(s.user.id, "tv.bandeau.retrait", "tv_ticker", id);
  },
};

/* ═════════ DIRECT DEPUIS LE TÉLÉPHONE (Cloudflare Stream) ═════════
 * Le téléphone envoie son image à Cloudflare (WebRTC) ; la chaîne passe en régie sur ce flux, pour
 * 2 minutes prolongées tant que le téléphone donne signe de vie : s'il s'éteint, la grille reprend seule.
 * Cloudflare n'enregistrant pas ces directs, le téléphone envoie ensuite son propre enregistrement.
 */
const AIR_MINUTES = 2;
const VIDEO_UID = /^[a-f0-9]{32}$/;
const live = {
  status: () => ({ configured: stream.configured() }),
  async start(s, b) {
    const id = uuid(b.channelId, "Chaîne");
    const db = getDb();
    const ch = (await db.query("SELECT slug, name FROM tv_channels WHERE id = $1", [id]))[0];
    if (!ch) throw new HttpError(404, "Chaîne introuvable.");
    const title = text(b.title, 150, "Titre") || "En direct — " + ch.name;
    const input = await stream.liveInput(ch.slug);
    let source = (await db.query("SELECT id FROM tv_sources WHERE url = $1 LIMIT 1", [input.playbackUrl]))[0];
    if (source) await db.query("UPDATE tv_sources SET title = $2, is_live = true, duration_sec = NULL WHERE id = $1", [source.id, title]);
    else source = (await db.query("INSERT INTO tv_sources (title, kind, url, is_live, category) VALUES ($1, 'hls', $2, true, 'Direct') RETURNING id", [title, input.playbackUrl]))[0];
    await audit(s.user.id, "tv.direct.preparation", "tv_channel", id);
    return { publishUrl: input.publishUrl, sourceId: source.id };
  },
  /** Prolonge l'antenne ; « onAir: false » si la régie a mis autre chose entre-temps. */
  async ping(s, b) {
    const rows = await getDb().query("UPDATE tv_channels SET air_until = now() + make_interval(mins => $3::int) WHERE id = $1 AND air_source_id = $2 RETURNING id",
      [uuid(b.channelId, "Chaîne"), uuid(b.sourceId, "Source"), AIR_MINUTES]);
    return { onAir: rows.length > 0 };
  },
  /** Rend l'antenne seulement si elle est encore sur ce direct. */
  async off(s, b) {
    const id = uuid(b.channelId, "Chaîne");
    await getDb().query("UPDATE tv_channels SET air_source_id = NULL, air_since = NULL, air_until = NULL WHERE id = $1 AND air_source_id = $2", [id, uuid(b.sourceId, "Source")]);
    await audit(s.user.id, "tv.direct.fin", "tv_channel", id);
  },
  async upload(s, b) {
    const bytes = Math.round(Number(b.bytes)), seconds = Math.ceil(Number(b.durationSec));
    if (!(bytes > 0 && bytes <= 30e9)) throw new HttpError(400, "Enregistrement vide ou trop gros.");
    if (!(seconds >= 1 && seconds <= 21600)) throw new HttpError(400, "Durée d'enregistrement invalide.");
    return stream.createUpload(bytes, Math.min(21600, Math.ceil(seconds * 1.1) + 60), "HNet TV — " + (text(b.title, 150, "Titre") || "Direct"));
  },
  /** Ajoute l'enregistrement au Replay dès que Cloudflare a fini de le préparer. */
  async publish(s, b) {
    const uid = v.clean(b.uid);
    if (!VIDEO_UID.test(uid)) throw new HttpError(400, "Vidéo inconnue.");
    const title = text(b.title, 150, "Titre", true);
    const video = await stream.video(uid);
    if (video && video.status && video.status.state === "error") throw new HttpError(502, "Cloudflare n'a pas pu lire l'enregistrement.");
    if (!video || !video.readyToStream || !video.playback || !(video.duration > 0)) return { ready: false };
    const url = parseUrl(video.playback.hls).toString();
    const db = getDb();
    if (!(await db.query("SELECT 1 FROM tv_sources WHERE url = $1 LIMIT 1", [url])).length) {
      const duration = Math.min(86400, Math.max(5, Math.round(video.duration)));
      const rows = await db.query(`INSERT INTO tv_sources (title, kind, url, is_live, duration_sec, image_url, category, replay)
        VALUES ($1, 'hls', $2, false, $3, $4, 'Direct', true) RETURNING id`, [title, url, duration, video.thumbnail ? parseUrl(video.thumbnail).toString() : null]);
      await audit(s.user.id, "tv.direct.replay", "tv_source", rows[0].id);
    }
    return { ready: true };
  },
};

module.exports = { publicApi, state, sources, playlists, channels, slots, ticker: tickerAdmin, live, parseSource, UUID_RE };
