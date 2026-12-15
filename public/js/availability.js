// Chart availability, decided from the data (never from the TIPO field or key presence).

import { isFiniteNumber } from './units.js';

function ok() { return { available: true, reason: '' }; }
function no(reason) { return { available: false, reason }; }

export function seriesAvailable(series) {
  return Boolean(series) && series.validi >= 2;
}

/** Samples at minute 00 of a series (for hourly rain). */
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

  const temperature = seriesAvailable(s.T)
    ? ok() : no('Serie temperatura assente o senza dati.');

  const hourly = hourlyValidCount(s.P_1H);
  const rain = hourly >= 2 || seriesAvailable(s.P_1H)
    ? ok() : no('Nessun campione di pioggia oraria.');

  const humidity = seriesAvailable(s.RH)
    ? ok() : no('Serie umidità assente o senza dati.');

  const wind = seriesAvailable(s.VV) || seriesAvailable(s.VVR)
    ? ok() : no('Nessun dato di vento o raffica.');

  const snow = seriesAvailable(s.HS) || seriesAvailable(s.HS_V)
    ? ok() : no('Nessun dato di neve al suolo.');

  return { temperature, rain, humidity, wind, snow };
}

export const BADGES = [
  { key: 'temperature', label: 'T', name: 'Temperatura' },
  { key: 'humidity', label: 'RH', name: 'Umidità relativa' },
  { key: 'rain', label: 'P', name: 'Pioggia' },
  { key: 'wind', label: 'V', name: 'Vento e raffiche' },
  { key: 'snow', label: 'N', name: 'Neve al suolo' },
];

export function anyChartAvailable(avail) {
  return Object.values(avail).some((a) => a.available);
}
