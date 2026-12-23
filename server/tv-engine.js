"use strict";
/**
 * Moteur de diffusion de HNet TV (fonctions pures, sans base de données).
 *
 * Une chaîne se regarde comme une télévision : à un instant donné, il y a UN programme, et tout le
 * monde est au même endroit de la vidéo. Priorité : régie (antenne prise) > grille > remplissage.
 * Les heures de la grille sont des heures locales d'Haïti (heure d'été comprise).
 */
const TZ = "America/Port-au-Prince";
const DAY = 86400000;

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
function localParts(ms) {
  const p = {};
  for (const x of fmt.formatToParts(ms)) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` };
}
/** Décalage (ms) du fuseau à l'instant donné. */
function offsetAt(ms) {
  const { date, time } = localParts(ms);
  return Date.parse(`${date}T${time}Z`) - Math.floor(ms / 1000) * 1000;
}
/** « AAAA-MM-JJ » + « HH:MM[:SS] » heure d'Haïti → millisecondes UTC. */
function localToUtc(date, time = "00:00") {
  const t = time.length === 5 ? time + ":00" : time;
  const wall = Date.parse(`${date}T${t}Z`);
  let utc = wall - offsetAt(wall);
  utc = wall - offsetAt(utc); // second passage : jours de changement d'heure
  return utc;
}
const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const weekday = (date) => ((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = lundi

function airsOn(slot, date) {
  if (date < slot.startDate) return false;
  if (slot.repeatUntil && date > slot.repeatUntil) return false;
  if ((slot.skipped || []).includes(date)) return false;
  if (slot.repeat === "daily") return true;
  if (slot.repeat === "weekly") return weekday(date) === weekday(slot.startDate);
  if (slot.repeat === "days") return (slot.weekdays || []).includes(weekday(date));
  return date === slot.startDate;
}

/** Occurrences de la grille qui touchent [from, to). */
function occurrences(slots, from, to) {
  const out = [];
  const first = addDays(localParts(from).date, -1); // un programme peut avoir commencé la veille
  const last = localParts(to).date;
  for (let date = first; date <= last; date = addDays(date, 1)) {
    for (const slot of slots) {
      if (!airsOn(slot, date)) continue;
      const start = localToUtc(date, slot.startTime);
      const end = start + slot.durationSec * 1000;
      if (end > from && start < to) out.push({ slot, date, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.slot.createdAt - b.slot.createdAt);
}

const playable = (items) => (items || []).filter((s) => s && (s.durationSec > 0 || s.isLive));

/**
 * Découpe une suite de vidéos, en boucle à partir de `origin`, sur la fenêtre [from, to).
 * Un direct placé dans une suite occupe toute la place restante.
 */
function loop(items, origin, from, to, extra, limit = 400) {
  const list = playable(items);
  if (!list.length) return [];
  const live = list.find((s) => s.isLive);
  if (live && list.length === 1) return [{ start: from, end: to, mediaStart: from, source: live, ...extra }];
  const vids = list.filter((s) => !s.isLive);
  const total = vids.reduce((n, s) => n + s.durationSec, 0) * 1000;
  let cycle = origin + Math.floor((from - origin) / total) * total;
  const out = [];
  while (cycle < to && out.length < limit) {
    let t = cycle;
    for (const source of vids) {
      const end = t + source.durationSec * 1000;
      if (end > from && t < to && out.length < limit) {
        out.push({ start: Math.max(t, from), end: Math.min(end, to), mediaStart: t, source, ...extra });
      }
      t = end;
    }
    cycle += total;
  }
  return out;
}

/**
 * Chronologie de la chaîne sur [from, to) : segments contigus
 * { start, end, mediaStart, source, origin: "regie"|"programme"|"remplissage"|"mire", title, slotId }.
 * Quand deux programmes se chevauchent, celui qui a commencé le plus tard l'emporte, puis le premier reprend.
 */
function timeline(channel, from, to) {
  const occ = occurrences(channel.slots || [], from - DAY, to);
  const cuts = new Set([from, to]);
  const add = (t) => { if (t > from && t < to) cuts.add(t); };
  for (const o of occ) { add(o.start); add(o.end); }
  const air = channel.air && channel.air.source ? channel.air : null;
  const airStart = air ? air.since : 0;
  const airEnd = air ? air.until || Number.MAX_SAFE_INTEGER : 0;
  if (air) { add(airStart); add(airEnd); }
  const points = [...cuts].sort((a, b) => a - b);

  const out = [];
  const push = (seg) => {
    const prev = out[out.length - 1];
    if (prev && prev.end === seg.start && prev.mediaStart === seg.mediaStart && prev.origin === seg.origin &&
        prev.slotId === seg.slotId && (prev.source && prev.source.id) === (seg.source && seg.source.id)) prev.end = seg.end;
    else out.push(seg);
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    if (air && a >= airStart && a < airEnd) {
      push({ start: a, end: b, mediaStart: airStart, source: air.source, origin: "regie", title: air.source.title, slotId: null, open: !air.until });
      continue;
    }
    let win = null;
    for (const o of occ) if (o.start <= a && o.end > a && playable(o.slot.items).length) win = o;
    let parts = [];
    if (win) parts = loop(win.slot.items, win.start, a, b, { origin: "programme", slotId: win.slot.id, slotTitle: win.slot.title, slotStart: win.start, slotEnd: win.end });
    else parts = loop(channel.filler, 0, a, b, { origin: "remplissage", slotId: null });
    if (!parts.length) push({ start: a, end: b, mediaStart: a, source: null, origin: "mire", title: null, slotId: null });
    else for (const p of parts) push({ ...p, title: p.slotTitle || p.source.title });
  }
  return out;
}

/** Programme à l'antenne à l'instant `at`, avec ses vraies bornes, et les suivants. */
function nowAndNext(channel, at, count = 5) {
  // On regarde large de part et d'autre pour ne pas tronquer le programme en cours.
  const tl = timeline(channel, at - 12 * 3600000, at + 12 * 3600000);
  const i = tl.findIndex((s) => s.start <= at && at < s.end);
  if (i < 0) return { current: null, next: [] };
  return { current: tl[i], next: tl.slice(i + 1).filter((s) => s.origin !== "mire").slice(0, count) };
}

/** Chevauchements entre deux créneaux de la grille, sur `days` jours (avertissement pour l'administrateur). */
function conflicts(slot, others, fromMs, days = 60) {
  const mine = occurrences([slot], fromMs, fromMs + days * DAY);
  const theirs = occurrences(others, fromMs, fromMs + days * DAY);
  const hit = [];
  for (const m of mine) {
    for (const t of theirs) {
      if (t.start < m.end && m.start < t.end) { hit.push({ slotId: t.slot.id, date: m.date }); break; }
    }
    if (hit.length >= 5) break;
  }
  return hit;
}

module.exports = { TZ, DAY, localParts, localToUtc, addDays, weekday, airsOn, occurrences, timeline, nowAndNext, conflicts };
