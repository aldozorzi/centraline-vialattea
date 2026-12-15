import { baseLayout, midnightShapes, themeColors, xs, xDate, hoverFor } from '../charts.js';
import { tickValsFor, tickTextFor, niceYTicks, inWindow } from '../periods.js';
import { formatWall, smartHover } from '../model.js';
import { convertWind, windUnitLabel, cardinal, isFiniteNumber } from '../units.js';

export const KEY = 'wind';
export const TITLE = 'Vento';
export const UNIT = 'km/h';

const DENSITY = { tutto: 4, 48: 2, 24: 1 };

export function build(station, period, { nowMs, dark = false, windUnit = 'km/h', width = 900, height = 280 } = {}) {
  const colors = themeColors(dark);
  const unit = windUnitLabel(windUnit);
  const vv = inWindow(station.serie.VV, period, station.primoIstante, nowMs);
  const dd = inWindow(station.serie.DD, period, station.primoIstante, nowMs);
  const vvr = inWindow(station.serie.VVR, period, station.primoIstante, nowMs);
  const ddr = inWindow(station.serie.DDR, period, station.primoIstante, nowMs);

  const conv = (s) => s.values.map((v) => convertWind(v, unit));
  const vvC = conv(vv);
  const vvrC = conv(vvr);

  const allFinite = [...vvC, ...vvrC].filter(isFiniteNumber);
  const y = allFinite.length ? niceYTicks(0, Math.max(...allFinite)) : niceYTicks(0, 300);

  // Directional arrows in a reserved band above the data, at hourly samples
  // with a valid DD. Each arrow is drawn entirely as line shapes (shaft +
  // two head barbs aligned with the exact bearing) CENTERED on the same
  // data-Y line, so: (1) midpoints all sit at exactly arrowY — same height
  // for every arrow regardless of direction; (2) the head follows the shaft
  // direction exactly (no quantized triangle marker); (3) the band above the
  // data range leaves headroom, so arrows are never clipped by the axis top.
  const ticks = tickValsFor(period, station.primoIstante, nowMs);
  const every = DENSITY[period] ?? 4;
  const ySpan0 = (y.range[1] - y.range[0]) || 1;
  const arrowY = y.range[1] + ySpan0 * 0.11;
  const yRangeExt = [y.range[0], y.range[1] + ySpan0 * 0.24];
  const plotW = Math.max(200, (width || 900) - 115); // margins: left 50 + right 65
  const plotH = Math.max(120, (height || 280) - 70); // margins: top 20 + bottom 50
  const xSpan = (ticks[ticks.length - 1] - ticks[0]) || 86400000;
  const ySpan = yRangeExt[1] - yRangeExt[0];
  // Shorter arrows, scaled down on narrow (mobile) plots: total shaft ~8-14 px.
  const HALF_PX = Math.min(7, Math.max(4, plotW * 0.008));
  const HEAD_PX = HALF_PX * 0.75;
  const HEAD_ANG = (35 * Math.PI) / 180;
  const arrowShapes = [];
  const toPoint = (t, vxPx, vyDownPx) => ({
    x: xDate(t + (vxPx * xSpan) / plotW),
    y: arrowY - (vyDownPx * ySpan) / plotH,
  });
  const seg = (a, b) => ({
    type: 'line', x0: a.x, x1: b.x, y0: a.y, y1: b.y,
    xref: 'x', yref: 'y',
    line: { color: '#FF8400', width: 2 },
  });
  vv.times.forEach((t, i) => {
    const d = new Date(t);
    if (d.getUTCMinutes() !== 0) return;
    if (d.getUTCHours() % every !== 0) return;
    const deg = dd.values[i];
    if (!isFiniteNumber(deg)) return;
    // DD is the direction wind comes FROM; the arrow points where it blows TO.
    const bearing = (((deg + 180) % 360) + 360) % 360;
    const rad = (bearing * Math.PI) / 180;
    const sx = Math.sin(rad); // screen x component (right positive)
    const syDown = -Math.cos(rad); // screen y component (down positive)
    const tip = toPoint(t, sx * (HALF_PX + 2), syDown * (HALF_PX + 2));
    const tail = toPoint(t, -sx * HALF_PX, -syDown * HALF_PX);
    // Head barbs: from the tip, backwards along directions rotated ±35° off the shaft.
    const cosH = Math.cos(HEAD_ANG);
    const sinH = Math.sin(HEAD_ANG);
    const barb = (sign) => {
      const bx = -sx * cosH - sign * syDown * sinH;
      const by = -syDown * cosH + sign * sx * sinH;
      return {
        x: xDate(t + ((sx * (HALF_PX + 2) + bx * HEAD_PX) * xSpan) / plotW),
        y: arrowY - ((syDown * (HALF_PX + 2) + by * HEAD_PX) * ySpan) / plotH,
      };
    };
    arrowShapes.push(seg(tail, tip), seg(tip, barb(1)), seg(tip, barb(-1)));
  });

  const layout = baseLayout({
    ticks,
    tickText: tickTextFor(ticks, period, nowMs),
    yTicks: y.ticks, yTexts: y.texts, yRange: yRangeExt, ySuffix: unit, colors,
    shapes: [...midnightShapes(ticks, yRangeExt, colors.axes), ...arrowShapes],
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
  if (arrowShapes.length) {
    legend.push({ label: 'Direzione vento', color: '#FF8400', style: 'line' });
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
