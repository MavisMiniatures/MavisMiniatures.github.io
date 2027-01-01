import test from 'node:test';
import assert from 'node:assert/strict';

import {
  THEME_STORAGE_KEY,
  applyTheme,
  getStoredTheme,
  getTheme,
  initTheme,
  normalizeTheme,
  toggleTheme,
} from '../js/theme.js';

function createMockEnv(initialTheme = null) {
  const store = new Map();
  if (initialTheme !== null) {
    store.set(THEME_STORAGE_KEY, initialTheme);
  }
  const meta = { content: '#7a200d' };
  const doc = {
    documentElement: { dataset: {} },
    querySelector(selector) {
      return selector === 'meta[name="theme-color"]' ? meta : null;
    },
  };
  const storage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
  };
  return { doc, storage, meta, store };
}

test('normalizeTheme defaults unknown values to light', () => {
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme(' DARK '), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme(''), 'light');
  assert.equal(normalizeTheme(null), 'light');
  assert.equal(normalizeTheme('sepia'), 'light');
});

test('applyTheme updates html data-theme, theme-color meta, and storage', () => {
  const { doc, storage, meta, store } = createMockEnv();

  assert.equal(applyTheme('dark', { doc, storage }), 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#1f1b18');
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');

  assert.equal(applyTheme('light', { doc, storage }), 'light');
  assert.equal(doc.documentElement.dataset.theme, undefined);
  assert.equal(meta.content, '#7a200d');
  assert.equal(store.get(THEME_STORAGE_KEY), 'light');
});

test('initTheme reads stored preference without overwriting storage', () => {
  const { doc, storage, meta, store } = createMockEnv('dark');
  assert.equal(getStoredTheme(storage), 'dark');
  assert.equal(initTheme({ doc, storage }), 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#1f1b18');
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');

  const emptyEnv = createMockEnv();
  assert.equal(initTheme({ doc: emptyEnv.doc, storage: emptyEnv.storage }), 'light');
  assert.equal(emptyEnv.store.has(THEME_STORAGE_KEY), false);
});

test('toggleTheme flips between light and dark and persists the selection', () => {
  const { doc, storage, meta, store } = createMockEnv();

  assert.equal(getTheme(doc, storage), 'light');
  assert.equal(toggleTheme({ doc, storage }), 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#1f1b18');
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');

  assert.equal(toggleTheme({ doc, storage }), 'light');
  assert.equal(doc.documentElement.dataset.theme, undefined);
  assert.equal(meta.content, '#7a200d');
  assert.equal(store.get(THEME_STORAGE_KEY), 'light');
});
