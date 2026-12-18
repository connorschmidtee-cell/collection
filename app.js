import { exportBackup, parseBackup } from './lib/backup.js';
import {
  IMPORT_FIELDS,
  applySavedMapping,
  extraFeeHeaders,
  itemsToCsv,
  parseCsv,
  rowsToItems,
} from './lib/csv.js';
import { addItems, commitItem, deleteItem, loadState, openDatabase, replaceAll, saveCategories } from './lib/db.js';
import {
  PLATFORMS,
  STATUS_OPTIONS,
  filterItems,
  formatDate,
  itemNetCents,
  normalizeItem,
  sortCategories,
  sortItems,
  statusLabel,
  summarize,
} from './lib/items.js';
import { formatMoney, formatPlain, parseMoney } from './lib/money.js';

const THEME_KEY = 'collection-theme';
const PREF_KEY = 'collection-ui';
const MAP_KEY = 'collection-csv-map';
const FLAG_KEY = 'collection-csv-flags';
const SORTS = ['updated', 'name', 'purchaseDate', 'purchasePrice', 'targetPrice', 'profit'];

const state = {
  items: [],
  categories: [],
  tab: 'keeper',
  category: 'all',
  sort: 'updated',
  query: '',
};

let dbPromise;
let editingId = null;
let csvParsed = null;
let toastTimer = 0;

function $(id) {
  return document.getElementById(id);
}

function database() {
  if (!dbPromise) dbPromise = openDatabase();
  return dbPromise;
}

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of children || []) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.hidden = true;
  }, 2800);
}

function storedTheme() {
  try {
    const pref = localStorage.getItem(THEME_KEY) || 'system';
    return pref === 'light' || pref === 'dark' ? pref : 'system';
  } catch {
    return 'system';
  }
}

function applyTheme(pref) {
  const dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.setAttribute('data-theme-pref', pref);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  const label = pref === 'light' ? 'Light' : pref === 'dark' ? 'Dark' : 'Auto';
  const button = $('theme-btn');
  button.textContent = label;
  button.setAttribute('aria-label', `Theme: ${label}. Switch theme.`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#141311' : '#f3efe6');
}

function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const current = document.documentElement.getAttribute('data-theme-pref') || 'system';
  const next = order[(order.indexOf(current) + 1) % order.length];
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* Preference stays for this visit. */
  }
}

function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    if (STATUS_OPTIONS.some((option) => option.id === raw.tab)) state.tab = raw.tab;
    if (SORTS.includes(raw.sort)) state.sort = raw.sort;
    if (typeof raw.category === 'string' && raw.category) state.category = raw.category;
  } catch {
    /* Ignore unreadable preferences. */
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ tab: state.tab, sort: state.sort, category: state.category }));
  } catch {
    /* Ignore storage failures. */
  }
}

function fillStaticSelects() {
  const status = $('field-status');
  const csvStatus = $('csv-status');
  for (const option of STATUS_OPTIONS) {
    status.append(new Option(option.label, option.id));
    csvStatus.append(new Option(option.label, option.id));
  }
  const platform = $('field-platform');
  platform.append(new Option('\u2014', ''));
  for (const name of PLATFORMS) platform.append(new Option(name, name));
  const sort = $('sort');
  for (const [value, label] of [
    ['updated', 'Recent'],
    ['name', 'Name'],
    ['purchaseDate', 'Purchase date'],
    ['purchasePrice', 'Cost'],
    ['targetPrice', 'Asking'],
    ['profit', 'Profit'],
  ]) {
    sort.append(new Option(label, value));
  }
}

function syncCategoryFilterOptions() {
  const select = $('category-filter');
  const desired = ['all', ...sortCategories(state.categories)];
  const current = [...select.options].map((option) => option.value);
  const same = current.length === desired.length && current.every((value, index) => value === desired[index]);
  if (!same) {
    select.replaceChildren();
    for (const value of desired) select.append(new Option(value === 'all' ? 'All categories' : value, value));
  }
  if (!desired.includes(state.category)) state.category = 'all';
  select.value = state.category;
}

