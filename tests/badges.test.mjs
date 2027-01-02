import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BADGE_ART_ICONS,
  BADGE_BRUSH_ICONS,
  BADGE_DEFINITIONS,
  BADGE_SHAPES,
  CONTEST_BADGE_DEFINITIONS,
  MENAGERIE_CREATURE_TYPES,
  PREVIEW_CONTEST_WINS,
  RESERVED_BADGE_DESIGNS,
  computeAllEarnedBadges,
  computeContributorBadges,
  createBadgeElement,
  createWinnerBadgeElement,
  getAwardedContestBadgeIds,
  getBadgeDefinition,
  getBadgeDisplay,
  getContestBadgeOptions,
  getPreviewProfileBadges,
  getRealAwardedContestBadgeIds,
  mergePreviewContestWins,
  setContestBadgeOverrides,
} from '../js/badges.js';
import { setLocale } from '../js/i18n.js';
import { sanitizeProfileRecord, sanitizePublicContributorRecord } from '../js/stores/shared.js';

afterEach(() => {
  setLocale('en', { persist: false });
  setContestBadgeOverrides([]);
});

test('BADGE_DEFINITIONS contains unique IDs with valid metadata and removed obsolete badges', () => {
  const ids = new Set();
  for (const def of BADGE_DEFINITIONS) {
    assert.ok(def.id && typeof def.id === 'string');
    assert.equal(ids.has(def.id), false, `Duplicate badge id: ${def.id}`);
    ids.add(def.id);
    assert.ok(['awarded', 'auto'].includes(def.source));
    assert.ok(['prestige', 'award', 'hobby'].includes(def.tier));
    assert.equal(typeof def.icon, 'string');
    if (def.source === 'auto') {
      assert.equal(typeof def.check, 'function', `Auto badge ${def.id} must define check()`);
    }
  }
  assert.ok(getBadgeDefinition('founder'));
  assert.ok(getBadgeDefinition('contest_1'));
  assert.equal(getBadgeDefinition('contest_1').tier, 'award');
  assert.equal(getBadgeDefinition('zero_pile_of_shame'), null);
  assert.equal(getBadgeDefinition('master_painter'), null);
  assert.equal(getBadgeDefinition('print_smith'), null);
  assert.equal(getBadgeDefinition('does_not_exist'), null);
});

test('system_explorer requires 3 distinct systems and dungeon_master uses LFG game counts', () => {
  const twoSys = [
    { name: 'A', system: 'Dungeons and Dragons', lendable: true },
    { name: 'B', system: 'Pathfinder', lendable: true },
  ];
  assert.equal(
    computeContributorBadges(twoSys, {
      specialties: ['dm', '3d_printer', 'terrain_builder'],
    }).includes('system_explorer'),
    false
  );
  assert.equal(
    computeContributorBadges(twoSys, { specialties: ['dm', '3d_printer', 'terrain_builder'] }).some(
      (id) => id.startsWith('dungeon_master_') || id.startsWith('terrain_architect_')
    ),
    false
  );

  const threeSys = [...twoSys, { name: 'C', system: 'BattleTech', lendable: true }];
  assert.equal(computeContributorBadges(threeSys, {}).includes('system_explorer'), true);

  assert.deepEqual(computeContributorBadges([], { lfg_games_count: 1 }), ['dungeon_master_1']);
  assert.deepEqual(computeContributorBadges([], { lfg_games_count: 5 }), ['dungeon_master_5']);
  assert.deepEqual(computeContributorBadges([], { lfg_games_count: 10 }), ['dungeon_master_10']);
  assert.deepEqual(computeContributorBadges([], { lfg_games_count: 20 }), ['dungeon_master_20']);
  assert.deepEqual(computeContributorBadges([], { lfg_games_count: 50 }), ['dungeon_master_50']);
  assert.equal(getBadgeDisplay('dungeon_master_50').label, 'Forever DM');
});

test('leveled badge tracks show highest tier on shelf while returning all earned tiers for unlocks', () => {
  const minis = Array.from({ length: 20 }, (_, i) => ({
    name: `Terrain ${i}`,
    lendable: true,
    creature_type: 'Terrain',
    system: i < 10 ? 'Dungeons and Dragons' : i < 15 ? 'Pathfinder' : 'BattleTech',
  }));
  const profile = {
    badges: ['founder', 'founder', 'contest_winner_2027'],
    lfg_games_count: 12,
    completed_loans_count: 5,
  };

  assert.deepEqual(computeContributorBadges(minis, profile), [
    'founder',
    'contest_winner_2027',
    'compendium_builder_20',
    'lender_5',
    'system_explorer',
    'dungeon_master_10',
    'terrain_architect_20',
  ]);

  const all = computeAllEarnedBadges(minis, profile);
  assert.ok(all.includes('compendium_builder_5'));
  assert.ok(all.includes('compendium_builder_20'));
  assert.ok(all.includes('lender_1'));
  assert.ok(all.includes('lender_5'));
  assert.equal(all.includes('lender_15'), false);
  assert.ok(all.includes('dungeon_master_1'));
  assert.ok(all.includes('dungeon_master_5'));
  assert.ok(all.includes('dungeon_master_10'));
  assert.ok(all.includes('terrain_architect_5'));
  assert.ok(all.includes('terrain_architect_20'));
  assert.equal(all.includes('compendium_builder_50'), false);
  assert.equal(all.includes('dungeon_master_20'), false);
});

