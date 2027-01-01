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
 * @property {'pill'|'rolled_scroll'|'ribbon_banner'|'spindle_scroll'|'beveled_plaque'|'orbit_gold'|'heraldic_crest'|'mini_painter'|'brush_virtuoso'|'color_alchemist'|'brushstroke_banner'|'golden_brush'} [shape]
 * @property {((ctx: object) => boolean)|null} check
 */

/**
 * Supported badge silhouette shapes.
 * `spindle_scroll`, `orbit_gold`, `heraldic_crest`, `mini_painter`,
 * `brush_virtuoso`, `color_alchemist`, `brushstroke_banner`, and `golden_brush`
 * are implemented and saved in CSS/JS for future badges.
 */
export const BADGE_SHAPES = Object.freeze([
  'pill',
  'rolled_scroll',
  'ribbon_banner',
  'spindle_scroll',
  'beveled_plaque',
  'orbit_gold',
  'heraldic_crest',
  'mini_painter',
  'brush_virtuoso',
  'color_alchemist',
  'brushstroke_banner',
  'golden_brush',
]);

/**
 * Reusable inline SVG paintbrush artwork data-URIs for future painter badges.
 */
export const BADGE_BRUSH_ICONS = Object.freeze({
  detail_cobalt:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M19.5 3.2c.8.8.8 2 0 2.8L12.8 12.7l-2-2 6.7-6.7c.8-.8 1.2-1.6 2-.8Z' fill='%237c3f1d' stroke='%233b1d0c' stroke-width='0.9'/%3E%3Cpath d='M10.8 10.7l2 2-2.6 2.6-2-2 2.6-2.6Z' fill='%23cbd5e1' stroke='%23475569' stroke-width='0.8'/%3E%3Cline x1='9.6' y1='12' x2='11.6' y2='14' stroke='%2364748b' stroke-width='0.8'/%3E%3Cpath d='M8.2 13.3l2 2c-.7 2.2-2.2 4.1-5.6 4.7.6-3.4 1.4-5.9 3.6-6.7Z' fill='%234a3020' stroke='%232a180d' stroke-width='0.7'/%3E%3Cpath d='M6.4 16.9c.7.5 1 .9 1.1 1.5-.8.8-1.8 1.3-2.9 1.6.3-1.2.8-2.3 1.8-3.1Z' fill='%232563eb'/%3E%3C/svg%3E",
  crossed_brushes:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M18.8 3.6c.7.7.7 1.7 0 2.4l-6 6-1.8-1.8 6-6c.7-.7 1.1-.9 1.8-.6Z' fill='%2392400e'/%3E%3Cpath d='M11 10.2l1.8 1.8-2.1 2.1-1.8-1.8 2.1-2.1Z' fill='%23fcd34d'/%3E%3Cpath d='M8.9 12.3l1.8 1.8c-.7 1.8-2 3.2-4.6 3.7.5-2.6 1-4.8 2.8-5.5Z' fill='%23fb7185'/%3E%3Cpath d='M5.2 3.6c-.7.7-.7 1.7 0 2.4l6 6 1.8-1.8-6-6c-.7-.7-1.1-.9-1.8-.6Z' fill='%2378350f'/%3E%3Cpath d='M13 10.2l-1.8 1.8 2.1 2.1 1.8-1.8-2.1-2.1Z' fill='%23fde68a'/%3E%3Cpath d='M15.1 12.3l-1.8 1.8c.7 1.8 2 3.2 4.6 3.7-.5-2.6-1-4.8-2.8-5.5Z' fill='%232dd4bf'/%3E%3C/svg%3E",
  glaze_prism:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M19.5 3.2c.8.8.8 2 0 2.8L12.8 12.7l-2-2 6.7-6.7c.8-.8 1.2-1.6 2-.8Z' fill='%23e2e8f0'/%3E%3Cpath d='M10.8 10.7l2 2-2.6 2.6-2-2 2.6-2.6Z' fill='%2394a3b8'/%3E%3Cpath d='M8.2 13.3l2 2c-.7 2.2-2.2 4.1-5.6 4.7.6-3.4 1.4-5.9 3.6-6.7Z' fill='%23a855f7'/%3E%3Cpath d='M6.4 16.9c.7.5 1 .9 1.1 1.5-.8.8-1.8 1.3-2.9 1.6.3-1.2.8-2.3 1.8-3.1Z' fill='%2322d3ee'/%3E%3C/svg%3E",
  detail_amber:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M19.5 3.2c.8.8.8 2 0 2.8L12.8 12.7l-2-2 6.7-6.7c.8-.8 1.2-1.6 2-.8Z' fill='%235c2d12' stroke='%232c1406' stroke-width='0.9'/%3E%3Cpath d='M10.8 10.7l2 2-2.6 2.6-2-2 2.6-2.6Z' fill='%23e2e8f0' stroke='%23475569' stroke-width='0.8'/%3E%3Cpath d='M8.2 13.3l2 2c-.7 2.2-2.2 4.1-5.6 4.7.6-3.4 1.4-5.9 3.6-6.7Z' fill='%233b2517'/%3E%3Cpath d='M6.4 16.9c.7.5 1 .9 1.1 1.5-.8.8-1.8 1.3-2.9 1.6.3-1.2.8-2.3 1.8-3.1Z' fill='%23f59e0b'/%3E%3C/svg%3E",
  golden_crimson:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M19.5 3.2c.8.8.8 2 0 2.8L12.8 12.7l-2-2 6.7-6.7c.8-.8 1.2-1.6 2-.8Z' fill='%23b45309' stroke='%2378350f' stroke-width='0.8'/%3E%3Cpath d='M10.8 10.7l2 2-2.6 2.6-2-2 2.6-2.6Z' fill='%23fef3c7' stroke='%23b45309' stroke-width='0.8'/%3E%3Cpath d='M8.2 13.3l2 2c-.7 2.2-2.2 4.1-5.6 4.7.6-3.4 1.4-5.9 3.6-6.7Z' fill='%23991b1b'/%3E%3Cpath d='M6.4 16.9c.7.5 1 .9 1.1 1.5-.8.8-1.8 1.3-2.9 1.6.3-1.2.8-2.3 1.8-3.1Z' fill='%23ef4444'/%3E%3C/svg%3E",
});

