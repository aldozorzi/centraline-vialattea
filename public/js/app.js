// Applicazione: elenco a sinistra, stazione e grafici a destra.

import { CONFIG, prefs } from './config.js';
import { parseStations, normalizeCode } from './stations.js';
import { normalizeStation, nowWallMs, formatWall } from './model.js';
import { computeAvailability, anyChartAvailable } from './availability.js';
import { PERIODS, PERIOD_LABELS } from './periods.js';
import { windUnitLabel } from './units.js';
import { loadStationRaw, cachePeek, cacheStore, cacheInvalidate, lastFetchInfo } from './api.js';
import { renderList } from './ui/lista.js';
import { buildHeader, buildSummary } from './ui/dettaglio.js';
import { skeletonDetail, errorPanel, emptyPanel, staleBanner } from './ui/stati.js';
import { h, buildDataTable, titleCase, announce } from './ui/a11y.js';
import { renderChart, purgeChart, resizeChart } from './charts.js';
import * as temperatura from './charts/temperatura.js';
import * as pioggia from './charts/pioggia.js';
import * as umidita from './charts/umidita.js';
import * as vento from './charts/vento.js';
import * as neve from './charts/neve.js';

// Ordine di presentazione: temperatura, neve, poi gli altri.
const CHARTS = [temperatura, neve, pioggia, umidita, vento];
const DEBUG = new URLSearchParams(location.search).has('debug');

const els = {
  listContainer: document.getElementById('listContainer'),
  detailContent: document.getElementById('detailContent'),
  detail: document.getElementById('detail'),
  menuBtn: document.getElementById('menuBtn'),
  scrim: document.getElementById('sidebarScrim'),
  themeBtn: document.getElementById('themeBtn'),
  refreshBtn: document.getElementById('refreshBtn'),
  infoBtn: document.getElementById('infoBtn'),
  infoDialog: document.getElementById('infoDialog'),
  expandDialog: document.getElementById('expandDialog'),
  expandTitle: document.getElementById('expandTitle'),
  expandPlot: document.getElementById('expandPlot'),
  expandTable: document.getElementById('expandTable'),
  reloadListBtn: document.getElementById('reloadListBtn'),
  debugPanel: document.getElementById('debugPanel'),
};

const state = {
  stations: [],
  selectedCode: null,
  focusedIndex: 0,
  station: null,
  avail: null,
  windUnit: prefs.windUnit(),
  periods: {}, // key -> periodo scelto per quel grafico
  generation: 0,
  abort: null,
  refreshTimer: null,
  lastFetchAt: 0,
  listController: null,
  resizeObserver: null,
};

function isDark() {
  const theme = prefs.theme();
  if (theme === 'scuro') return true;
  if (theme === 'chiaro') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
}

function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'chiaro';
  const label = { chiaro: 'Tema: chiaro', scuro: 'Tema: scuro', auto: 'Tema: automatico' }[prefs.theme()];
  els.themeBtn.textContent = label;
}

function defaultPeriod() {
  const saved = prefs.period();
  return PERIODS.includes(saved) ? saved : CONFIG.defaultPeriod;
}

// ---------------- debug ----------------
function renderDebug(extra = {}) {
  if (!DEBUG) return;
  const s = state.station;
  const lines = [];
  lines.push(`Stazione: ${state.selectedCode || '—'}`);
  const info = lastFetchInfo;
  if (info) {
    lines.push(`URL: ${info.url}`);
    lines.push(`Stato: ${info.status} · ${info.ms} ms · cache ${info.cache || 'n/d'}`);
    if (info.upstreamUrl) lines.push(`Upstream: ${info.upstreamUrl}`);
    if (info.error) lines.push(`Errore: ${info.error}`);
  }
  if (s) {
    lines.push(`Istanti: ${s.times.length}${s.primoIstante ? ` (${formatWall(s.primoIstante)} → ${formatWall(s.ultimoIstante)})` : ''}`);
    for (const [key, series] of Object.entries(s.serie)) {
      lines.push(`${key}: ${series.validi} validi${series.min !== null ? `, min ${series.min}, max ${series.max}` : ''}`);
    }
    if (s.avvisi?.length) lines.push(`Avvisi:\n- ${s.avvisi.join('\n- ')}`);
  }
  if (extra.message) lines.push(extra.message);
  els.debugPanel.hidden = false;
  els.debugPanel.textContent = '';
  els.debugPanel.append(h('h2', { text: 'Debug' }), h('pre', { text: lines.join('\n') }));
}