function fillCategorySelect(select, selected) {
  select.replaceChildren();
  for (const category of sortCategories(state.categories)) select.append(new Option(category, category));
  select.append(new Option('New category\u2026', '__new__'));
  if (selected && [...select.options].some((option) => option.value === selected)) select.value = selected;
  else if (state.categories.length) select.value = sortCategories(state.categories)[0];
  else select.value = '__new__';
  $('new-category-label').hidden = select.value !== '__new__';
}

function fillCsvCategorySelect() {
  const select = $('csv-category');
  const current = select.value;
  select.replaceChildren();
  for (const category of sortCategories(state.categories)) select.append(new Option(category, category));
  if ([...select.options].some((option) => option.value === current)) select.value = current;
  else if (state.category !== 'all' && [...select.options].some((option) => option.value === state.category)) {
    select.value = state.category;
  }
}

function renderCategoryManager() {
  const root = $('category-manager');
  root.replaceChildren();
  for (const category of sortCategories(state.categories)) {
    const count = state.items.filter((item) => item.category === category).length;
    const row = el('div', { class: 'cat-row' }, [
      el('span', null, category),
      el('span', { class: 'hint' }, String(count)),
    ]);
    const button = el('button', { type: 'button', class: 'btn btn-quiet' }, 'Remove');
    button.disabled = count > 0;
    button.title = count > 0 ? 'Move or delete items in this category first' : 'Remove category';
    button.addEventListener('click', () => removeCategory(category));
    row.append(button);
    root.append(row);
  }
  fillCsvCategorySelect();
  syncCategoryFilterOptions();
}

function updateStats() {
  const summary = summarize(state.items, state.category);
  $('summary-title').textContent = state.category === 'all' ? 'Summary' : `Summary \u00b7 ${state.category}`;
  $('active-count').textContent = String(summary.activeCount);
  $('invested').textContent = formatMoney(summary.investedCents);
  $('listed-count').textContent = String(summary.listedCount);
  $('asking').textContent = formatMoney(summary.askingCents);
  $('revenue').textContent = formatMoney(summary.revenueCents);
  $('fees').textContent = formatMoney(summary.feesCents);
  $('net').textContent = formatMoney(summary.netCents, { signed: true });
  $('sold-count').textContent = `${summary.soldCount} sold`;
  const card = $('net-card');
  card.classList.toggle('is-profit', summary.soldCount > 0 && summary.netCents > 0);
  card.classList.toggle('is-loss', summary.soldCount > 0 && summary.netCents < 0);
}

function updateTabs() {
  const base = state.items.filter((item) => state.category === 'all' || item.category === state.category);
  for (const option of STATUS_OPTIONS) {
    const count = base.filter((item) => item.status === option.id).length;
    document.querySelector(`[data-count="${option.id}"]`).textContent = String(count);
    const button = $(`tab-${option.id}`);
    const selected = option.id === state.tab;
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
    button.tabIndex = selected ? 0 : -1;
  }
}

function metaLine(item) {
  const parts = [item.brand, item.category].filter(Boolean);
  if (item.status === 'sold') {
    if (item.salePlatform) parts.push(item.salePlatform);
    if (item.saleDate) parts.push(formatDate(item.saleDate));
  } else if (item.purchaseDate) {
    parts.push(formatDate(item.purchaseDate));
  }
  return parts.join(' \u00b7 ');
}

function priceBlock(item) {
  if (item.status === 'sold') {
    const net = itemNetCents(item);
    return {
      amount: formatMoney(item.salePrice),
      sub: net == null ? '' : formatMoney(net, { signed: true }),
      tone: net > 0 ? 'pos' : net < 0 ? 'neg' : '',
    };
  }
  if (item.status === 'for_sale') {
    return {
      amount: formatMoney(item.targetPrice),
      sub: item.purchasePrice == null ? 'Asking' : `Cost ${formatMoney(item.purchasePrice)}`,
      tone: '',
    };
  }
  if (item.status === 'wishlist') return { amount: formatMoney(item.targetPrice), sub: 'Want', tone: '' };
  return { amount: formatMoney(item.purchasePrice), sub: 'Cost', tone: '' };
}