test('getBadgeDisplay returns localized labels, prestige classes, and graceful fallback', () => {
  const founderEn = getBadgeDisplay('founder');
  assert.equal(founderEn.label, 'Founder');
  assert.equal(founderEn.icon, '👑');
  assert.equal(founderEn.shape, 'beveled_plaque');
  assert.equal(
    founderEn.className,
    'hobby-badge hobby-badge-founder hobby-badge-shaped hobby-badge-shape-beveled-plaque'
  );
  assert.ok(founderEn.desc.length > 0);

  setLocale('de', { persist: false });
  const founderDe = getBadgeDisplay('founder');
  assert.equal(founderDe.label, 'Gründungsmitglied');

  const custom = getBadgeDisplay('custom_future_badge');
  assert.equal(custom.label, 'custom_future_badge');
  assert.equal(custom.desc, '');
  assert.equal(custom.icon, '🏅');
  assert.equal(custom.className, 'hobby-badge');

  const winnerDe = getBadgeDisplay('contest_1');
  assert.equal(winnerDe.label, 'Wettbewerbssieger:in');
  assert.equal(winnerDe.icon, '🏆');
  assert.equal(winnerDe.className, 'hobby-badge hobby-badge-award');

  setLocale('en', { persist: false });
  const winnerEn = getBadgeDisplay('contest_1');
  assert.equal(winnerEn.label, 'Contest Winner');
  assert.equal(winnerEn.level, null);
  assert.equal(winnerEn.className.includes('hobby-badge-level-'), false);

  assert.equal(getBadgeDisplay('founder').level, null);
  assert.equal(getBadgeDisplay('founder').className.includes('hobby-badge-level-'), false);
  assert.equal(getBadgeDisplay('system_explorer').level, null);
  assert.equal(getBadgeDisplay('system_explorer').className.includes('hobby-badge-level-'), false);
  assert.equal(getBadgeDisplay('custom_future_badge').level, null);

  assert.equal(getBadgeDisplay('compendium_builder_5').level, 1);
  assert.ok(getBadgeDisplay('compendium_builder_5').className.includes('hobby-badge-level-1'));
  assert.equal(getBadgeDisplay('lender_5').level, 2);
  assert.ok(getBadgeDisplay('lender_5').className.includes('hobby-badge-level-2'));
  assert.ok(getBadgeDisplay('lender_5').className.includes('hobby-badge-shape-heraldic-shield'));
  assert.equal(getBadgeDefinition('lending_veteran_1'), null);
  assert.equal(getBadgeDisplay('dungeon_master_10').level, 3);
  assert.ok(getBadgeDisplay('dungeon_master_10').className.includes('hobby-badge-level-3'));
  assert.equal(getBadgeDisplay('terrain_architect_100').level, 4);
  assert.ok(getBadgeDisplay('terrain_architect_100').className.includes('hobby-badge-level-4'));
  assert.equal(getBadgeDisplay('dungeon_master_50').level, 5);
  assert.ok(getBadgeDisplay('dungeon_master_50').className.includes('hobby-badge-level-5'));
});

