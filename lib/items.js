import { parseMoney } from './money.js';

export const DEFAULT_CATEGORIES = ['Knives', 'Electronics'];

export const PLATFORMS = ['Facebook Marketplace', 'eBay', 'Local', 'Other'];

export const STATUS_OPTIONS = [
  { id: 'keeper', label: 'Keepers', short: 'Keeper' },
  { id: 'wishlist', label: 'Upgrades / Wishlist', short: 'Wishlist' },
  { id: 'for_sale', label: 'For Sale', short: 'For Sale' },
  { id: 'sold', label: 'Sold', short: 'Sold' },
];

const MONTHS = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function statusLabel(id, form = 'label') {
  const found = STATUS_OPTIONS.find((option) => option.id === id);
  if (!found) return id || '';
  return form === 'short' ? found.short : found.label;
}

export function normalizeStatus(value, fallback = 'keeper') {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!text) return fallback;
  if (/\bsold\b/.test(text)) return 'sold';
  if (text.includes('wish') || text.includes('upgrade') || text.includes('want')) return 'wishlist';
  if (
    text === 'fs' ||
    text.includes('for sale') ||
    text.includes('listing') ||
    text === 'listed' ||
    text === 'sale'
  ) {
    return 'for_sale';
  }
  if (text.includes('keep') || text.includes('owned') || text === 'own' || text === 'have' || text === 'collection') {
    return 'keeper';
  }
  return fallback;
}

export function normalizePlatform(value) {
  const original = String(value ?? '').trim();
  if (!original) return '';
  const text = original.toLowerCase().replace(/\./g, '').replace(/[_-]+/g, ' ');
  if (text.includes('ebay')) return 'eBay';
  if (/facebook|\bfb\b|marketplace/.test(text)) return 'Facebook Marketplace';
  if (/\blocal\b|in person|\bcash\b|meetup/.test(text)) return 'Local';
  if (text === 'other') return 'Other';
  const exact = PLATFORMS.find((platform) => platform.toLowerCase() === text);
  return exact || 'Other';
}

export function canonicalizeCategory(name, categories = []) {
  const trimmed = String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
  if (!trimmed) return '';
  const found = categories.find((category) => category.toLowerCase() === trimmed.toLowerCase());
  return found || trimmed;
}

export function sortCategories(categories) {
  const preferred = ['Knives', 'Electronics'];
  const rest = categories
    .filter((category) => !preferred.includes(category))
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  return [...preferred.filter((category) => categories.includes(category)), ...rest];
}

