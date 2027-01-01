/**
 * Central catalog and validation helpers for Steam-inspired Contributor Profile Decorations (#54).
 * Add new frames, backdrops, themes, or titles here as milestones and custom art grow.
 */

import { BADGE_DEFINITIONS, getBadgeDefinition, getBadgeDisplay } from './badges.js';
import { t } from './i18n.js';

/**
 * Avatar frame catalog.
 *
 * Adding a new frame requires no database migration — only an entry here (and matching
 * EN/DE labels under `decorations.frames.<id>`):
 * - **CSS-animated frame:** set `animated: true, renderMode: 'css'` and style
 *   `.avatar-framed.frame-<id> .avatar-frame-overlay` with `@keyframes` in `css/styles.css`.
 * - **Asset-based animated frame (Steam-style):** drop an animated `.webp`, `.apng`, `.gif`,
 *   or `.svg` into `public/frames/` (plus an optional static fallback for reduced motion) and set:
 *   `{ id: 'my_frame', requiredBadge: null, animated: true, renderMode: 'asset', artUrl: '/frames/my_frame.webp', staticArtUrl: '/frames/my_frame-static.png', bleed: '-14%' }`.
 *
 * @typedef {object} AvatarFrameDefinition
 * @property {string} id
 * @property {string|null} requiredBadge
 * @property {boolean} animated
 * @property {'none'|'css'|'asset'} renderMode
 * @property {string|null} artUrl
 * @property {string|null} staticArtUrl
 * @property {string|null} bleed
 * @property {boolean} [unavailable]
 */

