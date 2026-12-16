// User's personal stations and custom order, persisted in localStorage.
// data.json stays the shared baseline; these preferences are per-browser.

const ORDER_KEY = 'meteo3r.stationOrder';
const CUSTOM_KEY = 'meteo3r.customStations';
const MAX_STATIONS = 200;

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Custom order: array of codes. Unknown codes are harmless (ignored on merge). */
export function getOrder() {
  const order = readJSON(ORDER_KEY, null);
  return Array.isArray(order) ? order.filter((c) => typeof c === 'string') : null;
}

export function setOrder(codes) {
  writeJSON(ORDER_KEY, codes.slice(0, MAX_STATIONS));
}

/** Custom stations added by the user: array of { code, name }. */
export function getCustom() {
  const custom = readJSON(CUSTOM_KEY, null);
  if (!Array.isArray(custom)) return [];
  return custom
    .filter((s) => s && typeof s === 'object' && typeof s.code === 'string')
    .map((s) => ({ code: s.code, name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : s.code }));
}

export function addCustom(code, name) {
  const custom = getCustom();
  if (custom.some((s) => s.code === code)) return { ok: false, error: 'Centralina già presente.' };
  if (custom.length >= MAX_STATIONS) return { ok: false, error: 'Limite di centraline personali raggiunto.' };
  custom.push({ code, name: name || code });
  const saved = writeJSON(CUSTOM_KEY, custom);
  return saved ? { ok: true } : { ok: false, error: 'Impossibile salvare la centralina: spazio del browser esaurito o archiviazione bloccata.' };
}

export function removeCustom(code) {
  const custom = getCustom().filter((s) => s.code !== code);
  writeJSON(CUSTOM_KEY, custom);
}

/**
 * Merge the shared list with the user's custom stations, applying the saved order:
 * ordered codes first (as saved), then anything not in the order (new entries in
 * data.json or customs) preserving their original relative order.
 * @param {Array<{code:string,name:string}>} base stations from data.json
 */
export function mergeStations(base) {
  const customs = getCustom();
  const baseCodes = new Set(base.map((s) => s.code));
  const customExtra = customs.filter((s) => !baseCodes.has(s.code));
  const merged = [...base, ...customExtra];
  const byCode = new Map(merged.map((s) => [s.code, s]));
  const order = getOrder();
  if (!order) return merged;
  const seen = new Set();
  const out = [];
  for (const code of order) {
    const st = byCode.get(code);
    if (st && !seen.has(code)) {
      out.push(st);
      seen.add(code);
    }
  }
  for (const st of merged) {
    if (!seen.has(st.code)) {
      out.push(st);
      seen.add(st.code);
    }
  }
  return out;
}

export function isCustom(code) {
  return getCustom().some((s) => s.code === code);
}
