/**
 * Central catalog, unlock checks, validation, and DOM renderers for username symbols (#70).
 */

import { BADGE_DEFINITIONS, CONTEST_BADGE_DEFINITIONS, computeAllEarnedBadges } from './badges.js';
import { getUserRole, isModerator } from './filters.js';
import { t } from './i18n.js';

const CONTEST_BADGE_IDS = new Set(CONTEST_BADGE_DEFINITIONS.filter(Boolean).map((d) => d.id));
const TIER_5_BADGE_IDS = new Set(BADGE_DEFINITIONS.filter((d) => d.level === 5).map((d) => d.id));

/**
 * Ordered by default display priority when a user has multiple unlocked symbols
 * and has not explicitly selected one.
 */
export const USERNAME_SYMBOLS = Object.freeze([
  {
    id: 'founder',
    category: 'badge',
    artUrl: '/brand/crest-mark.svg',
    emoji: '⚜️',
    check: (_profile, badges) => badges.has('founder'),
  },
  {
    id: 'role_admin',
    category: 'role',
    artUrl: null,
    emoji: '⚔️',
    check: (profile) => getUserRole(profile) === 'admin',
  },
  {
    id: 'role_moderator',
    category: 'role',
    artUrl: null,
    emoji: '🛡️',
    check: (profile) => isModerator(profile),
  },
  {
    id: 'contest_winner',
    category: 'badge',
    artUrl: null,
    emoji: '🖌️',
    check: (_profile, badges) => {
      for (const id of badges) {
        if (CONTEST_BADGE_IDS.has(id) || id.startsWith('contest_winner')) {
          return true;
        }
      }
      return false;
    },
  },
  {
    id: 'tier_5_badge',
    category: 'badge',
    artUrl: null,
    emoji: '👑',
    check: (_profile, badges) => {
      for (const id of badges) {
        if (TIER_5_BADGE_IDS.has(id)) {
          return true;
        }
      }
      return false;
    },
  },
  {
    id: 'monster_menagerie',
    category: 'badge',
    artUrl: null,
    emoji: '🐉',
    check: (_profile, badges) => badges.has('monster_menagerie'),
  },
  {
    id: 'zero_pile_of_shame',
    category: 'badge',
    artUrl: null,
    emoji: '✨',
    check: (_profile, badges) => badges.has('zero_pile_of_shame'),
  },
]);

const SYMBOL_MAP = new Map(USERNAME_SYMBOLS.map((def) => [def.id, def]));

/**
 * Looks up a username symbol definition by ID.
 * @param {string|null|undefined} symbolId
 * @returns {object|null}
 */
export function getUsernameSymbolDefinition(symbolId) {
  const clean = String(symbolId ?? '').trim();
  return SYMBOL_MAP.get(clean) || null;
}

/**
 * Returns localized display metadata for a username symbol ID.
 * @param {string|null|undefined} symbolId
 * @returns {{ id: string, category: string, emoji: string, artUrl: string|null, label: string, tooltip: string, unlock: string }|null}
 */
export function getUsernameSymbolDisplay(symbolId) {
  const def = getUsernameSymbolDefinition(symbolId);
  if (!def) return null;
  const labelKey = `usernameSymbols.${def.id}.label`;
  const tooltipKey = `usernameSymbols.${def.id}.tooltip`;
  const unlockKey = `usernameSymbols.${def.id}.unlock`;
  const label = t(labelKey);
  const tooltip = t(tooltipKey);
  const unlock = t(unlockKey);
  return {
    id: def.id,
    category: def.category,
    emoji: def.emoji,
    artUrl: def.artUrl || null,
    label: label !== labelKey ? label : def.id,
    tooltip: tooltip !== tooltipKey ? tooltip : label !== labelKey ? label : def.id,
    unlock: unlock !== unlockKey ? unlock : '',
  };
}

/**
 * Returns all unlocked username symbol definitions for a profile, in priority order.
 * @param {object|null|undefined} profile
 * @param {Array<object>} [miniatures=[]]
 * @returns {Array<object>}
 */
export function getUnlockedUsernameSymbols(profile, miniatures = []) {
  if (!profile) return [];
  const earnedBadges = new Set(computeAllEarnedBadges(miniatures, profile));
  return USERNAME_SYMBOLS.filter((def) => def.check(profile, earnedBadges));
}

/**
 * Resolves the active username symbol display object to render next to a username.
 * Returns null if disabled, no profile exists, or no symbol is unlocked.
 * @param {object|null|undefined} profile
 * @param {Array<object>} [miniatures=[]]
 * @returns {{ id: string, category: string, emoji: string, artUrl: string|null, label: string, tooltip: string, unlock: string }|null}
 */
