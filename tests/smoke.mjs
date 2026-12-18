// Browser smoke test for the GitHub Pages path. Not part of `node --test`.
// Requires playwright-core and Chrome:
//   npm install --prefix /tmp/pw playwright-core
//   node tests/smoke.mjs

import { mkdir, writeFile } from 'node:fs/promises';

const playwright = await import('playwright-core').catch(() =>
  import('/tmp/pw/node_modules/playwright-core/index.mjs'),
);
const { chromium } = playwright;

const base = process.env.COLLECTION_URL || 'http://127.0.0.1:8765/collection/';
const shots = '/tmp/collection-shots';
await mkdir(shots, { recursive: true });

const csv = [
  'Item,Brand,Paid,Status,Steel,Handle',
  'Bugout,Benchmade,162,Keeper,S30V,Grivory',
  '',
].join('\n');
const csvPath = '/tmp/collection-sheet.csv';
await writeFile(csvPath, csv);

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const pageErrors = [];
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on('pageerror', (error) => pageErrors.push(String(error)));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await page.goto(base);
await page.waitForSelector('body[data-ready="true"]');
await page.waitForFunction(async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  return Boolean(registration?.active);
});
const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope);
assert(scope.endsWith('/collection/'), `service worker scope was ${scope}`);

await page.reload();
await page.waitForSelector('body[data-ready="true"]');
await page.waitForFunction(() => navigator.serviceWorker.controller);

async function addItem(fields) {
  await page.locator('#add-btn').click();
  await page.locator('#editor').waitFor({ state: 'visible' });
  if (fields.name) await page.locator('#field-name').fill(fields.name);
  if (fields.brand) await page.locator('#field-brand').fill(fields.brand);
  if (fields.category) await page.locator('#field-category').selectOption(fields.category);
  if (fields.status) await page.locator('#field-status').selectOption(fields.status);
  if (fields.specs) await page.locator('#field-specs').fill(fields.specs);
  if (fields.purchaseDate) await page.locator('#field-purchase-date').fill(fields.purchaseDate);
  if (fields.purchasePrice) await page.locator('#field-purchase-price').fill(fields.purchasePrice);
  if (fields.targetPrice) await page.locator('#field-target-price').fill(fields.targetPrice);
  if (fields.platform) await page.locator('#field-platform').selectOption(fields.platform);
  if (fields.saleDate) await page.locator('#field-sale-date').fill(fields.saleDate);
  if (fields.salePrice) await page.locator('#field-sale-price').fill(fields.salePrice);
  if (fields.fees) await page.locator('#field-fees').fill(fields.fees);
  if (fields.expectPreview) {
    await page.locator('#field-fees').blur();
    const preview = await page.locator('#net-preview').innerText();
    assert(preview.includes(fields.expectPreview), `preview was ${preview}`);
  }
  if (fields.shot) await page.screenshot({ path: fields.shot });
  await page.locator('#save-btn').click();
  await page.locator('#editor').waitFor({ state: 'hidden' });
}

await page.locator('#data-btn').click();
await page.locator('#new-category').fill('Flashlights');
await page.locator('#add-category-form button').click();
await page.locator('#category-manager').getByText('Flashlights', { exact: true }).waitFor();
await page.locator('#data-close').click();

await addItem({
  name: 'Para 3',
  brand: 'Spyderco',
  category: 'Knives',
  status: 'keeper',
  specs: 'S45VN, micarta, LNIB',
  purchaseDate: '2024-01-15',
  purchasePrice: '186',
  targetPrice: '240',
});

await addItem({
  name: 'AirPods Pro',
  brand: 'Apple',
  category: 'Electronics',
  status: 'sold',
  purchasePrice: '199',
  salePrice: '150',
  fees: '12.50',
  platform: 'eBay',
  saleDate: '2024-06-01',
  expectPreview: '-$61.50',
  shot: `${shots}/editor.png`,
});

await addItem({
  name: 'Wizard C2',
  brand: 'Armytek',
  category: 'Flashlights',
  status: 'wishlist',
  targetPrice: '90',
});

async function text(id) {
  return (await page.locator(`#${id}`).innerText()).trim();
}

assert((await text('active-count')) === '1', `owned ${await text('active-count')}`);
assert((await text('invested')) === '$186.00', `invested ${await text('invested')}`);
assert((await text('listed-count')) === '0', 'listed');
assert((await text('revenue')) === '$150.00', `revenue ${await text('revenue')}`);
assert((await text('fees')) === '$12.50', `fees ${await text('fees')}`);
assert((await text('net')) === '-$61.50', `net ${await text('net')}`);