/** @type {AvatarFrameDefinition[]} */
export const AVATAR_FRAMES = [
  // Starter frames (available to everyone)
  {
    id: 'none',
    requiredBadge: null,
    animated: false,
    renderMode: 'none',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },
  {
    id: 'brass_compass',
    requiredBadge: null,
    animated: false,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },
  {
    id: 'crimson_seal',
    requiredBadge: null,
    animated: false,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },
  {
    id: 'ember_forge',
    requiredBadge: null,
    animated: true,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },

  // Awarded prestige badges
  {
    id: 'crimson_wax_seal',
    requiredBadge: 'founder',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/crimson-wax-seal.svg',
    staticArtUrl: '/frames/crimson-wax-seal.png',
    bleed: '-42%',
  },
  {
    id: 'gilded_laurels',
    requiredBadge: 'contest_winner',
    animated: false,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },

  // System Explorer (3+ game systems)
  {
    id: 'antique_compass',
    requiredBadge: 'system_explorer',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/antique-compass.svg',
    staticArtUrl: '/frames/antique-compass-static.svg',
    bleed: '-28%',
  },

  // Compendium Builder track (total owned miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'dragonscale',
    requiredBadge: 'compendium_builder_5',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/dragonscale.svg',
    staticArtUrl: '/frames/dragonscale-static.png',
    bleed: '-24%',
  },
  {
    id: 'mimic_maw',
    requiredBadge: 'compendium_builder_20',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/mimic-maw.svg',
    staticArtUrl: '/frames/mimic-maw-static.svg',
    bleed: '-28%',
  },
  {
    id: 'beholder_gaze',
    requiredBadge: 'compendium_builder_50',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/beholder-gaze.svg',
    staticArtUrl: '/frames/beholder-gaze-static.svg',
    bleed: '-28%',
  },
  {
    id: 'lich_phylactery',
    requiredBadge: 'compendium_builder_100',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/lich-phylactery.svg',
    staticArtUrl: '/frames/lich-phylactery-static.svg',
    bleed: '-28%',
  },
  {
    id: 'dragon_hoard',
    requiredBadge: 'compendium_builder_200',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/dragon-hoard.svg',
    staticArtUrl: '/frames/dragon-hoard-static.svg',
    bleed: '-30%',
  },

  // Lender track (lendable miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'arcane_rune',
    requiredBadge: 'lender_5',
    animated: false,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },
  {
    id: 'arcane_pulse',
    requiredBadge: 'lender_20',
    animated: true,
    renderMode: 'css',
    artUrl: null,
    staticArtUrl: null,
    bleed: null,
  },
  {
    id: 'spell_scroll',
    requiredBadge: 'lender_50',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/spell-scroll.svg',
    staticArtUrl: '/frames/spell-scroll-static.svg',
    bleed: '-26%',
  },
  {
    id: 'clockwork_orrery',
    requiredBadge: 'lender_100',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/clockwork-orrery.svg',
    staticArtUrl: '/frames/clockwork-orrery-static.svg',
    bleed: '-28%',
  },
  {
    id: 'kraken_grasp',
    requiredBadge: 'lender_200',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/kraken-grasp.png',
    staticArtUrl: '/frames/kraken-grasp-static.png',
    bleed: '-50%',
  },

  // Dungeon Master track (published LFG games: 1 / 5 / 10 / 20 / 50)
  {
    id: 'nat20_d20',
    requiredBadge: 'dungeon_master_1',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/nat20-d20.svg',
    staticArtUrl: '/frames/nat20-d20-static.svg',
    bleed: '-26%',
  },
  {
    id: 'frost_spell',
    requiredBadge: 'dungeon_master_5',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/frost-spell.svg',
    staticArtUrl: '/frames/frost-spell-static.svg',
    bleed: '-28%',
  },
  {
    id: 'inferno_flames',
    requiredBadge: 'dungeon_master_10',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/inferno-flames.svg',
    staticArtUrl: '/frames/inferno-flames-static.svg',
    bleed: '-18%',
  },
  {
    id: 'eldritch_portal',
    requiredBadge: 'dungeon_master_20',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/eldritch-portal.svg',
    staticArtUrl: '/frames/eldritch-portal-static.svg',
    bleed: '-26%',
  },
  {
    id: 'blood_eclipse',
    requiredBadge: 'dungeon_master_50',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/blood-eclipse.svg',
    staticArtUrl: '/frames/blood-eclipse-static.svg',
    bleed: '-28%',
  },

  // Terrain Architect track (Terrain miniatures: 5 / 20 / 50 / 100 / 200)
  {
    id: 'enchanted_forest',
    requiredBadge: 'terrain_architect_5',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/enchanted-forest.svg',
    staticArtUrl: '/frames/enchanted-forest-static.svg',
    bleed: '-28%',
  },
  {
    id: 'castle_wall',
    requiredBadge: 'terrain_architect_20',
    animated: false,
    renderMode: 'asset',
    artUrl: '/frames/castle-wall.svg',
    staticArtUrl: null,
    bleed: '-26%',
  },
  {
    id: 'fae_prism',
    requiredBadge: 'terrain_architect_50',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/fae-prism.svg',
    staticArtUrl: '/frames/fae-prism-static.svg',
    bleed: '-28%',
  },
  {
    id: 'storm_tempest',
    requiredBadge: 'terrain_architect_100',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/storm-tempest.svg',
    staticArtUrl: '/frames/storm-tempest-static.svg',
    bleed: '-28%',
  },
  {
    id: 'void_shatter',
    requiredBadge: 'terrain_architect_200',
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/void-shatter.svg',
    staticArtUrl: '/frames/void-shatter-static.svg',
    bleed: '-30%',
  },

  // Reserved / unavailable frames (ready to assign to future badges)
  {
    id: 'crimson_wax_ring',
    requiredBadge: null,
    unavailable: true,
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/crimson-wax-ring.svg',
    staticArtUrl: '/frames/crimson-wax-ring-static.png',
    bleed: '-42%',
  },
  {
    id: 'molten_lava',
    requiredBadge: null,
    unavailable: true,
    animated: true,
    renderMode: 'asset',
    artUrl: '/frames/molten-lava.png',
    staticArtUrl: '/frames/molten-lava-static.png',
    bleed: '-42%',
  },
];

export const PROFILE_BACKDROPS = [
  {
    id: 'parchment_classic',
    requiredBadge: null,
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'warm_tavern',
    requiredBadge: null,
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'dungeon_stone',
    requiredBadge: null,
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'elven_forest',
    requiredBadge: 'terrain_architect_5',
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'astral_starfield',
    requiredBadge: 'dungeon_master_5',
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'forged_anvil',
    requiredBadge: 'lender_20',
    renderMode: 'css',
    imageUrl: null,
    aiGenerated: false,
  },
  {
    id: 'dragon_lair',
    requiredBadge: null,
    renderMode: 'image',
    imageUrl: '/backdrops/dragon-lair.jpg',
    aiGenerated: true,
  },
  {
    id: 'moonlit_citadel',
    requiredBadge: null,
    renderMode: 'image',
    imageUrl: '/backdrops/moonlit-citadel.jpg',
    aiGenerated: true,
  },
];

