// Testata della stazione, badge di disponibilità e riepilogo numerico.

import { h, titleCase } from './a11y.js';
import { BADGES } from '../availability.js';
import { smartTime, formatTime, formatDayMonth } from '../model.js';
import { convertWind, windUnitLabel, cardinal, isFiniteNumber } from '../units.js';

function stat(station, key) {
  return station.statistiche?.[key] || {};
}

function lastFromSeries(station, seriesKey) {
  return station.serie?.[seriesKey]?.ultimo || null;
}

function fmtVal(v, unit, decimals = 1) {
  if (!isFiniteNumber(v)) return '';
  const n = Number(v.toFixed(decimals));
  return `${String(n).replace('.', ',')} ${unit}`;
}

function withDate(valueText, dateMs, nowMs) {
  return dateMs ? `${valueText} · ${smartTime(dateMs, nowMs)}` : valueText;
}

export function buildSummary(station, { nowMs, windUnit = 'km/h' } = {}) {
  const unit = windUnitLabel(windUnit);
  const conv = (v) => convertWind(v, windUnit);
  const cards = [];

  // Temperatura
  {
    const rows = [];
    const last = stat(station, 'T_LAST').value ?? lastFromSeries(station, 'T')?.v;
    const lastDate = stat(station, 'T_LAST').date ?? lastFromSeries(station, 'T')?.t ?? null;
    if (isFiniteNumber(last)) rows.push(['Ultima', withDate(fmtVal(last, '°C'), lastDate, nowMs)]);
    if (isFiniteNumber(stat(station, 'T_MIN').value)) rows.push(['Minima', withDate(fmtVal(stat(station, 'T_MIN').value, '°C'), stat(station, 'T_MIN').date, nowMs)]);
    if (isFiniteNumber(stat(station, 'T_MAX').value)) rows.push(['Massima', withDate(fmtVal(stat(station, 'T_MAX').value, '°C'), stat(station, 'T_MAX').date, nowMs)]);
    if (rows.length) cards.push({ title: 'Temperatura', rows });
  }

  // Umidità
  {
    const rows = [];
    const last = stat(station, 'RH_LAST').value ?? lastFromSeries(station, 'RH')?.v;
    const lastDate = stat(station, 'RH_LAST').date ?? lastFromSeries(station, 'RH')?.t ?? null;
    if (isFiniteNumber(last)) rows.push(['Ultima', withDate(fmtVal(last, '%', 0), lastDate, nowMs)]);
    if (isFiniteNumber(stat(station, 'RH_MIN').value)) rows.push(['Minima', withDate(fmtVal(stat(station, 'RH_MIN').value, '%', 0), stat(station, 'RH_MIN').date, nowMs)]);
    if (isFiniteNumber(stat(station, 'RH_MAX').value)) rows.push(['Massima', withDate(fmtVal(stat(station, 'RH_MAX').value, '%', 0), stat(station, 'RH_MAX').date, nowMs)]);
    if (rows.length) cards.push({ title: 'Umidità', rows });
  }

  // Pioggia (P_3H / P_24H solo qui, mai nel grafico)
  {
    const rows = [];
    const defs = [
      ['Ultima ora', 'P_1H_LAST', 'P_1H'],
      ['Ultime 3 ore', 'P_3H_LAST', 'P_3H'],
      ['Ultime 24 ore', 'P_24H_LAST', 'P_24H'],
    ];
    for (const [label, key, seriesKey] of defs) {
      const v = stat(station, key).value ?? lastFromSeries(station, seriesKey)?.v;
      const d = stat(station, key).date ?? lastFromSeries(station, seriesKey)?.t ?? null;
      if (isFiniteNumber(v)) rows.push([label, withDate(fmtVal(v, 'mm'), d, nowMs)]);
    }
    if (rows.length) cards.push({ title: 'Pioggia', rows });
  }

  // Vento
  {
    const rows = [];
    const vvLast = stat(station, 'VV_LAST').value ?? lastFromSeries(station, 'VV')?.v;
    const vvDir = stat(station, 'DD_LAST').value ?? lastFromSeries(station, 'DD')?.v;
    if (isFiniteNumber(vvLast)) {
      const dir = cardinal(vvDir);
      rows.push(['Vento', withDate(`${fmtVal(conv(vvLast), unit)}${dir ? ` da ${dir}` : ''}`, stat(station, 'VV_LAST').date ?? lastFromSeries(station, 'VV')?.t ?? null, nowMs)]);
    }
    const vvrLast = stat(station, 'VVR_LAST').value ?? lastFromSeries(station, 'VVR')?.v;
    const vvrDir = stat(station, 'DDR_LAST').value ?? lastFromSeries(station, 'DDR')?.v;
    if (isFiniteNumber(vvrLast)) {
      const dir = cardinal(vvrDir);
      rows.push(['Ultima raffica', withDate(`${fmtVal(conv(vvrLast), unit)}${dir ? ` da ${dir}` : ''}`, stat(station, 'VVR_LAST').date ?? lastFromSeries(station, 'VVR')?.t ?? null, nowMs)]);
    }
    if (isFiniteNumber(stat(station, 'VVR_MAX').value)) {
      const dir = cardinal(stat(station, 'DDR_MAX').value);
      rows.push(['Raffica max', withDate(`${fmtVal(conv(stat(station, 'VVR_MAX').value), unit)}${dir ? ` da ${dir}` : ''}`, stat(station, 'VVR_MAX').date, nowMs)]);
    }
    if (rows.length) cards.push({ title: 'Vento', rows });
  }

  // Neve
  {
    const rows = [];
    const hsLast = stat(station, 'HS_LAST').value ?? lastFromSeries(station, 'HS')?.v;
    if (isFiniteNumber(hsLast)) rows.push(['Non validata', withDate(fmtVal(hsLast, 'cm', 0), stat(station, 'HS_LAST').date ?? lastFromSeries(station, 'HS')?.t ?? null, nowMs)]);
    const hvLast = stat(station, 'HS_V_LAST').value ?? lastFromSeries(station, 'HS_V')?.v;
    if (isFiniteNumber(hvLast)) rows.push(['Validata', withDate(fmtVal(hvLast, 'cm', 0), stat(station, 'HS_V_LAST').date ?? lastFromSeries(station, 'HS_V')?.t ?? null, nowMs)]);
    if (rows.length) cards.push({ title: 'Neve al suolo', rows });
  }

  if (!cards.length) return null;
  const wrap = h('section', { class: 'summary', 'aria-label': 'Riepilogo' });
  for (const card of cards) {
    const el = h('div', { class: 'summary-card' });
    el.append(h('h3', { text: card.title }));
    const dl = h('dl');
    for (const [label, value] of card.rows) {
      dl.append(h('div', { class: 'summary-row' },
        h('dt', { text: label }),
        h('dd', { text: value }),
      ));
    }
    el.append(dl);
    wrap.append(el);
  }
  return wrap;
}

