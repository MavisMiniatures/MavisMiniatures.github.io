import { de } from './de.js';
import { en } from './en.js';

export const DEFAULT_LOCALE = 'en';

export const LOCALES = {
  en,
  de,
};

export const SUPPORTED_LOCALES = [
  { code: 'en', label: 'English', shortLabel: 'EN' },
  { code: 'de', label: 'Deutsch', shortLabel: 'DE' },
];
