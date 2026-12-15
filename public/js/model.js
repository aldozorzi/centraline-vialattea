// Data model: "wall clock" parsing of ARPA timestamps and station normalization.
// Source timestamps are Italian wall-clock time without offset (e.g. "2026-12-15 09:30").
// Internal representation: milliseconds encoded in UTC (Date.UTC(...)).
// Always format with UTC getters: labels match ARPA's regardless of
// the user's computer timezone.

import { CONFIG } from './config.js';
import { isFiniteNumber } from './units.js';

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

export function parseWallClock(text) {
  if (typeof text !== 'string') return null;
  const m = WALL_RE.exec(text.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || (s ?? 0) > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

export function formatWall(ms) {
  if (!isFiniteNumber(ms)) return '';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function formatTime(ms) {
  if (!isFiniteNumber(ms)) return '';
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatDayMonth(ms) {
  if (!isFiniteNumber(ms)) return '';
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function startOfDayWall(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function floorHourWall(ms) {
  return Math.floor(ms / 3600000) * 3600000;
}

/** Current time in Europe/Rome, converted into the UTC wall-clock space of the other instants. */
export function nowWallMs() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
}

export function dayLabel(ms, nowMs) {
  if (!isFiniteNumber(ms) || !isFiniteNumber(nowMs)) return '';
  const day = startOfDayWall(ms);
  const today = startOfDayWall(nowMs);
  if (day === today) return 'oggi';
  if (day === today - 86400000) return 'ieri';
  return formatDayMonth(ms);
}

/** "09:30" / "09:30 di ieri" / "09:30 del 12/12" — for summary cards (output examples stay localized). */
export function smartTime(ms, nowMs) {
  if (!isFiniteNumber(ms)) return '';
  const label = dayLabel(ms, nowMs);
  if (label === 'oggi') return formatTime(ms);
  if (label === 'ieri') return `${formatTime(ms)} di ieri`;
  return `${formatTime(ms)} del ${label}`;
}

/** "Ore 09:30 di oggi" — for chart tooltips (output examples stay localized). */
export function smartHover(ms, nowMs) {
  if (!isFiniteNumber(ms)) return '';
  const label = dayLabel(ms, nowMs);
  if (label === 'oggi') return `Ore ${formatTime(ms)} di oggi`;
  if (label === 'ieri') return `Ore ${formatTime(ms)} di ieri`;
  return `Ore ${formatTime(ms)} del ${label}`;
}

function toFiniteOrNull(v, onStringNumber) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n)) {
      onStringNumber?.();
      return n;
    }
  }
  return null;
}

function cleanRegistry(raw, warnings) {
  const out = {};
  if (!raw || typeof raw !== 'object') {
    warnings.push('Anagrafica assente nel file della stazione.');
    return out;
  }
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') {
      const t = v.trim();
      if (t && t !== '-') out[k] = t;
    } else if (isFiniteNumber(v)) {
      out[k] = v;
    }
  }
  return out;
}

const MAIN_SERIES = ['T', 'RH', 'P_1H', 'P_3H', 'P_24H', 'VV', 'DD', 'VVR', 'DDR', 'HS', 'I'];

function buildIndex(timesRaw, valuesRaw, warnings, label) {
  const byMs = new Map();
  const n = Math.min(timesRaw?.length || 0, valuesRaw?.length || 0);
  if ((timesRaw?.length || 0) !== (valuesRaw?.length || 0)) {
    warnings.push(`${label}: lunghezze diverse (${timesRaw?.length || 0} istanti, ${valuesRaw?.length || 0} valori), allineate al minimo.`);
  }
  for (let i = 0; i < n; i += 1) {
    const ms = parseWallClock(timesRaw[i]);
    if (ms === null) continue;
    byMs.set(ms, valuesRaw[i]); // a parità di istante vince l'ultimo campione
  }
  const times = [...byMs.keys()].sort((a, b) => a - b);
  return { times, values: times.map((t) => byMs.get(t)) };
}

function summarize(times, values) {
  let validi = 0;
  let min = Infinity;
  let max = -Infinity;
  let primo = null;
  let ultimo = null;
  values.forEach((v, i) => {
    if (isFiniteNumber(v)) {
      validi += 1;
      if (v < min) min = v;
      if (v > max) max = v;
      if (primo === null) primo = { t: times[i], v };
      ultimo = { t: times[i], v };
    }
  });
  return {
    times, values,
    validi,
    min: validi ? min : null,
    max: validi ? max : null,
    primo, ultimo,
  };
}

