import { formatPlain, parseMoney } from './money.js';
import { DEFAULT_CATEGORIES, normalizeItem, statusLabel } from './items.js';

export const IMPORT_FIELDS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'brand', label: 'Brand / model' },
  { key: 'category', label: 'Category' },
  { key: 'status', label: 'Status' },
  { key: 'specs', label: 'Specs / notes' },
  { key: 'purchaseDate', label: 'Purchase date' },
  { key: 'purchasePrice', label: 'Purchase price' },
  { key: 'targetPrice', label: 'Target / listing price' },
  { key: 'salePlatform', label: 'Sale platform' },
  { key: 'saleDate', label: 'Sale date' },
  { key: 'salePrice', label: 'Sale price' },
  { key: 'fees', label: 'Fees & shipping' },
];

export const CSV_COLUMNS = [
  ['name', 'Name'],
  ['brand', 'Brand'],
  ['category', 'Category'],
  ['status', 'Status'],
  ['specs', 'Specs / Notes'],
  ['purchaseDate', 'Purchase Date'],
  ['purchasePrice', 'Purchase Price'],
  ['targetPrice', 'Target Price'],
  ['salePlatform', 'Sale Platform'],
  ['saleDate', 'Sale Date'],
  ['salePrice', 'Sale Price'],
  ['fees', 'Fees & Shipping'],
];

const TEXT_KEYS = new Set(['name', 'brand', 'category', 'specs', 'salePlatform']);

const ALIASES = {
  name: [
    ['item name', 100],
    ['name', 100],
    ['knife', 85],
    ['item', 80],
    ['title', 70],
    ['product', 60],
  ],
  brand: [
    ['brand / model', 100],
    ['brand/model', 100],
    ['brand model', 100],
    ['brand', 95],
    ['maker', 80],
    ['manufacturer', 80],
    ['make', 60],
  ],
  category: [
    ['category', 100],
    ['type', 50],
    ['group', 40],
  ],
  status: [
    ['status', 100],
    ['state', 40],
  ],
  specs: [
    ['specs / notes', 100],
    ['specs/notes', 100],
    ['specifications', 90],
    ['specs', 90],
    ['notes', 90],
    ['details', 70],
    ['description', 60],
  ],
  purchaseDate: [
    ['purchase date', 100],
    ['date purchased', 100],
    ['date bought', 90],
    ['buy date', 80],
    ['acquired date', 80],
  ],
  purchasePrice: [
    ['purchase price', 100],
    ['price paid', 100],
    ['buy price', 90],
    ['cost', 80],
    ['paid', 80],
    ['price', 35],
  ],
  targetPrice: [
    ['target / listing price', 100],
    ['listing price', 100],
    ['asking price', 100],
    ['target price', 100],
    ['list price', 90],
    ['asking', 80],
    ['target', 70],
  ],
  salePlatform: [
    ['sale platform', 100],
    ['platform', 90],
    ['sold on', 80],
    ['where sold', 80],
    ['venue', 40],
  ],
  saleDate: [
    ['sale date', 100],
    ['date sold', 100],
    ['sold date', 100],
    ['sell date', 80],
  ],
  salePrice: [
    ['sale price', 100],
    ['sold price', 100],
    ['sold for', 100],
    ['sell price', 90],
  ],
  fees: [
    ['fees & shipping', 100],
    ['fees and shipping', 100],
    ['fees/shipping', 100],
    ['shipping & fees', 100],
    ['fees', 90],
    ['fee', 80],
    ['shipping', 70],
    ['postage', 70],
    ['paypal fee', 70],
  ],
};

const FEE_HEADERS = new Set([
  'fee',
  'fees',
  'shipping',
  'postage',
  'paypal fee',
  'ship cost',
  'shipping cost',
  'fees and shipping',
  'shipping and fees',
]);

export function normHeader(header) {
  return String(header || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[_/]+/g, ' ')
    .replace(/[#$:]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function headerScore(headerNorm, alias, weight) {
  const aliasNorm = normHeader(alias);
  if (!aliasNorm || !headerNorm) return 0;
  if (headerNorm === aliasNorm) return weight;
  const escaped = aliasNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`\\b${escaped}\\b`).test(headerNorm)) return Math.round(weight * 0.55);
  return 0;
}

export function suggestMapping(headers) {
  const pairs = [];
  headers.forEach((header) => {
    const headerNorm = normHeader(header);
    IMPORT_FIELDS.forEach((field, fieldIndex) => {
      let best = 0;
      for (const [alias, weight] of ALIASES[field.key]) {
        best = Math.max(best, headerScore(headerNorm, alias, weight));
      }
      if (best > 0) pairs.push({ field: field.key, header, score: best, fieldIndex });
    });
  });
  pairs.sort((a, b) => b.score - a.score || a.fieldIndex - b.fieldIndex);
  const mapping = Object.fromEntries(IMPORT_FIELDS.map((field) => [field.key, '']));
  const used = new Set();
  const filled = new Set();
  for (const pair of pairs) {
    if (filled.has(pair.field) || used.has(pair.header)) continue;
    mapping[pair.field] = pair.header;
    used.add(pair.header);
    filled.add(pair.field);
  }
  return mapping;
}

export function applySavedMapping(headers, saved) {
  const suggested = suggestMapping(headers);
  if (!saved || typeof saved !== 'object') return suggested;
  const headerSet = new Set(headers);
  const mapping = {};
  const used = new Set();
  for (const field of IMPORT_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(saved, field.key)) {
      const chosen = saved[field.key];
      if (chosen === '' || (typeof chosen === 'string' && headerSet.has(chosen) && !used.has(chosen))) {
        mapping[field.key] = chosen || '';
        if (chosen) used.add(chosen);
        continue;
      }
    }
    const fallback = suggested[field.key];
    if (fallback && !used.has(fallback)) {
      mapping[field.key] = fallback;
      used.add(fallback);
    } else {
      mapping[field.key] = '';
    }
  }
  return mapping;
}