/** @type {BadgeDefinition[]} */
export const BADGE_DEFINITIONS = [
  {
    id: 'founder',
    source: 'awarded',
    tier: 'prestige',
    shape: 'beveled_plaque',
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
 * Painting-contest winner badges available for selection when creating a contest.
 * Kept separate from `BADGE_DEFINITIONS` so the 1:1 avatar frame catalog invariant
 * for profile-track badges stays intact.
 * @type {BadgeDefinition[]}
 */
export const CONTEST_BADGE_DEFINITIONS = [
  BADGE_MAP.get('contest_winner'),
  {
    id: 'mini_painter',
    source: 'awarded',
    tier: 'award',
    shape: 'mini_painter',
    icon: '🖌️',
    artUrl: BADGE_BRUSH_ICONS.detail_cobalt,
    check: null,
  },
  {
    id: 'brush_virtuoso',
    source: 'awarded',
    tier: 'award',
    shape: 'brush_virtuoso',
    icon: '🎨',
    artUrl: BADGE_BRUSH_ICONS.crossed_brushes,
    check: null,
  },
  {
    id: 'color_alchemist',
    source: 'awarded',
    tier: 'award',
    shape: 'color_alchemist',
    icon: '🌈',
    artUrl: BADGE_BRUSH_ICONS.glaze_prism,
    check: null,
  },
  {
    id: 'brushstroke_banner',
    source: 'awarded',
    tier: 'award',
    shape: 'brushstroke_banner',
    icon: '',
    artUrl: null,
    check: null,
  },
  {
    id: 'golden_brush',
    source: 'awarded',
    tier: 'prestige',
    shape: 'golden_brush',
    icon: '🏆',
    artUrl: BADGE_BRUSH_ICONS.golden_crimson,
    check: null,
  },
];

for (const def of CONTEST_BADGE_DEFINITIONS) {
  if (def && !BADGE_MAP.has(def.id)) {
    BADGE_MAP.set(def.id, def);
  }
}

/**
 * Collects painting-contest badge IDs that have already been awarded via
 * contributor profiles or completed contests with a winner.
 * @param {Array<object>} [contests=[]]
 * @param {Map<string, object>|Array<object>} [contributors=[]]
 * @returns {Set<string>}
 */
export function getAwardedContestBadgeIds(contests = [], contributors = []) {
  const contestBadgeIds = new Set(CONTEST_BADGE_DEFINITIONS.map((def) => def.id));
  const awarded = new Set();

  const profiles =
    contributors instanceof Map
      ? Array.from(contributors.values())
      : Array.isArray(contributors)
        ? contributors
        : [];
  for (const profile of profiles) {
    if (!profile || !Array.isArray(profile.badges)) continue;
    for (const rawId of profile.badges) {
      const id = String(rawId ?? '').trim();
      if (contestBadgeIds.has(id)) {
        awarded.add(id);
      }
    }
  }

  for (const contest of Array.isArray(contests) ? contests : []) {
    if (!contest || contest.status !== 'completed') continue;
    const hasWinner = Boolean(
      contest.winner_user_id || contest.winner_name || contest.winner_entry_id
    );
    if (!hasWinner) continue;
    const id = String(contest.badge_id ?? '').trim();
    if (contestBadgeIds.has(id)) {
      awarded.add(id);
    }
  }

  return awarded;
}

/**
 * Returns every registered painting-contest winner badge with display metadata
 * and whether it has already been awarded.
 * @param {Array<object>} [contests=[]]
 * @param {Map<string, object>|Array<object>} [contributors=[]]
 * @returns {Array<{ id: string, display: object, awarded: boolean }>}
 */
export function getContestBadgeOptions(contests = [], contributors = []) {
  const awardedIds = getAwardedContestBadgeIds(contests, contributors);
  return CONTEST_BADGE_DEFINITIONS.map((def) => ({
    id: def.id,
    display: getBadgeDisplay(def.id),
    awarded: awardedIds.has(def.id),
  }));
}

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
    icon: def?.icon ?? '🏅',
    artUrl: def?.artUrl || null,
    tier,
    level,
    shape,
    className: classes.join(' '),
  };
}

