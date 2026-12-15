import { config } from './config.js';

// In-memory cache: one entry per code, expires after ttlMs, at most maxCacheEntries.
const entries = new Map();

export function cacheGet(code) {
  const hit = entries.get(code);
  if (!hit) return null;
  if (Date.now() - hit.fetchedAt > config.ttlMs) return null;
  return hit;
}

export function cacheSet(code, value) {
  entries.delete(code);
  entries.set(code, value);
  while (entries.size > config.maxCacheEntries) {
    entries.delete(entries.keys().next().value);
  }
}

export function cacheDelete(code) {
  entries.delete(code);
}

export function cacheClear() {
  entries.clear();
}

export function cacheSize() {
  return entries.size;
}