await page.locator('#category-filter').selectOption('Electronics');
assert((await text('active-count')) === '0', 'electronics owned');
assert((await text('invested')) === '$0.00', 'electronics invested');
assert((await text('revenue')) === '$150.00', 'electronics revenue');
assert((await text('net')) === '-$61.50', 'electronics net');
await page.locator('#tab-sold').click();
assert((await page.locator('.item-name').allInnerTexts()).includes('AirPods Pro'), 'sold tab');

await page.locator('#category-filter').selectOption('Knives');
assert((await text('active-count')) === '1', 'knives owned');
assert((await text('invested')) === '$186.00', 'knives invested');
assert((await text('net')) === '$0.00', 'knives net');
await page.locator('#tab-keeper').click();
await page.locator('#search').fill('s45');
assert((await page.locator('#result-summary').innerText()).startsWith('1 of 1'), await page.locator('#result-summary').innerText());
await page.locator('#search').fill('airpods');
assert((await page.locator('#result-summary').innerText()).startsWith('0 of 1'), 'search miss');
await page.locator('#search').fill('');

await page.locator('#category-filter').selectOption('all');
await page.locator('#theme-btn').click();
assert((await page.locator('#theme-btn').innerText()) === 'Light', 'theme light');
assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'data-theme light');
await page.locator('#theme-btn').click();
assert((await page.locator('#theme-btn').innerText()) === 'Dark', 'theme dark');
await page.screenshot({ path: `${shots}/desktop-dark.png`, fullPage: true });
await page.locator('#theme-btn').click();

await page.locator('#data-btn').click();
await page.locator('#csv-file').setInputFiles(csvPath);
await page.locator('#csv-preview').getByText('Bugout').waitFor();
await page.locator('#csv-fee-note').waitFor({ state: 'attached' });
const preview = await page.locator('#csv-preview').innerText();
assert(preview.includes('1 ready to add'), preview);
await page.locator('#csv-import').click();
await page.getByText('Imported 1 item').waitFor();
await page.locator('#data-close').click();
await page.locator('#tab-keeper').click();
assert((await text('invested')) === '$348.00', `invested after import ${await text('invested')}`);
await page.getByRole('button', { name: /Bugout/ }).click();
assert((await page.locator('#field-specs').inputValue()).includes('Steel: S30V'), 'imported specs');
assert((await page.locator('#field-specs').inputValue()).includes('Handle: Grivory'), 'imported handle');
await page.locator('#editor-cancel').click();

const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('#data-btn').click().then(async () => {
    await page.locator('#json-export').click();
  }),
]);
const backupPath = `${shots}/backup.json`;
await download.saveAs(backupPath);
await page.locator('#data-close').click();

await page.getByRole('button', { name: /Bugout/ }).click();
await page.locator('#delete-btn').click();
await page.locator('#confirm-ok').click();
await page.locator('#editor').waitFor({ state: 'hidden' });
assert((await text('invested')) === '$186.00', 'invested after delete');

await page.locator('#data-btn').click();
await page.locator('#json-file').setInputFiles(backupPath);
await page.locator('#confirm-ok').click();
await page.getByText(/Restored/).waitFor();
await page.locator('#data-close').click();
assert((await text('invested')) === '$348.00', 'invested after restore');
await page.locator('#tab-keeper').click();
await page.getByText('Bugout').first().waitFor();

const names = await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name));
assert(names.includes('collection'), `databases ${names.join(',')}`);

await page.setViewportSize({ width: 390, height: 844 });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
assert(!overflow, 'mobile page overflows horizontally');
await page.screenshot({ path: `${shots}/mobile.png`, fullPage: true });
await page.setViewportSize({ width: 1280, height: 900 });
await page.screenshot({ path: `${shots}/desktop.png`, fullPage: true });

await context.setOffline(true);
await page.reload();
await page.waitForSelector('body[data-ready="true"]', { timeout: 8000 });
assert((await text('invested')) === '$348.00', 'offline invested');
assert(await page.getByText('Para 3').count(), 'offline item');
await page.screenshot({ path: `${shots}/offline.png`, fullPage: true });

assert(pageErrors.length === 0, pageErrors.join('\n'));
await browser.close();
console.log('smoke ok');
