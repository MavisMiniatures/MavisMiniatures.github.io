import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BADGE_DEFINITIONS,
  computeContributorBadges,
  getBadgeDefinition,
  getBadgeDisplay,
} from '../js/badges.js';
import { setLocale } from '../js/i18n.js';

afterEach(() => {
  setLocale('en', { persist: false });
});

test('BADGE_DEFINITIONS contains unique IDs with valid metadata', () => {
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
  assert.equal(getBadgeDefinition('does_not_exist'), null);
});

test('computeContributorBadges puts awarded badges first, deduplicates, and evaluates auto badges', () => {
  const badges = computeContributorBadges(
    [
      { name: 'A', tags: ['painted'], lendable: true, system: 'Dungeons and Dragons' },
      { name: 'B', tags: ['painted'], lendable: true, system: 'Pathfinder' },
      { name: 'C', tags: ['painted'], lendable: true, system: 'Pathfinder' },
      { name: 'D', tags: ['painted'], lendable: true, creature_type: 'Terrain' },
      { name: 'E', tags: ['painted'], lendable: true },
    ],
    { specialties: ['3d_printer', 'dm'], badges: ['founder', 'founder', 'contest_winner_2027'] }
  );

  assert.deepEqual(badges, [
    'founder',
    'contest_winner_2027',
    'compendium_builder',
    'master_painter',
    'generous_lender',
    'system_explorer',
    'print_smith',
    'dungeon_master',
    'terrain_architect',
  ]);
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
});