/**
 * Normalizes a station's raw JSON.
 * Never throws on anomalous data: it collects warnings and lets
 * availability decide what to show.
 */
export function normalizeStation(raw, { requestedCode = '', fallbackName = '', nowMs = null } = {}) {
  const warnings = [];
  const now = isFiniteNumber(nowMs) ? nowMs : nowWallMs();
  const root = raw && typeof raw === 'object' ? raw : {};
  const registry = cleanRegistry(root.ANAGRAFICA, warnings);
  const code = String(root.IDRETE_CODSTAZ || requestedCode || '').trim().toUpperCase();
  const name = registry.DENOMINAZIONE || fallbackName || code;

  const data = root.DATI && typeof root.DATI === 'object' ? root.DATI : {};
  if (!Object.keys(data).length) warnings.push('Blocco DATI assente o vuoto.');

  let stringNumberWarned = false;
  const conv = (v) => toFiniteOrNull(v, () => {
    if (!stringNumberWarned) {
      stringNumberWarned = true;
      warnings.push('Alcuni valori sono stringhe numeriche: convertiti.');
    }
  });

  const timesRaw = Array.isArray(data.DATA_ORA) ? data.DATA_ORA : [];
  // Aligned index: instant -> original position, so every series hooks onto the same instant.
  const idxByMs = new Map();
  timesRaw.forEach((text, i) => {
    const ms = parseWallClock(text);
    if (ms !== null) idxByMs.set(ms, i);
  });
  const times = [...idxByMs.keys()].sort((a, b) => a - b);
  if (times.length < 2) warnings.push('DATA_ORA non valido o con meno di 2 istanti validi.');

  const serie = {};
  for (const key of MAIN_SERIES) {
    const arr = Array.isArray(data[key]) ? data[key] : [];
    if (arr.length && arr.length !== timesRaw.length) {
      warnings.push(`Serie ${key}: ${arr.length} valori per ${timesRaw.length} istanti, allineata al minimo.`);
    }
    const values = times.map((t) => conv(arr[idxByMs.get(t)]));
    serie[key] = summarize(times, values);
  }

  // Validated snow: separate series, its own instants.
  let hsValidata = { times: [], values: [], validi: 0, min: null, max: null, primo: null, ultimo: null };
  if (Array.isArray(data.DATA_ORA_HS_V) && Array.isArray(data.HS_V)) {
    const built = buildIndex(data.DATA_ORA_HS_V, data.HS_V, warnings, 'HS_V');
    hsValidata = summarize(built.times, built.values.map(conv));
  } else if (Array.isArray(data.HS_V) && data.HS_V.some((v) => v !== null && v !== undefined)) {
    warnings.push('HS_V presente senza DATA_ORA_HS_V: serie validata ignorata.');
  }
  serie.HS_V = hsValidata;

  // DATI_STAT statistics: key -> { value, date }
  const stats = {};
  const statRaw = root.DATI_STAT && typeof root.DATI_STAT === 'object' ? root.DATI_STAT : null;
  if (statRaw) {
    for (const [k, v] of Object.entries(statRaw)) {
      if (k.endsWith('_DATA')) {
        const base = k.slice(0, -5);
        stats[base] = stats[base] || {};
        stats[base].date = parseWallClock(v);
      } else {
        const num = conv(v);
        if (num !== null) {
          stats[k] = stats[k] || {};
          stats[k].value = num;
        }
      }
    }
  }

  let lastData = null;
  for (const key of [...MAIN_SERIES, 'HS_V']) {
    const u = serie[key]?.ultimo;
    if (u && (lastData === null || u.t > lastData)) lastData = u.t;
  }
  if (lastData === null && times.length) lastData = times[times.length - 1];
  const stale = lastData !== null && now - lastData > CONFIG.staleAfterMs;

  return {
    code,
    name,
    requestedCode,
    registry,
    serie,
    stats,
    hasStat: Boolean(statRaw),
    times,
    primoIstante: times[0] ?? null,
    ultimoIstante: times[times.length - 1] ?? null,
    freshness: { lastData, updated: !stale, stale },
    warnings,
    rawKeys: Object.keys(data).sort(),
  };
}

/** Point with formatted instant, for tables and debug. */
export function pointLabel(t) {
  return formatWall(t);
}
