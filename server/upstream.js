import { config, normalizeCode } from './config.js';
import { cacheGet, cacheSet, cacheDelete } from './cache.js';

const inFlight = new Map();

export class UpstreamError extends Error {
  constructor(status, message, dettaglio) {
    super(message);
    this.status = status;
    this.dettaglio = dettaglio || message;
  }
}

export function upstreamUrl(code) {
  return `${config.upstreamBase}misure_${code}.json`;
}

async function readLimitedText(res) {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > config.maxBytes) {
    throw new UpstreamError(502, 'Risposta upstream troppo grande', `Content-Length ${declared}`);
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength > config.maxBytes) {
    throw new UpstreamError(502, 'Risposta upstream troppo grande', `${buf.byteLength} byte`);
  }
  return new TextDecoder('utf-8').decode(buf);
}

async function fetchUpstream(code, { refresh = false } = {}) {
  const url = upstreamUrl(code);
  const cached = refresh ? null : cacheGet(code);
  if (cached) {
    return { body: cached.body, json: cached.json, cache: 'HIT', fetchedAt: cached.fetchedAt, upstreamUrl: url };
  }
  if (inFlight.has(code)) return inFlight.get(code);

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const headers = { 'User-Agent': config.userAgent, Accept: 'application/json' };
      const prev = cacheGet(code);
      const stale = refresh ? prev : null;
      if (stale?.etag) headers['If-None-Match'] = stale.etag;
      if (stale?.lastModified) headers['If-Modified-Since'] = stale.lastModified;

      const res = await fetch(url, { headers, signal: controller.signal, redirect: 'follow' });
      if (res.status === 404) {
        throw new UpstreamError(404, 'Centralina non trovata', `Upstream 404 per ${code}`);
      }
      if (res.status === 304 && stale) {
        return { body: stale.body, json: stale.json, cache: 'HIT', fetchedAt: stale.fetchedAt, upstreamUrl: url };
      }
      if (!res.ok) {
        throw new UpstreamError(502, 'Servizio ARPA non raggiungibile', `Upstream HTTP ${res.status} per ${code}`);
      }
      const contentType = res.headers.get('content-type') || '';
      const text = await readLimitedText(res);
      let json;
      try {
        json = JSON.parse(text);
      } catch (e) {
        throw new UpstreamError(502, 'Risposta non valida dal servizio', `JSON non parsabile (${contentType}): ${e.message}`);
      }
      const now = Date.now();
      cacheSet(code, {
        body: text,
        json,
        fetchedAt: now,
        etag: res.headers.get('etag') || null,
        lastModified: res.headers.get('last-modified') || null,
        upstreamUrl: url,
      });
      return { body: text, json, cache: 'MISS', fetchedAt: now, upstreamUrl: url };
    } catch (e) {
      if (e instanceof UpstreamError) throw e;
      if (e?.name === 'AbortError') {
        throw new UpstreamError(504, 'Il servizio ARPA ha impiegato troppo tempo a rispondere', `Timeout ${config.timeoutMs} ms per ${code}`);
      }
      throw new UpstreamError(502, 'Servizio ARPA non raggiungibile', String(e?.message || e));
    } finally {
      clearTimeout(timer);
      inFlight.delete(code);
    }
  })();

  inFlight.set(code, promise);
  return promise;
}

/**
 * Scarica (o serve dalla cache) il JSON di una stazione.
 * @returns {Promise<{json:object, cache:string, fetchedAt:number, upstreamUrl:string, code:string}>}
 */
export async function fetchStation(rawCode, opts = {}) {
  const code = normalizeCode(rawCode);
  if (!code) throw new UpstreamError(400, 'Codice centralina non valido', String(rawCode));
  if (opts.refresh) cacheDelete(code);
  const r = await fetchUpstream(code, opts);
  return { ...r, code };
}
