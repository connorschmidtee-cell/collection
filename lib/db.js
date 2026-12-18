import { DEFAULT_CATEGORIES } from './items.js';

const DB_NAME = 'collection';
const DB_VERSION = 1;

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export function getAllItems(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('items', 'readonly').objectStore('items').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export function getMeta(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('meta', 'readonly').objectStore('meta').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function saveCategories(db, categories) {
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key: 'categories', value: categories });
  return transactionDone(tx);
}

export async function loadState(db) {
  const items = await getAllItems(db);
  const meta = await getMeta(db, 'categories');
  if (!meta) {
    const categories = [...DEFAULT_CATEGORIES];
    await saveCategories(db, categories);
    return { items, categories };
  }
  const categories = Array.isArray(meta.value)
    ? meta.value.filter((category) => typeof category === 'string' && category.trim())
    : [...DEFAULT_CATEGORIES];
  return { items, categories };
}

export function commitItem(db, item, categories) {
  const tx = db.transaction(['items', 'meta'], 'readwrite');
  tx.objectStore('items').put(item);
  tx.objectStore('meta').put({ key: 'categories', value: categories });
  return transactionDone(tx);
}

export function deleteItem(db, id) {
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').delete(id);
  return transactionDone(tx);
}

export function addItems(db, items, categories) {
  const tx = db.transaction(['items', 'meta'], 'readwrite');
  const store = tx.objectStore('items');
  for (const item of items) store.put(item);
  tx.objectStore('meta').put({ key: 'categories', value: categories });
  return transactionDone(tx);
}

export function replaceAll(db, { items, categories }) {
  const tx = db.transaction(['items', 'meta'], 'readwrite');
  const store = tx.objectStore('items');
  store.clear();
  for (const item of items) store.put(item);
  tx.objectStore('meta').put({ key: 'categories', value: categories });
  return transactionDone(tx);
}
