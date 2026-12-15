// Reading and validating data.json: a simple list of { code, name }.

export const CODE_RE = /^[A-Za-z]{2,4}_[A-Za-z0-9]{1,10}$/;

/** "261" -> "PIE_261"; "pie_261" -> "PIE_261". Null if invalid. */
export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  let code = raw.trim().toUpperCase();
  if (!code) return null;
  if (!code.includes('_')) code = `PIE_${code}`;
  return CODE_RE.test(code) ? code : null;
}

function errorWithPosition(text, err) {
  const match = /position\s+(\d+)/i.exec(err?.message || '');
  if (!match) return `data.json non è JSON valido: ${err?.message || err}`;
  const pos = Number(match[1]);
  const before = text.slice(0, pos);
  const line = before.split('\n').length;
  const col = pos - before.lastIndexOf('\n');
  return `data.json non è JSON valido (riga ${line}, colonna ${col}): ${err?.message || err}`;
}

/**
 * @param {string} text contents of data.json
 * @returns {{stations: Array<{code:string, name:string}>, warnings: string[], skipped: number, error: string|null}}
 */
export function parseStations(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { stations: [], warnings: [], skipped: 0, error: errorWithPosition(text, e) };
  }
  return validateStationEntries(data);
}

export function validateStationEntries(data) {
  if (!Array.isArray(data)) {
    return { stations: [], warnings: [], skipped: 0, error: 'data.json deve essere un elenco (un array) di centraline.' };
  }
  const stations = [];
  const warnings = [];
  const seen = new Set();
  let skipped = 0;
  data.forEach((entry, i) => {
    const code = entry && typeof entry === 'object' ? normalizeCode(entry.code) : null;
    if (!code) {
      skipped += 1;
      warnings.push(`Voce ${i + 1} ignorata: codice mancante o non valido.`);
      return;
    }
    if (seen.has(code)) {
      skipped += 1;
      warnings.push(`Codice duplicato ignorato: ${code}.`);
      return;
    }
    seen.add(code);
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : code;
    stations.push({ code, name });
  });
  return { stations, warnings, skipped, error: null };
}
