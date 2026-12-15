// Conversioni vento e direzioni cardinali.

const SECTORS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

export function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** km/h -> nodi (kts). 0 resta 0, null/non-numerico resta null. */
export function kmhToKts(value) {
  if (!isFiniteNumber(value)) return null;
  return Math.round(value * 0.54 * 10) / 10;
}

export function convertWind(value, unit) {
  if (!isFiniteNumber(value)) return null;
  return unit === 'kts' ? kmhToKts(value) : value;
}

export function windUnitLabel(unit) {
  return unit === 'kts' ? 'kts' : 'km/h';
}

/** Gradi (0 = nord, senso orario) -> cardinale su 16 settori. */
export function cardinal(degrees) {
  if (!isFiniteNumber(degrees)) return '';
  const norm = ((degrees % 360) + 360) % 360;
  return SECTORS[Math.round(norm / 22.5) % 16];
}

export function formatNumber(value, decimals = 1) {
  if (!isFiniteNumber(value)) return '';
  return value.toFixed(decimals).replace('.', ',').replace(/,0$/, ',0');
}

export function formatValue(value, unit, decimals = 1) {
  if (!isFiniteNumber(value)) return '';
  const n = Number(value.toFixed(decimals));
  const text = String(n).replace('.', ',');
  return unit ? `${text} ${unit}` : text;
}