const SCROLL_BANNER_SHAPES = new Set(['rolled_scroll', 'ribbon_banner', 'spindle_scroll']);
const FRAMED_PRESTIGE_SHAPES = new Set([
  'beveled_plaque',
  'orbit_gold',
  'heraldic_crest',
  'color_alchemist',
  'golden_brush',
]);

/**
 * Builds the DOM element for a badge, adding structural wrappers for
 * scroll/banner, framed prestige, and brushstroke badge shapes.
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

  if (SCROLL_BANNER_SHAPES.has(badge.shape)) {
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

  if (FRAMED_PRESTIGE_SHAPES.has(badge.shape)) {
    const frame = doc.createElement('span');
    frame.className = 'hobby-badge-frame';

    const core = doc.createElement('span');
    core.className = 'hobby-badge-core';

    if (badge.shape === 'beveled_plaque') {
      const starLeft = doc.createElement('span');
      starLeft.className = 'hobby-badge-star';
      starLeft.setAttribute('aria-hidden', 'true');
      starLeft.textContent = '✦';
      core.appendChild(starLeft);
    }

    appendContent(core);

    if (badge.shape === 'beveled_plaque') {
      const starRight = doc.createElement('span');
      starRight.className = 'hobby-badge-star';
      starRight.setAttribute('aria-hidden', 'true');
      starRight.textContent = '✦';
      core.appendChild(starRight);
    }

    frame.appendChild(core);
    el.appendChild(frame);
    return el;
  }

  if (badge.shape === 'brushstroke_banner') {
    const bg = doc.createElement('span');
    bg.className = 'hobby-badge-stroke-bg';
    bg.setAttribute('aria-hidden', 'true');
    el.appendChild(bg);

    const labelWrap = doc.createElement('span');
    labelWrap.className = 'hobby-badge-stroke-label';
    appendContent(labelWrap);
    el.appendChild(labelWrap);

    const tool = doc.createElement('img');
    tool.className = 'hobby-badge-stroke-tool';
    tool.src = BADGE_BRUSH_ICONS.detail_amber;
    tool.alt = '';
    tool.setAttribute('aria-hidden', 'true');
    el.appendChild(tool);
    return el;
  }

  appendContent(el);
  return el;
}

/**
 * Frontend-only preview contest wins used to showcase awarded contest badges
 * without writing fake contest rows to the database.
 */