export function buildHeader(station, avail, { nowMs } = {}) {
  const wrap = h('header', { class: 'station-header' });
  const a = station.anagrafica || {};

  const titleRow = h('div', { class: 'title-row' });
  titleRow.append(h('h2', { class: 'station-title', text: titleCase(station.nome || station.codice) }));
  titleRow.append(h('code', { class: 'station-code-big', text: station.codice }));
  const upstream = `https://staticm3r.arpa.piemonte.it/meteo3r_production/misure/misure_${station.codice}.json`;
  titleRow.append(h('a', {
    class: 'btn btn-small', href: upstream, target: '_blank', rel: 'noopener', text: 'JSON sorgente ↗',
  }));
  wrap.append(titleRow);

  const meta = [];
  if (a.COMUNE) meta.push(titleCase(a.COMUNE));
  if (a.SIGLA_PROVINCIA) meta.push(`(${a.SIGLA_PROVINCIA})`);
  if (isFiniteNumber(a.QUOTA)) meta.push(`${a.QUOTA} m s.l.m.`);
  if (a.BACINO_PLUV) meta.push(`bacino ${a.BACINO_PLUV}`);
  if (meta.length) wrap.append(h('p', { class: 'meta', text: meta.join(' · ') }));

  const sub = [];
  if (a.TIPO) sub.push(`Tipo ${a.TIPO}`);
  if (a.REGIONE) sub.push(titleCase(a.REGIONE));
  if (sub.length) {
    const row = h('p', { class: 'meta meta-sub' });
    row.append(h('span', { class: 'chip', text: sub.join(' · ') }));
    wrap.append(row);
  }

  if (a.NOTE_STAZ) {
    const banner = h('div', { class: 'banner banner-info', role: 'note' });
    banner.append(h('span', { text: a.NOTE_STAZ }));
    const close = h('button', { class: 'banner-close', type: 'button', 'aria-label': 'Chiudi nota', text: '✕' });
    close.addEventListener('click', () => banner.remove());
    banner.append(close);
    wrap.append(banner);
  }

  const row = h('div', { class: 'header-row' });
  const badges = h('div', { class: 'badges', 'aria-label': 'Disponibilità misure' });
  for (const b of BADGES) {
    const availFor = avail[b.key];
    const span = h('span', {
      class: `badge${availFor.available ? ' on' : ' off'}`,
      title: availFor.available ? 'Parametro disponibile' : availFor.reason,
      text: b.label,
    });
    span.setAttribute('aria-label', availFor.available ? `${b.label} disponibile` : `${b.label} non disponibile: ${availFor.reason}`);
    badges.append(span);
  }
  row.append(badges);

  const f = station.freschezza || {};
  if (f.ultimoDato) {
    const freshText = f.inRitardo
      ? `Ultimo dato: ${formatTime(f.ultimoDato)} del ${formatDayMonth(f.ultimoDato)}`
      : `Aggiornato alle ${formatTime(f.ultimoDato)}`;
    row.append(h('span', {
      class: `freshness${f.inRitardo ? ' stale' : ''}`, role: 'status', text: freshText,
    }));
  }
  wrap.append(row);
  return wrap;
}
