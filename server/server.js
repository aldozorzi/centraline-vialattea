import express from 'express';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from './config.js';
import { fetchStation, UpstreamError } from './upstream.js';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(rootDir, 'public');
// data.json vive in public/: su Vercel viene servito statico dalla CDN a /data.json,
// in locale lo serve questa route rileggendo il file a ogni richiesta.
const dataJsonPath = join(publicDir, 'data.json');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // L'elenco: riletto a ogni richiesta, così le modifiche a data.json si vedono subito.
  app.get('/data.json', async (req, res) => {
    try {
      const body = await readFile(dataJsonPath, 'utf8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(body);
    } catch (e) {
      res.status(500).json({ errore: 'Elenco centraline non disponibile', dettaglio: String(e?.message || e), codice: null });
    }
  });

  app.get('/api/stazione/:code', async (req, res) => {
    const started = Date.now();
    try {
      const result = await fetchStation(req.params.code, { refresh: req.query.refresh === '1' });
      res.setHeader('X-Fetch-Time', new Date(result.fetchedAt).toISOString());
      res.setHeader('X-Cache', result.cache);
      res.setHeader('X-Upstream-Url', result.upstreamUrl);
      res.setHeader('X-Response-Ms', String(Date.now() - started));
      // Cache edge 30 minuti per centralina (utile soprattutto sulle funzioni
      // serverless, dove la cache in memoria è effimera). Con ?refresh=1 niente cache.
      if (req.query.refresh === '1') {
        res.setHeader('Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=300');
      }
      res.json(result.json);
    } catch (e) {
      if (e instanceof UpstreamError) {
        res.status(e.status).json({ errore: e.message, dettaglio: e.dettaglio, codice: req.params.code });
      } else {
        res.status(500).json({ errore: 'Errore interno del proxy', dettaglio: String(e?.message || e), codice: req.params.code });
      }
    }
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ errore: 'Endpoint non trovato', dettaglio: req.originalUrl, codice: null });
  });

  app.use(express.static(publicDir, { index: 'index.html', dotfiles: 'deny' }));

  return app;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const app = createApp();
  app.listen(config.port, config.host, () => {
    console.log(`Visualizzatore centraline Meteo 3R: http://${config.host}:${config.port}/`);
    console.log(`Proxy verso: ${config.upstreamBase}`);
  });
}
