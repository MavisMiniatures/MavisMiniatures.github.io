/**
 * Central catalog and validation helpers for Steam-inspired Contributor Profile Decorations (#54).
 * Add new frames, backdrops, themes, or titles here as milestones and custom art grow.
 */

export const AVATAR_FRAMES = [
  { id: 'none', requiredBadge: null },
  { id: 'brass_compass', requiredBadge: null },
  { id: 'crimson_seal', requiredBadge: null },
  { id: 'arcane_rune', requiredBadge: 'system_explorer' },
  { id: 'dragonscale', requiredBadge: 'compendium_builder' },
  { id: 'gilded_laurels', requiredBadge: 'master_painter' },
];

export const PROFILE_BACKDROPS = [
  { id: 'parchment_classic', requiredBadge: null },
  { id: 'warm_tavern', requiredBadge: null },
  { id: 'dungeon_stone', requiredBadge: null },
  { id: 'elven_forest', requiredBadge: 'terrain_architect' },
  { id: 'astral_starfield', requiredBadge: 'dungeon_master' },
  { id: 'forged_anvil', requiredBadge: 'print_smith' },
];

export const PROFILE_THEMES = [
  { id: 'crimson', requiredBadge: null },
  { id: 'emerald', requiredBadge: null },
  { id: 'sapphire', requiredBadge: null },
  { id: 'amber', requiredBadge: null },
  { id: 'obsidian', requiredBadge: null },
];

export const PROFILE_TITLES = [
  { id: '', requiredBadge: null },
  { id: 'hoard_keeper', requiredBadge: null },
  { id: 'brush_virtuoso', requiredBadge: 'master_painter' },
  { id: 'quartermaster', requiredBadge: 'generous_lender' },
  { id: 'forever_dm', requiredBadge: 'dungeon_master' },
  { id: 'terrain_smith', requiredBadge: 'terrain_architect' },
  { id: 'founder_title', requiredBadge: 'founder' },
];

const FRAME_MAP = new Map(AVATAR_FRAMES.map((item) => [item.id, item]));
const BACKDROP_MAP = new Map(PROFILE_BACKDROPS.map((item) => [item.id, item]));
const THEME_MAP = new Map(PROFILE_THEMES.map((item) => [item.id, item]));
const TITLE_MAP = new Map(PROFILE_TITLES.map((item) => [item.id, item]));

/**
 * Returns true if the decoration item is unlocked for the given earned badge IDs.
 * Founders always unlock cosmetic prestige/hobby frames too.
 * @param {{ id: string, requiredBadge?: string|null }|null|undefined} item
 * @param {string[]|Set<string>} [earnedBadgeIds=[]]
 * @returns {boolean}
 */
export function isDecorationUnlocked(item, earnedBadgeIds = []) {
  if (!item) return false;
  if (!item.requiredBadge) return true;
  const set = earnedBadgeIds instanceof Set ? earnedBadgeIds : new Set(earnedBadgeIds || []);
  if (set.has(item.requiredBadge)) return true;
  if (item.requiredBadge !== 'founder' && set.has('founder')) {
    return item.id === 'dragonscale' || item.id === 'gilded_laurels';
  }
  return false;
}

/**
 * Validates and normalizes profile decoration settings against catalog and unlock rules.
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
    titleItem && titleItem.id && isDecorationUnlocked(titleItem, badgeSet) ? titleItem.id : '';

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
    },
    error: '',
  };
}
