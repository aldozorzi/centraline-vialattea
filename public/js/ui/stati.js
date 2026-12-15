// Stati dell'interfaccia: caricamento, vuoto, errore.

import { h } from './a11y.js';

export function skeletonDetail() {
  const wrap = h('div', { class: 'skeleton', 'aria-busy': 'true', 'aria-label': 'Caricamento centralina' });
  wrap.append(h('div', { class: 'sk sk-title' }));
  wrap.append(h('div', { class: 'sk sk-sub' }));
  const cards = h('div', { class: 'sk-cards' });
  for (let i = 0; i < 3; i += 1) cards.append(h('div', { class: 'sk sk-card' }));
  wrap.append(cards);
  wrap.append(h('div', { class: 'sk sk-chart' }));
  wrap.append(h('div', { class: 'sk sk-chart' }));
  return wrap;
}

export function errorPanel({ message, detail = '', code = '', onRetry = null }) {
  const wrap = h('div', { class: 'panel panel-error', role: 'alert' });
  wrap.append(h('h2', { text: 'Impossibile caricare la centralina' }));
  wrap.append(h('p', { text: message }));
  if (code) wrap.append(h('p', { class: 'panel-code' }, h('code', { text: code })));
  if (detail) wrap.append(h('p', { class: 'panel-detail', text: detail }));
  if (onRetry) {
    wrap.append(h('button', {
      class: 'btn btn-primary', type: 'button', text: 'Riprova',
      onclick: () => onRetry(),
    }));
  }
  return wrap;
}

export function emptyPanel({ code = '', fields = [] } = {}) {
  const wrap = h('div', { class: 'panel panel-empty', role: 'status' });
  wrap.append(h('h2', { text: 'Nessuna misura disponibile' }));
  wrap.append(h('p', { text: 'La centralina non espone le misure richieste (temperatura, pioggia, umidità, vento, neve).' }));
  if (code) wrap.append(h('p', { class: 'panel-code' }, h('code', { text: code })));
  if (fields.length) {
    wrap.append(h('p', { text: `Campi presenti nel file: ${fields.join(', ')}.` }));
  }
  return wrap;
}

export function staleBanner(text) {
  return h('div', { class: 'banner banner-warn', role: 'status', text });
}
