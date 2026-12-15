import { baseLayout, midnightShapes, themeColors, xs, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, windowFor, niceYTicks, inWindow } from '../periods.js';
import { formatWall, smartHover } from '../model.js';
import { hourlyPoints, hourlyValidCount } from '../availability.js';
import { isFiniteNumber } from '../units.js';

export const KEY = 'rain';
export const TITLE = 'Pioggia';
export const UNIT = 'mm/h';

/** Cumulative over the visible window: restarts from zero at the window start. */
export function cumulativeFor(points, startMs) {
  let sum = 0;
  return points.map((p) => {
    if (p.t >= startMs && isFiniteNumber(p.v)) {
      sum = Math.round((sum + p.v) * 100) / 100;
      return sum;
    }
    return p.t >= startMs ? sum : 0;
  });
}

export function build(station, period, { nowMs, dark = false } = {}) {
  const colors = themeColors(dark);
  const s = inWindow(station.serie.P_1H, period, station.primoIstante, nowMs);
  const warnings = [...(station.warnings || [])];

  let points = hourlyPoints(s);
  if (hourlyValidCount(s) < 2) {
    // Fallback: no samples at minute 00, use all samples.
    points = s.times.map((t, i) => ({ t, v: s.values[i] }));
    warnings.push('Pioggia: nessun campione orario, usati tutti i campioni.');
  }

  const ticks = tickValsFor(period, station.primoIstante, nowMs);
  const win = windowFor(period, station.primoIstante, nowMs);
  const hourlyVals = points.map((p) => p.v).filter(isFiniteNumber);
  const cum = cumulativeFor(points, win.start);
  const cumMax = cum.length ? Math.max(...cum) : 0;

  let y = niceYTicks(0, Math.max(...hourlyVals, 10));
  if (!hourlyVals.length) y = niceYTicks(0, 10);
  const y2Range = niceYTicks(0, cumMax < 60 ? 60 : cumMax);

  const layout = baseLayout({
    ticks, tickText: tickTextFor(ticks, period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: y.range, ySuffix: 'mm/h',
    yTitle: 'Pioggia oraria', colors,
    shapes: midnightShapes(ticks, y.range, colors.axes),
    y2: {
      fixedrange: true, autorange: false, range: y2Range.range,
      showline: true, zeroline: false, ticks: 'outside',
      tickvals: y2Range.ticks, ticktext: y2Range.texts,
      tickcolor: colors.axes, tickfont: { color: colors.axes },
      showgrid: false, overlaying: 'y', side: 'right',
      title: { text: 'Pioggia cumulata' },
    },
  });

  const px = points.map((p) => p.t);
  const data = [
    {
      name: '', type: 'scatter', mode: 'lines',
      x: xs(px), y: points.map((p) => p.v),
      line: { color: '#1B68CD', width: 2, shape: 'hvh' },
      fill: 'tozeroy', fillcolor: 'rgba(27,104,205,0.25)',
      hoverinfo: 'text',
      hovertext: hoverFor('Pioggia ultima ora', 'mm/h', px, points.map((p) => p.v), nowMs),
    },
    {
      name: '', type: 'scatter', mode: 'line', yaxis: 'y2',
      x: xs(px), y: cum,
      line: { color: '#E60000', width: 1, shape: 'hvh' },
      hoverinfo: 'text',
      hovertext: cum.map((v, i) => `Pioggia cumulata: ${v} mm<br>${smartHover(px[i], nowMs)}`),
    },
  ];

  return {
    data, layout,
    unit: UNIT,
    warnings,
    legend: [
      { label: 'Pioggia oraria (mm/h)', color: '#1B68CD', style: 'line' },
      { label: 'Pioggia cumulata (mm)', color: '#E60000', style: 'line' },
    ],
    table: {
      headers: ['Data ora', 'Pioggia oraria (mm/h)', 'Cumulata periodo (mm)'],
      rows: points.map((p, i) => [formatWall(p.t), p.v === null ? '' : p.v, cum[i]]),
    },
  };
}
