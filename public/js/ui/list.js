// Left column: station list. Drag to reorder, keyboard-accessible move buttons,
// add/remove personal stations. Order and customs persist via userStations.js.

import { h } from './a11y.js';
import { normalizeCode } from '../stations.js';
import { isCustom } from '../userStations.js';

const DRAG_MIME = 'application/x-station-code';

export function renderList(container, stations, {
  selectedCode = '',
  focusedIndex = 0,
  onSelect,
  onReorder,
  onRemove,
  onAdd,
  banner = null,
} = {}) {
  container.textContent = '';

  container.append(h('p', {
    class: 'list-count',
    text: stations.length ? `${stations.length} centraline` : 'Nessuna centralina',
  }));

  if (banner) container.append(banner);

  // --- add form (personal stations), rendered at the BOTTOM of the list ---
  const renderAddForm = () => {
    if (!onAdd) return;
    const form = h('form', { class: 'add-form', 'aria-label': 'Aggiungi una centralina personale' });
    const codeInput = h('input', {
      type: 'text', class: 'add-input', placeholder: 'Codice, es. PIE_261 o 261',
      'aria-label': 'Codice della centralina', autocomplete: 'off', spellcheck: 'false',
      maxlength: '20',
    });
    const nameInput = h('input', {
      type: 'text', class: 'add-input', placeholder: 'Nome (opzionale)',
      'aria-label': 'Nome della centralina (opzionale)', autocomplete: 'off', maxlength: '40',
    });
    const submit = h('button', { class: 'btn btn-small', type: 'submit', text: 'Aggiungi' });
    const msg = h('p', { class: 'add-msg', role: 'status', 'aria-live': 'polite', text: '' });
    form.append(codeInput, nameInput, submit);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const code = normalizeCode(codeInput.value);
      if (!code) {
        msg.textContent = 'Codice non valido.';
        codeInput.focus();
        return;
      }
      submit.disabled = true;
      msg.textContent = 'Verifica della centralina…';
      let res;
      try {
        res = await onAdd(code, nameInput.value.trim());
      } catch (e) {
        res = { ok: false, error: e?.message || 'Impossibile aggiungere la centralina.' };
      } finally {
        submit.disabled = false;
      }
      msg.textContent = res.ok
        ? 'Centralina aggiunta all\'elenco personale.'
        : (res.error || 'Impossibile aggiungere la centralina.');
      if (res.ok) {
        codeInput.value = '';
        nameInput.value = '';
      }
      codeInput.focus();
    });
    const wrap = h('div', { class: 'add-wrap' });
    wrap.append(
      h('p', { class: 'add-title', text: 'Aggiungi una centralina personale' }),
      form,
      msg,
    );
    container.append(wrap);
  };

  if (!stations.length) {
    container.append(h('div', {
      class: 'list-empty', role: 'status',
      text: 'Nessuna centralina. Aggiungine una con il modulo qui sotto.',
    }));
    renderAddForm();
    return { focusIndex: () => {}, listEl: null };
  }

  const list = h('ul', {
    class: 'station-list', role: 'listbox', tabindex: '0',
    'aria-label': 'Centraline monitorate (trascina o usa i pulsanti per riordinare)',
  });

  stations.forEach((st, i) => {
    const selected = st.code === selectedCode;
    const item = h('li', {
      class: `station-item${selected ? ' selected' : ''}`,
      role: 'option',
      id: `station-${st.code}`,
      'aria-selected': selected ? 'true' : 'false',
      'data-code': st.code,
      'data-index': String(i),
      draggable: 'true',
    });
    item.append(
      h('span', { class: 'drag-handle', 'aria-hidden': 'true', title: 'Trascina per riordinare', text: '⋮⋮' }),
      h('span', { class: 'station-text' },
        h('span', { class: 'station-name', text: st.name }),
        h('span', { class: 'station-code', text: st.code }),
        isCustom(st.code) ? h('span', { class: 'station-custom', text: 'personale' }) : null,
      ),
    );
    if (stations.length > 1) {
      const actions = h('span', { class: 'item-actions' });
      const up = h('button', {
        class: 'btn btn-icon item-btn', type: 'button',
        'aria-label': `Sposta ${st.name} su`, title: 'Sposta su', text: '↑',
      });
      up.disabled = i === 0;
      up.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onReorder?.(i, i - 1, { focus: false });
      });
      const down = h('button', {
        class: 'btn btn-icon item-btn', type: 'button',
        'aria-label': `Sposta ${st.name} giù`, title: 'Sposta giù', text: '↓',
      });
      down.disabled = i === stations.length - 1;
      down.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onReorder?.(i, i + 1, { focus: false });
      });
      actions.append(up, down);
      if (onRemove && isCustom(st.code)) {
        const del = h('button', {
          class: 'btn btn-icon item-btn item-remove', type: 'button',
          'aria-label': `Rimuovi ${st.name} dalle tue centraline`, title: 'Rimuovi', text: '✕',
        });
        del.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onRemove(st.code);
        });
        actions.append(del);
      }
      item.append(actions);
    }
    item.addEventListener('click', () => onSelect?.(st.code, i, { focus: false }));
    list.append(item);
  });

  // --- drag & drop reorder (native HTML5 DnD) ---
  let draggedIdx = null;
  list.addEventListener('dragstart', (ev) => {
    const item = ev.target.closest('.station-item');
    if (!item) return;
    draggedIdx = Number(item.dataset.index);
    item.classList.add('dragging');
    // Dragging is a pointer gesture: drop the keyboard focus highlight so the
    // moved item does not look "active" after the drop.
    keyboardActive = false;
    list.querySelectorAll('.station-item.focused').forEach((el) => el.classList.remove('focused'));
    ev.dataTransfer.setData(DRAG_MIME, item.dataset.code);
    ev.dataTransfer.effectAllowed = 'move';
  });
  list.addEventListener('dragend', () => {
    list.querySelectorAll('.station-item').forEach((el) => el.classList.remove('dragging', 'drop-target'));
    draggedIdx = null;
  });
  list.addEventListener('dragover', (ev) => {
    if (draggedIdx === null) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    const over = ev.target.closest('.station-item');
    list.querySelectorAll('.station-item').forEach((el) => el.classList.toggle('drop-target', el === over));
  });
  list.addEventListener('drop', (ev) => {
    ev.preventDefault();
    const over = ev.target.closest('.station-item');
    list.querySelectorAll('.station-item').forEach((el) => el.classList.remove('drop-target'));
    if (draggedIdx === null || !over) return;
    const overIdx = Number(over.dataset.index);
    if (overIdx !== draggedIdx) onReorder?.(draggedIdx, overIdx, { focus: false });
    draggedIdx = null;
  });

  // --- keyboard navigation (also Alt+↑/↓ to move the focused station) ---
  let focusIdx = Math.max(0, Math.min(focusedIndex, stations.length - 1));
  let keyboardActive = false;
  const applyFocus = () => {
    list.querySelectorAll('.station-item').forEach((el, i) => {
      // The .focused highlight is a keyboard affordance only: hovering or
      // dragging must not leave an item looking active.
      el.classList.toggle('focused', keyboardActive && i === focusIdx);
      if (keyboardActive && i === focusIdx) el.scrollIntoView({ block: 'nearest' });
    });
    const current = stations[focusIdx];
    if (current) list.setAttribute('aria-activedescendant', `station-${current.code}`);
  };

  list.addEventListener('focus', () => {
    keyboardActive = true;
    applyFocus();
  });
  list.addEventListener('blur', () => {
    keyboardActive = false;
    applyFocus();
  });

  list.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' && ev.altKey && focusIdx < stations.length - 1) {
      ev.preventDefault();
      onReorder?.(focusIdx, focusIdx + 1, { focus: true });
      return;
    }
    if (ev.key === 'ArrowUp' && ev.altKey && focusIdx > 0) {
      ev.preventDefault();
      onReorder?.(focusIdx, focusIdx - 1, { focus: true });
      return;
    }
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
        onSelect?.(current.code, focusIdx, { focus: true });
      }
    }
  });

  applyFocus();
  container.append(list);
  renderAddForm();
  return {
    focusIndex(newIndex) {
      focusIdx = Math.max(0, Math.min(newIndex, stations.length - 1));
      applyFocus();
    },
    listEl: list,
  };
}