export const PROFILE_THEMES = [
  { id: 'crimson', requiredBadge: null },
  { id: 'emerald', requiredBadge: null },
  { id: 'sapphire', requiredBadge: null },
  { id: 'amber', requiredBadge: null },
  { id: 'obsidian', requiredBadge: null },
];

export const PROFILE_TITLES = [
  { id: '', requiredBadge: null, fromBadge: false },
  { id: 'hoard_keeper', requiredBadge: null, fromBadge: false },
  ...BADGE_DEFINITIONS.map((def) => ({
    id: def.id,
    requiredBadge: def.id,
    fromBadge: true,
  })),
];

const FRAME_MAP = new Map(AVATAR_FRAMES.map((item) => [item.id, item]));
const BACKDROP_MAP = new Map(PROFILE_BACKDROPS.map((item) => [item.id, item]));
const THEME_MAP = new Map(PROFILE_THEMES.map((item) => [item.id, item]));
const TITLE_MAP = new Map(PROFILE_TITLES.map((item) => [item.id, item]));

/**
 * Looks up an avatar frame definition by ID, falling back to `'none'`.
 * @param {string|null|undefined} frameId
 * @returns {AvatarFrameDefinition}
 */
export function getAvatarFrameDefinition(frameId) {
  const clean = String(frameId ?? '').trim();
  return FRAME_MAP.get(clean) || AVATAR_FRAMES[0];
}

/**
 * Looks up a profile backdrop definition by ID, falling back to `'parchment_classic'`.
 * @param {string|null|undefined} backdropId
 * @returns {{ id: string, requiredBadge: string|null, renderMode: 'css'|'image', imageUrl: string|null, aiGenerated: boolean }}
 */
export function getProfileBackdropDefinition(backdropId) {
  const clean = String(backdropId ?? '').trim();
  return BACKDROP_MAP.get(clean) || PROFILE_BACKDROPS[0];
}

/**
 * Resolves the localized display label for a Profile Title (supports both
 * starter titles, legacy saved title keys, and any badge ID).
 * @param {string|null|undefined} titleId
 * @returns {string}
 */
export function getProfileTitleLabel(titleId) {
  const id = String(titleId ?? '').trim();
  if (!id) return '';
  if (getBadgeDefinition(id)) {
    return getBadgeDisplay(id).label;
  }
  const key = `decorations.titles.${id}`;
  const translated = t(key);
  if (translated !== key) return translated;
  return getBadgeDisplay(id).label;
}

/**
 * Returns true if the decoration item is unlocked for the given earned badge IDs.
 * Founders always unlock cosmetic prestige/hobby frames too.
 * @param {{ id: string, requiredBadge?: string|null, fromBadge?: boolean, unavailable?: boolean }|null|undefined} item
 * @param {string[]|Set<string>} [earnedBadgeIds=[]]
 * @returns {boolean}
 */
export function isDecorationUnlocked(item, earnedBadgeIds = []) {
  if (!item || item.unavailable) return false;
  if (!item.requiredBadge) return true;
  const set = earnedBadgeIds instanceof Set ? earnedBadgeIds : new Set(earnedBadgeIds || []);
  if (set.has(item.requiredBadge)) return true;
  if (!item.fromBadge && item.requiredBadge !== 'founder' && set.has('founder')) {
    return item.id === 'dragonscale' || item.id === 'gilded_laurels';
  }
  return false;
}

/**
 * Returns a new array with all unlocked decorations first (preserving catalog order),
 * followed by locked decorations (preserving catalog order).
 * @template {{ id: string, requiredBadge?: string|null, fromBadge?: boolean }} T
 * @param {T[]} items
 * @param {string[]|Set<string>} [earnedBadgeIds=[]]
 * @returns {T[]}
 */
export function sortDecorationsByUnlock(items, earnedBadgeIds = []) {
  const list = Array.isArray(items) ? items : [];
  const badgeSet = earnedBadgeIds instanceof Set ? earnedBadgeIds : new Set(earnedBadgeIds || []);
  const unlocked = [];
  const locked = [];
  for (const item of list) {
    if (isDecorationUnlocked(item, badgeSet)) {
      unlocked.push(item);
    } else {
      locked.push(item);
    }
  }
  return [...unlocked, ...locked];
}