test('badge shapes assign beveled_plaque to Founder, rolled_scroll to Compendium Builder, ribbon_banner to DM, and reserve extras', () => {
  assert.deepEqual(BADGE_SHAPES, [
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

  assert.deepEqual(Object.keys(BADGE_ART_ICONS), [
    'seraph_wing',
    'elemental_crystal',
    'claw_marks',
    'colossus_monolith',
  ]);
  for (const uri of Object.values(BADGE_ART_ICONS)) {
    assert.ok(uri.startsWith('data:image/svg+xml,'));
  }

  assert.deepEqual(Object.keys(BADGE_BRUSH_ICONS), [
    'detail_cobalt',
    'crossed_brushes',
    'glaze_prism',
    'detail_amber',
    'golden_crimson',
  ]);
  for (const uri of Object.values(BADGE_BRUSH_ICONS)) {
    assert.ok(uri.startsWith('data:image/svg+xml,'));
  }

  for (const id of [
    'compendium_builder_5',
    'compendium_builder_20',
    'compendium_builder_50',
    'compendium_builder_100',
    'compendium_builder_200',
  ]) {
    const display = getBadgeDisplay(id);
    assert.equal(display.shape, 'rolled_scroll');
    assert.ok(display.className.includes('hobby-badge-shaped'));
    assert.ok(display.className.includes('hobby-badge-shape-rolled-scroll'));
  }

  for (const id of [
    'dungeon_master_1',
    'dungeon_master_5',
    'dungeon_master_10',
    'dungeon_master_20',
    'dungeon_master_50',
  ]) {
    const display = getBadgeDisplay(id);
    assert.equal(display.shape, 'ribbon_banner');
    assert.ok(display.className.includes('hobby-badge-shaped'));
    assert.ok(display.className.includes('hobby-badge-shape-ribbon-banner'));
  }

  const founder = getBadgeDisplay('founder');
  assert.equal(founder.shape, 'beveled_plaque');
  assert.ok(founder.className.includes('hobby-badge-shaped'));
  assert.ok(founder.className.includes('hobby-badge-shape-beveled-plaque'));

  for (const id of [
    'terrain_architect_5',
    'terrain_architect_20',
    'terrain_architect_50',
    'terrain_architect_100',
    'terrain_architect_200',
  ]) {
    const display = getBadgeDisplay(id);
    assert.equal(display.shape, 'brick_wall');
    assert.ok(display.className.includes('hobby-badge-shaped'));
    assert.ok(display.className.includes('hobby-badge-shape-brick-wall'));
  }

  for (const id of ['contest_1', 'system_explorer', 'custom_future_badge']) {
    const display = getBadgeDisplay(id);
    assert.equal(display.shape, 'pill');
    assert.equal(display.className.includes('hobby-badge-shaped'), false);
  }
});

test('createBadgeElement builds flat DOM for pills, framed plaque for Founder, and end/body/end DOM for scrolls', () => {
  const mockDoc = {
    createElement(tag) {
      const attrs = {};
      return {
        tagName: tag.toUpperCase(),
        className: '',
        title: '',
        textContent: '',
        src: '',
        alt: '',
        children: [],
        attrs,
        setAttribute(name, value) {
          attrs[name] = value;
        },
        appendChild(child) {
          this.children.push(child);
        },
      };
    },
  };

  const pillEl = createBadgeElement('system_explorer', mockDoc);
  assert.equal(pillEl.className, 'hobby-badge');
  assert.equal(pillEl.attrs['data-badge-id'], 'system_explorer');
  assert.equal(pillEl.children.length, 2);
  assert.equal(pillEl.children[0].textContent, '🧭');
  assert.equal(pillEl.children[1].textContent, 'System Explorer');

  const founderEl = createBadgeElement('founder', mockDoc);
  assert.equal(
    founderEl.className,
    'hobby-badge hobby-badge-founder hobby-badge-shaped hobby-badge-shape-beveled-plaque'
  );
  assert.equal(founderEl.children.length, 1);
  assert.equal(founderEl.children[0].className, 'hobby-badge-frame');
  const core = founderEl.children[0].children[0];
  assert.equal(core.className, 'hobby-badge-core');
  assert.equal(core.children.length, 4);
  assert.equal(core.children[0].textContent, '✦');
  assert.equal(core.children[1].textContent, '👑');
  assert.equal(core.children[2].textContent, 'Founder');
  assert.equal(core.children[3].textContent, '✦');

  const scrollEl = createBadgeElement('compendium_builder_5', mockDoc);
  assert.ok(scrollEl.className.includes('hobby-badge-shape-rolled-scroll'));
  assert.equal(scrollEl.children.length, 3);
  assert.equal(scrollEl.children[0].className, 'hobby-badge-end hobby-badge-end-l');
  assert.equal(scrollEl.children[1].className, 'hobby-badge-body');
  assert.equal(scrollEl.children[1].children[0].textContent, '🥉');
  assert.equal(scrollEl.children[1].children[1].textContent, 'Compendium Builder');
  assert.equal(scrollEl.children[2].className, 'hobby-badge-end hobby-badge-end-r');

  const bannerEl = createBadgeElement('dungeon_master_50', mockDoc);
  assert.ok(bannerEl.className.includes('hobby-badge-shape-ribbon-banner'));
  assert.equal(bannerEl.children.length, 3);
  assert.equal(bannerEl.children[0].className, 'hobby-badge-end hobby-badge-end-l');
  assert.equal(bannerEl.children[1].className, 'hobby-badge-body');
  assert.equal(bannerEl.children[1].children[0].textContent, '👑');
  assert.equal(bannerEl.children[1].children[1].textContent, 'Forever DM');
  assert.equal(bannerEl.children[2].className, 'hobby-badge-end hobby-badge-end-r');
});

test('multi-quantity miniature entries count each mini individually for compendium and terrain badges only', () => {
  const squad = [{ name: 'Goblin Squad', quantity: 5, lendable: true, creature_type: 'Humanoid' }];
  // Uploading lendable minis alone no longer awards lender badges (requires completed loans).
  assert.deepEqual(computeContributorBadges(squad, {}), ['compendium_builder_5']);

  const terrainSet = [
    { name: 'Dungeon Walls', quantity: 5, lendable: false, creature_type: 'Terrain' },
  ];
  assert.deepEqual(computeContributorBadges(terrainSet, {}), [
    'compendium_builder_5',
    'terrain_architect_5',
  ]);
});

test('contest winner badges are registered, render custom shapes, and exclude already-awarded badges', () => {
  const expectedIds = [
    'contest_1',
    'contest_2',
    'contest_3',
    'contest_4',
    'contest_5',
    'contest_6',
  ];
  assert.deepEqual(
    CONTEST_BADGE_DEFINITIONS.map((d) => d.id),
    expectedIds
  );

  for (const id of expectedIds) {
    assert.ok(getBadgeDefinition(id), `Expected contest badge ${id} to be registered`);
    setLocale('en', { persist: false });
    const enDisplay = getBadgeDisplay(id);
    assert.notEqual(enDisplay.label, id, `Missing EN label for ${id}`);
    assert.ok(enDisplay.desc.length > 0, `Missing EN desc for ${id}`);
    setLocale('de', { persist: false });
    const deDisplay = getBadgeDisplay(id);
    assert.notEqual(deDisplay.label, id, `Missing DE label for ${id}`);
    assert.ok(deDisplay.desc.length > 0, `Missing DE desc for ${id}`);
  }
  setLocale('en', { persist: false });

  const mockDoc = {
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        className: '',
        title: '',
        textContent: '',
        src: '',
        alt: '',
        children: [],
        setAttribute() {},
        appendChild(child) {
          this.children.push(child);
        },
      };
    },
  };

  assert.equal(getBadgeDisplay('contest_5').icon, '');
  const strokeEl = createBadgeElement('contest_5', mockDoc);
  assert.ok(strokeEl.className.includes('hobby-badge-shape-brushstroke-banner'));
  assert.equal(strokeEl.children[0].className, 'hobby-badge-stroke-bg');
  assert.equal(strokeEl.children[1].className, 'hobby-badge-stroke-label');
  assert.equal(strokeEl.children[1].children.length, 1);
  assert.equal(strokeEl.children[2].className, 'hobby-badge-stroke-tool');

  const goldenEl = createBadgeElement('contest_6', mockDoc);
  assert.ok(goldenEl.className.includes('hobby-badge-shape-golden-brush'));
  assert.equal(goldenEl.children[0].className, 'hobby-badge-frame');
  assert.equal(goldenEl.children[0].children[0].className, 'hobby-badge-core');

  const contributorsMap = new Map([
    ['mavis', { username: 'Mavis', badges: ['founder', 'contest_2'] }],
    [
      'marc',
      {
        id: '128e97b0-910d-4adc-80d6-556806c920b2',
        username: 'Marc',
        badges: ['founder', 'contest_2'],
      },
    ],
  ]);
  const contests = [
    {
      id: 'c1',
      status: 'completed',
      badge_id: 'contest_6',
      winner_name: 'Alex',
    },
    {
      id: 'c2',
      status: 'completed',
      badge_id: 'contest_4',
      winner_name: '',
      winner_user_id: null,
      winner_entry_id: null,
    },
    {
      id: 'c3',
      status: 'voting',
      badge_id: 'contest_3',
      winner_name: '',
    },
  ];

  const awarded = getAwardedContestBadgeIds(contests, contributorsMap);
  assert.deepEqual([...awarded].sort(), ['contest_2', 'contest_6']);

  // Excluding preview badges ignores Marc's injected contest_2 while keeping real contest wins
  const realAwardedOnlyMarc = getRealAwardedContestBadgeIds(contests, [
    contributorsMap.get('marc'),
  ]);
  assert.deepEqual([...realAwardedOnlyMarc].sort(), ['contest_6']);

  const awardedFromArray = getAwardedContestBadgeIds(contests, [
    { username: 'Mavis', badges: ['contest_5'] },
  ]);
  assert.deepEqual([...awardedFromArray].sort(), ['contest_5', 'contest_6']);

  const options = getContestBadgeOptions(contests, contributorsMap);
  const byId = new Map(options.map((o) => [o.id, o]));
  assert.equal(byId.get('contest_2').awarded, true);
  assert.equal(byId.get('contest_6').awarded, true);
  assert.equal(byId.get('contest_4').awarded, false);
  assert.equal(byId.get('contest_3').awarded, false);
  assert.equal(byId.get('contest_1').awarded, false);
});

