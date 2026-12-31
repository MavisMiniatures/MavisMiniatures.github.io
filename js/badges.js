/**
 * Central badge catalog, unlock logic, and display metadata.
 * Add new hobby, milestone, or awarded/contest badges here so custom artwork
 * (`artUrl`), icons, styling tiers, and unlock rules live in one place.
 */

import { normalizeTags } from './filters.js';
import { t } from './i18n.js';

/**
 * @typedef {object} BadgeDefinition
 * @property {string} id
 * @property {'awarded'|'auto'} source
 * @property {'prestige'|'award'|'hobby'} tier
 * @property {string} icon
 * @property {string|null} artUrl
 * @property {((ctx: object) => boolean)|null} check
 */

/** @type {BadgeDefinition[]} */
export const BADGE_DEFINITIONS = [
  {
    id: 'founder',
    source: 'awarded',
    tier: 'prestige',
    icon: '👑',
    artUrl: null,
    check: null,
  },
  {
    id: 'contest_winner',
    source: 'awarded',
    tier: 'award',
    icon: '🏆',
    artUrl: null,
    check: null,
  },
  {
    id: 'compendium_builder',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 5,
  },
  {
    id: 'master_painter',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) =>
      ctx.paintedCount >= 5 || (ctx.totalCount >= 3 && ctx.paintedCount / ctx.totalCount >= 0.6),
  },
  {
    id: 'generous_lender',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 5,
  },
  {
    id: 'system_explorer',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.distinctSystems.size >= 2,
  },
  {
    id: 'print_smith',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.specialties.has('3d_printer'),
  },
  {
    id: 'dungeon_master',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.specialties.has('dm'),
  },
  {
    id: 'terrain_architect',
    source: 'auto',
    tier: 'hobby',
    icon: '🏅',
    artUrl: null,
    check: (ctx) => ctx.specialties.has('terrain_builder') || ctx.hasTerrain,
  },
];

const BADGE_MAP = new Map(BADGE_DEFINITIONS.map((def) => [def.id, def]));

/**
 * Looks up a badge definition by ID.
 * @param {string} badgeId
 * @returns {BadgeDefinition|null}
 */
export function getBadgeDefinition(badgeId) {
  const clean = String(badgeId ?? '').trim();
  return BADGE_MAP.get(clean) || null;
}

/**
 * Returns localized display metadata and CSS classes for a badge ID.
 * Falls back gracefully for future custom/contest badge IDs not yet in locales.
 * @param {string} badgeId
 * @returns {{ id: string, label: string, desc: string, icon: string, artUrl: string|null, tier: string, className: string }}
 */
export function getBadgeDisplay(badgeId) {
  const id = String(badgeId ?? '').trim();
  const def = getBadgeDefinition(id);
  const labelKey = `profile.badges.${id}.label`;
  const descKey = `profile.badges.${id}.desc`;
  const rawLabel = t(labelKey);
  const rawDesc = t(descKey);
  const tier = def?.tier || 'hobby';

  const classes = ['hobby-badge'];
  if (id === 'founder') {
    classes.push('hobby-badge-founder');
  } else if (tier === 'prestige') {
    classes.push('hobby-badge-prestige');
  } else if (tier === 'award') {
    classes.push('hobby-badge-award');
  }

  return {
    id,
    label: rawLabel !== labelKey ? rawLabel : id,
    desc: rawDesc !== descKey ? rawDesc : '',
    icon: def?.icon || '🏅',
    artUrl: def?.artUrl || null,
    tier,
    className: classes.join(' '),
  };
}

/**
 * Builds the evaluation context for automatic badge checks.
 * @param {Array<object>} miniatures
 * @param {object|null} contributorProfile
 */
function buildBadgeContext(miniatures, contributorProfile) {
  const list = Array.isArray(miniatures) ? miniatures : [];
  const specialties = new Set(
    Array.isArray(contributorProfile?.specialties) ? contributorProfile.specialties : []
  );

  let paintedCount = 0;
  let lendableCount = 0;
  let hasTerrain = false;
  const distinctSystems = new Set();

  for (const mini of list) {
    if (!mini) continue;
    const tags = normalizeTags(mini.tags);
    if (tags.includes('painted')) paintedCount += 1;
    if (mini.lendable !== false) lendableCount += 1;
    if (String(mini.creature_type ?? '').trim() === 'Terrain') hasTerrain = true;
    const sys = String(mini.system ?? '').trim();
    if (sys) distinctSystems.add(sys);
  }

  return {
    totalCount: list.length,
    paintedCount,
    lendableCount,
    hasTerrain,
    distinctSystems,
    specialties,
  };
}

/**
 * Returns the deduplicated ordered list of badge IDs for a contributor:
 * stored/awarded badges first, followed by automatically earned badges.
 * @param {Array<object>} [miniatures=[]]
 * @param {object|null} [contributorProfile=null]
 * @returns {string[]}
 */
export function computeContributorBadges(miniatures = [], contributorProfile = null) {
  const badges = [];
  const seen = new Set();
  const addBadge = (id) => {
    const clean = String(id ?? '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      badges.push(clean);
    }
  };

  for (const awarded of Array.isArray(contributorProfile?.badges)
    ? contributorProfile.badges
    : []) {
    addBadge(awarded);
  }

  const ctx = buildBadgeContext(miniatures, contributorProfile);
  for (const def of BADGE_DEFINITIONS) {
    if (def.source === 'auto' && typeof def.check === 'function' && def.check(ctx)) {
      addBadge(def.id);
    }
  }

  return badges;
}
