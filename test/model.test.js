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
import { tickValsFor, tickTextFor, niceYTicks, windowFor } from '../public/js/periods.js';
import { cumulativeFor } from '../public/js/charts/pioggia.js';
import { normalizeCode, parseStations, validateStationEntries } from '../public/js/stations.js';
import * as ventoChart from '../public/js/charts/vento.js';
import * as neveChart from '../public/js/charts/neve.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFile(join(here, 'fixtures', name), 'utf8').then((t) => JSON.parse(t));

const NOW = parseWallClock('2026-12-15 09:30');

test('parseWallClock: formato ARPA, indipendente dal fuso', () => {
  assert.equal(parseWallClock('2026-12-15 09:30'), Date.UTC(2026, 11, 15, 9, 30));
  assert.equal(formatWall(Date.UTC(2026, 11, 15, 9, 30)), '2026-12-15 09:30');
  assert.equal(parseWallClock('2026-13-01 00:00'), null);
  assert.equal(parseWallClock('2026-02-30 00:00'), null);
  assert.equal(parseWallClock('garbage'), null);
  assert.equal(parseWallClock(null), null);
});

test('nowWallMs: istante in Europe/Rome', () => {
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

test('kmhToKts: 0 resta 0, null resta null', () => {
  assert.equal(kmhToKts(0), 0);
  assert.equal(kmhToKts(null), null);
  assert.equal(kmhToKts(undefined), null);
  assert.equal(kmhToKts(10), 5.4);
  assert.equal(convertWind(10, 'km/h'), 10);
  assert.equal(convertWind(10, 'kts'), 5.4);
  assert.equal(convertWind(0, 'kts'), 0);
});

test('cardinal: 16 settori', () => {
  assert.equal(cardinal(0), 'N');
  assert.equal(cardinal(11.25), 'NNE');
  assert.equal(cardinal(348.75), 'N');
  assert.equal(cardinal(360), 'N');
  assert.equal(cardinal(90), 'E');
  assert.equal(cardinal(180), 'S');
  assert.equal(cardinal(270), 'O');
  assert.equal(cardinal(null), '');
});

test('tick Tutto/48h/24h e testi', () => {
  const first = parseWallClock('2026-12-11 23:00');
  const tutto = tickValsFor('tutto', first, NOW);
  assert.equal(tutto[0], Date.UTC(2026, 11, 11, 0), 'Tutto parte da mezzanotte del primo giorno');
  assert.ok(tutto.every((t) => new Date(t).getUTCHours() === 0 || new Date(t).getUTCHours() === 12), 'tick solo alle 00 e alle 12');
  assert.equal(tutto[tutto.length - 1], Date.UTC(2026, 11, 15, 12));
  assert.equal(tickTextFor(tutto, 'tutto', NOW)[0], '0<br>11/12');
  assert.equal(tickTextFor(tutto, 'tutto', NOW)[1], '12');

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

test('tick Y tondi', () => {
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

test('cumulata pioggia: riparte a inizio finestra', () => {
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

test('parseStations: elenco, duplicati, voci invalide, malformato', () => {
  const r = parseStations(JSON.stringify([
    { codice: 'PIE_261', nome: 'Clot Della Soma' },
    { codice: '262' },
    { codice: 'PIE_261', nome: 'Duplicata' },
    { nome: 'Senza codice' },
    'spazzatura',
  ]));
  assert.equal(r.error, null);
  assert.deepEqual(r.stations.map((s) => s.codice), ['PIE_261', 'PIE_262']);
  assert.equal(r.stations[1].nome, 'PIE_262');
  assert.equal(r.skipped, 3);
  assert.ok(r.warnings.length >= 3);

  assert.match(parseStations('{not json').error, /data\.json non è JSON valido/);
  assert.match(parseStations('{"a":1}').error, /deve essere un elenco/);
  assert.deepEqual(validateStationEntries([]).stations, []);
});

test('PIE_261 reale: tutte le misure disponibili, vento incluso', async () => {
  const st = normalizeStation(await fixture('PIE_261.json'), { requestedCode: 'PIE_261', nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(st.codice, 'PIE_261');
  assert.equal(st.anagrafica.DENOMINAZIONE, 'Clot Della Soma');
  assert.ok(st.times.length >= 160);
  assert.equal(avail.temperatura.available, true);
  assert.equal(avail.pioggia.available, true);
  assert.equal(avail.umidita.available, true);
  assert.equal(avail.vento.available, true);
  assert.equal(avail.neve.available, true);
  assert.ok(st.serie.T.validi > 100);
  assert.ok(st.serie.HS_V.validi >= 2);
  assert.equal(isNaN(st.statistiche.T_LAST.value), false);
});

test('PIE_262 reale: vento assente, le altre misure presenti', async () => {
  const st = normalizeStation(await fixture('PIE_262.json'), { requestedCode: 'PIE_262', nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(avail.temperatura.available, true);
  assert.equal(avail.umidita.available, true);
  assert.equal(avail.pioggia.available, true);
  assert.equal(avail.neve.available, true);
  assert.equal(avail.vento.available, false);
  assert.equal(st.serie.VV.validi, 0);
  assert.equal(st.statistiche.VV_LAST?.value, undefined);
});

test('sintetica vuota: nessun grafico disponibile', async () => {
  const st = normalizeStation(await fixture('sintetica-vuota.json'), { nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(Object.values(avail).every((a) => !a.available), true);
});

test('sintetica neve solo validata: grafico neve disponibile, solo serie validata', async () => {
  const st = normalizeStation(await fixture('sintetica-neve-solo-validata.json'), { nowMs: NOW });
  const avail = computeAvailability(st);
  assert.equal(avail.neve.available, true);
  assert.equal(avail.temperatura.available, false);
  const chart = neveChart.build(st, 'tutto', { nowMs: NOW });
  assert.equal(chart.data.length, 1);
  assert.equal(chart.titleSuffix, ' (validata)');
  assert.equal(chart.legend[0].label, 'Validata');
});

test('sintetica anomala: ordinamento, dedup, stringhe numeriche, lunghezze diverse', async () => {
  const st = normalizeStation(await fixture('sintetica-anomala.json'), { nowMs: NOW });
  assert.deepEqual(st.times.map((t) => formatWall(t)), [
    '2026-12-14 00:00', '2026-12-14 01:00', '2026-12-14 01:30',
  ]);
  // A 00:00 vince l'ultimo campione (T=2 al posto di "1.5" in posizione 0? no:
  // gli istanti sono [01:00->"1.5", 00:00->2, 00:00->null, 01:30->3]; dedup tiene l'ultimo indice per 00:00 -> null)
  assert.equal(st.serie.T.values[0], null);
  assert.equal(st.serie.T.values[1], 1.5);
  assert.equal(st.serie.T.values[2], 3);
  assert.ok(st.avvisi.some((w) => /lunghezze diverse|allineat/i.test(w)));
});

test('grafico vento in kts: conversione e 0 che resta 0', async () => {
  const st = normalizeStation(await fixture('sintetica-anomala.json'), { nowMs: NOW });
  const chartKts = ventoChart.build(st, '24', { nowMs: NOW, windUnit: 'kts' });
  const chartKmh = ventoChart.build(st, '24', { nowMs: NOW, windUnit: 'km/h' });
  assert.equal(chartKts.unit, 'kts');
  assert.equal(chartKmh.unit, 'km/h');
  // VV a 01:00 = 10 km/h -> 5.4 kts; non deve diventare null
  const idx = st.serie.VV.times.findIndex((t) => formatWall(t) === '2026-12-14 01:00');
  assert.equal(chartKts.data[0].y[idx], 5.4);
  assert.ok(chartKts.data[0].hovertext[idx].includes('5,4 kts'.replace(',', '.')) || chartKts.data[0].hovertext[idx].includes('5.4 kts'));
});