/**
 * Validates and normalizes profile decoration settings against catalog and unlock rules.
 * Accepts any earned badge ID (including custom awarded badges) as `profile_title`.
 * @param {object} [input={}]
 * @param {string[]|Set<string>} [earnedBadgeIds=[]]
 * @returns {{ valid: boolean, value: object, error: string }}
 */
export function validateProfileDecorationsInput(input = {}, earnedBadgeIds = []) {
  const badgeSet = earnedBadgeIds instanceof Set ? earnedBadgeIds : new Set(earnedBadgeIds || []);

  const avatar_miniature_id = String(input.avatar_miniature_id ?? '').trim() || null;

  const rawFrame = String(input.avatar_frame ?? 'none').trim() || 'none';
  const frameItem = FRAME_MAP.get(rawFrame);
  const avatar_frame =
    frameItem && isDecorationUnlocked(frameItem, badgeSet) ? frameItem.id : 'none';

  const rawBackdrop =
    String(input.profile_backdrop ?? 'parchment_classic').trim() || 'parchment_classic';
  const backdropItem = BACKDROP_MAP.get(rawBackdrop);
  const profile_backdrop =
    backdropItem && isDecorationUnlocked(backdropItem, badgeSet)
      ? backdropItem.id
      : 'parchment_classic';

  const rawTheme = String(input.profile_theme ?? 'crimson').trim() || 'crimson';
  const themeItem = THEME_MAP.get(rawTheme);
  const profile_theme = themeItem ? themeItem.id : 'crimson';

  const rawTitle = String(input.profile_title ?? '').trim();
  const titleItem = TITLE_MAP.get(rawTitle);
  const profile_title =
    rawTitle &&
    ((titleItem && titleItem.id && isDecorationUnlocked(titleItem, badgeSet)) ||
      badgeSet.has(rawTitle))
      ? rawTitle
      : '';

  const rawBadge = String(input.featured_badge ?? '').trim();
  const featured_badge = rawBadge && badgeSet.has(rawBadge) ? rawBadge : '';

  const seen = new Set();
  const featured_miniature_ids = [];
  for (const id of Array.isArray(input.featured_miniature_ids)
    ? input.featured_miniature_ids
    : []) {
    const clean = String(id ?? '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      featured_miniature_ids.push(clean);
      if (featured_miniature_ids.length >= 3) break;
    }
  }

  return {
    valid: true,
    value: {
      avatar_miniature_id,
      avatar_frame,
      profile_backdrop,
      profile_theme,
      profile_title,
      featured_miniature_ids,
      featured_badge,
      show_decorations_on_cards: input.show_decorations_on_cards !== false,
    },
    error: '',
  };
}

/**
 * Resolves owner profile decorations to display on compendium mini-cards and the detail modal (#55).
 * @param {object|null|undefined} mini
 * @param {Map<string, object>|null|undefined} contributorsByName
 * @returns {{ ownerProfile: object|null, showDecorations: boolean, avatarFrame: string, profileTheme: string, profileBackdrop: string, profileBackdropImageUrl: string|null, profileBackdropAiGenerated: boolean }}
 */
export function getMiniatureCardDecorations(mini, contributorsByName) {
  const ownerKey = String(mini?.owner ?? '')
    .trim()
    .toLowerCase();
  const ownerProfile =
    ownerKey && contributorsByName instanceof Map ? contributorsByName.get(ownerKey) || null : null;
  const showDecorations = Boolean(ownerProfile) && ownerProfile.show_decorations_on_cards !== false;
  const backdropDef = showDecorations
    ? getProfileBackdropDefinition(ownerProfile.profile_backdrop)
    : null;
  return {
    ownerProfile,
    showDecorations,
    avatarFrame: showDecorations ? String(ownerProfile.avatar_frame || 'none') : 'none',
    profileTheme: showDecorations ? String(ownerProfile.profile_theme || 'crimson') : '',
    profileBackdrop: backdropDef ? backdropDef.id : '',
    profileBackdropImageUrl:
      backdropDef && backdropDef.renderMode === 'image' && backdropDef.imageUrl
        ? backdropDef.imageUrl
        : null,
    profileBackdropAiGenerated: Boolean(
      backdropDef && backdropDef.renderMode === 'image' && backdropDef.aiGenerated
    ),
  };
}
