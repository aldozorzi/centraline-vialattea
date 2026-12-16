import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  parseWallClock, formatWall, nowWallMs, smartTime, smartHover, normalizeStation, startOfDayWall,
} from '../public/js/model.js';
import { computeAvailability } from '../public/js/availability.js';
import { kmhToKts, convertWind, cardinal } from '../public/js/units.js';
import { tickValsFor, tickTextFor, niceYTicks, windowFor, inWindow } from '../public/js/periods.js';
import { cumulativeFor } from '../public/js/charts/rain.js';
import { normalizeCode, parseStations, validateStationEntries } from '../public/js/stations.js';
import { titleCase } from '../public/js/ui/a11y.js';
import * as windChart from '../public/js/charts/wind.js';
import * as snowChart from '../public/js/charts/snow.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFile(join(here, 'fixtures', name), 'utf8').then((t) => JSON.parse(t));

const NOW = parseWallClock('2026-12-15 09:30');

test('titleCase: word-wise, hyphens and apostrophes', () => {
  assert.equal(titleCase('CLOT DELLA SOMA'), 'Clot Della Soma');
  assert.equal(titleCase("SAUZE D'OULX"), "Sauze D'Oulx");
  assert.equal(titleCase("lago pilone - sauze d'oulx"), "Lago Pilone - Sauze D'Oulx");
  assert.equal(titleCase(''), '');
});

test('parseWallClock: ARPA format, timezone independent', () => {
  assert.equal(parseWallClock('2026-12-15 09:30'), Date.UTC(2026, 11, 15, 9, 30));
  assert.equal(formatWall(Date.UTC(2026, 11, 15, 9, 30)), '2026-12-15 09:30');
  assert.equal(parseWallClock('2026-13-01 00:00'), null);
  assert.equal(parseWallClock('2026-02-30 00:00'), null);
  assert.equal(parseWallClock('garbage'), null);
  assert.equal(parseWallClock(null), null);
});

test('nowWallMs: instant in Europe/Rome', () => {
  const before = Date.now();
  const wall = nowWallMs();
  const after = Date.now();
  const drift = Math.abs(wall - before);
  assert.ok(drift < 3600000 + 10000, `drift ${drift}`);
  assert.ok(wall >= before - 3600000 - 10000 && wall <= after + 3600000 + 10000);
});

test('smartTime / smartHover', () => {
  assert.equal(smartTime(parseWallClock('2026-12-15 01:00'), NOW), '01:00');
  assert.equal(smartTime(parseWallClock('2026-12-14 23:00'), NOW), '23:00 di ieri');
  assert.equal(smartTime(parseWallClock('2026-12-11 08:00'), NOW), '08:00 del 11/12');
  assert.equal(smartHover(parseWallClock('2026-12-15 09:30'), NOW), 'Ore 09:30 di oggi');
  assert.equal(smartHover(parseWallClock('2026-12-14 09:30'), NOW), 'Ore 09:30 di ieri');
});

test('kmhToKts: 0 stays 0, null stays null', () => {
  assert.equal(kmhToKts(0), 0);
  assert.equal(kmhToKts(null), null);
  assert.equal(kmhToKts(undefined), null);
  assert.equal(kmhToKts(10), 5.4);
  assert.equal(convertWind(10, 'km/h'), 10);
  assert.equal(convertWind(10, 'kts'), 5.4);
  assert.equal(convertWind(0, 'kts'), 0);
});

test('cardinal: 16 sectors', () => {
  assert.equal(cardinal(0), 'N');
  assert.equal(cardinal(11.25), 'NNE');
  assert.equal(cardinal(348.75), 'N');
  assert.equal(cardinal(360), 'N');
  assert.equal(cardinal(90), 'E');
  assert.equal(cardinal(180), 'S');
  assert.equal(cardinal(270), 'O');
  assert.equal(cardinal(null), '');
});

