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
 * @property {'pill'|'rolled_scroll'|'ribbon_banner'|'spindle_scroll'|'beveled_plaque'|'orbit_gold'|'heraldic_crest'|'mini_painter'|'brush_virtuoso'|'color_alchemist'|'brushstroke_banner'|'golden_brush'|'brick_wall'} [shape]
 * @property {((ctx: object) => boolean)|null} check
 */

/**
 * The 14 creature types counted for Creature-Type Mastery (10+ individual uploads)
 * and Monster Menagerie (1+ upload in every type). Terrain and Other are excluded.
 */
export const MENAGERIE_CREATURE_TYPES = Object.freeze([
  'Aberration',
  'Beast',
  'Celestial',
  'Construct',
  'Dragon',
  'Elemental',
  'Fey',
  'Fiend',
  'Giant',
  'Humanoid',
  'Monstrosity',
  'Ooze',
  'Plant',
  'Undead',
]);

/**
 * Supported badge silhouette shapes.
 * `spindle_scroll`, `canvas_plaque`, `orbit_gold`, and `heraldic_crest`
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
  'octagonal_plaque',
  'wax_seal_charter',
  'heraldic_shield',
  'quest_pennant',
  'canvas_plaque',
  'plant_vines',
  'ooze_vial',
  'lich_soulfire',
  'wyrm_molten',
  'void_rift',
  'arcane_scan',
  'storm_conduit',
  'primal_fang',
  'seraph_halo',
  'elemental_vortex',
  'fey_aurora',
  'fiend_hellfire',
  'vanguard_steel',
  'apex_claw',
  'holo_prism',
  'colossus_monolith',
  'brick_wall',
]);

/**
 * Reusable inline SVG artwork data-URIs for creature-type and size-mastery badges.
 */