test('createWinnerBadgeElement renders styled contest badges with optional contest title', () => {
  const mockDoc = {
    createElement(tag) {
      const attrs = {};
      return {
        tagName: tag.toUpperCase(),
        className: '',
        title: '',
        textContent: '',
        src: '',
        alt: '',
        children: [],
        attrs,
        setAttribute(name, value) {
          attrs[name] = value;
        },
        appendChild(child) {
          this.children.push(child);
        },
      };
    },
  };

  const compactEl = createWinnerBadgeElement(
    { badge_id: 'contest_2', contest_title: 'Spring Brush Off' },
    { compact: true, doc: mockDoc }
  );
  assert.ok(compactEl.className.includes('hobby-badge-shape-mini-painter'));
  assert.ok(compactEl.className.includes('mini-winner-badge'));
  assert.ok(compactEl.className.includes('mini-winner-badge-compact'));
  assert.equal(compactEl.title, 'Winner of "Spring Brush Off"');
  assert.equal(compactEl.children[0].src, BADGE_BRUSH_ICONS.detail_cobalt);
  assert.equal(compactEl.children[1].textContent, 'Mini Painter');

  const detailEl = createWinnerBadgeElement(
    { badge_id: 'contest_2', contest_title: 'Spring Brush Off' },
    { showContestTitle: true, doc: mockDoc }
  );
  assert.equal(detailEl.className, 'detail-winner-entry');
  assert.equal(detailEl.children.length, 2);
  assert.ok(detailEl.children[0].className.includes('hobby-badge-shape-mini-painter'));
  assert.ok(detailEl.children[0].className.includes('mini-winner-badge'));
  assert.equal(detailEl.children[0].className.includes('mini-winner-badge-compact'), false);
  assert.equal(detailEl.children[0].title, 'Winner of "Spring Brush Off"');
  assert.equal(detailEl.children[1].className, 'winner-contest-name');
  assert.equal(detailEl.children[1].textContent, 'Spring Brush Off');
});

