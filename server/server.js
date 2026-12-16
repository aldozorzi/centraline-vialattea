import express from 'express';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from './config.js';
import { fetchStation, UpstreamError } from './upstream.js';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(rootDir, 'public');
// data.json lives in public/: on Vercel it is served statically by the CDN at /data.json,
// locally this route serves it by re-reading the file on every request.
const dataJsonPath = join(publicDir, 'data.json');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  // The list: re-read on every request, so edits to data.json show up immediately.
  app.get('/data.json', async (req, res) => {
    try {
      const body = await readFile(dataJsonPath, 'utf8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(body);
    } catch (e) {
      res.status(500).json({ error: 'Elenco centraline non disponibile', detail: String(e?.message || e), code: null });
    }
  });

  app.get('/api/station/:code', async (req, res) => {
    const started = Date.now();
    try {
      const result = await fetchStation(req.params.code, { refresh: req.query.refresh === '1' });
      res.setHeader('X-Fetch-Time', new Date(result.fetchedAt).toISOString());
      res.setHeader('X-Cache', result.cache);
      res.setHeader('X-Upstream-Url', result.upstreamUrl);
      res.setHeader('X-Response-Ms', String(Date.now() - started));
      // 30-minute edge cache per station (especially useful on serverless functions,
      // where the in-memory cache is ephemeral). No caching with ?refresh=1.
      if (req.query.refresh === '1') {
        res.setHeader('Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=300');
      }
      res.json(result.json);
    } catch (e) {
      // Errors are never cached (an upstream hiccup must not stick at the edge
      // for s-maxage seconds) and never leak stack traces.
      res.setHeader('Cache-Control', 'private, no-store');
      if (e instanceof UpstreamError) {
        res.status(e.status).json({ error: e.message, detail: e.detail, code: req.params.code });
      } else {
        res.status(500).json({ error: 'Errore interno del proxy', detail: String(e?.message || e), code: req.params.code });
      }
    }
  });

  app.use('/api', (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(404).json({ error: 'Endpoint non trovato', detail: req.originalUrl, code: null });
  });

  app.use(express.static(publicDir, { index: 'index.html', dotfiles: 'deny' }));

  return app;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const app = createApp();
  app.listen(config.port, config.host, () => {
    console.log(`Centraline Vialattea: http://${config.host}:${config.port}/`);
    console.log(`Proxy verso: ${config.upstreamBase}`);
  });
}