test('Tutto/48h/24h ticks and texts', () => {
  const first = parseWallClock('2026-12-11 23:00');
  const tutto = tickValsFor('tutto', first, NOW);
  assert.equal(tutto[0], Date.UTC(2026, 11, 12, 0), 'Tutto starts at the first complete midnight (partial first day dropped)');
  assert.ok(tutto.every((t) => new Date(t).getUTCHours() === 0 || new Date(t).getUTCHours() === 12), 'tick solo alle 00 e alle 12');
  assert.equal(tutto[tutto.length - 1], Date.UTC(2026, 11, 15, 12));
  assert.equal(tickTextFor(tutto, 'tutto', NOW)[0], '0<br>12/12');
  assert.equal(tickTextFor(tutto, 'tutto', NOW)[1], '12');
  // A file starting exactly at midnight keeps that midnight.
  assert.equal(tickValsFor('tutto', Date.UTC(2026, 11, 11, 0), NOW)[0], Date.UTC(2026, 11, 11, 0));

  const h48 = tickValsFor('48', first, NOW);
  assert.equal(h48[0], Date.UTC(2026, 11, 13, 9));
  assert.equal(h48[h48.length - 1] - h48[0], 6 * 3600000 * (h48.length - 1));

  const h24 = tickValsFor('24', first, NOW);
  assert.equal(h24[0], Date.UTC(2026, 11, 14, 9));

  const texts48 = tickTextFor(h48, '48', NOW);
  assert.match(texts48[0], /<br>13\/12/);
  const texts24 = tickTextFor(h24, '24', NOW);
  assert.match(texts24[0], /<br>Ieri/);
  const midnight = tickTextFor([Date.UTC(2026, 11, 15, 0), Date.UTC(2026, 11, 14, 0)], '24', NOW);
  assert.equal(midnight[0], '0<br>Oggi');
  assert.equal(midnight[1], '0<br>Ieri');

  const win = windowFor('tutto', first, NOW);
  assert.equal(win.end, startOfDayWall(NOW) + 86400000);
});

test('inWindow: Tutto drops the partial first day, other periods keep the series', () => {
  const series = {
    times: [Date.UTC(2026, 11, 11, 23), Date.UTC(2026, 11, 11, 23, 30), Date.UTC(2026, 11, 12, 0), Date.UTC(2026, 11, 12, 0, 30)],
    values: [1, 2, 3, null],
    validi: 3,
  };
  const first = series.times[0];
  const sliced = inWindow(series, 'tutto', first, NOW);
  assert.deepEqual(sliced.times, [Date.UTC(2026, 11, 12, 0), Date.UTC(2026, 11, 12, 0, 30)]);
  assert.deepEqual(sliced.values, [3, null]);
  assert.equal(sliced.validi, 1);
  assert.equal(inWindow(series, '24', first, NOW), series);
});

test('round Y ticks', () => {
  const a = niceYTicks(-3.9, 7.6);
  assert.ok(a.range[0] <= -3.9 && a.range[1] >= 7.6);
  assert.ok(a.ticks.every((v, i) => i === 0 || v > a.ticks[i - 1]));
  const b = niceYTicks(0, 0);
  assert.ok(b.range[1] > b.range[0]);
  const c = niceYTicks(43, 56);
  assert.ok(c.range[0] <= 43 && c.range[1] >= 56);
  const d = niceYTicks(0, 250);
  assert.ok(d.range[1] >= 250);
});

test('rain cumulative: restarts at window start', () => {
  const p = (hh, v) => ({ t: Date.UTC(2026, 11, 15, hh), v });
  const cum = cumulativeFor([p(0, 5), p(1, 0), p(2, 2.5), p(3, null)], Date.UTC(2026, 11, 15, 1));
  assert.deepEqual(cum, [0, 0, 2.5, 2.5]);
});

test('normalizeCode', () => {
  assert.equal(normalizeCode('261'), 'PIE_261');
  assert.equal(normalizeCode(' pie_261 '), 'PIE_261');
  assert.equal(normalizeCode('PIE_001'), 'PIE_001');
  assert.equal(normalizeCode('LIG_CUCCA'), 'LIG_CUCCA');
  assert.equal(normalizeCode(''), null);
  assert.equal(normalizeCode('../etc'), null);
  assert.equal(normalizeCode(261), null);
});

