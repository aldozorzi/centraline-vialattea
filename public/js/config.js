// Impostazioni dell'app. Non stanno in data.json: data.json è solo l'elenco.
export const CONFIG = {
  refreshSeconds: 1800,
  cacheTtlMs: 1800 * 1000,
  defaultPeriod: 'tutto',
  windUnit: 'km/h',
  staleAfterMs: 2 * 60 * 60 * 1000,
};

const KEYS = {
  lastStation: 'meteo3r.ultimaStazione',
  windUnit: 'meteo3r.unitaVento',
  period: 'meteo3r.periodo',
  theme: 'meteo3r.tema',
  cachePrefix: 'meteo3r.cache.',
};

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage non disponibile: la preferenza vale solo per la sessione */
  }
}

export const prefs = {
  lastStation: () => read(KEYS.lastStation, null),
  setLastStation: (code) => write(KEYS.lastStation, code),
  windUnit: () => {
    const v = read(KEYS.windUnit, CONFIG.windUnit);
    return v === 'kts' ? 'kts' : 'km/h';
  },
  setWindUnit: (unit) => write(KEYS.windUnit, unit === 'kts' ? 'kts' : 'km/h'),
  period: () => {
    const v = read(KEYS.period, CONFIG.defaultPeriod);
    return ['tutto', '48', '24'].includes(v) ? v : CONFIG.defaultPeriod;
  },
  setPeriod: (period) => write(KEYS.period, period),
  theme: () => {
    const v = read(KEYS.theme, 'auto');
    return ['chiaro', 'scuro', 'auto'].includes(v) ? v : 'auto';
  },
  setTheme: (theme) => write(KEYS.theme, theme),
  cacheKey: (code) => `${KEYS.cachePrefix}${code}`,
};