function renderCard(item) {
  const figures = priceBlock(item);
  const button = el('button', { type: 'button', class: 'item' });
  const copy = el('span', { class: 'item-copy' }, [
    el('span', { class: 'item-name' }, item.name),
    el('span', { class: 'item-meta' }, metaLine(item)),
  ]);
  if (item.specs) copy.append(el('span', { class: 'item-specs' }, item.specs));
  button.append(
    copy,
    el('span', { class: 'item-figures' }, [
      el('span', { class: 'item-amount' }, figures.amount),
      el('span', { class: `item-sub ${figures.tone}`.trim() }, figures.sub),
    ]),
  );
  button.addEventListener('click', () => openEditor(item.id));
  return button;
}

function emptyMessage() {
  if (state.query.trim()) return `No matches for "${state.query.trim()}".`;
  const inCategory = state.items.some((item) => state.category === 'all' || item.category === state.category);
  if (!inCategory) {
    return state.category === 'all'
      ? 'Nothing here yet. Add a piece, or import your spreadsheet.'
      : `No ${state.category} items yet.`;
  }
  return `Nothing in ${statusLabel(state.tab)} yet.`;
}

function updateList() {
  const total = filterItems(state.items, { status: state.tab, category: state.category });
  const visible = sortItems(
    filterItems(state.items, { status: state.tab, category: state.category, query: state.query }),
    state.sort,
  );
  $('result-summary').textContent = state.query.trim()
    ? `${visible.length} of ${total.length} in ${statusLabel(state.tab)}`
    : `${visible.length} in ${statusLabel(state.tab)}`;
  const list = $('list');
  list.replaceChildren();
  list.setAttribute('aria-labelledby', `tab-${state.tab}`);
  if (!visible.length) {
    const box = el('div', { class: 'empty' }, [el('p', null, emptyMessage())]);
    if (!state.query.trim()) {
      const button = el('button', { type: 'button', class: 'btn btn-primary' }, 'Add item');
      button.addEventListener('click', () => openEditor(null));
      box.append(button);
    }
    list.append(box);
    return;
  }
  for (const item of visible) list.append(renderCard(item));
}

function render() {
  updateStats();
  updateTabs();
  updateList();
  syncCategoryFilterOptions();
  if ($('data').open) renderCategoryManager();
}

function moneyOrBlank(input, label, allowNegative = false) {
  const raw = input.value.trim();
  if (!raw) return '';
  const cents = parseMoney(raw);
  if (cents == null) throw new Error(`${label} must be a dollar amount.`);
  if (!allowNegative && cents < 0) throw new Error(`${label} cannot be negative.`);
  return raw;
}

function updateNetPreview() {
  const form = $('editor-form');
  const sale = parseMoney(form.elements.salePrice.value);
  const cost = parseMoney(form.elements.purchasePrice.value);
  const fees = parseMoney(form.elements.fees.value);
  const target = parseMoney(form.elements.targetPrice.value);
  const status = form.elements.status.value;
  const preview = $('net-preview');
  preview.classList.remove('pos', 'neg');
  if (sale != null || status === 'sold') {
    const net = (sale ?? 0) - (cost ?? 0) - (fees ?? 0);
    preview.textContent = `${status === 'sold' ? 'Net' : 'Net if marked sold'}: ${formatMoney(net, { signed: true })}`;
    preview.classList.toggle('pos', net > 0);
    preview.classList.toggle('neg', net < 0);
    return;
  }
  if (target != null) {
    const spread = target - (cost ?? 0);
    preview.textContent = `Before fees, at asking: ${formatMoney(spread, { signed: true })}`;
    return;
  }
  preview.textContent = 'Net = sale price - purchase price - fees & shipping.';
}

