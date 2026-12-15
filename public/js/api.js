// Client verso il proxy locale (/api/stazione/...) con cache memoria + sessionStorage.

import { CONFIG, prefs } from './config.js';

const memoryCache = new Map(); // code -> { at, payload }
export let lastFetchInfo = null;

function sessionGet(code) {
  try {
    const raw = sessionStorage.getItem(prefs.cacheKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.payload) return null;
    if (Date.now() - parsed.at > CONFIG.cacheTtlMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sessionSet(code, payload) {
  try {
    sessionStorage.setItem(prefs.cacheKey(code), JSON.stringify({ at: Date.now(), payload }));
  } catch {
    /* quota piena o storage negato: resta la cache in memoria */
  }
}

export function cachePeek(code) {
  const mem = memoryCache.get(code);
  if (mem && Date.now() - mem.at <= CONFIG.cacheTtlMs) return mem.payload;
  const sess = sessionGet(code);
  if (sess) {
    memoryCache.set(code, sess);
    return sess.payload;
  }
  return null;
}

export function cacheStore(code, payload) {
  memoryCache.set(code, { at: Date.now(), payload });
  sessionSet(code, payload);
}

export function cacheInvalidate(code) {
  memoryCache.delete(code);
  try { sessionStorage.removeItem(prefs.cacheKey(code)); } catch { /* noop */ }
}

export class ApiError extends Error {
  constructor(status, errore, dettaglio) {
    super(errore);
    this.status = status;
    this.dettaglio = dettaglio || errore;
  }
}

function userMessageFor(status, dettaglio) {
  if (status === 400) return 'Codice centralina non valido. Verificare data.json.';
  if (status === 404) return 'Centralina non trovata. Verificare il codice in data.json.';
  if (status === 504) return 'Il servizio ARPA ha impiegato troppo tempo a rispondere. Riprova fra poco.';
  if (status === 502) return 'Servizio ARPA non raggiungibile. Riprova fra poco.';
  if (status === 0) return 'Nessuna connessione.';
  return dettaglio || 'Errore di caricamento.';
}

/**
 * Carica il JSON grezzo di una stazione tramite il proxy.
 * @returns {Promise<{payload: object, info: object}>}
 */
export async function loadStationRaw(code, { refresh = false, signal } = {}) {
  const started = performance.now();
  const url = `/api/stazione/${encodeURIComponent(code)}${refresh ? '?refresh=1' : ''}`;
  let res;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    lastFetchInfo = { code, url, status: 0, ms: Math.round(performance.now() - started), error: String(e?.message || e) };
    throw new ApiError(0, userMessageFor(0), String(e?.message || e));
  }
  const ms = Math.round(performance.now() - started);
  const info = {
    code, url, status: res.status, ms,
    cache: res.headers.get('x-cache') || '',
    upstreamUrl: res.headers.get('x-upstream-url') || '',
    fetchTime: res.headers.get('x-fetch-time') || '',
  };
  lastFetchInfo = info;
  if (!res.ok) {
    let body = {};
    try { body = await res.json(); } catch { /* corpo non JSON */ }
    throw new ApiError(res.status, userMessageFor(res.status, body.dettaglio), body.dettaglio || body.errore || '');
  }
  let payload;
  try {
    payload = await res.json();
  } catch (e) {
    throw new ApiError(502, 'Dati non leggibili dal servizio.', String(e?.message || e));
  }
  return { payload, info };
}
