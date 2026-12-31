import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BADGE_DEFINITIONS,
  BADGE_SHAPES,
  computeAllEarnedBadges,
  computeContributorBadges,
  createBadgeElement,
  getBadgeDefinition,
  getBadgeDisplay,
} from '../js/badges.js';
import { setLocale } from '../js/i18n.js';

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
  assert.equal(founderEn.className, 'hobby-badge hobby-badge-founder');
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

test('badge shapes assign rolled_scroll to Compendium Builder, ribbon_banner to DM, and reserve spindle_scroll', () => {
  assert.deepEqual(BADGE_SHAPES, ['pill', 'rolled_scroll', 'ribbon_banner', 'spindle_scroll']);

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

  for (const id of [
    'founder',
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

test('createBadgeElement builds flat DOM for pills and end/body/end DOM for shaped badges', () => {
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

  const pillEl = createBadgeElement('founder', mockDoc);
  assert.equal(pillEl.className, 'hobby-badge hobby-badge-founder');
  assert.equal(pillEl.children.length, 2);
  assert.equal(pillEl.children[0].textContent, '👑');
  assert.equal(pillEl.children[1].textContent, 'Founder');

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
