import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMoney, parseMoney } from '../lib/money.js';
import {
  filterItems,
  itemNetCents,
  normalizeDate,
  normalizeItem,
  normalizePlatform,
  normalizeStatus,
  sortItems,
  summarize,
} from '../lib/items.js';

test('parses sheet and form dollar amounts into cents', () => {
  assert.equal(parseMoney('$1,234.50'), 123450);
  assert.equal(parseMoney('186'), 18600);
  assert.equal(parseMoney('12.5'), 1250);
  assert.equal(parseMoney('10.005'), 1001);
  assert.equal(parseMoney('(12.50)'), -1250);
  assert.equal(parseMoney(19.99), 1999);
  assert.equal(parseMoney(0.1 + 0.2), 30);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney(null), null);
  assert.equal(formatMoney(123450), '$1,234.50');
  assert.equal(formatMoney(-6150, { signed: true }), '-$61.50');
  assert.equal(formatMoney(1050, { signed: true }), '+$10.50');
  assert.equal(formatMoney(0, { signed: true }), '$0.00');
  assert.equal(formatMoney(null), '\u2014');
});

test('net profit is sale minus cost minus fees', () => {
  const flip = normalizeItem({
    name: 'Para 3',
    status: 'sold',
    category: 'Knives',
    purchasePrice: '186.00',
    salePrice: '$220.00',
    fees: '23.50',
  });
  assert.equal(flip.purchasePrice, 18600);
  assert.equal(flip.salePrice, 22000);
  assert.equal(flip.fees, 2350);
  assert.equal(itemNetCents(flip), 1050);
  assert.equal(formatMoney(itemNetCents(flip), { signed: true }), '+$10.50');

  const loss = normalizeItem({
    name: 'AirPods Pro',
    status: 'Sold',
    category: 'Electronics',
    purchasePrice: 199,
    salePrice: 150,
    fees: '12.50',
  });
  assert.equal(itemNetCents(loss), -6150);
  assert.equal(formatMoney(itemNetCents(loss), { signed: true }), '-$61.50');
});

test('blank prices on a sold item count as zero', () => {
  const item = normalizeItem({ name: 'Oops', status: 'sold', purchasePrice: '10', fees: '2' });
  assert.equal(item.salePrice, null);
  assert.equal(itemNetCents(item), -1200);
  const summary = summarize([item]);
  assert.equal(summary.revenueCents, 0);
  assert.equal(summary.feesCents, 200);
  assert.equal(summary.netCents, -1200);
  assert.equal(summary.activeCount, 0);
});

test('summary splits owned value, listings, and realized profit', () => {
  const items = [
    normalizeItem({ name: 'Keeper', status: 'Keeper', purchasePrice: '80', category: 'Knives' }),
    normalizeItem({
      name: 'Listed',
      status: 'For Sale',
      purchasePrice: '50',
      targetPrice: '90',
      category: 'Knives',
    }),
    normalizeItem({ name: 'Want', status: 'Wishlist', purchasePrice: '500', targetPrice: '40', category: 'Knives' }),
    normalizeItem({
      name: 'Gone',
      status: 'Sold',
      purchasePrice: '20',
      salePrice: '35',
      fees: '5',
      category: 'Electronics',
    }),
    normalizeItem({ name: 'Gift', status: 'Keeper', category: 'Knives' }),
  ];

  const all = summarize(items, 'all');
  assert.equal(all.activeCount, 3);
  assert.equal(all.investedCents, 13000);
  assert.equal(all.listedCount, 1);
  assert.equal(all.askingCents, 9000);
  assert.equal(all.soldCount, 1);
  assert.equal(all.revenueCents, 3500);
  assert.equal(all.feesCents, 500);
  assert.equal(all.netCents, 1000);

  const knives = summarize(items, 'Knives');
  assert.equal(knives.activeCount, 3);
  assert.equal(knives.soldCount, 0);
  assert.equal(knives.netCents, 0);
  assert.equal(knives.revenueCents, 0);

  const electronics = summarize(items, 'Electronics');
  assert.equal(electronics.activeCount, 0);
  assert.equal(electronics.investedCents, 0);
  assert.equal(electronics.revenueCents, 3500);
  assert.equal(electronics.netCents, 1000);

  assert.deepEqual(summarize([], 'Knives'), {
    activeCount: 0,
    investedCents: 0,
    listedCount: 0,
    askingCents: 0,
    soldCount: 0,
    revenueCents: 0,
    feesCents: 0,
    netCents: 0,
  });
});

