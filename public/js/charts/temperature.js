import { baseLayout, midnightShapes, themeColors, xs, xDate, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, yRangeFor, inWindow } from '../periods.js';
import { formatWall } from '../model.js';

export const KEY = 'temperature';
export const TITLE = 'Temperatura';
export const UNIT = '°C';

export function build(station, period, { nowMs, dark = false } = {}) {
  const colors = themeColors(dark);
  const s = inWindow(station.serie.T, period, station.primoIstante, nowMs);
  const ticks = tickValsFor(period, station.primoIstante, nowMs);
  const y = yRangeFor(s.values, {});
  const shapes = [
    ...midnightShapes(ticks, y.range, colors.axes),
    { type: 'line', x0: xDate(ticks[0]), x1: xDate(ticks[ticks.length - 1]), y0: 0, y1: 0, xref: 'x', yref: 'y', line: { color: '#1B68CD', width: 1 } },
  ];
  const layout = baseLayout({
    ticks, tickText: tickTextFor(ticks, period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: y.range, ySuffix: UNIT, colors, shapes,
  });
  const data = [{
    name: '', type: 'scatter', mode: 'lines+markers',
    x: xs(s.times), y: s.values,
    line: { color: '#FFA500', width: 2, shape: 'linear' },
    marker: { size: 2, color: '#FFA500' },
    hoverinfo: 'text',
    hovertext: hoverFor('Temperatura', UNIT, s.times, s.values, nowMs),
  }];
  return {
    data, layout,
    unit: UNIT,
    legend: [{ label: 'Temperatura', color: '#FFA500', style: 'line' }],
    table: {
      headers: ['Data ora', 'Temperatura (°C)'],
      rows: s.times.map((t, i) => [formatWall(t), s.values[i] === null ? '' : s.values[i]]),
    },
  };
}