test('preview contest win and Marc profile badge merge cleanly without duplicates', () => {
  const preview = PREVIEW_CONTEST_WINS[0];
  assert.equal(preview.miniature_id, '05a8c9eb-5e33-4cc4-8022-63d81b67c946');
  assert.equal(preview.badge_id, 'contest_2');

  const mergedEmpty = mergePreviewContestWins([]);
  assert.equal(mergedEmpty.length, 1);
  assert.equal(mergedEmpty[0].miniature_id, preview.miniature_id);
  assert.equal(mergedEmpty[0].badge_id, 'contest_2');

  const liveWin = {
    miniature_id: preview.miniature_id,
    contest_id: 'live-1',
    contest_title: 'Live Contest',
    badge_id: 'contest_2',
  };
  const mergedDup = mergePreviewContestWins([liveWin]);
  assert.equal(mergedDup.length, 1);
  assert.equal(mergedDup[0].contest_id, 'live-1');

  assert.deepEqual(getPreviewProfileBadges('128e97b0-910d-4adc-80d6-556806c920b2'), ['contest_2']);
  assert.deepEqual(getPreviewProfileBadges('someone-else'), []);
  assert.deepEqual(getPreviewProfileBadges(null), []);

  const marcPublic = sanitizePublicContributorRecord({
    id: '128e97b0-910d-4adc-80d6-556806c920b2',
    username: 'Marc',
    badges: ['founder'],
  });
  assert.deepEqual(marcPublic.badges, ['founder', 'contest_2']);

  const marcSelf = sanitizeProfileRecord({
    id: '128e97b0-910d-4adc-80d6-556806c920b2',
    username: 'Marc',
    badges: ['founder', 'contest_2'],
  });
  assert.deepEqual(marcSelf.badges, ['founder', 'contest_2']);

  const otherPublic = sanitizePublicContributorRecord({
    id: 'other-user-id',
    username: 'Mavis',
    badges: ['founder'],
  });
  assert.deepEqual(otherPublic.badges, ['founder']);
});

test('all BADGE_DEFINITIONS have localized EN and DE labels and descriptions', () => {
  for (const def of BADGE_DEFINITIONS) {
    setLocale('en', { persist: false });
    const enDisplay = getBadgeDisplay(def.id);
    assert.notEqual(enDisplay.label, def.id, `Missing EN label for ${def.id}`);
    assert.ok(enDisplay.desc.length > 0, `Missing EN desc for ${def.id}`);

    setLocale('de', { persist: false });
    const deDisplay = getBadgeDisplay(def.id);
    assert.notEqual(deDisplay.label, def.id, `Missing DE label for ${def.id}`);
    assert.ok(deDisplay.desc.length > 0, `Missing DE desc for ${def.id}`);
  }
});

test('new multi-tier tracks (libraries, forum, lending, tabletop adventurer) show highest tier and return all earned tiers', () => {
  const profile = {
    libraries_count: 10,
    forum_activity_count: 42,
    completed_loans_count: 15,
    lfg_signups_count: 50,
  };

  const shelf = computeContributorBadges([], profile);
  assert.deepEqual(shelf, [
    'lender_15',
    'library_curator_10',
    'forum_activity_40',
    'tabletop_adventurer_50',
  ]);

  const all = computeAllEarnedBadges([], profile);
  for (const id of [
    'library_curator_1',
    'library_curator_2',
    'library_curator_5',
    'library_curator_10',
    'forum_activity_1',
    'forum_activity_5',
    'forum_activity_15',
    'forum_activity_40',
    'lender_1',
    'lender_5',
    'lender_15',
    'tabletop_adventurer_1',
    'tabletop_adventurer_5',
    'tabletop_adventurer_10',
    'tabletop_adventurer_20',
    'tabletop_adventurer_50',
  ]) {
    assert.ok(all.includes(id), `Expected ${id} in computeAllEarnedBadges`);
  }
  assert.equal(all.includes('library_curator_20'), false);
  assert.equal(all.includes('forum_activity_100'), false);
  assert.equal(all.includes('lender_30'), false);

  const sanitizedPublic = sanitizePublicContributorRecord({
    id: 'u1',
    username: 'Alex',
    libraries_count: '3',
    forum_activity_count: -2,
    completed_loans_count: '7',
    lfg_signups_count: '4',
  });
  assert.equal(sanitizedPublic.libraries_count, 3);
  assert.equal(sanitizedPublic.forum_activity_count, 0);
  assert.equal(sanitizedPublic.completed_loans_count, 7);
  assert.equal(sanitizedPublic.lfg_signups_count, 4);

  const sanitizedSelf = sanitizeProfileRecord({
    id: 'u1',
    username: 'Alex',
    libraries_count: 5,
    forum_activity_count: 12,
    completed_loans_count: 6,
    lfg_signups_count: 9,
  });
  assert.equal(sanitizedSelf.libraries_count, 5);
  assert.equal(sanitizedSelf.forum_activity_count, 12);
  assert.equal(sanitizedSelf.completed_loans_count, 6);
  assert.equal(sanitizedSelf.lfg_signups_count, 9);
});