function openEditor(id) {
  const item = id ? state.items.find((entry) => entry.id === id) : null;
  editingId = item ? item.id : null;
  const form = $('editor-form');
  form.reset();
  $('editor-title').textContent = item ? 'Edit item' : 'Add item';
  $('delete-btn').hidden = !item;
  $('editor-error').textContent = '';
  const selectedCategory = item?.category || (state.category !== 'all' ? state.category : state.categories[0] || '');
  fillCategorySelect(form.elements.category, selectedCategory);
  if (item) {
    form.elements.name.value = item.name;
    form.elements.brand.value = item.brand;
    form.elements.status.value = item.status;
    form.elements.specs.value = item.specs;
    form.elements.purchaseDate.value = item.purchaseDate;
    form.elements.purchasePrice.value = formatPlain(item.purchasePrice);
    form.elements.targetPrice.value = formatPlain(item.targetPrice);
    form.elements.salePlatform.value = item.salePlatform;
    form.elements.saleDate.value = item.saleDate;
    form.elements.salePrice.value = formatPlain(item.salePrice);
    form.elements.fees.value = formatPlain(item.fees);
  } else {
    form.elements.status.value = state.tab;
  }
  updateNetPreview();
  $('editor').showModal();
  form.elements.name.focus();
}

function withCategory(categories, category) {
  const next = [...categories];
  const found = next.find((entry) => entry.toLowerCase() === category.toLowerCase());
  if (found) return { categories: next, category: found };
  next.push(category);
  return { categories: next, category };
}

async function saveEditor(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const error = $('editor-error');
  error.textContent = '';
  try {
    let category = form.elements.category.value;
    if (category === '__new__') {
      category = form.elements.newCategory.value;
      if (!category.trim()) throw new Error('Name the new category.');
    }
    const existing = editingId ? state.items.find((item) => item.id === editingId) : null;
    const draft = normalizeItem(
      {
        id: existing?.id,
        createdAt: existing?.createdAt,
        updatedAt: Date.now(),
        name: form.elements.name.value,
        brand: form.elements.brand.value,
        category,
        status: form.elements.status.value,
        specs: form.elements.specs.value,
        purchaseDate: form.elements.purchaseDate.value,
        purchasePrice: moneyOrBlank(form.elements.purchasePrice, 'Purchase price'),
        targetPrice: moneyOrBlank(form.elements.targetPrice, 'Target price'),
        salePlatform: form.elements.salePlatform.value,
        saleDate: form.elements.saleDate.value,
        salePrice: moneyOrBlank(form.elements.salePrice, 'Sale price'),
        fees: moneyOrBlank(form.elements.fees, 'Fees and shipping', true),
      },
      { categories: state.categories, defaultCategory: state.categories[0] || 'Knives' },
    );
    const placed = withCategory(state.categories, draft.category);
    draft.category = placed.category;
    await commitItem(await database(), draft, placed.categories);
    state.items = state.items.filter((item) => item.id !== draft.id).concat(draft);
    state.categories = placed.categories;
    $('editor').close();
    toast(existing ? 'Saved' : 'Added');
    render();
  } catch (caught) {
    error.textContent = caught.message || 'Could not save that item.';
  }
}

function askConfirm({ title, body, okLabel }) {
  return new Promise((resolve) => {
    $('confirm-title').textContent = title;
    $('confirm-body').textContent = body;
    $('confirm-ok').textContent = okLabel;
    const dialog = $('confirm');
    const onClose = () => {
      dialog.removeEventListener('close', onClose);
      resolve(dialog.returnValue === 'ok');
    };
    dialog.addEventListener('close', onClose);
    dialog.showModal();
  });
}

