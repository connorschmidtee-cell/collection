import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportBackup, parseBackup } from '../lib/backup.js';
import { normalizeItem } from '../lib/items.js';

function ledgerItem() {
  return normalizeItem({
    id: 'item-1',
    name: 'Para 3',
    brand: 'Spyderco',
    category: 'Knives',
    status: 'sold',
    specs: 'S45VN\nMicarta',
    purchaseDate: '2024-01-15',
    purchasePrice: '186.00',
    targetPrice: '240',
    salePlatform: 'eBay',
    saleDate: '2024-03-02',
    salePrice: '220',
    fees: '23.50',
    createdAt: 100,
    updatedAt: 200,
  });
}

test('json backup restores items, cents, and categories', () => {
  const item = ledgerItem();
  const backup = exportBackup({
    categories: ['Knives', 'Electronics'],
    items: [item],
  });
  assert.equal(backup.app, 'collection');
  assert.equal(backup.version, 1);
  assert.equal(backup.money, 'dollars');
  assert.equal(backup.items[0].purchasePrice, '186.00');
  assert.equal(backup.items[0].fees, '23.50');
  assert.equal(backup.items[0].moneyUnit, undefined);

  const restored = parseBackup(JSON.stringify(backup));
  assert.deepEqual(restored.categories, ['Knives', 'Electronics']);
  assert.deepEqual(restored.items, [item]);
});

test('restore keeps categories that have no items and adds categories from items', () => {
  const item = normalizeItem({
    id: 'light',
    name: 'Wizard',
    category: 'Flashlights',
    status: 'keeper',
    purchasePrice: '60',
    createdAt: 1,
    updatedAt: 2,
  });
  const backup = exportBackup({ categories: ['Knives'], items: [item] });
  backup.categories = ['Knives', 'Electronics'];
  const restored = parseBackup(backup);
  assert.deepEqual(restored.categories, ['Knives', 'Electronics', 'Flashlights']);
  assert.equal(restored.items[0].category, 'Flashlights');
  assert.equal(restored.items[0].purchasePrice, 6000);
});

test('null money stays null and duplicate ids are split', () => {
  const item = normalizeItem({
    id: 'same',
    name: 'One',
    purchasePrice: null,
    createdAt: 1,
    updatedAt: 1,
  });
  const backup = exportBackup({ categories: ['Knives', 'Electronics'], items: [item, { ...item, name: 'Two' }] });
  assert.equal(backup.items[0].purchasePrice, null);
  const restored = parseBackup(JSON.stringify(backup));
  assert.equal(restored.items.length, 2);
  assert.notEqual(restored.items[0].id, restored.items[1].id);
  assert.equal(restored.items[0].purchasePrice, null);
  assert.equal(restored.items[1].name, 'Two');
});

test('rejects files that are not this backup', () => {
  assert.throws(() => parseBackup('nope'), /not valid JSON/);
  assert.throws(() => parseBackup('[]'), /items array/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'other', items: [] })), /not a Collection backup/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'collection', version: 2, items: [] })), /different Collection version/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'collection', version: 1, items: [{}] })), /Item 1: Name is required/);
});
