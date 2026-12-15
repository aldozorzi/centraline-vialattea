// Proxy configuration. The upstream host is hard-coded here: data.json cannot change it.
export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 8080),
  upstreamBase: (process.env.UPSTREAM_BASE_URL || 'https://staticm3r.arpa.piemonte.it/meteo3r_production/misure/').replace(/\/?$/, '/'),
  ttlMs: 30 * 60 * 1000,
  timeoutMs: 15000,
  maxBytes: 5 * 1024 * 1024,
  maxCacheEntries: 50,
  userAgent: 'meteo3r-centraline/1.0 (+https://www.meteo3r.it/)',
};

export const CODE_RE = /^[A-Za-z]{2,4}_[A-Za-z0-9]{1,10}$/;

/** "261" -> "PIE_261"; "pie_261" -> "PIE_261". Returns null if the code is invalid. */
export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  let code = raw.trim().toUpperCase();
  if (!code) return null;
  if (!code.includes('_')) code = `PIE_${code}`;
  return CODE_RE.test(code) ? code : null;
}
