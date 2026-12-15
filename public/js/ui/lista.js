// Colonna sinistra: elenco delle centraline in data.json, nell'ordine del file.

import { h } from './a11y.js';

export function renderList(container, stations, { selectedCode = '', focusedIndex = 0, onSelect, banner = null } = {}) {
  container.textContent = '';

  container.append(h('p', {
    class: 'list-count',
    text: stations.length ? `${stations.length} centraline` : 'Nessuna centralina',
  }));

  if (banner) container.append(banner);

  if (!stations.length) {
    container.append(h('div', {
      class: 'list-empty', role: 'status',
      text: 'Nessuna centralina in data.json. Aggiungine una.',
    }));
    return { focusIndex: () => {} };
  }

  const list = h('ul', {
    class: 'station-list', role: 'listbox', tabindex: '0',
    'aria-label': 'Centraline monitorate',
  });

  stations.forEach((st, i) => {
    const selected = st.codice === selectedCode;
    const item = h('li', {
      class: `station-item${selected ? ' selected' : ''}`,
      role: 'option',
      id: `station-${st.codice}`,
      'aria-selected': selected ? 'true' : 'false',
      'data-code': st.codice,
      'data-index': String(i),
    });
    item.append(
      h('span', { class: 'station-name', text: st.nome }),
      h('span', { class: 'station-code', text: st.codice }),
    );
    item.addEventListener('click', () => onSelect?.(st.codice, i, { focus: false }));
    list.append(item);
  });

  let focusIdx = Math.max(0, Math.min(focusedIndex, stations.length - 1));
  const applyFocus = () => {
    list.querySelectorAll('.station-item').forEach((el, i) => {
      el.classList.toggle('focused', i === focusIdx);
      if (i === focusIdx) el.scrollIntoView({ block: 'nearest' });
    });
    const current = stations[focusIdx];
    if (current) list.setAttribute('aria-activedescendant', `station-${current.codice}`);
  };

  list.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      focusIdx = Math.min(stations.length - 1, focusIdx + 1);
      applyFocus();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      focusIdx = Math.max(0, focusIdx - 1);
      applyFocus();
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      focusIdx = 0;
      applyFocus();
    } else if (ev.key === 'End') {
      ev.preventDefault();
      focusIdx = stations.length - 1;
      applyFocus();
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      const current = stations[focusIdx];
      if (current) {
        ev.preventDefault();
        onSelect?.(current.codice, focusIdx, { focus: true });
      }
    }
  });

  applyFocus();
  container.append(list);
  return {
    focusIndex(newIndex) {
      focusIdx = Math.max(0, Math.min(newIndex, stations.length - 1));
      applyFocus();
    },
    listEl: list,
  };
}