test('creature-type mastery badges count individual uploads (ignoring quantity) for all 14 types', () => {
  assert.equal(MENAGERIE_CREATURE_TYPES.length, 14);
  assert.equal(MENAGERIE_CREATURE_TYPES.includes('Terrain'), false);
  assert.equal(MENAGERIE_CREATURE_TYPES.includes('Other'), false);

  for (const type of MENAGERIE_CREATURE_TYPES) {
    const badgeId = `${type.toLowerCase()}_master`;
    assert.ok(getBadgeDefinition(badgeId), `Missing badge definition for ${badgeId}`);

    // A single upload with quantity 15 must NOT unlock the 10+ individual uploads badge.
    const bulkUpload = [{ name: `Bulk ${type}`, creature_type: type, quantity: 15 }];
    assert.equal(
      computeContributorBadges(bulkUpload, {}).includes(badgeId),
      false,
      `${badgeId} should not unlock from 1 bulk upload with qty 15`
    );

    // 9 individual uploads must NOT unlock it either.
    const nineUploads = Array.from({ length: 9 }, (_, i) => ({
      name: `${type} ${i}`,
      creature_type: type,
      quantity: 1,
    }));
    assert.equal(
      computeContributorBadges(nineUploads, {}).includes(badgeId),
      false,
      `${badgeId} should not unlock from 9 uploads`
    );

    // 10 individual uploads DOES unlock it.
    const tenUploads = Array.from({ length: 10 }, (_, i) => ({
      name: `${type} ${i}`,
      creature_type: type,
      quantity: 1,
    }));
    assert.equal(
      computeContributorBadges(tenUploads, {}).includes(badgeId),
      true,
      `${badgeId} should unlock from 10 individual uploads`
    );
  }
});

test('monster_menagerie unlock rule and removed zero_pile_of_shame', () => {
  const tenAllPainted = Array.from({ length: 10 }, (_, i) => ({
    name: `Painted ${i}`,
    creature_type: 'Humanoid',
    tags: ['painted'],
  }));
  assert.equal(computeContributorBadges(tenAllPainted, {}).includes('zero_pile_of_shame'), false);

  // 13 of 14 types + Terrain + Other must NOT unlock Monster Menagerie
  const thirteenTypes = [
    ...MENAGERIE_CREATURE_TYPES.slice(0, 13).map((type) => ({
      name: `One ${type}`,
      creature_type: type,
    })),
    { name: 'Wall', creature_type: 'Terrain' },
    { name: 'Misc', creature_type: 'Other' },
  ];
  assert.equal(computeContributorBadges(thirteenTypes, {}).includes('monster_menagerie'), false);

  // All 14 types without Terrain or Other DOES unlock Monster Menagerie
  const allFourteen = MENAGERIE_CREATURE_TYPES.map((type) => ({
    name: `One ${type}`,
    creature_type: type,
  }));
  assert.equal(computeContributorBadges(allFourteen, {}).includes('monster_menagerie'), true);
});

