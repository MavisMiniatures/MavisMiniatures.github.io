import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AVATAR_FRAMES,
  PROFILE_BACKDROPS,
  PROFILE_THEMES,
  PROFILE_TITLES,
  isDecorationUnlocked,
  validateProfileDecorationsInput,
} from '../js/decorations.js';

test('decoration catalogs expose expected starter and badge-gated entries', () => {
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'none' && f.requiredBadge === null));
  assert.ok(
    AVATAR_FRAMES.some((f) => f.id === 'arcane_rune' && f.requiredBadge === 'system_explorer')
  );
  assert.ok(
    PROFILE_BACKDROPS.some((b) => b.id === 'parchment_classic' && b.requiredBadge === null)
  );
  assert.ok(
    PROFILE_BACKDROPS.some(
      (b) => b.id === 'astral_starfield' && b.requiredBadge === 'dungeon_master'
    )
  );
  assert.ok(PROFILE_THEMES.every((t) => t.requiredBadge === null));
  assert.ok(PROFILE_TITLES.some((t) => t.id === '' && t.requiredBadge === null));
  assert.ok(PROFILE_TITLES.some((t) => t.id === 'founder_title' && t.requiredBadge === 'founder'));
});

test('isDecorationUnlocked enforces required badges with founder frame unlock behavior', () => {
  const starterFrame = AVATAR_FRAMES.find((f) => f.id === 'brass_compass');
  const arcaneFrame = AVATAR_FRAMES.find((f) => f.id === 'arcane_rune');
  const dragonscaleFrame = AVATAR_FRAMES.find((f) => f.id === 'dragonscale');
  const gildedFrame = AVATAR_FRAMES.find((f) => f.id === 'gilded_laurels');
  const founderTitle = PROFILE_TITLES.find((t) => t.id === 'founder_title');
  const astralBackdrop = PROFILE_BACKDROPS.find((b) => b.id === 'astral_starfield');

  assert.equal(isDecorationUnlocked(null, []), false);
  assert.equal(isDecorationUnlocked(starterFrame, []), true);
  assert.equal(isDecorationUnlocked(arcaneFrame, []), false);
  assert.equal(isDecorationUnlocked(arcaneFrame, ['system_explorer']), true);
  assert.equal(isDecorationUnlocked(dragonscaleFrame, ['founder']), true);
  assert.equal(isDecorationUnlocked(gildedFrame, new Set(['founder'])), true);
  assert.equal(isDecorationUnlocked(arcaneFrame, ['founder']), false);
  assert.equal(isDecorationUnlocked(astralBackdrop, ['founder']), false);
  assert.equal(isDecorationUnlocked(founderTitle, ['founder']), true);
  assert.equal(isDecorationUnlocked(founderTitle, ['system_explorer']), false);
});

test('validateProfileDecorationsInput falls back for locked/invalid values, deduplicates, and caps showcase at 3', () => {
  const locked = validateProfileDecorationsInput(
    {
      avatar_miniature_id: '  mini-1  ',
      avatar_frame: 'arcane_rune',
      profile_backdrop: 'astral_starfield',
      profile_theme: 'nonexistent',
      profile_title: 'founder_title',
      featured_badge: 'founder',
      featured_miniature_ids: ['m1', 'm2', 'm1', 'm3', 'm4', '  '],
    },
    ['generous_lender']
  );

  assert.equal(locked.valid, true);
  assert.deepEqual(locked.value, {
    avatar_miniature_id: 'mini-1',
    avatar_frame: 'none',
    profile_backdrop: 'parchment_classic',
    profile_theme: 'crimson',
    profile_title: '',
    featured_miniature_ids: ['m1', 'm2', 'm3'],
    featured_badge: '',
  });

  const unlocked = validateProfileDecorationsInput(
    {
      avatar_miniature_id: '',
      avatar_frame: 'dragonscale',
      profile_backdrop: 'astral_starfield',
      profile_theme: 'sapphire',
      profile_title: 'founder_title',
      featured_badge: 'founder',
      featured_miniature_ids: [' a ', 'b', 'a'],
    },
    ['founder', 'dungeon_master']
  );

  assert.equal(unlocked.valid, true);
  assert.deepEqual(unlocked.value, {
    avatar_miniature_id: null,
    avatar_frame: 'dragonscale',
    profile_backdrop: 'astral_starfield',
    profile_theme: 'sapphire',
    profile_title: 'founder_title',
    featured_miniature_ids: ['a', 'b'],
    featured_badge: 'founder',
  });
});
