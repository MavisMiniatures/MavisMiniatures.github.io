import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BADGE_BRUSH_ICONS,
  BADGE_DEFINITIONS,
  BADGE_SHAPES,
  CONTEST_BADGE_DEFINITIONS,
  PREVIEW_CONTEST_WINS,
  computeAllEarnedBadges,
  computeContributorBadges,
  createBadgeElement,
  createWinnerBadgeElement,
  getAwardedContestBadgeIds,
  getBadgeDefinition,
  getBadgeDisplay,
  getContestBadgeOptions,
  getPreviewProfileBadges,
  mergePreviewContestWins,
} from '../js/badges.js';
import { setLocale } from '../js/i18n.js';
import { sanitizeProfileRecord, sanitizePublicContributorRecord } from '../js/stores/shared.js';

afterEach(() => {
  setLocale('en', { persist: false });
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
  assert.ok(getBadgeDefinition('contest_winner'));
  assert.equal(getBadgeDefinition('contest_winner').tier, 'award');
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
  };

  assert.deepEqual(computeContributorBadges(minis, profile), [
    'founder',
    'contest_winner_2027',
    'compendium_builder_20',
    'lender_20',
    'system_explorer',
    'dungeon_master_10',
    'terrain_architect_20',
  ]);

  const all = computeAllEarnedBadges(minis, profile);
  assert.ok(all.includes('compendium_builder_5'));
  assert.ok(all.includes('compendium_builder_20'));
  assert.ok(all.includes('lender_5'));
  assert.ok(all.includes('lender_20'));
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

  const winnerDe = getBadgeDisplay('contest_winner');
  assert.equal(winnerDe.label, 'Wettbewerbssieger:in');
  assert.equal(winnerDe.icon, '🏆');
  assert.equal(winnerDe.className, 'hobby-badge hobby-badge-award');

  setLocale('en', { persist: false });
  const winnerEn = getBadgeDisplay('contest_winner');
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
  assert.equal(getBadgeDisplay('lender_20').level, 2);
  assert.ok(getBadgeDisplay('lender_20').className.includes('hobby-badge-level-2'));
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
  ]);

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
    'contest_winner',
    'system_explorer',
    'lender_20',
    'terrain_architect_100',
    'custom_future_badge',
  ]) {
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

test('multi-quantity miniature entries count each mini individually for badges', () => {
  const squad = [{ name: 'Goblin Squad', quantity: 5, lendable: true, creature_type: 'Humanoid' }];
  assert.deepEqual(computeContributorBadges(squad, {}), ['compendium_builder_5', 'lender_5']);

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
    'contest_winner',
    'mini_painter',
    'brush_virtuoso',
    'color_alchemist',
    'brushstroke_banner',
    'golden_brush',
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

  assert.equal(getBadgeDisplay('brushstroke_banner').icon, '');
  const strokeEl = createBadgeElement('brushstroke_banner', mockDoc);
  assert.ok(strokeEl.className.includes('hobby-badge-shape-brushstroke-banner'));
  assert.equal(strokeEl.children[0].className, 'hobby-badge-stroke-bg');
  assert.equal(strokeEl.children[1].className, 'hobby-badge-stroke-label');
  assert.equal(strokeEl.children[1].children.length, 1);
  assert.equal(strokeEl.children[2].className, 'hobby-badge-stroke-tool');

  const goldenEl = createBadgeElement('golden_brush', mockDoc);
  assert.ok(goldenEl.className.includes('hobby-badge-shape-golden-brush'));
  assert.equal(goldenEl.children[0].className, 'hobby-badge-frame');
  assert.equal(goldenEl.children[0].children[0].className, 'hobby-badge-core');

  const contributorsMap = new Map([
    ['mavis', { username: 'Mavis', badges: ['founder', 'mini_painter'] }],
  ]);
  const contests = [
    {
      id: 'c1',
      status: 'completed',
      badge_id: 'golden_brush',
      winner_name: 'Alex',
    },
    {
      id: 'c2',
      status: 'completed',
      badge_id: 'color_alchemist',
      winner_name: '',
      winner_user_id: null,
      winner_entry_id: null,
    },
    {
      id: 'c3',
      status: 'voting',
      badge_id: 'brush_virtuoso',
      winner_name: '',
    },
  ];

  const awarded = getAwardedContestBadgeIds(contests, contributorsMap);
  assert.deepEqual([...awarded].sort(), ['golden_brush', 'mini_painter']);

  const awardedFromArray = getAwardedContestBadgeIds(contests, [
    { username: 'Mavis', badges: ['brushstroke_banner'] },
  ]);
  assert.deepEqual([...awardedFromArray].sort(), ['brushstroke_banner', 'golden_brush']);

  const options = getContestBadgeOptions(contests, contributorsMap);
  const byId = new Map(options.map((o) => [o.id, o]));
  assert.equal(byId.get('mini_painter').awarded, true);
  assert.equal(byId.get('golden_brush').awarded, true);
  assert.equal(byId.get('color_alchemist').awarded, false);
  assert.equal(byId.get('brush_virtuoso').awarded, false);
  assert.equal(byId.get('contest_winner').awarded, false);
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
    { badge_id: 'mini_painter', contest_title: 'Spring Brush Off' },
    { compact: true, doc: mockDoc }
  );
  assert.ok(compactEl.className.includes('hobby-badge-shape-mini-painter'));
  assert.ok(compactEl.className.includes('mini-winner-badge'));
  assert.ok(compactEl.className.includes('mini-winner-badge-compact'));
  assert.equal(compactEl.title, 'Winner of "Spring Brush Off"');
  assert.equal(compactEl.children[0].src, BADGE_BRUSH_ICONS.detail_cobalt);
  assert.equal(compactEl.children[1].textContent, 'Mini Painter');

  const detailEl = createWinnerBadgeElement(
    { badge_id: 'mini_painter', contest_title: 'Spring Brush Off' },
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
  assert.equal(preview.badge_id, 'mini_painter');

  const mergedEmpty = mergePreviewContestWins([]);
  assert.equal(mergedEmpty.length, 1);
  assert.equal(mergedEmpty[0].miniature_id, preview.miniature_id);
  assert.equal(mergedEmpty[0].badge_id, 'mini_painter');

  const liveWin = {
    miniature_id: preview.miniature_id,
    contest_id: 'live-1',
    contest_title: 'Live Contest',
    badge_id: 'mini_painter',
  };
  const mergedDup = mergePreviewContestWins([liveWin]);
  assert.equal(mergedDup.length, 1);
  assert.equal(mergedDup[0].contest_id, 'live-1');

  assert.deepEqual(getPreviewProfileBadges('128e97b0-910d-4adc-80d6-556806c920b2'), [
    'mini_painter',
  ]);
  assert.deepEqual(getPreviewProfileBadges('someone-else'), []);
  assert.deepEqual(getPreviewProfileBadges(null), []);

  const marcPublic = sanitizePublicContributorRecord({
    id: '128e97b0-910d-4adc-80d6-556806c920b2',
    username: 'Marc',
    badges: ['founder'],
  });
  assert.deepEqual(marcPublic.badges, ['founder', 'mini_painter']);

  const marcSelf = sanitizeProfileRecord({
    id: '128e97b0-910d-4adc-80d6-556806c920b2',
    username: 'Marc',
    badges: ['founder', 'mini_painter'],
  });
  assert.deepEqual(marcSelf.badges, ['founder', 'mini_painter']);

  const otherPublic = sanitizePublicContributorRecord({
    id: 'other-user-id',
    username: 'Mavis',
    badges: ['founder'],
  });
  assert.deepEqual(otherPublic.badges, ['founder']);
});