test('a sale price does not hit profit until the item is sold', () => {
  const listed = normalizeItem({
    name: 'Early',
    status: 'for_sale',
    purchasePrice: '10',
    salePrice: '30',
    category: 'Knives',
  });
  assert.equal(itemNetCents(listed), 2000);
  assert.equal(summarize([listed]).netCents, 0);
  assert.equal(summarize([listed]).revenueCents, 0);
  assert.equal(summarize([listed]).activeCount, 1);
  assert.equal(summarize([listed]).investedCents, 1000);
});

test('search, status, and sort', () => {
  const items = [
    normalizeItem({
      name: 'Para 3',
      brand: 'Spyderco',
      specs: 'S45VN micarta',
      category: 'Knives',
      status: 'keeper',
      purchaseDate: '2020-01-01',
      purchasePrice: '10',
      updatedAt: 1,
    }),
    normalizeItem({
      name: 'Bravo',
      brand: 'Benchmade',
      category: 'Knives',
      status: 'sold',
      purchaseDate: '2024-05-01',
      purchasePrice: '40',
      salePrice: '20',
      updatedAt: 2,
    }),
    normalizeItem({ name: 'alpha', category: 'Electronics', status: 'wishlist', updatedAt: 3 }),
  ];

  assert.equal(filterItems(items, { query: 'spy s45' }).length, 1);
  assert.equal(filterItems(items, { query: 'benchmade' }).length, 1);
  assert.equal(filterItems(items, { status: 'sold' }).length, 1);
  assert.equal(filterItems(items, { category: 'Electronics' }).map((item) => item.name)[0], 'alpha');
  assert.deepEqual(
    sortItems(items, 'name').map((item) => item.name),
    ['alpha', 'Bravo', 'Para 3'],
  );
  assert.equal(sortItems(items, 'updated')[0].name, 'alpha');
  assert.deepEqual(
    sortItems(items, 'purchaseDate').map((item) => item.name),
    ['Bravo', 'Para 3', 'alpha'],
  );
  assert.equal(sortItems(items, 'profit')[0].name, 'Bravo');
});

test('dates, statuses, and platforms normalize', () => {
  const serial = Math.round((Date.UTC(2024, 0, 15) - Date.UTC(1899, 11, 30)) / 86400000);
  assert.equal(normalizeDate(serial), '2024-01-15');
  assert.equal(normalizeDate(String(serial)), '2024-01-15');
  assert.equal(normalizeDate('1/15/2024'), '2024-01-15');
  assert.equal(normalizeDate('15/1/2024'), '2024-01-15');
  assert.equal(normalizeDate('Jan 15, 2024'), '2024-01-15');
  assert.equal(normalizeDate('2024-01-15T05:00:00Z'), '2024-01-15');
  assert.equal(normalizeDate('2024/1/5'), '2024-01-05');
  assert.equal(normalizeDate('02/31/2024'), '');
  assert.equal(normalizeStatus('Keepers'), 'keeper');
  assert.equal(normalizeStatus('Upgrades / Wishlist'), 'wishlist');
  assert.equal(normalizeStatus('For Sale'), 'for_sale');
  assert.equal(normalizeStatus('for_sale'), 'for_sale');
  assert.equal(normalizeStatus('Sold'), 'sold');
  assert.equal(normalizeStatus(''), 'keeper');
  assert.equal(normalizePlatform('FB'), 'Facebook Marketplace');
  assert.equal(normalizePlatform('ebay'), 'eBay');
  assert.equal(normalizePlatform('Craigslist'), 'Other');
  assert.equal(normalizePlatform(''), '');
});

test('normalizeItem rejects stored cents so prices cannot grow by 100', () => {
  assert.throws(
    () => normalizeItem({ name: 'Twice', moneyUnit: 'cents', purchasePrice: 8000 }),
    /dollar amounts/,
  );
});