export function extraFeeHeaders(headers, mapping) {
  const used = new Set(Object.values(mapping || {}).filter(Boolean));
  return headers.filter((header) => header && !used.has(header) && FEE_HEADERS.has(normHeader(header)));
}

export function parseCsv(text) {
  let source = String(text ?? '');
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  const table = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"') {
      inQuotes = true;
      continue;
    }
    if (character === ',') {
      row.push(field);
      field = '';
      continue;
    }
    if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      table.push(row);
      row = [];
      field = '';
      continue;
    }
    field += character;
  }

  if (field.length || row.length) {
    row.push(field);
    table.push(row);
  }
  while (table.length && table[table.length - 1].every((cell) => cell === '')) table.pop();
  if (!table.length) return { headers: [], rows: [] };

  const headers = uniqueHeaders(table[0]);
  const rows = [];
  for (const cells of table.slice(1)) {
    if (cells.every((cell) => String(cell).trim() === '')) continue;
    const record = {};
    headers.forEach((header, index) => {
      record[header] = cells[index] ?? '';
    });
    rows.push(record);
  }
  return { headers, rows };
}

function uniqueHeaders(raw) {
  const seen = new Map();
  return raw.map((header, index) => {
    const base = String(header || '').trim() || `Column ${index + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

function unescapeCsvText(value) {
  const text = String(value ?? '');
  if (text.startsWith("'") && /^[=+\-@]/.test(text.slice(1))) return text.slice(1);
  return text;
}

function textCell(row, mapping, key) {
  if (!mapping?.[key]) return '';
  return unescapeCsvText(row[mapping[key]] ?? '');
}

function sumMoneyCells(values) {
  let total = 0;
  let any = false;
  for (const value of values) {
    const cents = parseMoney(value);
    if (cents == null) continue;
    any = true;
    total += cents;
  }
  return any ? total : null;
}

export function rowsToItems(rows, mapping, options = {}) {
  const headers = options.headers || [];
  const appendUnmapped = Boolean(options.appendUnmapped);
  const combineFeeColumns = Boolean(options.combineFeeColumns);
  const defaultStatus = options.defaultStatus || 'keeper';
  const defaultCategory = options.defaultCategory || DEFAULT_CATEGORIES[0];
  const categories = [...(options.categories || DEFAULT_CATEGORIES)];
  const feeExtras = combineFeeColumns ? extraFeeHeaders(headers, mapping) : [];
  const skipForNotes = new Set([...Object.values(mapping || {}).filter(Boolean), ...feeExtras]);
  const items = [];
  let skipped = 0;

  for (const row of rows) {
    const name = textCell(row, mapping, 'name').trim();
    if (!name) {
      skipped += 1;
      continue;
    }

    const feeHeaders = [];
    if (mapping.fees) feeHeaders.push(mapping.fees);
    feeHeaders.push(...feeExtras);
    const feesCents = sumMoneyCells(feeHeaders.map((header) => row[header]));

    let specs = textCell(row, mapping, 'specs');
    if (appendUnmapped) {
      const extra = [];
      for (const header of headers) {
        if (skipForNotes.has(header)) continue;
        const value = String(row[header] ?? '').trim();
        if (!value) continue;
        extra.push(`${header}: ${unescapeCsvText(value)}`);
      }
      if (extra.length) specs = specs ? `${specs}\n${extra.join('\n')}` : extra.join('\n');
    }

    const item = normalizeItem(
      {
        name,
        brand: textCell(row, mapping, 'brand'),
        category: textCell(row, mapping, 'category'),
        status: textCell(row, mapping, 'status'),
        specs,
        purchaseDate: mapping.purchaseDate ? row[mapping.purchaseDate] : '',
        purchasePrice: mapping.purchasePrice ? row[mapping.purchasePrice] : '',
        targetPrice: mapping.targetPrice ? row[mapping.targetPrice] : '',
        salePlatform: textCell(row, mapping, 'salePlatform'),
        saleDate: mapping.saleDate ? row[mapping.saleDate] : '',
        salePrice: mapping.salePrice ? row[mapping.salePrice] : '',
        fees: feesCents == null ? '' : formatPlain(feesCents),
      },
      { defaultStatus, defaultCategory, categories },
    );

    if (!categories.some((category) => category.toLowerCase() === item.category.toLowerCase())) {
      categories.push(item.category);
    } else {
      item.category = categories.find((category) => category.toLowerCase() === item.category.toLowerCase());
    }
    items.push(item);
  }

  return { items, skipped, categories };
}

function csvEscape(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function formulaSafe(value) {
  const text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) return `'${text}`;
  return text;
}

export function itemsToCsv(items) {
  const lines = [CSV_COLUMNS.map(([, label]) => csvEscape(label)).join(',')];
  for (const item of items) {
    const cells = CSV_COLUMNS.map(([key]) => {
      let value = '';
      if (key === 'status') value = statusLabel(item.status, 'short');
      else if (key === 'purchasePrice' || key === 'targetPrice' || key === 'salePrice' || key === 'fees') {
        value = formatPlain(item[key]);
      } else value = item[key] ?? '';
      if (TEXT_KEYS.has(key)) value = formulaSafe(value);
      return csvEscape(value);
    });
    lines.push(cells.join(','));
  }
  return `\uFEFF${lines.join('\n')}\n`;
}
