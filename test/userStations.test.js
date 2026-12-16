import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory localStorage so the module can be tested in Node.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const {
  getOrder, setOrder, getCustom, addCustom, removeCustom, mergeStations, isCustom,
} = await import('../public/js/userStations.js');

const base = [
  { code: 'PIE_262', name: 'Sestriere' },
  { code: 'PIE_261', name: 'Clot Della Soma' },
  { code: 'PIE_108', name: 'Monte Fraiteve' },
];

beforeEach(() => {
  store.clear();
});

test('order persists and validates', () => {
  assert.equal(getOrder(), null);
  setOrder(['PIE_108', 'PIE_262', 'PIE_261']);
  assert.deepEqual(getOrder(), ['PIE_108', 'PIE_262', 'PIE_261']);
  localStorage.setItem('meteo3r.stationOrder', '{"not":"an array"}');
  assert.equal(getOrder(), null);
  localStorage.setItem('meteo3r.stationOrder', '{broken');
  assert.equal(getOrder(), null);
});

test('custom stations: add, duplicate, remove, isCustom', () => {
  assert.deepEqual(getCustom(), []);
  assert.equal(addCustom('PIE_999', 'Prova').ok, true);
  assert.equal(isCustom('PIE_999'), true);
  assert.deepEqual(getCustom(), [{ code: 'PIE_999', name: 'Prova' }]);
  assert.equal(addCustom('PIE_999', 'Duplicata').ok, false);
  assert.equal(getCustom().length, 1);
  removeCustom('PIE_999');
  assert.equal(isCustom('PIE_999'), false);
  assert.deepEqual(getCustom(), []);
});

test('custom stations tolerate malformed storage', () => {
  localStorage.setItem('meteo3r.customStations', '{oops');
  assert.deepEqual(getCustom(), []);
  localStorage.setItem('meteo3r.customStations', JSON.stringify([{ code: 'PIE_001' }, null, { name: 'x' }]));
  assert.deepEqual(getCustom(), [{ code: 'PIE_001', name: 'PIE_001' }]);
});

test('mergeStations: no preferences keeps data.json order', () => {
  assert.deepEqual(mergeStations(base).map((s) => s.code), ['PIE_262', 'PIE_261', 'PIE_108']);
});

test('mergeStations: saved order wins, unknown codes ignored', () => {
  setOrder(['PIE_108', 'PIE_XXX', 'PIE_262']);
  assert.deepEqual(mergeStations(base).map((s) => s.code), ['PIE_108', 'PIE_262', 'PIE_261']);
});

test('mergeStations: new data.json entries and customs go last, customs never duplicate base', () => {
  setOrder(['PIE_108']);
  addCustom('PIE_999', 'Personale');
  addCustom('PIE_262', 'Duplicato della base');
  const merged = mergeStations(base);
  assert.deepEqual(merged.map((s) => s.code), ['PIE_108', 'PIE_262', 'PIE_261', 'PIE_999']);
  assert.equal(merged.find((s) => s.code === 'PIE_262').name, 'Sestriere', 'base entry wins over custom duplicate');
});
