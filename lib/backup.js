import { DEFAULT_CATEGORIES, newId, normalizeItem } from './items.js';
import { formatPlain } from './money.js';

const MONEY_KEYS = ['purchasePrice', 'targetPrice', 'salePrice', 'fees'];

function serializeItem(item) {
  const serialized = {
    id: item.id,
    name: item.name,
    brand: item.brand ?? '',
    category: item.category,
    status: item.status,
    specs: item.specs ?? '',
    purchaseDate: item.purchaseDate || '',
    salePlatform: item.salePlatform || '',
    saleDate: item.saleDate || '',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
  for (const key of MONEY_KEYS) serialized[key] = item[key] == null ? null : formatPlain(item[key]);
  return serialized;
}

export function exportBackup(state) {
  const categories = Array.isArray(state?.categories) ? state.categories : [];
  const items = Array.isArray(state?.items) ? state.items : [];
  return {
    app: 'collection',
    version: 1,
    exportedAt: new Date().toISOString(),
    money: 'dollars',
    categories: [...categories],
    items: items.map(serializeItem),
  };
}

export function parseBackup(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error('That file is not valid JSON.');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items)) {
    throw new Error('Backup must be a Collection JSON file with an items array.');
  }
  if (data.app != null && data.app !== 'collection') throw new Error('This file is not a Collection backup.');
  if (data.version != null && data.version !== 1) throw new Error('This backup is from a different Collection version.');

  const categories = [];
  const seed = Array.isArray(data.categories) ? data.categories : [];
  for (const category of seed) {
    const name = String(category ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    if (!name) continue;
    if (!categories.some((existing) => existing.toLowerCase() === name.toLowerCase())) categories.push(name);
  }

  const seen = new Set();
  const items = data.items.map((raw, index) => {
    let item;
    try {
      item = normalizeItem(raw, {
        categories,
        defaultCategory: categories[0] || DEFAULT_CATEGORIES[0],
      });
    } catch (error) {
      throw new Error(`Item ${index + 1}: ${error.message}`);
    }
    if (!categories.some((category) => category.toLowerCase() === item.category.toLowerCase())) {
      categories.push(item.category);
    } else {
      item.category = categories.find((category) => category.toLowerCase() === item.category.toLowerCase());
    }
    if (seen.has(item.id)) item.id = newId();
    seen.add(item.id);
    return item;
  });

  if (!categories.length) categories.push(...DEFAULT_CATEGORIES);
  return { categories, items };
}
