/**
 * Theme preference persistence and DOM application (light / dark).
 * Dark mode uses the warm dark-brown palette anchored on #1f1b18.
 */

export const THEME_STORAGE_KEY = 'mavis_theme';

const LIGHT_THEME_COLOR = '#7a200d';
const DARK_THEME_COLOR = '#1f1b18';

/**
 * Normalizes any raw theme string into `'dark'` or `'light'`.
 * @param {string|null|undefined} value
 * @returns {'light'|'dark'}
 */
export function normalizeTheme(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase() === 'dark'
    ? 'dark'
    : 'light';
}

/**
 * Reads the persisted theme from storage safely.
 * @param {Storage|null|undefined} [storage=globalThis.localStorage]
 * @returns {'light'|'dark'}
 */
export function getStoredTheme(storage = globalThis.localStorage) {
  try {
    return normalizeTheme(storage?.getItem?.(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

/**
 * Returns the currently active theme from `<html data-theme>` or storage.
 * @param {Document|null|undefined} [doc=globalThis.document]
 * @param {Storage|null|undefined} [storage=globalThis.localStorage]
 * @returns {'light'|'dark'}
 */
export function getTheme(doc = globalThis.document, storage = globalThis.localStorage) {
  const attr = doc?.documentElement?.dataset?.theme;
  if (attr === 'dark' || attr === 'light') {
    return attr;
  }
  return getStoredTheme(storage);
}

/**
 * Applies the theme to `document.documentElement.dataset.theme` and `<meta name="theme-color">`,
 * optionally persisting it to `localStorage`.
 * @param {'light'|'dark'|string} theme
 * @param {{ persist?: boolean, doc?: Document|null, storage?: Storage|null }} [options]
 * @returns {'light'|'dark'}
 */
export function applyTheme(
  theme,
  { persist = true, doc = globalThis.document, storage = globalThis.localStorage } = {}
) {
  const normalized = normalizeTheme(theme);
  const root = doc?.documentElement;
  if (root?.dataset) {
    if (normalized === 'dark') {
      root.dataset.theme = 'dark';
    } else {
      delete root.dataset.theme;
    }
  }

  const meta = doc?.querySelector?.('meta[name="theme-color"]');
  if (meta) {
    const color = normalized === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
    if (typeof meta.setAttribute === 'function') {
      meta.setAttribute('content', color);
    } else {
      meta.content = color;
    }
  }

  if (persist) {
    try {
      storage?.setItem?.(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage failures in private browsing or restricted environments.
    }
  }

  return normalized;
}

/**
 * Initializes the active theme from stored preference without rewriting storage.
 * @param {{ doc?: Document|null, storage?: Storage|null }} [options]
 * @returns {'light'|'dark'}
 */
export function initTheme(options = {}) {
  return applyTheme(getStoredTheme(options.storage), { ...options, persist: false });
}

/**
 * Toggles between `'light'` and `'dark'` and persists the new selection.
 * @param {{ persist?: boolean, doc?: Document|null, storage?: Storage|null }} [options]
 * @returns {'light'|'dark'}
 */
export function toggleTheme(options = {}) {
  const current = getTheme(options.doc, options.storage);
  return applyTheme(current === 'dark' ? 'light' : 'dark', options);
}
