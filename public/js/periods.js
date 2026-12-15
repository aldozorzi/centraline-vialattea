// Tutto / 48h / 24h periods, X-axis ticks and "round" Y-axis ticks.

import { startOfDayWall, floorHourWall, formatDayMonth } from './model.js';

export const PERIODS = ['tutto', '48', '24'];
export const PERIOD_LABELS = { tutto: 'Tutto', 48: '48h', 24: '24h' };

const HOUR = 3600000;

/**
 * Time window of a preset.
 * "tutto" = from the first complete midnight at or after the file's first
 * sample (a partial first day, e.g. the 23:00 hour, is excluded) to tomorrow
 * 00:00, with ticks every 12 hours at 00 and 12.
 */
export function windowFor(period, firstMs, nowMs) {
  const end = startOfDayWall(nowMs) + 86400000;
  if (period === '48') {
    const start = floorHourWall(nowMs - 48 * HOUR);
    return { start, end, stepMs: 6 * HOUR };
  }
  if (period === '24') {
    const start = floorHourWall(nowMs - 24 * HOUR);
    return { start, end, stepMs: 4 * HOUR };
  }
  let start = startOfDayWall(nowMs);
  if (firstMs !== null && firstMs !== undefined) {
    start = startOfDayWall(firstMs);
    if (firstMs > start) start += 86400000; // skip the partial first day
  }
  return { start, end, stepMs: 12 * HOUR };
}

/**
 * For "tutto", drop samples before the window start (the partial first day).
 * For other periods the series is returned unchanged (the X range clips the view).
 */
export function inWindow(series, period, firstMs, nowMs) {
  if (!series || period !== 'tutto') return series;
  const { start } = windowFor(period, firstMs, nowMs);
  const times = [];
  const values = [];
  series.times.forEach((t, i) => {
    if (t >= start) {
      times.push(t);
      values.push(series.values[i]);
    }
  });
  return {
    ...series,
    times,
    values,
    validi: values.filter((v) => typeof v === 'number' && Number.isFinite(v)).length,
  };
}

export function tickValsFor(period, firstMs, nowMs) {
  const { start, end, stepMs } = windowFor(period, firstMs, nowMs);
  const ticks = [];
  for (let t = start; t < end; t += stepMs) ticks.push(t);
  if (!ticks.length) ticks.push(start);
  return ticks;
}

function pad2(n) { return String(n).padStart(2, '0'); }

export function tickTextFor(ticks, period, nowMs) {
  return ticks.map((t, i) => {
    const d = new Date(t);
    if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0) {
      const label = t === startOfDayWall(nowMs)
        ? 'Oggi'
        : t === startOfDayWall(nowMs) - 86400000 ? 'Ieri' : formatDayMonth(t);
      return `0<br>${label}`;
    }
    const hh = pad2(d.getUTCHours());
    if (i === 0 && period === '48') return `${hh}<br>${formatDayMonth(t)}`;
    if (i === 0 && period === '24') return `${hh}<br>Ieri`;
    return hh;
  });
}

/** Midnights of the visible days, for the dashed vertical lines. */
export function midnightLines(ticks) {
  return ticks.filter((t) => new Date(t).getUTCHours() === 0 && new Date(t).getUTCMinutes() === 0);
}

const STEP_TABLE = [
  { max: 0.3, step: 0.05, dec: 2 },
  { max: 1, step: 0.1, dec: 2 },
  { max: 3, step: 0.5, dec: 2 },
  { max: 10, step: 1, dec: 0 },
  { max: 20, step: 2, dec: 0 },
  { max: 40, step: 5, dec: 0 },
  { max: 100, step: 10, dec: 0 },
  { max: 200, step: 20, dec: 0 },
  { max: Infinity, step: 50, dec: 0 },
];

function round10(n) { return Math.round(n * 1e10) / 1e10; }

/**
 * Round ticks for an interval [min, max].
 * @returns {{ticks:number[], texts:string[], range:[number, number]}}
 */
export function niceYTicks(min, max) {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 1;
  if (hi < lo) [lo, hi] = [hi, lo];
  if (hi === lo) { lo -= 1; hi += 1; }
  const span = hi - lo;
  const row = STEP_TABLE.find((r) => span < r.max) || STEP_TABLE[STEP_TABLE.length - 1];
  const { step, dec } = row;
  const from = Math.floor(lo / step) * step;
  const to = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = from; v <= to + step / 2; v += step) ticks.push(round10(v));
  const last = ticks.length - 1;
  const texts = ticks.map((v, i) => (i === last ? tickLabel(v, dec) : tickLabel(v, dec)));
  return { ticks, texts, range: [ticks[0], ticks[last]] };
}

function tickLabel(v, dec) {
  const text = v.toFixed(dec);
  return dec === 0 ? text : String(Number(text));
}

/** Y range from a list of values, with a guaranteed minimum. */
export function yRangeFor(values, { minValue = null, minSpanTop = null } = {}) {
  const finite = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!finite.length) {
    return niceYTicks(minValue ?? 0, (minValue ?? 0) + 1);
  }
  let lo = Math.min(...finite);
  let hi = Math.max(...finite);
  if (minValue !== null) lo = Math.min(lo, minValue);
  hi = Math.max(hi, lo + (minSpanTop ?? 0));
  if (minValue !== null) lo = minValue;
  if (hi === lo) hi = lo + 1;
  return niceYTicks(lo, hi);
}
