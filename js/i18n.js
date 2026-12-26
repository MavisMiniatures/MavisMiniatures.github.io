import { DEFAULT_LOCALE, LOCALES, SUPPORTED_LOCALES } from './locales/index.js';

export const LOCALE_STORAGE_KEY = 'mavis_locale_v1';

let currentLocale = DEFAULT_LOCALE;

function lookupPath(dict, key) {
  if (!dict || typeof key !== 'string' || !key) return undefined;
  const parts = key.split('.');
  let node = dict;
  for (const part of parts) {
    if (node == null || typeof node !== 'object' || !(part in node)) {
      return undefined;
    }
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(template, params = {}) {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    if (
      params &&
      Object.prototype.hasOwnProperty.call(params, name) &&
      params[name] !== undefined
    ) {
      return String(params[name]);
    }
    return match;
  });
}

function createCodeEl(text) {
  const el = document.createElement('code');
  el.textContent = text;
  return el;
}

function createStrongEl(text) {
  const el = document.createElement('strong');
  el.textContent = text;
  return el;
}

export function getSupportedLocales() {
  return SUPPORTED_LOCALES.map((entry) => ({ ...entry }));
}

export function normalizeLocale(raw) {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
  if (!clean) return DEFAULT_LOCALE;
  if (Object.prototype.hasOwnProperty.call(LOCALES, clean)) {
    return clean;
  }
  const primary = clean.split('-')[0];
  if (primary && Object.prototype.hasOwnProperty.call(LOCALES, primary)) {
    return primary;
  }
  return DEFAULT_LOCALE;
}

export function detectPreferredLocale() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved) {
        return normalizeLocale(saved);
      }
    }
  } catch {
    // Ignore storage errors
  }

  if (typeof navigator !== 'undefined') {
    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
    for (const candidate of candidates) {
      const clean = String(candidate ?? '')
        .trim()
        .toLowerCase()
        .replace(/_/g, '-');
      if (!clean) continue;
      if (Object.prototype.hasOwnProperty.call(LOCALES, clean)) {
        return clean;
      }
      const primary = clean.split('-')[0];
      if (primary && Object.prototype.hasOwnProperty.call(LOCALES, primary)) {
        return primary;
      }
    }
  }

  return DEFAULT_LOCALE;
}

export function getLocale() {
  return currentLocale;
}

export function setLocale(code, { persist = true } = {}) {
  const next = normalizeLocale(code);
  currentLocale = next;

  if (persist) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (typeof document !== 'undefined') {
    if (document.documentElement) {
      document.documentElement.lang = next;
    }
    document.title = t('site.title');
  }

  return currentLocale;
}

export function initI18n() {
  return setLocale(detectPreferredLocale(), { persist: false });
}

export function t(key, params = {}) {
  const dict = LOCALES[currentLocale] || LOCALES[DEFAULT_LOCALE];
  let template = lookupPath(dict, key);
  if (template === undefined && currentLocale !== DEFAULT_LOCALE) {
    template = lookupPath(LOCALES[DEFAULT_LOCALE], key);
  }
  if (template === undefined) {
    return key;
  }
  return interpolate(template, params);
}

export function tp(keyBase, count, params = {}) {
  const form = Number(count) === 1 ? 'one' : 'other';
  return t(`${keyBase}.${form}`, { count, ...params });
}

export function translateCreatureType(value) {
  const clean = String(value ?? '').trim();
  if (!clean) return '';
  const defaultTypes = LOCALES[DEFAULT_LOCALE]?.types;
  if (defaultTypes && Object.prototype.hasOwnProperty.call(defaultTypes, clean)) {
    return t(`types.${clean}`);
  }
  return clean;
}

export function translateSize(value) {
  const clean = String(value ?? '').trim();
  if (!clean) return '';
  const defaultSizes = LOCALES[DEFAULT_LOCALE]?.sizes;
  if (defaultSizes && Object.prototype.hasOwnProperty.call(defaultSizes, clean)) {
    return t(`sizes.${clean}`);
  }
  return clean;
}

export function renderRichText(el, key, nodes = {}, params = {}) {
  if (!el) return;
  const raw = t(key, params);
  const parts = raw.split(/(\{[a-zA-Z0-9_]+\})/g);
  const fragment = document.createDocumentFragment();

  for (const part of parts) {
    if (!part) continue;
    const match = part.match(/^\{([a-zA-Z0-9_]+)\}$/);
    if (match && nodes && Object.prototype.hasOwnProperty.call(nodes, match[1])) {
      const node = nodes[match[1]];
      if (node && typeof node === 'object' && 'nodeType' in node) {
        fragment.appendChild(node);
      } else if (node !== undefined && node !== null) {
        fragment.appendChild(document.createTextNode(String(node)));
      }
    } else {
      fragment.appendChild(document.createTextNode(part));
    }
  }

  el.replaceChildren(fragment);
}

export function applyStaticTranslations(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof document === 'undefined') return;

  if (document.documentElement) {
    document.documentElement.lang = currentLocale;
  }
  document.title = t('site.title');

  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  }
  for (const el of root.querySelectorAll('[data-i18n-aria-label]')) {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key) el.setAttribute('aria-label', t(key));
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  }
  for (const el of root.querySelectorAll('[data-i18n-alt]')) {
    const key = el.getAttribute('data-i18n-alt');
    if (key) el.setAttribute('alt', t(key));
  }

  const demoBannerText = document.getElementById('demoBannerText');
  if (demoBannerText) {
    renderRichText(demoBannerText, 'banners.demoText', {
      title: createStrongEl(t('banners.demoTitle')),
      setupFile: createCodeEl('SETUP.md'),
    });
  }

  const loginDemoHint = document.getElementById('loginDemoHint');
  if (loginDemoHint) {
    renderRichText(loginDemoHint, 'auth.demoHint', {
      admin: createCodeEl('mavis'),
      pending: createCodeEl('alex'),
    });
  }

  const editorAiPanelHint = document.getElementById('editorAiPanelHint');
  if (editorAiPanelHint) {
    renderRichText(editorAiPanelHint, 'editor.aiPanelHint', {
      nameField: createStrongEl(t('editor.aiNameWord')),
    });
  }

  const editorAiInfoBox = document.getElementById('editorAiInfoBox');
  if (editorAiInfoBox) {
    renderRichText(editorAiInfoBox, 'editor.aiInfoBox', {
      nameField: createStrongEl(t('editor.aiNameWord')),
    });
  }

  const roadmapSetupNotice = document.getElementById('roadmapSetupNotice');
  if (roadmapSetupNotice) {
    renderRichText(roadmapSetupNotice, 'roadmap.setupNotice', {
      schemaFile: createCodeEl('supabase/schema.sql'),
    });
  }

  const borrowBagEmpty = document.getElementById('borrowBagEmpty');
  if (borrowBagEmpty) {
    renderRichText(borrowBagEmpty, 'borrowBag.emptyHint', {
      bagBtn: createStrongEl(t('gallery.addToBagShort')),
    });
  }

  const loansSetupNotice = document.getElementById('loansSetupNotice');
  if (loansSetupNotice) {
    renderRichText(loansSetupNotice, 'loans.setupNotice', {
      loansTable: createCodeEl('public.loans'),
      schemaFile: createCodeEl('supabase/schema.sql'),
    });
  }
}
