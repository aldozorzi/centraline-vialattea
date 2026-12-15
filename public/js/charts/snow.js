import { baseLayout, midnightShapes, themeColors, xs, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, niceYTicks, inWindow } from '../periods.js';
import { formatWall, smartHover } from '../model.js';
import { isFiniteNumber } from '../units.js';

export const KEY = 'snow';
export const TITLE = 'Neve al suolo';
export const UNIT = 'cm';

export function build(station, period, { nowMs, dark = false } = {}) {
  const colors = themeColors(dark);
  const hs = inWindow(station.serie.HS, period, station.primoIstante, nowMs);
  // Validated snow has its own (daily) time axis starting earlier than the
  // main series: leave it unfiltered; the X range clips it to the window.
  const hv = station.serie.HS_V;

  const ticks = tickValsFor(period, station.primoIstante, nowMs);
  const vals = [...hs.values, ...hv.values].filter(isFiniteNumber);
  const y = vals.length ? niceYTicks(0, Math.max(...vals, 20)) : niceYTicks(0, 20);

  const layout = baseLayout({
    ticks, tickText: tickTextFor(ticks, period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: y.range, ySuffix: UNIT, colors,
    shapes: midnightShapes(ticks, y.range, colors.axes),
  });

  const data = [];
  const legend = [];
  if (hs.validi >= 2) {
    data.push({
      name: '', type: 'scatter', mode: 'lines+markers',
      x: xs(hs.times), y: hs.values,
      line: { color: '#99CCFF', width: 1, shape: 'spline' },
      marker: { size: 2, color: '#99CCFF' },
      hoverinfo: 'text',
      hovertext: hoverFor('Neve', UNIT, hs.times, hs.values, nowMs),
    });
    legend.push({ label: 'Non validata', color: '#99CCFF', style: 'line' });
  }
  if (hv.validi >= 2) {
    data.push({
      name: '', type: 'scatter', mode: 'lines',
      x: xs(hv.times), y: hv.values,
      line: { color: '#1B68CD', width: 2, shape: 'spline' },
      hoverinfo: 'text',
      hovertext: hv.values.map((v, i) => (v === null ? '' : `Validata: ${v} cm<br>${smartHover(hv.times[i], nowMs)}`)),
    });
    legend.push({ label: 'Validata', color: '#1B68CD', style: 'line' });
  }

  const onlyValidated = hs.validi < 2 && hv.validi >= 2;
  return {
    data, layout,
    unit: UNIT,
    titleSuffix: onlyValidated ? ' (validata)' : '',
    legend,
    table: {
      headers: ['Data ora', 'Neve non validata (cm)', 'Neve validata (cm)'],
      rows: [
        ...hs.times.map((t, i) => [formatWall(t), hs.values[i] === null ? '' : hs.values[i], '']),
        ...hv.times.map((t, i) => [formatWall(t), '', hv.values[i] === null ? '' : hv.values[i]]),
      ],
    },
  };
}