async function deleteCurrent() {
  if (!editingId) return;
  const item = state.items.find((entry) => entry.id === editingId);
  const yes = await askConfirm({
    title: 'Delete item',
    body: `Delete "${item?.name || 'this item'}"? It will be removed from this device.`,
    okLabel: 'Delete',
  });
  if (!yes) return;
  await deleteItem(await database(), editingId);
  state.items = state.items.filter((entry) => entry.id !== editingId);
  editingId = null;
  $('editor').close();
  toast('Deleted');
  render();
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function stamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function readMapping() {
  const mapping = {};
  for (const field of IMPORT_FIELDS) {
    const select = $(`map-${field.key}`);
    mapping[field.key] = select ? select.value : '';
  }
  return mapping;
}

function currentCsvOptions() {
  return {
    headers: csvParsed.headers,
    appendUnmapped: $('csv-append').checked,
    combineFeeColumns: $('csv-fees').checked,
    defaultStatus: $('csv-status').value || state.tab,
    defaultCategory: $('csv-category').value || state.categories[0] || 'Knives',
    categories: state.categories,
  };
}

function updateCsvPreview() {
  const preview = $('csv-preview');
  const note = $('csv-fee-note');
  const button = $('csv-import');
  preview.replaceChildren();
  if (!csvParsed) {
    button.disabled = true;
    note.textContent = '';
    return;
  }
  const mapping = readMapping();
  const extras = $('csv-fees').checked ? extraFeeHeaders(csvParsed.headers, mapping) : [];
  note.textContent = extras.length ? `Also adding into fees and shipping: ${extras.join(', ')}` : '';
  if (!mapping.name) {
    button.disabled = true;
    preview.append(el('p', { class: 'hint' }, 'Map a name column to preview rows.'));
    return;
  }
  const result = rowsToItems(csvParsed.rows, mapping, currentCsvOptions());
  button.disabled = result.items.length === 0;
  preview.append(el('p', { class: 'hint' }, `${result.items.length} ready to add, ${result.skipped} skipped.`));
  if (!result.items.length) return;
  const table = el('table', { class: 'preview-table' });
  const head = el('tr');
  for (const label of ['Name', 'Status', 'Cost', 'Sale', 'Net']) head.append(el('th', null, label));
  const body = el('tbody');
  for (const item of result.items.slice(0, 5)) {
    const net = itemNetCents(item);
    const row = el('tr');
    for (const value of [
      item.name,
      statusLabel(item.status, 'short'),
      formatMoney(item.purchasePrice),
      formatMoney(item.salePrice),
      net == null ? '\u2014' : formatMoney(net, { signed: true }),
    ]) {
      row.append(el('td', null, value));
    }
    body.append(row);
  }
  table.append(el('thead', null, [head]), body);
  preview.append(el('div', { class: 'table-scroll' }, [table]));
  if (result.items.length > 5) {
    preview.append(el('p', { class: 'hint' }, `Showing 5 of ${result.items.length}.`));
  }
}

function renderMapping(mapping) {
  const grid = $('csv-map');
  grid.replaceChildren();
  for (const field of IMPORT_FIELDS) {
    const label = el('label', { class: 'map-field' }, field.required ? `${field.label} *` : field.label);
    const select = document.createElement('select');
    select.id = `map-${field.key}`;
    select.append(new Option('Not imported', ''));
    for (const header of csvParsed.headers) select.append(new Option(header, header));
    select.value = mapping[field.key] && csvParsed.headers.includes(mapping[field.key]) ? mapping[field.key] : '';
    select.addEventListener('change', updateCsvPreview);
    label.append(select);
    grid.append(label);
  }
  $('csv-tools').hidden = false;
}

function savedMapping(headers) {
  try {
    const all = JSON.parse(localStorage.getItem(MAP_KEY) || '{}');
    return all[headers.join('|')] || null;
  } catch {
    return null;
  }
}

function rememberMapping(headers, mapping) {
  try {
    const all = JSON.parse(localStorage.getItem(MAP_KEY) || '{}');
    all[headers.join('|')] = mapping;
    localStorage.setItem(MAP_KEY, JSON.stringify(all));
  } catch {
    /* Mapping still applies to this import. */
  }
}

function loadCsvFlags() {
  try {
    const flags = JSON.parse(localStorage.getItem(FLAG_KEY) || '{}');
    if (typeof flags.append === 'boolean') $('csv-append').checked = flags.append;
    if (typeof flags.fees === 'boolean') $('csv-fees').checked = flags.fees;
  } catch {
    /* Defaults stay checked. */
  }
}

function saveCsvFlags() {
  try {
    localStorage.setItem(
      FLAG_KEY,
      JSON.stringify({ append: $('csv-append').checked, fees: $('csv-fees').checked }),
    );
  } catch {
    /* Ignore. */
  }
}

async function importCsv() {
  if (!csvParsed) return;
  const mapping = readMapping();
  if (!mapping.name) {
    toast('Map a name column before importing.');
    return;
  }
  const button = $('csv-import');
  button.disabled = true;
  try {
    const result = rowsToItems(csvParsed.rows, mapping, currentCsvOptions());
    if (!result.items.length) {
      toast('No named rows to import.');
      return;
    }
    await addItems(await database(), result.items, result.categories);
    state.items = state.items.concat(result.items);
    state.categories = result.categories;
    rememberMapping(csvParsed.headers, mapping);
    saveCsvFlags();
    toast(`Imported ${result.items.length} item${result.items.length === 1 ? '' : 's'}`);
    render();
  } catch (caught) {
    toast(caught.message || 'Import failed.');
  } finally {
    updateCsvPreview();
  }
}

async function restoreBackup(file) {
  let next;
  try {
    next = parseBackup(await file.text());
  } catch (caught) {
    toast(caught.message || 'Could not read that backup.');
    return;
  }
  const yes = await askConfirm({
    title: 'Replace collection',
    body: `Replace ${state.items.length} item${state.items.length === 1 ? '' : 's'} with ${next.items.length} from this backup? This overwrites the collection on this device.`,
    okLabel: 'Replace',
  });
  if (!yes) return;
  await replaceAll(await database(), next);
  state.items = next.items;
  state.categories = next.categories;
  if (state.category !== 'all' && !state.categories.includes(state.category)) state.category = 'all';
  savePrefs();
  toast(`Restored ${next.items.length} item${next.items.length === 1 ? '' : 's'}`);
  render();
}

async function addCategory(name) {
  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!trimmed) return;
  if (state.categories.some((category) => category.toLowerCase() === trimmed.toLowerCase())) {
    toast('That category already exists.');
    return;
  }
  const categories = [...state.categories, trimmed];
  await saveCategories(await database(), categories);
  state.categories = categories;
  toast(`Added ${trimmed}`);
  render();
}