test('createBadgeElement builds expected DOM structures for all new shapes', () => {
  const mockDoc = {
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        className: '',
        title: '',
        textContent: '',
        src: '',
        alt: '',
        children: [],
        setAttribute() {},
        appendChild(child) {
          this.children.push(child);
        },
      };
    },
  };

  const octa = createBadgeElement('library_curator_5', mockDoc);
  assert.ok(octa.className.includes('hobby-badge-shape-octagonal-plaque'));
  assert.equal(octa.children[0].className, 'hobby-badge-frame');
  assert.equal(octa.children[0].children[0].className, 'hobby-badge-core');
  assert.equal(octa.children[0].children[0].children[0].textContent, '◈');
  assert.equal(octa.children[0].children[0].children[3].textContent, '◈');

  const charter = createBadgeElement('forum_activity_1', mockDoc);
  assert.ok(charter.className.includes('hobby-badge-shape-wax-seal-charter'));
  assert.equal(charter.children[0].className, 'hobby-badge-wax-seal');
  assert.equal(charter.children[0].textContent, '💬');
  assert.equal(charter.children[1].className, 'hobby-badge-body');

  const shield = createBadgeElement('lender_15', mockDoc);
  assert.ok(shield.className.includes('hobby-badge-shape-heraldic-shield'));
  assert.equal(shield.children.length, 3);

  const pennant = createBadgeElement('tabletop_adventurer_50', mockDoc);
  assert.ok(pennant.className.includes('hobby-badge-shape-quest-pennant'));
  assert.equal(pennant.children.length, 3);

  const plant = createBadgeElement('plant_master', mockDoc);
  assert.ok(plant.className.includes('hobby-badge-shape-plant-vines'));
  assert.equal(plant.children.filter((c) => c.className.includes('hobby-badge-vine')).length, 2);
  assert.equal(
    plant.children.filter((c) => c.className.includes('hobby-badge-fx-spark')).length,
    3
  );

  const ooze = createBadgeElement('ooze_master', mockDoc);
  assert.ok(ooze.className.includes('hobby-badge-shape-ooze-vial'));
  assert.equal(ooze.children.filter((c) => c.className.includes('hobby-badge-fx-spark')).length, 2);

  const giant = createBadgeElement('giant_master', mockDoc);
  assert.ok(giant.className.includes('hobby-badge-shape-storm-conduit'));
  assert.equal(giant.children[0].className, 'hobby-badge-bolt-overlay');

  const celestial = createBadgeElement('celestial_master', mockDoc);
  assert.ok(celestial.className.includes('hobby-badge-shape-seraph-halo'));
  assert.equal(celestial.children[0].className, 'hobby-badge-wing wing-l');
  assert.equal(celestial.children[1].className, 'hobby-badge-core');
  assert.equal(celestial.children[1].children[0].src, BADGE_ART_ICONS.seraph_wing);
  assert.equal(celestial.children[2].className, 'hobby-badge-wing wing-r');

  const monster = createBadgeElement('monstrosity_master', mockDoc);
  assert.ok(monster.className.includes('hobby-badge-shape-apex-claw'));
  assert.equal(monster.children[0].className, 'hobby-badge-claw-overlay');
  assert.equal(monster.children[1].className, 'hobby-badge-mon-content');
  assert.equal(monster.children[1].children[0].src, BADGE_ART_ICONS.claw_marks);

  const fey = createBadgeElement('fey_master', mockDoc);
  assert.ok(fey.className.includes('hobby-badge-shape-fey-aurora'));
  assert.equal(fey.children[0].className, 'hobby-badge-sheen-clip');

  const terrain1 = createBadgeElement('terrain_architect_5', mockDoc);
  assert.ok(terrain1.className.includes('hobby-badge-shape-brick-wall'));
  assert.equal(terrain1.children.length, 1);
  assert.equal(terrain1.children[0].className, 'hobby-badge-body');

  const terrain5 = createBadgeElement('terrain_architect_200', mockDoc);
  assert.ok(terrain5.className.includes('hobby-badge-shape-brick-wall'));
  assert.ok(terrain5.className.includes('hobby-badge-level-5'));
  assert.equal(terrain5.children[0].className, 'hobby-badge-body');

  const construct = createBadgeElement('construct_master', mockDoc);
  assert.ok(construct.className.includes('hobby-badge-shape-arcane-scan'));
  assert.equal(construct.children.length, 2);

  const dragon = createBadgeElement('dragon_master', mockDoc);
  assert.ok(dragon.className.includes('hobby-badge-shape-wyrm-molten'));
  assert.equal(
    dragon.children.filter((c) => c.className.includes('hobby-badge-fx-spark')).length,
    3
  );

  const vanguard = createBadgeElement('humanoid_master', mockDoc);
  assert.ok(vanguard.className.includes('hobby-badge-shape-vanguard-steel'));
  assert.equal(
    vanguard.children[0].children[0].children.filter((c) =>
      c.className.includes('hobby-badge-rivet')
    ).length,
    4
  );

  const menagerie = createBadgeElement('monster_menagerie', mockDoc);
  assert.ok(menagerie.className.includes('hobby-badge-shape-holo-prism'));
  assert.equal(menagerie.children[0].className, 'hobby-badge-frame');

  const colossus = createBadgeElement('gargantuan_master', mockDoc);
  assert.ok(colossus.className.includes('hobby-badge-shape-colossus-monolith'));
  assert.equal(
    colossus.children.filter((c) => c.className.includes('hobby-badge-fx-spark')).length,
    3
  );
  assert.equal(colossus.children[3].className, 'hobby-badge-frame');
  assert.equal(colossus.children[3].children[0].children[0].src, BADGE_ART_ICONS.colossus_monolith);
});

test('gargantuan_master counts individual Gargantuan uploads (ignoring quantity)', () => {
  const bulk = [{ name: 'Tarrasque Pack', size: 'Gargantuan', quantity: 15 }];
  assert.equal(computeContributorBadges(bulk, {}).includes('gargantuan_master'), false);

  const nine = Array.from({ length: 9 }, (_, i) => ({
    name: `Colossus ${i}`,
    size: 'Gargantuan',
    quantity: 1,
  }));
  assert.equal(computeContributorBadges(nine, {}).includes('gargantuan_master'), false);

  const ten = [...nine, { name: 'Colossus 9', size: 'Gargantuan', quantity: 1 }];
  assert.equal(computeContributorBadges(ten, {}).includes('gargantuan_master'), true);
});

