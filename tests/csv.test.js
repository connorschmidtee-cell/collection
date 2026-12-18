import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extraFeeHeaders, itemsToCsv, parseCsv, rowsToItems, suggestMapping, applySavedMapping } from '../lib/csv.js';
import { itemNetCents, normalizeItem } from '../lib/items.js';

const SHEET = [
  'Item,Brand,Steel,Handle,Condition,Box,Purchase Date,Paid,Asking,Platform,Date Sold,Sold For,Fees,Shipping,Status',
  'Para 3,Spyderco,S45VN,G-10,Excellent,Yes,1/15/2024,"$186.00","$240.00",eBay,3/2/2024,"$220.00",$15.50,$8.00,Sold',
  'Griptilian,Benchmade,154CM,Grivory,Good,No,2023-11-02,140,,,,,Keeper',
  ',Nope,Steel,Handle,Fair,No,2024-01-01,10,,,,,Keeper',
].join('\n');

test('maps a knife-sheet header row and combines fees with shipping', () => {
  const parsed = parseCsv(SHEET);
  const mapping = suggestMapping(parsed.headers);
  assert.equal(mapping.name, 'Item');
  assert.equal(mapping.brand, 'Brand');
  assert.equal(mapping.specs, '');
  assert.equal(mapping.purchaseDate, 'Purchase Date');
  assert.equal(mapping.purchasePrice, 'Paid');
  assert.equal(mapping.targetPrice, 'Asking');
  assert.equal(mapping.salePlatform, 'Platform');
  assert.equal(mapping.saleDate, 'Date Sold');
  assert.equal(mapping.salePrice, 'Sold For');
  assert.equal(mapping.fees, 'Fees');
  assert.equal(mapping.status, 'Status');
  assert.equal(mapping.category, '');
  assert.deepEqual(extraFeeHeaders(parsed.headers, mapping), ['Shipping']);

  const result = rowsToItems(parsed.rows, mapping, {
    headers: parsed.headers,
    appendUnmapped: true,
    combineFeeColumns: true,
    defaultCategory: 'Knives',
    defaultStatus: 'keeper',
    categories: ['Knives', 'Electronics'],
  });

  assert.equal(result.skipped, 1);
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.categories, ['Knives', 'Electronics']);

  const para = result.items[0];
  assert.equal(para.name, 'Para 3');
  assert.equal(para.brand, 'Spyderco');
  assert.equal(para.category, 'Knives');
  assert.equal(para.status, 'sold');
  assert.equal(para.purchaseDate, '2024-01-15');
  assert.equal(para.saleDate, '2024-03-02');
  assert.equal(para.purchasePrice, 18600);
  assert.equal(para.targetPrice, 24000);
  assert.equal(para.salePrice, 22000);
  assert.equal(para.fees, 2350);
  assert.equal(para.salePlatform, 'eBay');
  assert.equal(itemNetCents(para), 1050);
  assert.equal(para.specs, 'Steel: S45VN\nHandle: G-10\nCondition: Excellent\nBox: Yes');

  const grip = result.items[1];
  assert.equal(grip.status, 'keeper');
  assert.equal(grip.purchasePrice, 14000);
  assert.equal(grip.salePrice, null);
  assert.equal(grip.fees, null);
  assert.equal(grip.purchaseDate, '2023-11-02');
});

test('fee combining and unmapped notes can be turned off', () => {
  const parsed = parseCsv(SHEET);
  const mapping = suggestMapping(parsed.headers);
  const result = rowsToItems(parsed.rows, mapping, {
    headers: parsed.headers,
    appendUnmapped: false,
    combineFeeColumns: false,
    defaultCategory: 'Knives',
    categories: ['Knives', 'Electronics'],
  });
  assert.equal(result.items[0].fees, 1550);
  assert.equal(result.items[0].specs, '');
});

test('csv export and import round-trip text, money, and formula-looking names', () => {
  const original = normalizeItem({
    id: 'keep-me',
    name: '=1+1',
    brand: 'Buck, USA',
    category: 'Flashlights',
    status: 'for_sale',
    specs: 'Line one\nSays "hello", really',
    purchaseDate: '2024-02-02',
    purchasePrice: '19.99',
    targetPrice: '40',
    salePlatform: 'Facebook Marketplace',
    saleDate: '',
    salePrice: '',
    fees: '0',
    createdAt: 10,
    updatedAt: 20,
  });
  const csv = itemsToCsv([original]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const parsed = parseCsv(csv);
  const mapping = suggestMapping(parsed.headers);
  const result = rowsToItems(parsed.rows, mapping, {
    headers: parsed.headers,
    appendUnmapped: true,
    combineFeeColumns: true,
    defaultCategory: 'Knives',
    categories: ['Knives', 'Electronics'],
  });
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.name, '=1+1');
  assert.equal(item.brand, 'Buck, USA');
  assert.equal(item.category, 'Flashlights');
  assert.equal(item.status, 'for_sale');
  assert.equal(item.specs, 'Line one\nSays "hello", really');
  assert.equal(item.purchasePrice, 1999);
  assert.equal(item.targetPrice, 4000);
  assert.equal(item.fees, 0);
  assert.equal(item.salePrice, null);
  assert.equal(item.salePlatform, 'Facebook Marketplace');
  assert.equal(item.purchaseDate, '2024-02-02');
  assert.ok(result.categories.includes('Flashlights'));
});

test('quoted commas, newlines, a BOM, and duplicate headers parse', () => {
  const parsed = parseCsv('\uFEFFName,Notes,Notes\n"A, B","line1\nline2 ""q""",Second\n\n');
  assert.deepEqual(parsed.headers, ['Name', 'Notes', 'Notes (2)']);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].Name, 'A, B');
  assert.equal(parsed.rows[0].Notes, 'line1\nline2 "q"');
  assert.equal(parsed.rows[0]['Notes (2)'], 'Second');
});

test('a saved column map overrides the suggestion and will not reuse a column', () => {
  const mapping = applySavedMapping(['Item', 'Paid'], { name: 'Paid' });
  assert.equal(mapping.name, 'Paid');
  assert.equal(mapping.purchasePrice, '');
});