export function resolveActiveUsernameSymbol(profile, miniatures = []) {
  if (!profile || profile.show_username_symbol === false) return null;
  const unlocked = getUnlockedUsernameSymbols(profile, miniatures);
  if (unlocked.length === 0) return null;

  const preferred = String(profile.username_symbol ?? '').trim();
  if (preferred && unlocked.some((def) => def.id === preferred)) {
    return getUsernameSymbolDisplay(preferred);
  }
  return getUsernameSymbolDisplay(unlocked[0].id);
}

/**
 * Validates and normalizes username symbol preferences against unlocked symbol IDs.
 * @param {object} [input={}]
 * @param {string[]|Set<string>} [unlockedSymbolIds=[]]
 * @returns {{ valid: boolean, value: { show_username_symbol: boolean, username_symbol: string }, error: string }}
 */
export function validateUsernameSymbolInput(input = {}, unlockedSymbolIds = []) {
  const show_username_symbol = input.show_username_symbol !== false;
  const set =
    unlockedSymbolIds instanceof Set ? unlockedSymbolIds : new Set(unlockedSymbolIds || []);
  const raw = String(input.username_symbol ?? '').trim();
  const username_symbol = raw && set.has(raw) ? raw : '';
  return {
    valid: true,
    value: {
      show_username_symbol,
      username_symbol,
    },
    error: '',
  };
}

/**
 * Merges a primary profile record with public contributor stats so badge/symbol checks
 * stay accurate even when only a single gallery page is loaded.
 * @param {object|null|undefined} baseProfile
 * @param {object|null|undefined} publicProfile
 * @returns {object|null}
 */
export function mergeContributorStatsForProfile(baseProfile, publicProfile) {
  if (!baseProfile) return publicProfile || null;
  if (!publicProfile) return baseProfile;
  const maxInt = (a, b) => Math.max(Number.parseInt(a, 10) || 0, Number.parseInt(b, 10) || 0);
  const badgeSet = new Set([
    ...(Array.isArray(baseProfile.badges) ? baseProfile.badges : []),
    ...(Array.isArray(publicProfile.badges) ? publicProfile.badges : []),
  ]);
  const baseTotal = Number.parseInt(baseProfile.miniatures_total_count, 10) || 0;
  const pubTotal = Number.parseInt(publicProfile.miniatures_total_count, 10) || 0;
  return {
    ...publicProfile,
    ...baseProfile,
    username: baseProfile.username || publicProfile.username,
    role: baseProfile.role || publicProfile.role,
    is_admin: Boolean(baseProfile.is_admin || publicProfile.is_admin),
    show_username_symbol:
      baseProfile.show_username_symbol !== undefined
        ? baseProfile.show_username_symbol !== false
        : publicProfile.show_username_symbol !== false,
    username_symbol:
      baseProfile.username_symbol !== undefined && baseProfile.username_symbol !== null
        ? String(baseProfile.username_symbol).trim()
        : String(publicProfile.username_symbol ?? '').trim(),
    badges: Array.from(badgeSet),
    libraries_count: maxInt(baseProfile.libraries_count, publicProfile.libraries_count),
    forum_activity_count: maxInt(
      baseProfile.forum_activity_count,
      publicProfile.forum_activity_count
    ),
    completed_loans_count: maxInt(
      baseProfile.completed_loans_count,
      publicProfile.completed_loans_count
    ),
    lfg_games_count: maxInt(baseProfile.lfg_games_count, publicProfile.lfg_games_count),
    lfg_signups_count: maxInt(baseProfile.lfg_signups_count, publicProfile.lfg_signups_count),
    miniatures_total_count: maxInt(baseTotal, pubTotal),
    terrain_total_count: maxInt(baseProfile.terrain_total_count, publicProfile.terrain_total_count),
    menagerie_types_count: maxInt(
      baseProfile.menagerie_types_count,
      publicProfile.menagerie_types_count
    ),
    all_miniatures_painted: Boolean(
      baseTotal >= pubTotal && baseTotal > 0
        ? baseProfile.all_miniatures_painted
        : publicProfile.all_miniatures_painted || baseProfile.all_miniatures_painted
    ),
  };
}

/**
 * Resolves the best available profile object for a given username, preferring explicitProfile
 * or currentProfile (when matching) merged with public contributor stats.
 * @param {string|null|undefined} username
 * @param {{ contributorsByName?: Map<string, object>|null, currentProfile?: object|null, explicitProfile?: object|null }} [options={}]
 * @returns {object|null}
 */