test('RESERVED_BADGE_DESIGNS are registered separately from BADGE_DEFINITIONS with EN/DE labels', () => {
  const mainIds = new Set(BADGE_DEFINITIONS.map((d) => d.id));
  assert.deepEqual(
    RESERVED_BADGE_DESIGNS.map((d) => d.id),
    ['design_spindle_scroll', 'design_canvas_plaque', 'design_orbit_gold', 'design_heraldic_crest']
  );
  for (const def of RESERVED_BADGE_DESIGNS) {
    assert.equal(mainIds.has(def.id), false);
    assert.equal(def.unused, true);
    assert.equal(def.source, 'reserved');
    assert.ok(getBadgeDefinition(def.id));
    setLocale('en', { persist: false });
    const enDisplay = getBadgeDisplay(def.id);
    assert.notEqual(enDisplay.label, def.id);
    assert.ok(enDisplay.desc.length > 0);
    setLocale('de', { persist: false });
    const deDisplay = getBadgeDisplay(def.id);
    assert.notEqual(deDisplay.label, def.id);
    assert.ok(deDisplay.desc.length > 0);
  }
  setLocale('en', { persist: false });
});

test('customizable contest badge overrides work in display, registry, and winner badges (#61)', () => {
  const mockDoc = {
    createElement(tag) {
      const attrs = {};
      return {
        tagName: tag.toUpperCase(),
        className: '',
        title: '',
        textContent: '',
        src: '',
        alt: '',
        children: [],
        attrs,
        setAttribute(name, value) {
          attrs[name] = value;
        },
        appendChild(child) {
          this.children.push(child);
        },
      };
    },
  };

  // Explicit overrides preserve shape/classes and replace text/tooltip
  const explicitDisplay = getBadgeDisplay('contest_3', {
    label: 'Frost Lord',
    desc: 'Won Winter Dragon 2027',
  });
  assert.equal(explicitDisplay.label, 'Frost Lord');
  assert.equal(explicitDisplay.desc, 'Won Winter Dragon 2027');
  assert.equal(explicitDisplay.shape, 'brush_virtuoso');
  assert.ok(explicitDisplay.className.includes('hobby-badge-shape-brush-virtuoso'));

  const explicitEl = createBadgeElement('contest_3', mockDoc, {
    label: 'Frost Lord',
    desc: 'Won Winter Dragon 2027',
  });
  assert.equal(explicitEl.title, 'Won Winter Dragon 2027');
  assert.equal(explicitEl.children[1].textContent, 'Frost Lord');

  // Registry ignores uncompleted / winnerless contests and applies completed winner records
  setContestBadgeOverrides([
    {
      id: 'c-open',
      status: 'open',
      badge_id: 'contest_4',
      badge_label: 'Ignored Open',
      badge_tooltip: 'Should not apply',
    },
    {
      id: 'c-no-winner',
      status: 'completed',
      badge_id: 'contest_4',
      badge_label: 'Ignored Empty',
      badge_tooltip: 'No winner',
    },
    {
      id: 'c-done',
      status: 'completed',
      winner_name: 'Mavis',
      badge_id: 'contest_4',
      badge_label: 'Glaze Champion',
      badge_tooltip: 'Best blending in Spring Contest',
    },
    {
      miniature_id: 'm-1',
      badge_id: 'contest_5',
      badge_label: 'Ink Master',
      badge_tooltip: 'Winner of Inktober',
    },
  ]);

  assert.equal(getBadgeDisplay('contest_4').label, 'Glaze Champion');
  assert.equal(getBadgeDisplay('contest_4').desc, 'Best blending in Spring Contest');
  assert.equal(getBadgeDisplay('contest_5').label, 'Ink Master');
  assert.equal(getBadgeDisplay('contest_5').desc, 'Winner of Inktober');

  // useDefaults ignores registered overrides (used by Cosmetics Preview & picker tiles)
  assert.equal(getBadgeDisplay('contest_4', { useDefaults: true }).label, 'Color Alchemist');

  // Winner badge prefers custom tooltip over default contest title tooltip
  const customWinEl = createWinnerBadgeElement(
    {
      badge_id: 'contest_2',
      contest_title: 'Spring Brush Off',
      badge_label: 'Snow Wyrm Victor',
      badge_tooltip: 'Top cold-palette dragon!',
    },
    { compact: true, doc: mockDoc }
  );
  assert.equal(customWinEl.title, 'Top cold-palette dragon!');
  assert.equal(customWinEl.children[1].textContent, 'Snow Wyrm Victor');

  // Falls back cleanly to default tooltip when custom tooltip is blank
  const fallbackWinEl = createWinnerBadgeElement(
    {
      badge_id: 'contest_2',
      contest_title: 'Spring Brush Off',
      badge_label: 'Snow Wyrm Victor',
      badge_tooltip: '',
    },
    { doc: mockDoc }
  );
  assert.equal(fallbackWinEl.title, 'Winner of "Spring Brush Off"');
  assert.equal(fallbackWinEl.children[1].textContent, 'Snow Wyrm Victor');
});
