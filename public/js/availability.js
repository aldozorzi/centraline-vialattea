// Disponibilità dei grafici, decisa sui dati (mai sul campo TIPO né sulla presenza della chiave).

import { isFiniteNumber } from './units.js';

function ok() { return { available: true, reason: '' }; }
function no(reason) { return { available: false, reason }; }

export function seriesAvailable(series) {
  return Boolean(series) && series.validi >= 2;
}

/** Campioni al minuto 00 di una serie (per la pioggia oraria). */
export function hourlyPoints(series) {
  if (!series) return [];
  const out = [];
  series.times.forEach((t, i) => {
    if (new Date(t).getUTCMinutes() === 0) out.push({ t, v: series.values[i] });
  });
  return out;
}

export function hourlyValidCount(series) {
  return hourlyPoints(series).filter((p) => isFiniteNumber(p.v)).length;
}

export function computeAvailability(station) {
  const s = station?.serie || {};

  const temperatura = seriesAvailable(s.T)
    ? ok() : no('Serie temperatura assente o senza dati.');

  const hourly = hourlyValidCount(s.P_1H);
  const pioggia = hourly >= 2 || seriesAvailable(s.P_1H)
    ? ok() : no('Nessun campione di pioggia oraria.');

  const umidita = seriesAvailable(s.RH)
    ? ok() : no('Serie umidità assente o senza dati.');

  const vento = seriesAvailable(s.VV) || seriesAvailable(s.VVR)
    ? ok() : no('Nessun dato di vento o raffica.');

  const neve = seriesAvailable(s.HS) || seriesAvailable(s.HS_V)
    ? ok() : no('Nessun dato di neve al suolo.');

  return { temperatura, pioggia, umidita, vento, neve };
}

export const BADGES = [
  { key: 'temperatura', label: 'T', name: 'Temperatura' },
  { key: 'umidita', label: 'RH', name: 'Umidità relativa' },
  { key: 'pioggia', label: 'P', name: 'Pioggia' },
  { key: 'vento', label: 'V', name: 'Vento e raffiche' },
  { key: 'neve', label: 'N', name: 'Neve al suolo' },
];

export function anyChartAvailable(avail) {
  return Object.values(avail).some((a) => a.available);
}
