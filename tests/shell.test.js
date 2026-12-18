import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the pages shell is static, relative, and offline-capable', () => {
  for (const file of ['index.html', 'app.js', 'styles.css', 'sw.js', 'manifest.webmanifest']) {
    const text = readFileSync(join(root, file), 'utf8');
    assert.doesNotMatch(text, /https?:\/\//i, file);
    assert.doesNotMatch(text, /googleapis|google-analytics|cdn\./i, file);
  }

  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /href="\.\/manifest\.webmanifest"/);

  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('./'), icon.src);
    assert.ok(existsSync(join(root, icon.src.slice(2))), icon.src);
  }

  const app = readFileSync(join(root, 'app.js'), 'utf8');
  assert.match(app, /navigator\.serviceWorker\.register\('\.\/sw\.js', \{ scope: '\.\/', updateViaCache: 'none' \}\)/);
  const db = readFileSync(join(root, 'lib/db.js'), 'utf8');
  assert.match(db, /const DB_NAME = 'collection'/);
  assert.match(db, /indexedDB\.open\(DB_NAME, DB_VERSION\)/);

  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const assets = [...sw.matchAll(/'\.\/[^']+'/g)].map((match) => match[0].slice(1, -1));
  assert.ok(assets.includes('./index.html'));
  assert.ok(assets.includes('./sw.js') === false);
  for (const asset of assets) {
    const relative = asset.replace(/^\.\//, '');
    assert.ok(existsSync(join(root, relative)), relative);
  }
});
