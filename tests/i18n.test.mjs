import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { CREATURE_TYPES, SIZES } from '../js/config.js';
import {
  describeAvailability,
  filterMiniatures,
  formatAiRateLimitMessage,
  getPasswordResetEligibilityMessage,
  validateContactEmail,
  validatePasswordChange,
  validateUsername,
} from '../js/filters.js';
import {
  getLocale,
  normalizeLocale,
  setLocale,
  t,
  tp,
  translateCreatureType,
  translateSize,
} from '../js/i18n.js';
import { de } from '../js/locales/de.js';
import { en } from '../js/locales/en.js';

function flattenMessages(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenMessages(value, fullKey, out);
    } else {
      out[fullKey] = value;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const matches = String(str).match(/\{([a-zA-Z0-9_]+)\}/g) || [];
  return [...new Set(matches)].sort();
}

afterEach(() => {
  setLocale('en', { persist: false });
});

test('en and de dictionaries have identical keys, non-empty strings, and matching placeholders', () => {
  const enFlat = flattenMessages(en);
  const deFlat = flattenMessages(de);

  const enKeys = Object.keys(enFlat).sort();
  const deKeys = Object.keys(deFlat).sort();

  assert.deepEqual(deKeys, enKeys, 'Locale key sets must match exactly');

  for (const key of enKeys) {
    assert.equal(typeof enFlat[key], 'string', `en.${key} must be a string`);
    assert.equal(typeof deFlat[key], 'string', `de.${key} must be a string`);
    assert.ok(enFlat[key].trim().length > 0, `en.${key} must not be empty`);
    assert.ok(deFlat[key].trim().length > 0, `de.${key} must not be empty`);

    assert.deepEqual(
      extractPlaceholders(deFlat[key]),
      extractPlaceholders(enFlat[key]),
      `Placeholders mismatch for key "${key}"`
    );
  }
});

test('every CREATURE_TYPES and SIZES value has a translation in both en and de', () => {
  for (const type of CREATURE_TYPES) {
    assert.ok(Object.prototype.hasOwnProperty.call(en.types, type), `Missing en.types.${type}`);
    assert.ok(Object.prototype.hasOwnProperty.call(de.types, type), `Missing de.types.${type}`);
  }

  for (const size of SIZES) {
    assert.ok(Object.prototype.hasOwnProperty.call(en.sizes, size), `Missing en.sizes.${size}`);
    assert.ok(Object.prototype.hasOwnProperty.call(de.sizes, size), `Missing de.sizes.${size}`);
  }
});

test('every data-i18n* attribute in index.html resolves to a non-empty string in en and de', () => {
  const htmlPath = path.resolve(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const attrRegex = /data-i18n(?:-[a-z]+)?="([^"]+)"/g;
  const keys = new Set();
  let match;
  while ((match = attrRegex.exec(html)) !== null) {
    keys.add(match[1]);
  }

  assert.ok(keys.size > 50, 'Expected index.html to contain data-i18n attributes');

  const enFlat = flattenMessages(en);
  const deFlat = flattenMessages(de);
  for (const key of keys) {
    assert.ok(
      typeof enFlat[key] === 'string' && enFlat[key].trim().length > 0,
      `index.html references missing en key: ${key}`
    );
    assert.ok(
      typeof deFlat[key] === 'string' && deFlat[key].trim().length > 0,
      `index.html references missing de key: ${key}`
    );
  }
});

test('normalizeLocale, setLocale, t, and tp work with interpolation and fallback', () => {
  assert.equal(normalizeLocale('de-DE'), 'de');
  assert.equal(normalizeLocale('de_CH'), 'de');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('fr-FR'), 'en');
  assert.equal(normalizeLocale(''), 'en');

  assert.equal(getLocale(), 'en');
  assert.equal(t('header.borrowBag'), 'Borrow Bag');
  assert.equal(t('missing.key.example'), 'missing.key.example');
  assert.equal(tp('borrowBag.miniatureCount', 1), '1 miniature');
  assert.equal(tp('borrowBag.miniatureCount', 3), '3 miniatures');

  setLocale('de', { persist: false });
  assert.equal(getLocale(), 'de');
  assert.equal(t('header.borrowBag'), 'Leihbeutel');
  assert.equal(t('gallery.ownerLabel', { owner: 'Mavis' }), 'Besitzer: Mavis');
  assert.equal(tp('borrowBag.miniatureCount', 1), '1 Miniatur');
  assert.equal(tp('borrowBag.miniatureCount', 3), '3 Miniaturen');
});

test('translateCreatureType and translateSize localize canonical values and pass through unknown ones', () => {
  assert.equal(translateCreatureType('Dragon'), 'Dragon');
  assert.equal(translateSize('Tiny'), 'Tiny');

  setLocale('de', { persist: false });
  assert.equal(translateCreatureType('Dragon'), 'Drache');
  assert.equal(translateCreatureType('Undead'), 'Untoter');
  assert.equal(translateSize('Tiny'), 'Winzig');
  assert.equal(translateSize('Medium'), 'Mittelgroß');
  assert.equal(translateCreatureType('CustomType'), 'CustomType');
  assert.equal(translateSize('Colossal'), 'Colossal');
  assert.equal(translateCreatureType(''), '');
  assert.equal(translateSize(null), '');
});

test('helpers return localized German messages and match localized Type/Size in search', () => {
  setLocale('de', { persist: false });

  assert.deepEqual(describeAvailability({ lendable: false, status: 'not-lendable', total: 1 }), {
    text: 'Nur Ausstellung',
    cls: 'not-lendable',
  });
  assert.deepEqual(
    describeAvailability({ lendable: true, status: 'partial', total: 4, availableQty: 2 }),
    { text: '2/4 verfügbar', cls: 'partial' }
  );

  assert.match(validateUsername('A').error, /zwischen 2 und 40/i);
  assert.match(validateContactEmail('').error, /E-Mail-Adresse/i);
  assert.match(validatePasswordChange('12345', '12345').error, /mindestens 6/i);
  assert.match(
    getPasswordResetEligibilityMessage({ eligible: false, reason: 'unconfirmed' }),
    /Bestätigung deiner E-Mail-Adresse/i
  );
  assert.match(
    formatAiRateLimitMessage({
      reason: 'hourly_limit',
      hourly_limit: 20,
      retry_after_seconds: 600,
    }),
    /Stündliches KI-Autofill-Limit/i
  );
  assert.match(
    formatAiRateLimitMessage({ reason: 'daily_limit', daily_limit: 60, retry_after_seconds: 7200 }),
    /Tägliches KI-Autofill-Limit/i
  );

  const minis = [
    {
      id: '1',
      name: 'Ashwing',
      owner: 'Mavis',
      creature_type: 'Dragon',
      size: 'Tiny',
      tags: ['painted'],
    },
    {
      id: '2',
      name: 'Mossling',
      owner: 'Alex',
      creature_type: 'Plant',
      size: 'Small',
      tags: ['druid'],
    },
  ];

  assert.deepEqual(
    filterMiniatures(minis, { query: 'Drache' }).map((m) => m.id),
    ['1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { query: 'Winzig' }).map((m) => m.id),
    ['1']
  );
  // Canonical English values remain searchable even when German is active
  assert.deepEqual(
    filterMiniatures(minis, { query: 'Dragon' }).map((m) => m.id),
    ['1']
  );
});