async function removeCategory(category) {
  if (state.items.some((item) => item.category === category)) return;
  const categories = state.categories.filter((entry) => entry !== category);
  await saveCategories(await database(), categories);
  state.categories = categories;
  if (state.category === category) state.category = 'all';
  savePrefs();
  toast(`Removed ${category}`);
  render();
}

function openData() {
  if (!csvParsed) $('csv-status').value = state.tab;
  renderCategoryManager();
  $('data').showModal();
}

function bindEvents() {
  $('add-btn').addEventListener('click', () => openEditor(null));
  $('data-btn').addEventListener('click', openData);
  $('data-close').addEventListener('click', () => $('data').close());
  $('editor-form').addEventListener('submit', saveEditor);
  $('editor-cancel').addEventListener('click', () => $('editor').close());
  $('delete-btn').addEventListener('click', () => {
    deleteCurrent().catch((caught) => toast(caught.message || 'Could not delete that item.'));
  });
  $('editor-form').addEventListener('input', updateNetPreview);
  $('field-category').addEventListener('change', () => {
    $('new-category-label').hidden = $('field-category').value !== '__new__';
    if (!$('new-category-label').hidden) $('field-new-category').focus();
  });
  for (const name of ['purchasePrice', 'targetPrice', 'salePrice', 'fees']) {
    $('editor-form').elements[name].addEventListener('blur', (event) => {
      const cents = parseMoney(event.target.value);
      if (event.target.value.trim() && cents != null) event.target.value = formatPlain(cents);
      updateNetPreview();
    });
  }

  $('search').addEventListener('input', () => {
    state.query = $('search').value;
    updateList();
  });
  $('category-filter').addEventListener('change', () => {
    state.category = $('category-filter').value;
    savePrefs();
    render();
  });
  $('sort').addEventListener('change', () => {
    state.sort = $('sort').value;
    savePrefs();
    updateList();
  });
  $('tabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    state.tab = button.dataset.status;
    savePrefs();
    render();
    button.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  });
  $('tabs').addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = STATUS_OPTIONS.findIndex((option) => option.id === state.tab);
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const next = STATUS_OPTIONS[(index + direction + STATUS_OPTIONS.length) % STATUS_OPTIONS.length];
    state.tab = next.id;
    savePrefs();
    render();
    $(`tab-${next.id}`).focus();
    event.preventDefault();
  });

  $('csv-file').addEventListener('change', async () => {
    const file = $('csv-file').files[0];
    if (!file) return;
    try {
      csvParsed = parseCsv(await file.text());
      $('csv-file-name').textContent = `${file.name} \u00b7 ${csvParsed.rows.length} data rows`;
      renderMapping(applySavedMapping(csvParsed.headers, savedMapping(csvParsed.headers)));
      updateCsvPreview();
    } catch (caught) {
      toast(caught.message || 'Could not read that CSV.');
    }
  });
  for (const id of ['csv-append', 'csv-fees', 'csv-status', 'csv-category']) {
    $(id).addEventListener('change', () => {
      saveCsvFlags();
      updateCsvPreview();
    });
  }
  $('csv-import').addEventListener('click', () => {
    importCsv().catch((caught) => toast(caught.message || 'Import failed.'));
  });
  $('csv-export').addEventListener('click', () => {
    download('collection.csv', itemsToCsv(sortItems(state.items, 'name')), 'text/csv;charset=utf-8');
    toast('CSV downloaded');
  });
  $('json-export').addEventListener('click', () => {
    const backup = exportBackup({ categories: state.categories, items: state.items });
    download(`collection-backup-${stamp()}.json`, JSON.stringify(backup, null, 2), 'application/json');
    toast('Backup downloaded');
  });
  $('json-file').addEventListener('change', () => {
    const file = $('json-file').files[0];
    $('json-file').value = '';
    if (!file) return;
    $('json-file-name').textContent = file.name;
    restoreBackup(file).catch((caught) => toast(caught.message || 'Restore failed.'));
  });
  $('add-category-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('new-category');
    addCategory(input.value)
      .then(() => {
        input.value = '';
      })
      .catch((caught) => toast(caught.message || 'Could not add that category.'));
  });

  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (event.key === '/' && !typing) {
      event.preventDefault();
      $('search').focus();
    }
    if ((event.key === 'n' || event.key === 'N') && !typing) {
      event.preventDefault();
      openEditor(null);
    }
  });
}

function updateOfflineNote() {
  $('offline-note').textContent = navigator.serviceWorker?.controller
    ? 'Saved on this device, available offline'
    : 'Saved on this device';
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', updateOfflineNote);
  navigator.serviceWorker.ready.then(updateOfflineNote).catch(() => {});
}

async function init() {
  applyTheme(storedTheme());
  $('theme-btn').addEventListener('click', cycleTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (storedTheme() === 'system') applyTheme('system');
  });
  fillStaticSelects();
  loadPrefs();
  loadCsvFlags();
  $('sort').value = state.sort;
  const loaded = await loadState(await database());
  state.items = loaded.items;
  state.categories = loaded.categories;
  if (state.category !== 'all' && !state.categories.includes(state.category)) state.category = 'all';
  bindEvents();
  registerServiceWorker();
  render();
  document.body.dataset.ready = 'true';
}

init().catch((error) => {
  const fatal = $('fatal');
  fatal.hidden = false;
  fatal.textContent = `Collection could not open local storage. ${error?.message || ''}`.trim();
  document.body.dataset.ready = 'error';
});