function toIso(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return '';
  if (year < 1900 || year > 2200) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function excelSerialToIso(serial) {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 120000) return '';
  const utc = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000;
  const date = new Date(utc);
  return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function normalizeDate(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'number') return excelSerialToIso(value);

  let text = String(value).trim();
  if (!text) return '';
  text = text.replace(/\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?$/i, '').trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const iso = text.slice(0, 10);
    return toIso(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10)));
  }

  if (/^\d{5,6}$/.test(text)) return excelSerialToIso(Number(text));

  const yearFirst = text.match(/^(\d{4})[/.|-](\d{1,2})[/.|-](\d{1,2})$/);
  if (yearFirst) return toIso(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3]));

  const monthFirst = text.match(/^(\d{1,2})[/.|-](\d{1,2})[/.|-](\d{2,4})$/);
  if (monthFirst) {
    let month = Number(monthFirst[1]);
    let day = Number(monthFirst[2]);
    let year = Number(monthFirst[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (month > 12 && day <= 12) {
      const swap = month;
      month = day;
      day = swap;
    }
    return toIso(year, month, day);
  }

  const named = text.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (named) {
    const month = MONTHS[named[1].slice(0, 3).toLowerCase()];
    if (!month) return '';
    return toIso(Number(named[3]), month, Number(named[2]));
  }

  const dayNamed = text.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (dayNamed) {
    const month = MONTHS[dayNamed[2].slice(0, 3).toLowerCase()];
    if (!month) return '';
    return toIso(Number(dayNamed[3]), month, Number(dayNamed[1]));
  }

  return '';
}

export function formatDate(iso) {
  if (!iso) return '';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[Number(match[2]) - 1];
  if (!month) return '';
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

function finiteTimestamp(value, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/**
 * Normalize an external item. Money fields are dollar amounts, never cents.
 * The returned purchasePrice, targetPrice, salePrice, and fees are cents.
 */
export function normalizeItem(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Item is not an object.');
  if (raw.moneyUnit === 'cents') throw new Error('Money fields must be dollar amounts.');

  const name = String(raw.name ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!name) throw new Error('Name is required.');

  const categories = options.categories || [];
  const fallbackCategory = options.defaultCategory || DEFAULT_CATEGORIES[0];
  let category = canonicalizeCategory(raw.category, categories);
  if (!category) category = canonicalizeCategory(fallbackCategory, categories) || fallbackCategory;

  const now = Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : newId(),
    name,
    brand: String(raw.brand ?? '')
      .trim()
      .replace(/\s+/g, ' '),
    category,
    status: normalizeStatus(raw.status, options.defaultStatus || 'keeper'),
    specs: String(raw.specs ?? '')
      .replace(/\r\n/g, '\n')
      .trim(),
    purchaseDate: normalizeDate(raw.purchaseDate),
    purchasePrice: parseMoney(raw.purchasePrice),
    targetPrice: parseMoney(raw.targetPrice),
    salePlatform: normalizePlatform(raw.salePlatform),
    saleDate: normalizeDate(raw.saleDate),
    salePrice: parseMoney(raw.salePrice),
    fees: parseMoney(raw.fees),
    createdAt: finiteTimestamp(raw.createdAt, now),
    updatedAt: finiteTimestamp(raw.updatedAt, now),
    moneyUnit: 'cents',
  };
}

/** Realized cents, or null when the item is not sold and has no sale price. */
export function itemNetCents(item) {
  if (!item || (item.status !== 'sold' && item.salePrice == null)) return null;
  return (item.salePrice ?? 0) - (item.purchasePrice ?? 0) - (item.fees ?? 0);
}

function sumCents(values) {
  return values.reduce((total, value) => total + (value == null ? 0 : value), 0);
}

/**
 * Owned = Keepers + For Sale.
 * Invested = purchase prices of owned items.
 * Revenue, fees, and net count Sold items only.
 * A blank price on a sold item counts as $0.
 * Wishlist purchase prices are not invested.
 */
export function summarize(items, category = 'all') {
  const scoped = !category || category === 'all' ? items : items.filter((item) => item.category === category);
  const active = scoped.filter((item) => item.status === 'keeper' || item.status === 'for_sale');
  const listed = scoped.filter((item) => item.status === 'for_sale');
  const sold = scoped.filter((item) => item.status === 'sold');
  return {
    activeCount: active.length,
    investedCents: sumCents(active.map((item) => item.purchasePrice)),
    listedCount: listed.length,
    askingCents: sumCents(listed.map((item) => item.targetPrice)),
    soldCount: sold.length,
    revenueCents: sumCents(sold.map((item) => item.salePrice)),
    feesCents: sumCents(sold.map((item) => item.fees)),
    netCents: sold.reduce((total, item) => total + (itemNetCents(item) ?? 0), 0),
  };
}

export function filterItems(items, { status, category, query } = {}) {
  const tokens = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return items.filter((item) => {
    if (status && item.status !== status) return false;
    if (category && category !== 'all' && item.category !== category) return false;
    if (!tokens.length) return true;
    const haystack = [item.name, item.brand, item.category, item.specs, item.salePlatform].join('\n').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

function compareDateDesc(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

function compareNumberDesc(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return b - a;
}

export function sortItems(items, sort) {
  const copy = [...items];
  copy.sort((a, b) => {
    let order = 0;
    if (sort === 'name') order = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    else if (sort === 'purchaseDate') order = compareDateDesc(a.purchaseDate, b.purchaseDate);
    else if (sort === 'purchasePrice') order = compareNumberDesc(a.purchasePrice, b.purchasePrice);
    else if (sort === 'targetPrice') order = compareNumberDesc(a.targetPrice, b.targetPrice);
    else if (sort === 'profit') order = compareNumberDesc(itemNetCents(a), itemNetCents(b));
    else order = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (order) return order;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
  return copy;
}
