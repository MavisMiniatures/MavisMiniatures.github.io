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
  const meta = { content: '#1f1b18' };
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

test('normalizeTheme defaults unknown values to dark', () => {
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme(' LIGHT '), 'light');
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme(' DARK '), 'dark');
  assert.equal(normalizeTheme(''), 'dark');
  assert.equal(normalizeTheme(null), 'dark');
  assert.equal(normalizeTheme(undefined), 'dark');
  assert.equal(normalizeTheme('sepia'), 'dark');
});

test('applyTheme updates html data-theme, theme-color meta, and storage', () => {
  const { doc, storage, meta, store } = createMockEnv();

  assert.equal(applyTheme('light', { doc, storage }), 'light');
  assert.equal(doc.documentElement.dataset.theme, 'light');
  assert.equal(meta.content, '#7a200d');
  assert.equal(store.get(THEME_STORAGE_KEY), 'light');

  assert.equal(applyTheme('dark', { doc, storage }), 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#1f1b18');
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');
});

test('initTheme reads stored preference without overwriting storage', () => {
  const { doc, storage, meta, store } = createMockEnv('light');
  assert.equal(getStoredTheme(storage), 'light');
  assert.equal(initTheme({ doc, storage }), 'light');
  assert.equal(doc.documentElement.dataset.theme, 'light');
  assert.equal(meta.content, '#7a200d');
  assert.equal(store.get(THEME_STORAGE_KEY), 'light');

  const emptyEnv = createMockEnv();
  assert.equal(initTheme({ doc: emptyEnv.doc, storage: emptyEnv.storage }), 'dark');
  assert.equal(emptyEnv.doc.documentElement.dataset.theme, 'dark');
  assert.equal(emptyEnv.meta.content, '#1f1b18');
  assert.equal(emptyEnv.store.has(THEME_STORAGE_KEY), false);

  const throwingStorage = {
    getItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(getStoredTheme(throwingStorage), 'dark');
  assert.equal(initTheme({ doc: emptyEnv.doc, storage: throwingStorage }), 'dark');
});

test('toggleTheme flips between dark and light and persists the selection', () => {
  const { doc, storage, meta, store } = createMockEnv();

  assert.equal(getTheme(doc, storage), 'dark');
  assert.equal(toggleTheme({ doc, storage }), 'light');
  assert.equal(doc.documentElement.dataset.theme, 'light');
  assert.equal(meta.content, '#7a200d');
  assert.equal(store.get(THEME_STORAGE_KEY), 'light');

  assert.equal(toggleTheme({ doc, storage }), 'dark');
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(meta.content, '#1f1b18');
  assert.equal(store.get(THEME_STORAGE_KEY), 'dark');

  const ephemEnv = createMockEnv();
  assert.equal(
    toggleTheme({ doc: ephemEnv.doc, storage: ephemEnv.storage, persist: false }),
    'light'
  );
  assert.equal(ephemEnv.doc.documentElement.dataset.theme, 'light');
  assert.equal(ephemEnv.store.has(THEME_STORAGE_KEY), false);
  assert.equal(
    toggleTheme({ doc: ephemEnv.doc, storage: ephemEnv.storage, persist: false }),
    'dark'
  );
  assert.equal(ephemEnv.doc.documentElement.dataset.theme, 'dark');
  assert.equal(ephemEnv.store.has(THEME_STORAGE_KEY), false);
});