export const BADGE_ART_ICONS = Object.freeze({
  seraph_wing:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M21 5c-4.5 1-8.5 3.5-11 7.5-.7 1.1-1.3 2.5-1.5 4 2.3-.2 4.3-.9 6-2.2-.8 1.5-2.2 2.7-4 3.4 2.8.5 5.6-.3 7.5-2.4-1 1.6-2.6 2.7-4.5 3.2 2.4.8 5.2-.1 6.7-2.2.8-1.1 1.3-2.5 1.3-4.1C21.5 9.8 21.3 7.3 21 5Z' fill='%23f59e0b' stroke='%2378350f' stroke-width='1' stroke-linejoin='round'/%3E%3Cpath d='M19.5 6.8c-3.3 1-6.2 2.8-8.1 5.6 1.7-.4 3.4-1.2 4.7-2.4-1 1.5-2.4 2.6-4.1 3.2 2.1.2 4.2-.6 5.6-2.1' stroke='%23fef9c3' stroke-width='1.1' stroke-linecap='round'/%3E%3Ccircle cx='6' cy='7' r='2.2' fill='%23fde68a' stroke='%23b45309' stroke-width='0.9'/%3E%3C/svg%3E",
  elemental_crystal:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M12 2 L16 9 L12 12 L8 9 Z' fill='%23fde047'/%3E%3Cpath d='M22 12 L15 16 L12 12 L15 8 Z' fill='%2306b6d4'/%3E%3Cpath d='M12 22 L8 15 L12 12 L16 15 Z' fill='%2322c55e'/%3E%3Cpath d='M2 12 L9 8 L12 12 L9 16 Z' fill='%23f97316'/%3E%3Ccircle cx='12' cy='12' r='2.2' fill='%23f8fafc'/%3E%3C/svg%3E",
  claw_marks:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M6 4 C8 9, 9 14, 7 20' stroke='%23ef4444' stroke-width='2.2' stroke-linecap='round'/%3E%3Cpath d='M12 3 C14 9, 15 14, 12 21' stroke='%23f97316' stroke-width='2.4' stroke-linecap='round'/%3E%3Cpath d='M18 5 C19.5 10, 20 14, 17 19' stroke='%23dc2626' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E",
  colossus_monolith:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M12 2 L17 7 L16 20 L19 22 H5 L8 20 L7 7 Z' fill='%2327272a' stroke='%23f59e0b' stroke-width='1.3' stroke-linejoin='round'/%3E%3Cpath d='M12 6 L14 9 L12 12 L10 9 Z' fill='%23fde047'/%3E%3Cpath d='M12 13 V19 M9.5 16 H14.5' stroke='%23f97316' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E",
});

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
    id: 'contest_1',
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

  // Lender track (completed loans lent out: 1 / 5 / 15 / 30 / 60)
  {
    id: 'lender_1',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 1,
    shape: 'heraldic_shield',
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.completedLoansCount >= 1,
  },
  {
    id: 'lender_5',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 2,
    shape: 'heraldic_shield',
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.completedLoansCount >= 5,
  },
  {
    id: 'lender_15',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 3,
    shape: 'heraldic_shield',
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.completedLoansCount >= 15,
  },
  {
    id: 'lender_30',
    source: 'auto',
    tier: 'hobby',
    group: 'lender',
    level: 4,
    shape: 'heraldic_shield',
    icon: '💎',
    artUrl: null,
    check: (ctx) => ctx.completedLoansCount >= 30,
  },
  {
    id: 'lender_60',
    source: 'auto',
    tier: 'prestige',
    group: 'lender',
    level: 5,
    shape: 'heraldic_shield',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.completedLoansCount >= 60,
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
    shape: 'brick_wall',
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
    shape: 'brick_wall',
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
    shape: 'brick_wall',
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
    shape: 'brick_wall',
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
    shape: 'brick_wall',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.terrainCount >= 200,
  },

  // Library Curator track (libraries created: 1 / 2 / 5 / 10 / 20)
  {
    id: 'library_curator_1',
    source: 'auto',
    tier: 'hobby',
    group: 'library_curator',
    level: 1,
    shape: 'octagonal_plaque',
    icon: '📚',
    artUrl: null,
    check: (ctx) => ctx.librariesCount >= 1,
  },
  {
    id: 'library_curator_2',
    source: 'auto',
    tier: 'hobby',
    group: 'library_curator',
    level: 2,
    shape: 'octagonal_plaque',
    icon: '📚',
    artUrl: null,
    check: (ctx) => ctx.librariesCount >= 2,
  },
  {
    id: 'library_curator_5',
    source: 'auto',
    tier: 'hobby',
    group: 'library_curator',
    level: 3,
    shape: 'octagonal_plaque',
    icon: '📚',
    artUrl: null,
    check: (ctx) => ctx.librariesCount >= 5,
  },
  {
    id: 'library_curator_10',
    source: 'auto',
    tier: 'hobby',
    group: 'library_curator',
    level: 4,
    shape: 'octagonal_plaque',
    icon: '📚',
    artUrl: null,
    check: (ctx) => ctx.librariesCount >= 10,
  },
  {
    id: 'library_curator_20',
    source: 'auto',
    tier: 'prestige',
    group: 'library_curator',
    level: 5,
    shape: 'octagonal_plaque',
    icon: '📚',
    artUrl: null,
    check: (ctx) => ctx.librariesCount >= 20,
  },

  // Forum Activity track (combined posts + replies: 1 / 5 / 15 / 40 / 100)
  {
    id: 'forum_activity_1',
    source: 'auto',
    tier: 'hobby',
    group: 'forum_activity',
    level: 1,
    shape: 'wax_seal_charter',
    icon: '💬',
    artUrl: null,
    check: (ctx) => ctx.forumActivityCount >= 1,
  },
  {
    id: 'forum_activity_5',
    source: 'auto',
    tier: 'hobby',
    group: 'forum_activity',
    level: 2,
    shape: 'wax_seal_charter',
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.forumActivityCount >= 5,
  },
  {
    id: 'forum_activity_15',
    source: 'auto',
    tier: 'hobby',
    group: 'forum_activity',
    level: 3,
    shape: 'wax_seal_charter',
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.forumActivityCount >= 15,
  },
  {
    id: 'forum_activity_40',
    source: 'auto',
    tier: 'hobby',
    group: 'forum_activity',
    level: 4,
    shape: 'wax_seal_charter',
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.forumActivityCount >= 40,
  },
  {
    id: 'forum_activity_100',
    source: 'auto',
    tier: 'prestige',
    group: 'forum_activity',
    level: 5,
    shape: 'wax_seal_charter',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.forumActivityCount >= 100,
  },

  // Tabletop Adventurer track (confirmed LFG signups: 1 / 5 / 10 / 20 / 50)
  {
    id: 'tabletop_adventurer_1',
    source: 'auto',
    tier: 'hobby',
    group: 'tabletop_adventurer',
    level: 1,
    shape: 'quest_pennant',
    icon: '🥉',
    artUrl: null,
    check: (ctx) => ctx.lfgSignupsCount >= 1,
  },
  {
    id: 'tabletop_adventurer_5',
    source: 'auto',
    tier: 'hobby',
    group: 'tabletop_adventurer',
    level: 2,
    shape: 'quest_pennant',
    icon: '🥈',
    artUrl: null,
    check: (ctx) => ctx.lfgSignupsCount >= 5,
  },
  {
    id: 'tabletop_adventurer_10',
    source: 'auto',
    tier: 'hobby',
    group: 'tabletop_adventurer',
    level: 3,
    shape: 'quest_pennant',
    icon: '🥇',
    artUrl: null,
    check: (ctx) => ctx.lfgSignupsCount >= 10,
  },
  {
    id: 'tabletop_adventurer_20',
    source: 'auto',
    tier: 'hobby',
    group: 'tabletop_adventurer',
    level: 4,
    shape: 'quest_pennant',
    icon: '💎',
    artUrl: null,
    check: (ctx) => ctx.lfgSignupsCount >= 20,
  },
  {
    id: 'tabletop_adventurer_50',
    source: 'auto',
    tier: 'prestige',
    group: 'tabletop_adventurer',
    level: 5,
    shape: 'quest_pennant',
    icon: '👑',
    artUrl: null,
    check: (ctx) => ctx.lfgSignupsCount >= 50,
  },

  // 14 Creature-Type Mastery badges (10+ individual uploads per type; quantity ignored)
  {
    id: 'aberration_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'void_rift',
    icon: '🌀',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Aberration') || 0) >= 10,
  },
  {
    id: 'beast_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'primal_fang',
    icon: '🐺',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Beast') || 0) >= 10,
  },
  {
    id: 'celestial_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'seraph_halo',
    icon: '✨',
    artUrl: BADGE_ART_ICONS.seraph_wing,
    check: (ctx) => (ctx.typeUploadCounts.get('Celestial') || 0) >= 10,
  },
  {
    id: 'construct_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'arcane_scan',
    icon: '⚙️',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Construct') || 0) >= 10,
  },
  {
    id: 'dragon_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'wyrm_molten',
    icon: '🐉',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Dragon') || 0) >= 10,
  },
  {
    id: 'elemental_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'elemental_vortex',
    icon: '🌪️',
    artUrl: BADGE_ART_ICONS.elemental_crystal,
    check: (ctx) => (ctx.typeUploadCounts.get('Elemental') || 0) >= 10,
  },
  {
    id: 'fey_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'fey_aurora',
    icon: '🦋',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Fey') || 0) >= 10,
  },
  {
    id: 'fiend_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'fiend_hellfire',
    icon: '🔥',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Fiend') || 0) >= 10,
  },
  {
    id: 'giant_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'storm_conduit',
    icon: '⚡',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Giant') || 0) >= 10,
  },
  {
    id: 'humanoid_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'vanguard_steel',
    icon: '⚔️',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Humanoid') || 0) >= 10,
  },
  {
    id: 'monstrosity_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'apex_claw',
    icon: '🩸',
    artUrl: BADGE_ART_ICONS.claw_marks,
    check: (ctx) => (ctx.typeUploadCounts.get('Monstrosity') || 0) >= 10,
  },
  {
    id: 'ooze_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'ooze_vial',
    icon: '🧪',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Ooze') || 0) >= 10,
  },
  {
    id: 'plant_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'plant_vines',
    icon: '🌿',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Plant') || 0) >= 10,
  },
  {
    id: 'undead_master',
    source: 'auto',
    tier: 'hobby',
    shape: 'lich_soulfire',
    icon: '💀',
    artUrl: null,
    check: (ctx) => (ctx.typeUploadCounts.get('Undead') || 0) >= 10,
  },

  // Special milestones
  {
    id: 'gargantuan_master',
    source: 'auto',
    tier: 'prestige',
    shape: 'colossus_monolith',
    icon: '🗿',
    artUrl: BADGE_ART_ICONS.colossus_monolith,
    check: (ctx) => (ctx.sizeUploadCounts.get('Gargantuan') || 0) >= 10,
  },
  {
    id: 'monster_menagerie',
    source: 'auto',
    tier: 'prestige',
    shape: 'holo_prism',
    icon: '💎',
    artUrl: null,
    check: (ctx) =>
      MENAGERIE_CREATURE_TYPES.every((type) => (ctx.typeUploadCounts.get(type) || 0) >= 1) ||
      (ctx.menagerieTypesCount || 0) >= MENAGERIE_CREATURE_TYPES.length,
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
  BADGE_MAP.get('contest_1'),
  {
    id: 'contest_2',
    source: 'awarded',
    tier: 'award',
    shape: 'mini_painter',
    icon: '🖌️',
    artUrl: BADGE_BRUSH_ICONS.detail_cobalt,
    check: null,
  },
  {
    id: 'contest_3',
    source: 'awarded',
    tier: 'award',
    shape: 'brush_virtuoso',
    icon: '🎨',
    artUrl: BADGE_BRUSH_ICONS.crossed_brushes,
    check: null,
  },
  {
    id: 'contest_4',
    source: 'awarded',
    tier: 'award',
    shape: 'color_alchemist',
    icon: '🌈',
    artUrl: BADGE_BRUSH_ICONS.glaze_prism,
    check: null,
  },
  {
    id: 'contest_5',
    source: 'awarded',
    tier: 'award',
    shape: 'brushstroke_banner',
    icon: '',
    artUrl: null,
    check: null,
  },
  {
    id: 'contest_6',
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
 * Saved CSS badge designs not yet assigned to any live badge.
 * Registered only in `BADGE_MAP` (never `BADGE_DEFINITIONS`) so the 1:1 avatar
 * frame invariant remains intact.
 */
export const RESERVED_BADGE_DESIGNS = Object.freeze([
  {
    id: 'design_spindle_scroll',
    source: 'reserved',
    tier: 'hobby',
    shape: 'spindle_scroll',
    icon: '📜',
    artUrl: null,
    unused: true,
    check: null,
  },
  {
    id: 'design_canvas_plaque',
    source: 'reserved',
    tier: 'hobby',
    shape: 'canvas_plaque',
    icon: '🎨',
    artUrl: null,
    unused: true,
    check: null,
  },
  {
    id: 'design_orbit_gold',
    source: 'reserved',
    tier: 'prestige',
    shape: 'orbit_gold',
    icon: '✨',
    artUrl: null,
    unused: true,
    check: null,
  },
  {
    id: 'design_heraldic_crest',
    source: 'reserved',
    tier: 'prestige',
    shape: 'heraldic_crest',
    icon: '🛡️',
    artUrl: null,
    unused: true,
    check: null,
  },
]);

for (const def of RESERVED_BADGE_DESIGNS) {
  if (def && !BADGE_MAP.has(def.id)) {
    BADGE_MAP.set(def.id, def);
  }
}

function collectAwardedContestBadgeIds(
  contests = [],
  contributors = [],
  { excludePreview = false } = {}
) {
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
    const previewSet = excludePreview ? new Set(getPreviewProfileBadges(profile.id)) : null;
    for (const rawId of profile.badges) {
      const id = String(rawId ?? '').trim();
      if (contestBadgeIds.has(id) && !(previewSet && previewSet.has(id))) {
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
 * Collects painting-contest badge IDs that have already been awarded via
 * contributor profiles or completed contests with a winner.
 * @param {Array<object>} [contests=[]]
 * @param {Map<string, object>|Array<object>} [contributors=[]]
 * @returns {Set<string>}
 */
export function getAwardedContestBadgeIds(contests = [], contributors = []) {
  return collectAwardedContestBadgeIds(contests, contributors, { excludePreview: false });
}

/**
 * Collects painting-contest badge IDs awarded in real contests or profiles,
 * excluding frontend-only `PREVIEW_CONTEST_WINS` entries.
 * @param {Array<object>} [contests=[]]
 * @param {Map<string, object>|Array<object>} [contributors=[]]
 * @returns {Set<string>}
 */
export function getRealAwardedContestBadgeIds(contests = [], contributors = []) {
  return collectAwardedContestBadgeIds(contests, contributors, { excludePreview: true });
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

const contestBadgeOverrides = new Map();

/**
 * Registers custom label/tooltip overrides for awarded contest badges so
 * profile shelves, pinned badges, and account dropdowns display custom text.
 * @param {Array<object>} [records=[]]
 */
export function setContestBadgeOverrides(records = []) {
  contestBadgeOverrides.clear();
  const contestBadgeIds = new Set(CONTEST_BADGE_DEFINITIONS.filter(Boolean).map((d) => d.id));
  for (const rec of Array.isArray(records) ? records : []) {
    if (!rec) continue;
    const badgeId = String(rec.badge_id ?? '').trim();
    if (!badgeId || (!contestBadgeIds.has(badgeId) && !badgeId.startsWith('contest_'))) continue;
    if ('status' in rec) {
      const hasWinner = Boolean(rec.winner_user_id || rec.winner_name || rec.winner_entry_id);
      if (rec.status !== 'completed' || !hasWinner) continue;
    }
    const label = String(rec.badge_label ?? '').trim();
    const desc = String(rec.badge_tooltip ?? '').trim();
    if ((label || desc) && !contestBadgeOverrides.has(badgeId)) {
      contestBadgeOverrides.set(badgeId, { label, desc });
    }
  }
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
 * @param {{ label?: string, desc?: string, useDefaults?: boolean }|null} [overrides=null]
 * @returns {{ id: string, label: string, desc: string, icon: string, artUrl: string|null, tier: string, level: number|null, shape: string, className: string }}
 */
export function getBadgeDisplay(badgeId, overrides = null) {
  const id = String(badgeId ?? '').trim();
  const def = getBadgeDefinition(id);
  const labelKey = `profile.badges.${id}.label`;
  const descKey = `profile.badges.${id}.desc`;
  const rawLabel = t(labelKey);
  const rawDesc = t(descKey);
  const useDefaults = Boolean(overrides?.useDefaults);
  const registered = useDefaults ? null : contestBadgeOverrides.get(id) || null;
  const customLabel = String(overrides?.label ?? '').trim() || registered?.label || '';
  const customDesc = String(overrides?.desc ?? '').trim() || registered?.desc || '';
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
    label: customLabel || (rawLabel !== labelKey ? rawLabel : id),
    desc: customDesc || (rawDesc !== descKey ? rawDesc : ''),
    icon: def?.icon ?? '🏅',
    artUrl: def?.artUrl || null,
    tier,
    level,
    shape,
    className: classes.join(' '),
  };
}

const SCROLL_BANNER_SHAPES = new Set([
  'rolled_scroll',
  'ribbon_banner',
  'spindle_scroll',
  'heraldic_shield',
  'quest_pennant',
]);
const FRAMED_PRESTIGE_SHAPES = new Set([
  'beveled_plaque',
  'orbit_gold',
  'heraldic_crest',
  'color_alchemist',
  'golden_brush',
  'octagonal_plaque',
  'lich_soulfire',
  'wyrm_molten',
  'void_rift',
  'primal_fang',
  'elemental_vortex',
  'fiend_hellfire',
  'vanguard_steel',
  'holo_prism',
  'colossus_monolith',
]);

const FRAMED_OUTER_SPARKS = Object.freeze({
  wyrm_molten: ['e1', 'e2', 'e3'],
  void_rift: ['s1', 's2'],
  primal_fang: ['e-l', 'e-r'],
  fiend_hellfire: ['c1', 'c2'],
  colossus_monolith: ['m1', 'm2', 'm3'],
});

/**
 * Helper to append decorative aria-hidden span elements.
 * @param {HTMLElement} parent
 * @param {Document} doc
 * @param {string} className
 */
function appendDecorativeSpan(parent, doc, className) {
  const span = doc.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  parent.appendChild(span);
  return span;
}

/**
 * Builds the DOM element for a badge, adding structural wrappers for
 * scroll/banner, framed prestige, multi-tier, and special-effect badge shapes.
 * @param {string} badgeId
 * @param {Document} [doc=document]
 * @param {{ label?: string, desc?: string, useDefaults?: boolean }|null} [overrides=null]
 * @returns {HTMLSpanElement}
 */
export function createBadgeElement(badgeId, doc = document, overrides = null) {
  const badge = getBadgeDisplay(badgeId, overrides);
  const el = doc.createElement('span');
  el.className = badge.className;
  if (badge.id) {
    el.setAttribute('data-badge-id', badge.id);
  }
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
    appendDecorativeSpan(el, doc, 'hobby-badge-end hobby-badge-end-l');

    const body = doc.createElement('span');
    body.className = 'hobby-badge-body';
    appendContent(body);
    el.appendChild(body);

    appendDecorativeSpan(el, doc, 'hobby-badge-end hobby-badge-end-r');
    return el;
  }

  if (badge.shape === 'wax_seal_charter') {
    const seal = doc.createElement('span');
    seal.className = 'hobby-badge-wax-seal';
    seal.setAttribute('aria-hidden', 'true');
    seal.textContent = badge.icon;
    el.appendChild(seal);

    const body = doc.createElement('span');
    body.className = 'hobby-badge-body';
    const labelEl = doc.createElement('span');
    labelEl.textContent = badge.label;
    body.appendChild(labelEl);
    el.appendChild(body);
    return el;
  }

  if (badge.shape === 'canvas_plaque') {
    const body = doc.createElement('span');
    body.className = 'hobby-badge-body';
    for (const pos of ['r-tl', 'r-tr', 'r-bl', 'r-br']) {
      appendDecorativeSpan(body, doc, `hobby-badge-rivet ${pos}`);
    }
    appendContent(body);
    el.appendChild(body);
    return el;
  }

  if (badge.shape === 'brick_wall') {
    const body = doc.createElement('span');
    body.className = 'hobby-badge-body';
    appendContent(body);
    el.appendChild(body);
    return el;
  }

  if (FRAMED_PRESTIGE_SHAPES.has(badge.shape)) {
    const sparks = FRAMED_OUTER_SPARKS[badge.shape];
    if (sparks) {
      for (const pos of sparks) {
        appendDecorativeSpan(el, doc, `hobby-badge-fx-spark ${pos}`);
      }
    }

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
    } else if (badge.shape === 'octagonal_plaque') {
      const gemLeft = doc.createElement('span');
      gemLeft.className = 'hobby-badge-gem';
      gemLeft.setAttribute('aria-hidden', 'true');
      gemLeft.textContent = '◈';
      core.appendChild(gemLeft);
    } else if (badge.shape === 'vanguard_steel') {
      for (const pos of ['r-tl', 'r-tr', 'r-bl', 'r-br']) {
        appendDecorativeSpan(core, doc, `hobby-badge-rivet ${pos}`);
      }
    }

    appendContent(core);

    if (badge.shape === 'beveled_plaque') {
      const starRight = doc.createElement('span');
      starRight.className = 'hobby-badge-star';
      starRight.setAttribute('aria-hidden', 'true');
      starRight.textContent = '✦';
      core.appendChild(starRight);
    } else if (badge.shape === 'octagonal_plaque') {
      const gemRight = doc.createElement('span');
      gemRight.className = 'hobby-badge-gem';
      gemRight.setAttribute('aria-hidden', 'true');
      gemRight.textContent = '◈';
      core.appendChild(gemRight);
    }

    frame.appendChild(core);
    el.appendChild(frame);
    return el;
  }

  if (badge.shape === 'plant_vines') {
    appendDecorativeSpan(el, doc, 'hobby-badge-vine vine-l');
    appendDecorativeSpan(el, doc, 'hobby-badge-vine vine-r');
    for (const pos of ['f1', 'f2', 'f3']) {
      appendDecorativeSpan(el, doc, `hobby-badge-fx-spark ${pos}`);
    }
    appendContent(el);
    return el;
  }

  if (badge.shape === 'ooze_vial') {
    for (const pos of ['d1', 'd2']) {
      appendDecorativeSpan(el, doc, `hobby-badge-fx-spark ${pos}`);
    }
    appendContent(el);
    return el;
  }

  if (badge.shape === 'storm_conduit') {
    appendDecorativeSpan(el, doc, 'hobby-badge-bolt-overlay');
    appendContent(el);
    return el;
  }

  if (badge.shape === 'seraph_halo') {
    appendDecorativeSpan(el, doc, 'hobby-badge-wing wing-l');
    const core = doc.createElement('span');
    core.className = 'hobby-badge-core';
    appendContent(core);
    el.appendChild(core);
    appendDecorativeSpan(el, doc, 'hobby-badge-wing wing-r');
    return el;
  }

  if (badge.shape === 'fey_aurora') {
    appendDecorativeSpan(el, doc, 'hobby-badge-sheen-clip');
    appendContent(el);
    return el;
  }

  if (badge.shape === 'apex_claw') {
    appendDecorativeSpan(el, doc, 'hobby-badge-claw-overlay');
    const content = doc.createElement('span');
    content.className = 'hobby-badge-mon-content';
    appendContent(content);
    el.appendChild(content);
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
    contest_id: 'preview-contest-2',
    contest_title: 'Painting Contest',
    contest_theme: '',
    badge_id: 'contest_2',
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
    const badgeId = String(win.badge_id ?? 'contest_1').trim() || 'contest_1';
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
  const badgeId = String(win?.badge_id ?? 'contest_1').trim() || 'contest_1';
  const customLabel = String(win?.badge_label ?? '').trim();
  const customTooltip = String(win?.badge_tooltip ?? '').trim();
  const badgeEl = createBadgeElement(
    badgeId,
    doc,
    customLabel || customTooltip ? { label: customLabel, desc: customTooltip } : null
  );
  const extraClasses = ['mini-winner-badge'];
  if (compact) {
    extraClasses.push('mini-winner-badge-compact');
  }
  badgeEl.className = [badgeEl.className, ...extraClasses].filter(Boolean).join(' ');

  const contestTitle = String(win?.contest_title ?? '').trim();
  if (customTooltip) {
    badgeEl.title = customTooltip;
  } else if (contestTitle) {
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
  let loadedTotalCount = 0;
  let lendableCount = 0;
  let loadedTerrainCount = 0;
  let validEntryCount = 0;
  let allEntriesPainted = true;
  const distinctSystems = new Set();
  const typeUploadCounts = new Map();
  const sizeUploadCounts = new Map();

  for (const mini of list) {
    if (!mini) continue;
    validEntryCount += 1;
    const qty = Math.max(1, Number.parseInt(mini.quantity, 10) || 1);
    loadedTotalCount += qty;
    if (mini.lendable !== false) lendableCount += qty;
    const creatureType = String(mini.creature_type ?? '').trim();
    if (creatureType === 'Terrain') loadedTerrainCount += qty;
    if (creatureType) {
      // Type mastery & Monster Menagerie count individual uploads, not entry quantity.
      typeUploadCounts.set(creatureType, (typeUploadCounts.get(creatureType) || 0) + 1);
    }
    const sizeLabel = String(mini.size ?? '').trim();
    if (sizeLabel) {
      // Size mastery badges count individual uploads, not entry quantity.
      sizeUploadCounts.set(sizeLabel, (sizeUploadCounts.get(sizeLabel) || 0) + 1);
    }
    if (!Array.isArray(mini.tags) || !mini.tags.includes('painted')) {
      allEntriesPainted = false;
    }
    const sys = String(mini.system ?? '').trim();
    if (sys) distinctSystems.add(sys);
  }

  const serverTotalCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.miniatures_total_count, 10) || 0
  );
  const serverTerrainCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.terrain_total_count, 10) || 0
  );
  const menagerieTypesCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.menagerie_types_count, 10) || 0
  );
  const serverAllPainted = contributorProfile?.all_miniatures_painted === true;

  const totalCount = Math.max(loadedTotalCount, serverTotalCount);
  const terrainCount = Math.max(loadedTerrainCount, serverTerrainCount);
  const allPainted =
    validEntryCount > 0
      ? allEntriesPainted && (serverTotalCount <= loadedTotalCount || serverAllPainted)
      : serverAllPainted;

  const lfgGamesCount = Math.max(0, Number.parseInt(contributorProfile?.lfg_games_count, 10) || 0);
  const lfgSignupsCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.lfg_signups_count, 10) || 0
  );
  const forumActivityCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.forum_activity_count, 10) || 0
  );
  const completedLoansCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.completed_loans_count, 10) || 0
  );
  const librariesCount = Math.max(
    0,
    Number.parseInt(contributorProfile?.libraries_count, 10) || 0,
    Array.isArray(contributorProfile?.public_libraries)
      ? contributorProfile.public_libraries.length
      : 0
  );

  return {
    totalCount,
    lendableCount,
    terrainCount,
    distinctSystems,
    typeUploadCounts,
    sizeUploadCounts,
    menagerieTypesCount,
    allPainted,
    lfgGamesCount,
    lfgSignupsCount,
    forumActivityCount,
    completedLoansCount,
    librariesCount,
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