export const PREVIEW_CONTEST_WINS = [
  {
    miniature_id: '05a8c9eb-5e33-4cc4-8022-63d81b67c946',
    contest_id: 'preview-mini-painter',
    contest_title: 'Painting Contest',
    contest_theme: '',
    badge_id: 'mini_painter',
    winner_user_id: '128e97b0-910d-4adc-80d6-556806c920b2',
    winner_name: 'Marc',
    completed_at: null,
  },
];

/**
 * Merges live winning-miniature records with `PREVIEW_CONTEST_WINS`, skipping
 * any preview entry already represented for the same miniature and badge ID.
 * @param {Array<object>} [wins=[]]
 * @returns {Array<object>}
 */
export function mergePreviewContestWins(wins = []) {
  const merged = [];
  const seen = new Set();
  for (const win of Array.isArray(wins) ? wins : []) {
    if (!win || !win.miniature_id) continue;
    const badgeId = String(win.badge_id ?? 'contest_winner').trim() || 'contest_winner';
    seen.add(`${win.miniature_id}:${badgeId}`);
    merged.push(win);
  }
  for (const preview of PREVIEW_CONTEST_WINS) {
    const key = `${preview.miniature_id}:${preview.badge_id}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(preview);
    }
  }
  return merged;
}

/**
 * Returns deduplicated preview profile badge IDs matching a user ID.
 * @param {string|null|undefined} userId
 * @returns {string[]}
 */
export function getPreviewProfileBadges(userId) {
  const cleanId = String(userId ?? '').trim();
  if (!cleanId) return [];
  const out = [];
  const seen = new Set();
  for (const preview of PREVIEW_CONTEST_WINS) {
    if (preview.winner_user_id !== cleanId) continue;
    const badgeId = String(preview.badge_id ?? '').trim();
    if (badgeId && !seen.has(badgeId)) {
      seen.add(badgeId);
      out.push(badgeId);
    }
  }
  return out;
}

/**
 * Builds the styled badge DOM element for a winning miniature entry on cards
 * and the miniature detail modal.
 * @param {object} win
 * @param {{ showContestTitle?: boolean, compact?: boolean, doc?: Document }} [options]
 * @returns {HTMLSpanElement}
 */
export function createWinnerBadgeElement(
  win,
  { showContestTitle = false, compact = false, doc = document } = {}
) {
  const badgeId = String(win?.badge_id ?? 'contest_winner').trim() || 'contest_winner';
  const badgeEl = createBadgeElement(badgeId, doc);
  const extraClasses = ['mini-winner-badge'];
  if (compact) {
    extraClasses.push('mini-winner-badge-compact');
  }
  badgeEl.className = [badgeEl.className, ...extraClasses].filter(Boolean).join(' ');

  const contestTitle = String(win?.contest_title ?? '').trim();
  if (contestTitle) {
    badgeEl.title = t('gallery.contestWinnerTooltip', { contest: contestTitle });
  }

  if (showContestTitle && contestTitle) {
    const wrap = doc.createElement('span');
    wrap.className = 'detail-winner-entry';
    wrap.appendChild(badgeEl);

    const titleEl = doc.createElement('span');
    titleEl.className = 'winner-contest-name';
    titleEl.textContent = contestTitle;
    wrap.appendChild(titleEl);
    return wrap;
  }

  return badgeEl;
}

/**
 * Builds the evaluation context for automatic badge checks.
 * @param {Array<object>} miniatures
 * @param {object|null} contributorProfile
 */
function buildBadgeContext(miniatures, contributorProfile) {
  const list = Array.isArray(miniatures) ? miniatures : [];
  let totalCount = 0;
  let lendableCount = 0;
  let terrainCount = 0;
  const distinctSystems = new Set();

  for (const mini of list) {
    if (!mini) continue;
    const qty = Math.max(1, Number.parseInt(mini.quantity, 10) || 1);
    totalCount += qty;
    if (mini.lendable !== false) lendableCount += qty;
    if (String(mini.creature_type ?? '').trim() === 'Terrain') terrainCount += qty;
    const sys = String(mini.system ?? '').trim();
    if (sys) distinctSystems.add(sys);
  }

  const lfgGamesCount = Math.max(0, Number.parseInt(contributorProfile?.lfg_games_count, 10) || 0);

  return {
    totalCount,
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
