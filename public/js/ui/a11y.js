// DOM helpers and data tables as chart alternatives (accessibility).

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Chart data table, always present in the DOM (collapsed in a <details>). */
export function buildDataTable(title, table) {
  const details = h('details', { class: 'data-table' });
  details.append(h('summary', { text: 'Mostra tabella dati' }));
  const wrap = h('div', { class: 'table-wrap' });
  const tableEl = h('table');
  tableEl.append(h('caption', { text: title }));
  const thead = h('thead');
  const headRow = h('tr');
  for (const head of table.headers) headRow.append(h('th', { scope: 'col', text: String(head) }));
  thead.append(headRow);
  const tbody = h('tbody');
  for (const row of table.rows) {
    const tr = h('tr');
    for (const cell of row) tr.append(h('td', { text: cell === '' || cell === null || cell === undefined ? '—' : String(cell) }));
    tbody.append(tr);
  }
  tableEl.append(thead, tbody);
  wrap.append(tableEl);
  details.append(wrap);
  return details;
}

export function titleCase(text) {
  if (!text) return '';
  // Capitalize every word, including after hyphen/apostrophe: "SAUZE D'OULX"
  // -> "Sauze D'Oulx"; already-cased names stay readable ("Clot Della Soma").
  return String(text)
    .toLowerCase()
    .replace(/(^|[\s\-'’(])(\p{L})/gu, (match, sep, letter) => sep + letter.toUpperCase());
}

export function announce(message) {
  const el = document.getElementById('srAnnouncer');
  if (el) el.textContent = message;
}
