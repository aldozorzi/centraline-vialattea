// Base comune dei grafici Plotly (parità con l'app ufficiale, correzioni del §8.9).

import { midnightLines } from './periods.js';
import { smartHover } from './model.js';

export function themeColors(dark) {
  return dark
    ? { grid: '#474747', axes: '#C5C5C5' }
    : { grid: '#E2E2E2', axes: '#4A4A4A' };
}

export function xDate(ms) {
  return new Date(ms).toISOString();
}

export function xs(times) {
  return times.map((t) => xDate(t));
}

export function hoverFor(name, unit, times, values, nowMs, extra) {
  return values.map((v, i) => {
    if (v === null || v === undefined) return '';
    const suffix = extra ? extra(i, v) : '';
    return `${name}: ${v} ${unit}${suffix}<br>${smartHover(times[i], nowMs)}`;
  });
}

export function midnightShapes(ticks, yRange, axesColor) {
  return midnightLines(ticks).map((t) => ({
    type: 'line',
    x0: xDate(t), x1: xDate(t),
    y0: yRange[0], y1: yRange[1],
    xref: 'x', yref: 'y',
    line: { color: axesColor, dash: 'dot', width: 1 },
  }));
}

export function baseLayout({ ticks, tickText, yTicks, yTexts, yRange, ySuffix, yTitle, colors, shapes = [], annotations = [], y2 = null }) {
  const layout = {
    margin: { l: 50, r: y2 ? 70 : 65, b: 50, t: 20, pad: 4 },
    xaxis: {
      fixedrange: true, showline: true, zeroline: true,
      tickmode: 'array', tickvals: xs(ticks), ticktext: tickText,
      ticks: 'outside', tickcolor: colors.axes, tickfont: { color: colors.axes },
      range: [xs(ticks)[0], xs(ticks)[ticks.length - 1]],
      gridcolor: colors.grid, zerolinecolor: colors.axes, linecolor: colors.axes,
    },
    yaxis: {
      fixedrange: true, autorange: false, range: yRange,
      showline: true, zeroline: false, ticks: 'outside',
      tickvals: yTicks, ticktext: yTexts,
      tickcolor: colors.axes, tickfont: { color: colors.axes },
      ticksuffix: ySuffix ? ` ${ySuffix}` : '',
      showticksuffix: 'all', showgrid: true, gridcolor: colors.grid, zerolinecolor: colors.axes, linecolor: colors.axes,
      ...(yTitle ? { title: { text: yTitle } } : {}),
    },
    shapes,
    annotations,
    showlegend: false,
    plot_bgcolor: 'rgba(0,0,0,0)',
    paper_bgcolor: 'rgba(0,0,0,0)',
    dragmode: false,
    datarevision: 0,
  };
  if (y2) layout.yaxis2 = y2;
  return layout;
}

export const PLOT_CONFIG = { displayModeBar: false, responsive: true };

export function renderChart(el, chart) {
  if (!el || typeof window === 'undefined' || !window.Plotly) return;
  const { data, layout } = chart;
  if (el.dataset.rendered && window.Plotly.react) {
    window.Plotly.react(el, data, layout, PLOT_CONFIG);
  } else {
    window.Plotly.newPlot(el, data, layout, PLOT_CONFIG);
    el.dataset.rendered = '1';
  }
}

export function purgeChart(el) {
  if (el && typeof window !== 'undefined' && window.Plotly?.purge) {
    try { window.Plotly.purge(el); } catch { /* già rimosso */ }
  }
  if (el) delete el.dataset.rendered;
}

export function resizeChart(el) {
  if (el && typeof window !== 'undefined' && window.Plotly?.Plots?.resize) {
    try { window.Plotly.Plots.resize(el); } catch { /* elemento non ancora disegnato */ }
  }
}
