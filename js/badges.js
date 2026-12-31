/**
 * Central badge catalog, leveled unlock logic, and display metadata.
 * Add new hobby, milestone, or awarded/contest badges here so custom artwork
 * (`artUrl`), icons, styling tiers, and unlock rules live in one place.
 */

import { t } from './i18n.js';

/**
 * @typedef {object} BadgeDefinition
 * @property {string} id
 * @property {'awarded'|'auto'} source
 * @property {'prestige'|'award'|'hobby'} tier
 * @property {string} icon
 * @property {string|null} artUrl
 * @property {string} [group]
 * @property {number} [level]
 * @property {'pill'|'rolled_scroll'|'ribbon_banner'|'spindle_scroll'} [shape]
 * @property {((ctx: object) => boolean)|null} check
 */

/**
 * Supported badge silhouette shapes.
 * `spindle_scroll` is implemented and saved in CSS for future badges.
 */
export const BADGE_SHAPES = Object.freeze([
  'pill',
  'rolled_scroll',
  'ribbon_banner',
  'spindle_scroll',
]);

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

  // Compendium Builder track (total owned miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'compendium_builder_5',
    source: 'auto',
    tier: 'hobby',
    group: 'compendium_builder',
    level: 1,
    shape: 'rolled_scroll',
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 5,
  },
  {
    id: 'compendium_builder_20',
    source: 'auto',
    tier: 'hobby',
    group: 'compendium_builder',
    level: 2,
    shape: 'rolled_scroll',
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 20,
  },
  {
    id: 'compendium_builder_50',
    source: 'auto',
    tier: 'hobby',
    group: 'compendium_builder',
    level: 3,
    shape: 'rolled_scroll',
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 50,
  },
  {
    id: 'compendium_builder_100',
    source: 'auto',
    tier: 'hobby',
    group: 'compendium_builder',
    level: 4,
    shape: 'rolled_scroll',
    icon: '💎',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 100,
  },
  {
    id: 'compendium_builder_200',
    source: 'auto',
    tier: 'prestige',
    group: 'compendium_builder',
    level: 5,
    shape: 'rolled_scroll',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.totalCount >= 200,
  },

  // Lender track (lendable miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'lender_5',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 1,
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 5,
  },
  {
    id: 'lender_20',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 2,
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 20,
  },
  {
    id: 'lender_50',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 3,
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 50,
  },
  {
    id: 'lender_100',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 4,
    icon: '💎',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 100,
  },
  {
    id: 'lender_200',
    source: 'auto',
    tier: 'prestige',
    group: 'lender',
    level: 5,
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.lendableCount >= 200,
  },

  // System Explorer (distinct game systems: 3+)
  {
    id: 'system_explorer',
    source: 'auto',
    tier: 'hobby',
    icon: '🧭',
    artUrl: null,
    check: (ctx) => ctx.distinctSystems.size >= 3,
  },

  // Dungeon Master track (published LFG games: 1 / 5 / 10 / 20 / 50)
  {
    id: 'dungeon_master_1',
    source: 'auto',
    tier: 'hobby',
    group: 'dungeon_master',
    level: 1,
    shape: 'ribbon_banner',
    icon: '🎲',
    artUrl: null,
    check: (ctx) => ctx.lfgGamesCount >= 1,
  },
  {
    id: 'dungeon_master_5',
    source: 'auto',
    tier: 'hobby',
    group: 'dungeon_master',
    level: 2,
    shape: 'ribbon_banner',
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.lfgGamesCount >= 5,
  },
  {
    id: 'dungeon_master_10',
    source: 'auto',
    tier: 'hobby',
    group: 'dungeon_master',
    level: 3,
    shape: 'ribbon_banner',
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.lfgGamesCount >= 10,
  },
  {
    id: 'dungeon_master_20',
    source: 'auto',
    tier: 'hobby',
    group: 'dungeon_master',
    level: 4,
    shape: 'ribbon_banner',
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.lfgGamesCount >= 20,
  },
  {
    id: 'dungeon_master_50',
    source: 'auto',
    tier: 'prestige',
    group: 'dungeon_master',
    level: 5,
    shape: 'ribbon_banner',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.lfgGamesCount >= 50,
  },

  // Terrain Architect track (Terrain miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'terrain_architect_5',
    source: 'auto',
    tier: 'hobby',
    group: 'terrain_architect',
    level: 1,
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 5,
  },
  {
    id: 'terrain_architect_20',
    source: 'auto',
    tier: 'hobby',
    group: 'terrain_architect',
    level: 2,
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 20,
  },
  {
    id: 'terrain_architect_50',
    source: 'auto',
    tier: 'hobby',
    group: 'terrain_architect',
    level: 3,
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 50,
  },
  {
    id: 'terrain_architect_100',
    source: 'auto',
    tier: 'hobby',
    group: 'terrain_architect',
    level: 4,
    icon: '💎',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 100,
  },
  {
    id: 'terrain_architect_200',
    source: 'auto',
    tier: 'prestige',
    group: 'terrain_architect',
    level: 5,
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 200,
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
 * @returns {{ id: string, label: string, desc: string, icon: string, artUrl: string|null, tier: string, level: number|null, shape: string, className: string }}
 */
export function getBadgeDisplay(badgeId) {
  const id = String(badgeId ?? '').trim();
  const def = getBadgeDefinition(id);
  const labelKey = `profile.badges.${id}.label`;
  const descKey = `profile.badges.${id}.desc`;
  const rawLabel = t(labelKey);
  const rawDesc = t(descKey);
  const tier = def?.tier || 'hobby';
  const shape = def?.shape || 'pill';

  const classes = ['hobby-badge'];
  if (id === 'founder') {
    classes.push('hobby-badge-founder');
  } else if (tier === 'prestige') {
    classes.push('hobby-badge-prestige');
  } else if (tier === 'award') {
    classes.push('hobby-badge-award');
  }

  const level = Number.isInteger(def?.level) ? def.level : null;
  if (level >= 1 && level <= 5) {
    classes.push(`hobby-badge-level-${level}`);
  }

  if (shape !== 'pill') {
    classes.push('hobby-badge-shaped', `hobby-badge-shape-${shape.replace(/_/g, '-')}`);
  }

  return {
    id,
    label: rawLabel !== labelKey ? rawLabel : id,
    desc: rawDesc !== descKey ? rawDesc : '',
    icon: def?.icon || '🏅',
    artUrl: def?.artUrl || null,
    tier,
    level,
    shape,
    className: classes.join(' '),
  };
}

/**
 * Builds the DOM element for a badge, adding end-cap and body wrappers for
 * non-pill shapes (`rolled_scroll`, `ribbon_banner`, `spindle_scroll`).
 * @param {string} badgeId
 * @param {Document} [doc=document]
 * @returns {HTMLSpanElement}
 */
export function createBadgeElement(badgeId, doc = document) {
  const badge = getBadgeDisplay(badgeId);
  const el = doc.createElement('span');
  el.className = badge.className;
  if (badge.desc) {
    el.title = badge.desc;
  }

  const appendContent = (target) => {
    if (badge.artUrl) {
      const art = doc.createElement('img');
      art.className = 'hobby-badge-art';
      art.src = badge.artUrl;
      art.alt = '';
      art.setAttribute('aria-hidden', 'true');
      target.appendChild(art);
    } else if (badge.icon) {
      const iconEl = doc.createElement('span');
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.textContent = badge.icon;
      target.appendChild(iconEl);
    }
    const labelEl = doc.createElement('span');
    labelEl.textContent = badge.label;
    target.appendChild(labelEl);
  };

  if (badge.shape === 'pill') {
    appendContent(el);
    return el;
  }

  const endLeft = doc.createElement('span');
  endLeft.className = 'hobby-badge-end hobby-badge-end-l';
  endLeft.setAttribute('aria-hidden', 'true');
  el.appendChild(endLeft);

  const body = doc.createElement('span');
  body.className = 'hobby-badge-body';
  appendContent(body);
  el.appendChild(body);

  const endRight = doc.createElement('span');
  endRight.className = 'hobby-badge-end hobby-badge-end-r';
  endRight.setAttribute('aria-hidden', 'true');
  el.appendChild(endRight);

  return el;
}

/**
 * Builds the evaluation context for automatic badge checks.
 * @param {Array<object>} miniatures
 * @param {object|null} contributorProfile
 */
function buildBadgeContext(miniatures, contributorProfile) {
  const list = Array.isArray(miniatures) ? miniatures : [];
  let lendableCount = 0;
  let terrainCount = 0;
  const distinctSystems = new Set();

  for (const mini of list) {
    if (!mini) continue;
    if (mini.lendable !== false) lendableCount += 1;
    if (String(mini.creature_type ?? '').trim() === 'Terrain') terrainCount += 1;
    const sys = String(mini.system ?? '').trim();
    if (sys) distinctSystems.add(sys);
  }

  const lfgGamesCount = Math.max(0, Number.parseInt(contributorProfile?.lfg_games_count, 10) || 0);

  return {
    totalCount: list.length,
    lendableCount,
    terrainCount,
    distinctSystems,
    lfgGamesCount,
  };
}

/**
 * Returns every earned badge ID (awarded + all satisfied auto badge levels).
 * Used for Profile Title and decoration unlock checks so lower earned tiers still unlock their titles.
 * @param {Array<object>} [miniatures=[]]
 * @param {object|null} [contributorProfile=null]
 * @returns {string[]}
 */
export function computeAllEarnedBadges(miniatures = [], contributorProfile = null) {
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

/**
 * Returns the deduplicated badge IDs to display on the profile badge shelf:
 * stored/awarded badges first, followed by only the highest earned level per leveled group
 * plus any non-grouped automatic badges.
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
  const highestByGroup = new Map();
  const autoItems = [];

  for (const def of BADGE_DEFINITIONS) {
    if (def.source !== 'auto' || typeof def.check !== 'function' || !def.check(ctx)) continue;
    if (def.group) {
      const prev = highestByGroup.get(def.group);
      if (!prev || (def.level || 0) >= (prev.level || 0)) {
        highestByGroup.set(def.group, def);
      }
    } else {
      autoItems.push(def.id);
    }
  }

  const emittedGroups = new Set();
  for (const def of BADGE_DEFINITIONS) {
    if (def.source !== 'auto') continue;
    if (def.group) {
      if (emittedGroups.has(def.group)) continue;
      const best = highestByGroup.get(def.group);
      if (best) {
        emittedGroups.add(def.group);
        addBadge(best.id);
      }
    } else if (autoItems.includes(def.id)) {
      addBadge(def.id);
    }
  }

  return badges;
}