// ---------------- elenco ----------------
async function loadStations() {
  let result;
  try {
    const res = await fetch('/data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    result = parseStations(await res.text());
  } catch (e) {
    result = { stations: [], warnings: [], skipped: 0, error: `Impossibile leggere data.json: ${e?.message || e}` };
  }

  state.stations = result.stations;

  let banner = null;
  if (result.error) {
    banner = h('div', { class: 'banner banner-warn', role: 'alert', text: result.error });
  } else if (result.skipped > 0) {
    banner = h('div', {
      class: 'banner banner-warn', role: 'status',
      text: `${result.skipped} ${result.skipped === 1 ? 'voce ignorata' : 'voci ignorate'} in data.json.`,
    });
  }

  const initial = resolveInitialCode();
  state.listController = renderList(els.listContainer, state.stations, {
    selectedCode: state.selectedCode || initial || '',
    focusedIndex: state.focusedIndex,
    banner,
    onSelect: (code, index) => {
      state.focusedIndex = index;
      selectStation(code);
    },
  });

  if (state.stations.length) {
    const def = initial && state.stations.some((s) => s.codice === initial) ? initial : state.stations[0].codice;
    if (!state.selectedCode || !state.stations.some((s) => s.codice === state.selectedCode)) {
      selectStation(def);
    }
  } else {
    purgeCharts();
    els.detailContent.textContent = '';
    els.detailContent.append(emptyPanel({ fields: [] }));
    els.detailContent.setAttribute('aria-busy', 'false');
  }
  renderDebug(result.error ? { message: result.error } : {});
}

function resolveInitialCode() {
  const fromHash = normalizeCode(decodeURIComponent(location.hash.replace(/^#/, '')));
  if (fromHash) return fromHash;
  const last = prefs.lastStation();
  return last ? normalizeCode(last) : null;
}

function refreshListSelection() {
  state.listController = renderList(els.listContainer, state.stations, {
    selectedCode: state.selectedCode || '',
    focusedIndex: state.focusedIndex,
    onSelect: (code, index) => {
      state.focusedIndex = index;
      selectStation(code);
    },
  });
}

// ---------------- selezione / caricamento ----------------
function selectStation(code) {
  const normalized = normalizeCode(code);
  if (!normalized) return;
  state.selectedCode = normalized;
  state.focusedIndex = Math.max(0, state.stations.findIndex((s) => s.codice === normalized));
  prefs.setLastStation(normalized);
  if (location.hash !== `#${normalized}`) {
    history.replaceState(null, '', `#${normalized}`);
  }
  refreshListSelection();
  document.body.classList.remove('sidebar-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  els.scrim.hidden = true;
  loadStation(normalized, { refresh: false });
}

async function loadStation(code, { refresh = false } = {}) {
  const generation = ++state.generation;
  state.abort?.abort();
  const controller = new AbortController();
  state.abort = controller;

  purgeCharts();
  els.detailContent.textContent = '';
  els.detailContent.append(skeletonDetail());
  els.detailContent.setAttribute('aria-busy', 'true');

  const entry = state.stations.find((s) => s.codice === code);
  try {
    let payload = refresh ? null : cachePeek(code);
    if (!payload) {
      const { payload: fetched } = await loadStationRaw(code, { refresh, signal: controller.signal });
      payload = fetched;
      cacheStore(code, payload);
    }
    if (generation !== state.generation) return;

    const station = normalizeStation(payload, {
      requestedCode: code,
      fallbackName: entry?.nome || '',
      nowMs: nowWallMs(),
    });
    state.station = station;
    state.avail = computeAvailability(station);
    state.lastFetchAt = Date.now();
    renderDetail(station, state.avail);
    announce(`${titleCase(station.nome)} caricata`);
    scheduleRefresh();
    renderDebug();
  } catch (e) {
    if (e?.name === 'AbortError' || generation !== state.generation) return;
    purgeCharts();
    els.detailContent.textContent = '';
    const isNetwork = e?.status === 0;
    els.detailContent.append(errorPanel({
      message: e?.message || 'Errore di caricamento.',
      detail: isNetwork ? '' : (e?.dettaglio || ''),
      code,
      onRetry: () => { cacheInvalidate(code); loadStation(code, { refresh: true }); },
    }));
    els.detailContent.setAttribute('aria-busy', 'false');
    renderDebug({ message: `Errore: ${e?.message || e}` });
  }
}

function scheduleRefresh() {
  clearInterval(state.refreshTimer);
  if (!CONFIG.refreshSeconds) return;
  state.refreshTimer = setInterval(() => {
    if (document.hidden || !state.selectedCode) return;
    cacheInvalidate(state.selectedCode);
    loadStation(state.selectedCode, { refresh: true });
  }, CONFIG.refreshSeconds * 1000);
}

// ---------------- dettaglio e grafici ----------------
function purgeCharts() {
  state.resizeObserver?.disconnect();
  state.resizeObserver = null;
  document.querySelectorAll('.chart-plot').forEach((el) => purgeChart(el));
  purgeChart(els.expandPlot);
  els.expandPlot.textContent = '';
  els.expandTable.textContent = '';
}

function renderDetail(station, avail) {
  purgeCharts();
  const wrap = h('div');
  wrap.append(buildHeader(station, avail, { nowMs: nowWallMs() }));

  if (station.freschezza?.inRitardo && station.freschezza.ultimoDato) {
    wrap.append(staleBanner(`Ultimo dato disponibile: ${formatWall(station.freschezza.ultimoDato)}.`));
  }

  const summaryHost = h('div', { id: 'summaryHost' });
  const refreshSummary = () => {
    summaryHost.textContent = '';
    const summary = buildSummary(station, { nowMs: nowWallMs(), windUnit: state.windUnit });
    if (summary) summaryHost.append(summary);
  };
  refreshSummary();
  wrap.append(summaryHost);

  if (!anyChartAvailable(avail)) {
    wrap.append(emptyPanel({ code: station.codice, fields: station.rawKeys }));
    els.detailContent.textContent = '';
    els.detailContent.append(wrap);
    els.detailContent.setAttribute('aria-busy', 'false');
    return;
  }

  const chartsHost = h('div', { id: 'chartsHost' });
  wrap.append(chartsHost);

  for (const mod of CHARTS) {
    if (!avail[mod.KEY]?.available) continue;
    chartsHost.append(buildChartCard(mod, station, { refreshSummary }));
  }

  els.detailContent.textContent = '';
  els.detailContent.append(wrap);
  els.detailContent.setAttribute('aria-busy', 'false');

  // Disegna dopo l'inserimento nel DOM: serve la larghezza reale del contenitore.
  requestAnimationFrame(() => {
    for (const mod of CHARTS) {
      if (!avail[mod.KEY]?.available) continue;
      drawChart(mod.KEY, station);
    }
  });
}

function chartOptions() {
  return { nowMs: nowWallMs(), dark: isDark(), windUnit: state.windUnit };
}

function findChartModule(key) {
  return CHARTS.find((m) => m.KEY === key);
}

export function drawChart(key, station = state.station) {
  const mod = findChartModule(key);
  const plotEl = document.querySelector(`[data-chart="${key}"] .chart-plot`);
  if (!mod || !plotEl || !station) return null;
  const period = state.periods[key] || defaultPeriod();
  const chart = mod.build(station, period, chartOptions());
  if (chart.warnings?.length) renderDebug({ message: chart.warnings.join('\n') });

  plotEl.style.height = window.innerWidth < 768 ? '220px' : '280px';
  renderChart(plotEl, chart);

  const unitEl = document.querySelector(`[data-chart="${key}"] .chart-unit`);
  if (unitEl) unitEl.textContent = chart.unit ? `(${chart.unit})` : '';
  const titleEl = document.querySelector(`[data-chart="${key}"] .chart-title`);
  if (titleEl) titleEl.textContent = mod.TITLE + (chart.titleSuffix || '');

  const legendEl = document.querySelector(`[data-chart="${key}"] .legend`);
  if (legendEl) {
    legendEl.textContent = '';
    for (const item of chart.legend || []) {
      const sw = h('span', { class: `legend-swatch${item.style === 'marker' ? ' marker' : ''}` });
      sw.style.borderColor = item.color;
      if (item.style !== 'marker') sw.style.color = item.color;
      legendEl.append(h('span', { class: 'legend-item' }, sw, h('span', { text: item.label })));
    }
    legendEl.hidden = !chart.legend?.length;
  }

  const tableHost = document.querySelector(`[data-chart="${key}"] .chart-table-host`);
  if (tableHost) {
    tableHost.textContent = '';
    tableHost.append(buildDataTable(`${mod.TITLE} — ${station.nome}`, chart.table));
  }

  if (state.resizeObserver) state.resizeObserver.disconnect();
  if (window.ResizeObserver) {
    state.resizeObserver = new ResizeObserver(() => resizeChart(plotEl));
    state.resizeObserver.observe(plotEl);
  }
  plotEl.dataset.buildKey = key;
  return chart;
}

function buildChartCard(mod, station, { refreshSummary }) {
  const section = h('section', { class: 'chart-card', 'data-chart': mod.KEY, 'aria-label': mod.TITLE });
  const head = h('div', { class: 'chart-head' });
  head.append(h('h3', { class: 'chart-title', text: mod.TITLE }));
  head.append(h('span', { class: 'chart-unit', text: mod.UNIT === 'km/h' ? '' : `(${mod.UNIT})` }));
  head.append(h('span', { class: 'spacer' }));

  const currentPeriod = state.periods[mod.KEY] || defaultPeriod();
  const segment = h('div', { class: 'segment', role: 'radiogroup', 'aria-label': `Periodo ${mod.TITLE}` });
  for (const period of PERIODS) {
    const label = h('label');
    const input = h('input', { type: 'radio', name: `period-${mod.KEY}`, value: period });
    if (period === currentPeriod) input.checked = true;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      state.periods[mod.KEY] = period;
      prefs.setPeriod(period);
      drawChart(mod.KEY, station);
    });
    label.append(input, h('span', { text: PERIOD_LABELS[period] }));
    segment.append(label);
  }
  head.append(segment);

  if (mod.KEY === 'vento') {
    const toggle = h('label', { class: 'wind-toggle' });
    const input = h('input', { type: 'checkbox', 'aria-label': 'Unità di misura del vento: nodi se attivo' });
    input.checked = state.windUnit === 'kts';
    input.addEventListener('change', () => {
      state.windUnit = input.checked ? 'kts' : 'km/h';
      prefs.setWindUnit(state.windUnit);
      drawChart('vento', station);
      refreshSummary();
    });
    toggle.append(
      h('span', { text: 'km/h' }),
      h('span', { class: 'switch' }, input, h('span', { class: 'track' })),
      h('span', { text: 'kts' }),
    );
    head.append(toggle);
  }

  const expandBtn = h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Espandi grafico ${mod.TITLE}`, text: '⤢' });
  expandBtn.addEventListener('click', () => openExpand(mod, station));
  head.append(expandBtn);

  section.append(head);
  section.append(h('div', { class: 'chart-plot', 'aria-label': `Grafico ${mod.TITLE}` }));
  section.append(h('div', { class: 'legend' }));
  section.append(h('div', { class: 'chart-table-host' }));
  return section;
}

function openExpand(mod, station) {
  const chart = drawChart(mod.KEY, station) || mod.build(station, state.periods[mod.KEY] || defaultPeriod(), chartOptions());
  els.expandTitle.textContent = `${mod.TITLE}${chart.titleSuffix || ''} — ${station.nome}`;
  purgeChart(els.expandPlot);
  els.expandPlot.textContent = '';
  els.expandTable.textContent = '';
  els.expandTable.append(buildDataTable(els.expandTitle.textContent, chart.table));
  if (typeof els.expandDialog.showModal === 'function') els.expandDialog.showModal();
  else els.expandDialog.setAttribute('open', '');
  // Disegno dopo l'apertura: da dialog nascosto Plotly misurerebbe una larghezza sbagliata.
  const cloned = JSON.parse(JSON.stringify(chart));
  cloned.layout.height = Math.min(window.innerHeight * 0.62, 560);
  renderChart(els.expandPlot, cloned);
  resizeChart(els.expandPlot);
}

// ---------------- eventi globali ----------------
els.refreshBtn.addEventListener('click', () => {
  if (!state.selectedCode) return;
  cacheInvalidate(state.selectedCode);
  loadStation(state.selectedCode, { refresh: true });
});

els.themeBtn.addEventListener('click', () => {
  const order = ['auto', 'chiaro', 'scuro'];
  const next = order[(order.indexOf(prefs.theme()) + 1) % order.length];
  prefs.setTheme(next);
  applyTheme();
  if (state.station) {
    for (const mod of CHARTS) if (state.avail?.[mod.KEY]?.available) drawChart(mod.KEY, state.station);
  }
});

els.infoBtn.addEventListener('click', () => {
  if (typeof els.infoDialog.showModal === 'function') els.infoDialog.showModal();
  else els.infoDialog.setAttribute('open', '');
});

els.reloadListBtn.addEventListener('click', loadStations);

document.getElementById('closeSidebarBtn')?.addEventListener('click', () => {
  document.body.classList.remove('sidebar-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  els.scrim.hidden = true;
  els.menuBtn.focus();
});

els.menuBtn.addEventListener('click', () => {
  const open = document.body.classList.toggle('sidebar-open');
  els.menuBtn.setAttribute('aria-expanded', String(open));
  els.scrim.hidden = !open;
  if (open) els.listContainer.querySelector('.station-list')?.focus();
});

els.scrim.addEventListener('click', () => {
  document.body.classList.remove('sidebar-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  els.scrim.hidden = true;
});

els.expandDialog.addEventListener('close', () => purgeChart(els.expandPlot));

window.addEventListener('hashchange', () => {
  const code = resolveInitialCode();
  if (code && code !== state.selectedCode && state.stations.some((s) => s.codice === code)) {
    selectStation(code);
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.selectedCode && Date.now() - state.lastFetchAt > CONFIG.cacheTtlMs) {
    cacheInvalidate(state.selectedCode);
    loadStation(state.selectedCode, { refresh: true });
  }
});

// ---------------- avvio ----------------
applyTheme();
loadStations();