test('parseStations: list, duplicates, invalid entries, malformed JSON', () => {
  const r = parseStations(JSON.stringify([
    { code: 'PIE_261', name: 'Clot Della Soma' },
    { code: '262' },
    { code: 'PIE_261', name: 'Duplicata' },
    { name: 'Missing code' },
    'spazzatura',
  ]));
  assert.equal(r.error, null);
  assert.deepEqual(r.stations.map((s) => s.code), ['PIE_261', 'PIE_262']);
  assert.equal(r.stations[1].name, 'PIE_262');
  assert.equal(r.skipped, 3);
  assert.ok(r.warnings.length >= 3);

  assert.match(parseStations('{not json').error, /L'elenco delle centraline non è/);
  assert.match(parseStations('{"a":1}').error, /deve essere un array/);
  assert.deepEqual(validateStationEntries([]).stations, []);
});

test('real PIE_261: all measures available, wind included', async () => {
  const st = normalizeStation(await fixture('PIE_261.json'), { requestedCode: 'PIE_261', nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(st.code, 'PIE_261');
  assert.equal(st.registry.DENOMINAZIONE, 'Clot Della Soma');
  assert.ok(st.times.length >= 160);
  assert.equal(avail.temperature.available, true);
  assert.equal(avail.rain.available, true);
  assert.equal(avail.humidity.available, true);
  assert.equal(avail.wind.available, true);
  assert.equal(avail.snow.available, true);
  assert.ok(st.serie.T.validi > 100);
  assert.ok(st.serie.HS_V.validi >= 2);
  assert.equal(isNaN(st.stats.T_LAST.value), false);
});

test('real PIE_262: wind absent, other measures present', async () => {
  const st = normalizeStation(await fixture('PIE_262.json'), { requestedCode: 'PIE_262', nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(avail.temperature.available, true);
  assert.equal(avail.humidity.available, true);
  assert.equal(avail.rain.available, true);
  assert.equal(avail.snow.available, true);
  assert.equal(avail.wind.available, false);
  assert.equal(st.serie.VV.validi, 0);
  assert.equal(st.stats.VV_LAST?.value, undefined);
});

test('synthetic empty: no chart available', async () => {
  const st = normalizeStation(await fixture('synthetic-empty.json'), { nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(Object.values(avail).every((a) => !a.available), true);
});

test('synthetic validated-snow-only: snow chart available, validated series only', async () => {
  const st = normalizeStation(await fixture('synthetic-snow-validated-only.json'), { nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(avail.snow.available, true);
  assert.equal(avail.temperature.available, false);
  const chart = snowChart.build(st, 'tutto', { nowMs: NOW });
  assert.equal(chart.data.length, 1);
  assert.equal(chart.titleSuffix, ' (validata)');
  assert.equal(chart.legend[0].label, 'Validata');
});

test('synthetic anomalous: ordering, dedup, numeric strings, differing lengths', async () => {
  const st = normalizeStation(await fixture('synthetic-anomalous.json'), { nowMs: NOW });
  assert.deepEqual(st.times.map((t) => formatWall(t)), [
    '2026-12-14 00:00', '2026-12-14 01:00', '2026-12-14 01:30',
  ]);
  // At 00:00 the last sample wins (T=2 instead of "1.5" at position 0? no:
  // instants are [01:00->"1.5", 00:00->2, 00:00->null, 01:30->3]; dedup keeps the last index for 00:00 -> null)
  assert.equal(st.serie.T.values[0], null);
  assert.equal(st.serie.T.values[1], 1.5);
  assert.equal(st.serie.T.values[2], 3);
  assert.ok(st.warnings.some((w) => /lunghezze diverse|allineat/i.test(w)));
});

test('wind chart in kts: conversion and 0 stays 0', async () => {
  const st = normalizeStation(await fixture('synthetic-anomalous.json'), { nowMs: NOW });
  const chartKts = windChart.build(st, '24', { nowMs: NOW, windUnit: 'kts' });
  const chartKmh = windChart.build(st, '24', { nowMs: NOW, windUnit: 'km/h' });
  assert.equal(chartKts.unit, 'kts');
  assert.equal(chartKmh.unit, 'km/h');
  // VV at 01:00 = 10 km/h -> 5.4 kts; it must not become null
  const idx = st.serie.VV.times.findIndex((t) => formatWall(t) === '2026-12-14 01:00');
  assert.equal(chartKts.data[0].y[idx], 5.4);
  assert.ok(chartKts.data[0].hovertext[idx].includes('5,4 kts'.replace(',', '.')) || chartKts.data[0].hovertext[idx].includes('5.4 kts'));
});