export function resolveProfileForUsername(
  username,
  { contributorsByName = null, currentProfile = null, explicitProfile = null } = {}
) {
  const key = String(username ?? '')
    .trim()
    .toLowerCase();
  const publicMatch =
    key && contributorsByName instanceof Map ? contributorsByName.get(key) || null : null;

  if (explicitProfile) {
    return mergeContributorStatsForProfile(explicitProfile, publicMatch);
  }

  if (
    currentProfile &&
    key &&
    String(currentProfile.username ?? '')
      .trim()
      .toLowerCase() === key
  ) {
    return mergeContributorStatsForProfile(currentProfile, publicMatch);
  }

  return publicMatch;
}

function filterOwnerMiniatures(miniatures, username) {
  const key = String(username ?? '')
    .trim()
    .toLowerCase();
  if (!key || !Array.isArray(miniatures) || miniatures.length === 0) return [];
  return miniatures.filter(
    (m) =>
      m &&
      m.is_active !== false &&
      String(m.owner ?? '')
        .trim()
        .toLowerCase() === key
  );
}

/**
 * Builds the DOM element for a single username symbol with an instant CSS tooltip.
 * @param {{ id: string, emoji: string, artUrl: string|null, tooltip: string }} symbolDisplay
 * @param {Document} [doc=document]
 * @returns {HTMLSpanElement}
 */
export function createUsernameSymbolElement(symbolDisplay, doc = document) {
  const span = doc.createElement('span');
  span.className = 'username-symbol';
  span.setAttribute('role', 'img');
  span.setAttribute('data-symbol-id', symbolDisplay.id);
  span.setAttribute('data-tooltip', symbolDisplay.tooltip);
  span.setAttribute('aria-label', symbolDisplay.tooltip);
  // Empty title suppresses any ancestor button's native tooltip while hovering the symbol.
  span.title = '';

  if (symbolDisplay.artUrl) {
    const img = doc.createElement('img');
    img.className = 'username-symbol-img';
    img.src = symbolDisplay.artUrl;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    span.appendChild(img);
  } else {
    span.textContent = symbolDisplay.emoji;
  }

  return span;
}

function resolveSymbolFromOptions(username, options = {}) {
  if (options.symbolOverride !== undefined) {
    return options.symbolOverride || null;
  }
  const profile = resolveProfileForUsername(username, options);
  if (!profile) return null;
  const ownerMinis = filterOwnerMiniatures(options.miniatures, username);
  return resolveActiveUsernameSymbol(profile, ownerMinis);
}

/**
 * Creates an inline DOM node displaying a username with its active symbol (if any).
 * @param {string} username
 * @param {{ contributorsByName?: Map<string, object>|null, currentProfile?: object|null, explicitProfile?: object|null, miniatures?: Array<object>, nameClass?: string, symbolOverride?: object|null, doc?: Document }} [options={}]
 * @returns {HTMLSpanElement}
 */
export function createUsernameNode(username, options = {}) {
  const doc = options.doc || document;
  const wrap = doc.createElement('span');
  wrap.className = 'username-with-symbol';

  const nameSpan = doc.createElement('span');
  nameSpan.className = options.nameClass || 'username-text';
  nameSpan.textContent = String(username ?? '');
  wrap.appendChild(nameSpan);

  const symbol = resolveSymbolFromOptions(username, options);
  if (symbol) {
    wrap.appendChild(createUsernameSymbolElement(symbol, doc));
  }

  return wrap;
}

/**
 * Replaces the contents of a container element with a username and its active symbol (if any).
 * @param {HTMLElement|null|undefined} containerEl
 * @param {string} username
 * @param {{ contributorsByName?: Map<string, object>|null, currentProfile?: object|null, explicitProfile?: object|null, miniatures?: Array<object>, nameClass?: string, symbolOverride?: object|null, doc?: Document }} [options={}]
 */
export function renderUsernameWithSymbol(containerEl, username, options = {}) {
  if (!containerEl) return;
  const doc = options.doc || document;
  containerEl.replaceChildren();

  const nameSpan = doc.createElement('span');
  nameSpan.className = options.nameClass || 'username-text';
  nameSpan.textContent = String(username ?? '');
  containerEl.appendChild(nameSpan);

  const symbol = resolveSymbolFromOptions(username, options);
  if (symbol) {
    containerEl.appendChild(createUsernameSymbolElement(symbol, doc));
  }
}
