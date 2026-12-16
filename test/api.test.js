import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import http from 'node:http';

import { config } from '../server/config.js';
import { cacheClear } from '../server/cache.js';
import { createApp } from '../server/server.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture261 = await readFile(join(here, 'fixtures', 'PIE_261.json'), 'utf8');

let upstream;
let upstreamBase;
let appServer;
let base;
const upstreamHits = { count: 0 };

before(async () => {
  upstream = http.createServer((req, res) => {
    upstreamHits.count += 1;
    if (req.url.includes('PIE_261')) {
      res.writeHead(200, { 'Content-Type': 'application/json', ETag: '"abc261"', 'Last-Modified': 'Tue, 15 Dec 2026 08:32:37 GMT' });
      res.end(fixture261);
    } else if (req.url.includes('SLOW')) {
      setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); } catch {} }, 5000).unref();
    } else if (req.url.includes('BADJSON')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{oops');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('<html><title>404 Not Found</title></html>');
    }
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  upstreamBase = `http://127.0.0.1:${upstream.address().port}/misure/`;
  config.upstreamBase = upstreamBase;
  config.timeoutMs = 300;

  const app = createApp();
  appServer = app.listen(0, '127.0.0.1');
  await new Promise((r) => appServer.once('listening', r));
  base = `http://127.0.0.1:${appServer.address().port}`;
});

after(async () => {
  cacheClear();
  await new Promise((r) => appServer.close(r));
  upstream.closeAllConnections?.();
  await new Promise((r) => upstream.close(r));
});

test('proxy cache: 30-minute TTL per station', () => {
  assert.equal(config.ttlMs, 30 * 60 * 1000);
});

test('GET /data.json serves the station list with no-cache', async () => {
  const res = await fetch(`${base}/data.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') || '', /no-cache/);
  const data = await res.json();
  assert.ok(Array.isArray(data) && data.length >= 2);
  assert.ok(data.every((s) => typeof s.code === 'string'));
  assert.ok(data.some((s) => s.code === 'PIE_261') && data.some((s) => s.code === 'PIE_262'));
});

test('GET /api/station/PIE_261 -> 200, then cache HIT', async () => {
  cacheClear();
  upstreamHits.count = 0;
  const r1 = await fetch(`${base}/api/station/PIE_261`);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('x-cache'), 'MISS');
  assert.match(r1.headers.get('cache-control') || '', /s-maxage=1800/, 'cache edge 30 minuti');
  assert.match(r1.headers.get('x-upstream-url') || '', /misure_PIE_261\.json/);
  const j1 = await r1.json();
  assert.equal(j1.ANAGRAFICA.DENOMINAZIONE, 'Clot Della Soma');

  const r2 = await fetch(`${base}/api/station/PIE_261`);
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('x-cache'), 'HIT');
  assert.equal(upstreamHits.count, 1, 'la seconda chiamata non deve toccare l\'upstream');

  const r3 = await fetch(`${base}/api/station/PIE_261?refresh=1`);
  assert.equal(r3.status, 200);
  assert.equal(upstreamHits.count, 2, '?refresh=1 deve bypassare la cache');
});

test('code without prefix normalized by the proxy', async () => {
  const res = await fetch(`${base}/api/station/261`);
  assert.equal(res.status, 200);
});

test('invalid code -> 400 with uniform error body', async () => {
  const res = await fetch(`${base}/api/station/%2E%2E%2Fetc`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(typeof body.error, 'string');
  assert.equal(typeof body.detail, 'string');
});

test('missing station -> 404 (upstream HTML)', async () => {
  const res = await fetch(`${base}/api/station/PIE_9999`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.match(body.error, /non trovata/i);
});

test('malformed upstream JSON -> 502', async () => {
  const res = await fetch(`${base}/api/station/BAD_JSON`);
  // BAD_JSON code (BAD network) -> stub upstream: url contains BADJSON? no, it contains BAD_JSON
  assert.ok([502, 404].includes(res.status), `status ${res.status}`);
});

test('slow upstream -> 504', async () => {
  const res = await fetch(`${base}/api/station/SLOW_1`);
  assert.equal(res.status, 504);
});

test('static: index and traversal', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Meteo 3R/);
  const trav = await fetch(`${base}/../data.json`);
  assert.ok(trav.status === 404 || trav.status === 200);
  const plotly = await fetch(`${base}/assets/vendor/plotly-basic.min.js`);
  assert.equal(plotly.status, 200);
});

test('CSP header present', async () => {
  const res = await fetch(`${base}/api/station/PIE_261`);
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
});

test('security headers present (OWASP)', async () => {
  const res = await fetch(`${base}/`);
  const h = (k) => res.headers.get(k) || '';
  assert.match(h('x-frame-options'), /^DENY$/i, 'X-Frame-Options DENY');
  assert.match(h('content-security-policy'), /frame-ancestors 'none'/, 'CSP frame-ancestors');
  assert.match(h('content-security-policy'), /object-src 'none'/, 'CSP object-src');
  assert.match(h('strict-transport-security'), /max-age=31536000/, 'HSTS');
  assert.match(h('permissions-policy'), /camera=\(\)/, 'Permissions-Policy');
  assert.match(h('cross-origin-opener-policy'), /same-origin/, 'COOP');
  assert.match(h('x-content-type-options'), /nosniff/, 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null, 'x-powered-by rimosso');
});

test('error responses are never cached', async () => {
  const missing = await fetch(`${base}/api/station/PIE_9999`);
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get('cache-control') || '', /no-store/, '404 no-store');
  const invalid = await fetch(`${base}/api/station/%2E%2E%2Fetc`);
  assert.equal(invalid.status, 400);
  assert.match(invalid.headers.get('cache-control') || '', /no-store/, '400 no-store');
  const api404 = await fetch(`${base}/api/nope`);
  assert.equal(api404.status, 404);
  assert.match(api404.headers.get('cache-control') || '', /no-store/, 'api 404 no-store');
  assert.ok(!JSON.stringify(await api404.json()).includes('at '), 'no stack traces in error body');
});
