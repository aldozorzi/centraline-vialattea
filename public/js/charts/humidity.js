import { baseLayout, midnightShapes, themeColors, xs, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, niceYTicks, inWindow } from '../periods.js';
import { formatWall } from '../model.js';
import { isFiniteNumber } from '../units.js';

export const KEY = 'humidity';
export const TITLE = 'Umidità relativa';
export const UNIT = '%';

// Accessible color (contrast on white), instead of the official app's pure cyan.
const COLOR = '#007C91';

export function build(station, period, { nowMs, dark = false } = {}) {
  const colors = themeColors(dark);
  const s = inWindow(station.serie.RH, period, station.primoIstante, nowMs);
  const ticks = tickValsFor(period, station.primoIstante, nowMs);
  const finite = s.values.filter(isFiniteNumber);
  const y = finite.length ? niceYTicks(Math.min(...finite), Math.max(...finite)) : niceYTicks(0, 100);
  const layout = baseLayout({
    ticks, tickText: tickTextFor(ticks, period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: y.range, ySuffix: UNIT, colors,
    shapes: midnightShapes(ticks, y.range, colors.axes),
  });
  const data = [{
    name: '', type: 'scatter', mode: 'lines+markers',
    x: xs(s.times), y: s.values,
    line: { color: COLOR, width: 2, shape: 'spline' },
    marker: { size: 2, color: COLOR },
    hoverinfo: 'text',
    hovertext: hoverFor('Umidità relativa', UNIT, s.times, s.values, nowMs),
  }];
  return {
    data, layout,
    unit: UNIT,
    legend: [{ label: 'Umidità relativa', color: COLOR, style: 'line' }],
    table: {
      headers: ['Data ora', 'Umidità (%)'],
      rows: s.times.map((t, i) => [formatWall(t), s.values[i] === null ? '' : s.values[i]]),
    },
  };
}
