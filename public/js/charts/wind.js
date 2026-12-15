import { baseLayout, midnightShapes, themeColors, xs, xDate, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, niceYTicks } from '../periods.js';
import { formatWall, smartHover } from '../model.js';
import { convertWind, windUnitLabel, cardinal, isFiniteNumber } from '../units.js';

export const KEY = 'wind';
export const TITLE = 'Vento';
export const UNIT = 'km/h';

const DENSITY = { tutto: 4, 48: 2, 24: 1 };

export function build(station, period, { nowMs, dark = false, windUnit = 'km/h' } = {}) {
  const colors = themeColors(dark);
  const unit = windUnitLabel(windUnit);
  const vv = station.serie.VV;
  const dd = station.serie.DD;
  const vvr = station.serie.VVR;
  const ddr = station.serie.DDR;

  const conv = (s) => s.values.map((v) => convertWind(v, unit));
  const vvC = conv(vv);
  const vvrC = conv(vvr);

  const allFinite = [...vvC, ...vvrC].filter(isFiniteNumber);
  const y = allFinite.length ? niceYTicks(0, Math.max(...allFinite)) : niceYTicks(0, 300);

  // Directional arrows at the top of the chart, at hourly samples with a valid DD.
  const annotations = [];
  const every = DENSITY[period] ?? 4;
  vv.times.forEach((t, i) => {
    const d = new Date(t);
    if (d.getUTCMinutes() !== 0) return;
    if (d.getUTCHours() % every !== 0) return;
    const deg = dd.values[i];
    if (!isFiniteNumber(deg)) return;
    const ang = ((-deg + 180) * Math.PI) / 180;
    const ax = 15 * Math.sin(ang);
    const ay = 15 * Math.cos(ang);
    annotations.push({
      x: xDate(t), y: y.range[1], xref: 'x', yref: 'y',
      text: '', showarrow: true, arrowhead: 1, arrowsize: 1.2,
      ax, ay, xshift: -ax / 2, yshift: -ay / 2,
      arrowcolor: '#FF8400',
    });
  });

  const layout = baseLayout({
    ticks: tickValsFor(period, station.primoIstante, nowMs),
    tickText: tickTextFor(tickValsFor(period, station.primoIstante, nowMs), period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: y.range, ySuffix: unit, colors,
    shapes: midnightShapes(tickValsFor(period, station.primoIstante, nowMs), y.range, colors.axes),
    annotations,
  });

  const data = [];
  const legend = [];
  if (vv.validi >= 1) {
    const label = (v) => (v === 0 ? '' : '');
    data.push({
      name: '', type: 'scatter', mode: 'lines+markers',
      x: xs(vv.times), y: vvC,
      line: { color: '#FF8400', width: 2, shape: 'linear' },
      marker: { size: 2, color: '#FF8400' },
      hoverinfo: 'text',
      hovertext: vvC.map((v, i) => {
        if (v === null) return '';
        const dir = cardinal(dd.values[i]);
        return `Vento: ${v} ${unit}${dir ? ` da ${dir}` : ''}<br>${smartHover(vv.times[i], nowMs)}`;
      }),
    });
    legend.push({ label: `Vento (${unit})`, color: '#FF8400', style: 'line' });
  }
  if (vvr.validi >= 1) {
    const gx = [];
    const gy = [];
    const gt = [];
    const gd = [];
    vvr.times.forEach((t, i) => {
      if (isFiniteNumber(vvrC[i])) { gx.push(t); gy.push(vvrC[i]); gt.push(t); gd.push(cardinal(ddr.values[i])); }
    });
    data.push({
      name: '', type: 'scatter', mode: 'markers',
      x: xs(gx), y: gy,
      marker: { size: 4, symbol: 'square-dot', color: '#E60000' },
      line: { color: '#E60000', width: 1 },
      hoverinfo: 'text',
      hovertext: gy.map((v, i) => `Raffica: ${v} ${unit}${gd[i] ? ` da ${gd[i]}` : ''}<br>${smartHover(gt[i], nowMs)}`),
    });
    legend.push({ label: `Raffica (${unit})`, color: '#E60000', style: 'marker' });
  }

  return {
    data, layout,
    unit,
    legend,
    table: {
      headers: ['Data ora', `Vento (${unit})`, 'Direzione', `Raffica (${unit})`, 'Dir. raffica'],
      rows: vv.times.map((t, i) => [
        formatWall(t),
        vvC[i] === null ? '' : vvC[i],
        cardinal(dd.values[i]),
        vvrC[i] === null || vvrC[i] === undefined ? '' : vvrC[i],
        cardinal(ddr.values[i]),
      ]),
    },
  };
}
