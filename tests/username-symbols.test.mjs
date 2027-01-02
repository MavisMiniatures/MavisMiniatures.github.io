import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { MENAGERIE_CREATURE_TYPES } from '../js/badges.js';
import { setLocale } from '../js/i18n.js';
import { de } from '../js/locales/de.js';
import { en } from '../js/locales/en.js';
import {
  isMissingUsernameSymbolSchemaError,
  sanitizeProfileRecord,
  sanitizePublicContributorRecord,
} from '../js/stores/shared.js';
import {
  USERNAME_SYMBOLS,
  getUnlockedUsernameSymbols,
  getUsernameSymbolDisplay,
  resolveActiveUsernameSymbol,
  resolveProfileForUsername,
  validateUsernameSymbolInput,
} from '../js/username-symbols.js';

afterEach(() => {
  setLocale('en', { persist: false });
});

test('USERNAME_SYMBOLS catalog has unique IDs, existing assets, and EN/DE copy', () => {
  const seen = new Set();
  for (const def of USERNAME_SYMBOLS) {
    assert.ok(def.id && typeof def.id === 'string');
    assert.equal(seen.has(def.id), false, `Duplicate symbol id: ${def.id}`);
    seen.add(def.id);
    assert.ok(['role', 'badge'].includes(def.category));
    assert.ok(typeof def.emoji === 'string' && def.emoji.length > 0);
    if (def.artUrl) {
      const assetPath = path.resolve(process.cwd(), 'public', def.artUrl.slice(1));
      assert.ok(fs.existsSync(assetPath), `Missing symbol asset: ${assetPath}`);
    }

    assert.ok(en.usernameSymbols?.[def.id]?.label, `Missing en label for ${def.id}`);
    assert.ok(en.usernameSymbols?.[def.id]?.tooltip, `Missing en tooltip for ${def.id}`);
    assert.ok(en.usernameSymbols?.[def.id]?.unlock, `Missing en unlock for ${def.id}`);
    assert.ok(de.usernameSymbols?.[def.id]?.label, `Missing de label for ${def.id}`);
    assert.ok(de.usernameSymbols?.[def.id]?.tooltip, `Missing de tooltip for ${def.id}`);
    assert.ok(de.usernameSymbols?.[def.id]?.unlock, `Missing de unlock for ${def.id}`);
  }

  const founderDisplay = getUsernameSymbolDisplay('founder');
  assert.equal(founderDisplay.artUrl, '/brand/crest-mark.svg');
  assert.equal(getUsernameSymbolDisplay('does_not_exist'), null);
});

test('getUnlockedUsernameSymbols checks roles, founder, contest wins, tier 5 badges, and milestones', () => {
  assert.deepEqual(getUnlockedUsernameSymbols(null), []);
  assert.deepEqual(getUnlockedUsernameSymbols({ role: 'contributor' }), []);

  // Founder badge
  assert.deepEqual(
    getUnlockedUsernameSymbols({ role: 'contributor', badges: ['founder'] }).map((s) => s.id),
    ['founder']
  );

  // Admin role unlocks both role_admin and role_moderator
  assert.deepEqual(
    getUnlockedUsernameSymbols({ role: 'admin', is_admin: true }).map((s) => s.id),
    ['role_admin', 'role_moderator']
  );

  // Community admin unlocks only role_moderator
  assert.deepEqual(
    getUnlockedUsernameSymbols({ role: 'community_admin', is_admin: false }).map((s) => s.id),
    ['role_moderator']
  );

  // Any won painting contest badge unlocks contest_winner symbol
  for (const contestBadge of [
    'contest_winner',
    'mini_painter',
    'brush_virtuoso',
    'color_alchemist',
    'brushstroke_banner',
    'golden_brush',
    'contest_winner_2027',
  ]) {
    assert.deepEqual(
      getUnlockedUsernameSymbols({ role: 'contributor', badges: [contestBadge] }).map((s) => s.id),
      ['contest_winner'],
      `Expected ${contestBadge} to unlock contest_winner symbol`
    );
  }

  // Tier 1-4 badges must NOT unlock tier_5_badge
  assert.deepEqual(
    getUnlockedUsernameSymbols({
      role: 'contributor',
      miniatures_total_count: 100,
      terrain_total_count: 100,
      lfg_games_count: 20,
      lfg_signups_count: 20,
      forum_activity_count: 40,
      completed_loans_count: 30,
      libraries_count: 10,
    }).map((s) => s.id),
    []
  );

  // Tier 5 via server-aggregated stats across all 7 tracks
  const tier5Profiles = [
    { role: 'contributor', miniatures_total_count: 200 },
    { role: 'contributor', completed_loans_count: 60 },
    { role: 'contributor', lfg_games_count: 50 },
    { role: 'contributor', terrain_total_count: 200 },
    { role: 'contributor', libraries_count: 20 },
    { role: 'contributor', forum_activity_count: 100 },
    { role: 'contributor', lfg_signups_count: 50 },
  ];
  for (const p of tier5Profiles) {
    assert.ok(
      getUnlockedUsernameSymbols(p).some((s) => s.id === 'tier_5_badge'),
      `Expected tier_5_badge for ${JSON.stringify(p)}`
    );
  }

  // Tier 5 via loaded miniatures
  const twoHundredMinis = Array.from({ length: 200 }, (_, i) => ({
    id: `m-${i}`,
    creature_type: 'Humanoid',
    quantity: 1,
    tags: [],
  }));
  assert.deepEqual(
    getUnlockedUsernameSymbols({ role: 'contributor' }, twoHundredMinis).map((s) => s.id),
    ['tier_5_badge']
  );

  // Monster Menagerie via loaded minis and via server-aggregated count
  const menagerieMinis = MENAGERIE_CREATURE_TYPES.map((ct, i) => ({
    id: `ct-${i}`,
    creature_type: ct,
    quantity: 1,
    tags: [],
  }));
  assert.ok(
    getUnlockedUsernameSymbols({ role: 'contributor' }, menagerieMinis).some(
      (s) => s.id === 'monster_menagerie'
    )
  );
  assert.ok(
    getUnlockedUsernameSymbols({
      role: 'contributor',
      menagerie_types_count: MENAGERIE_CREATURE_TYPES.length,
    }).some((s) => s.id === 'monster_menagerie')
  );

  // Zero Pile of Shame via loaded minis and via server-aggregated count
  const paintedMinis = Array.from({ length: 10 }, (_, i) => ({
    id: `p-${i}`,
    creature_type: 'Humanoid',
    quantity: 1,
    tags: ['painted'],
  }));
  assert.ok(
    getUnlockedUsernameSymbols({ role: 'contributor' }, paintedMinis).some(
      (s) => s.id === 'zero_pile_of_shame'
    )
  );
  assert.ok(
    getUnlockedUsernameSymbols({
      role: 'contributor',
      miniatures_total_count: 10,
      all_miniatures_painted: true,
    }).some((s) => s.id === 'zero_pile_of_shame')
  );
});

test('resolveActiveUsernameSymbol respects toggle, explicit choice, priority, and lock fallback', () => {
  const multiProfile = {
    role: 'admin',
    is_admin: true,
    badges: ['founder', 'mini_painter'],
    show_username_symbol: true,
    username_symbol: '',
  };

  // Default priority picks founder first
  assert.equal(resolveActiveUsernameSymbol(multiProfile).id, 'founder');

  // Explicit unlocked choice
  assert.equal(
    resolveActiveUsernameSymbol({ ...multiProfile, username_symbol: 'contest_winner' }).id,
    'contest_winner'
  );

  // Locked explicit choice falls back to highest priority unlocked
  assert.equal(
    resolveActiveUsernameSymbol({ ...multiProfile, username_symbol: 'monster_menagerie' }).id,
    'founder'
  );

  // Toggle disabled suppresses symbol
  assert.equal(resolveActiveUsernameSymbol({ ...multiProfile, show_username_symbol: false }), null);
});

test('validateUsernameSymbolInput, resolveProfileForUsername, sanitizers, and missing schema helper', () => {
  assert.deepEqual(
    validateUsernameSymbolInput(
      { show_username_symbol: false, username_symbol: 'role_moderator' },
      ['role_moderator']
    ).value,
    { show_username_symbol: false, username_symbol: 'role_moderator' }
  );
  assert.deepEqual(
    validateUsernameSymbolInput({ show_username_symbol: true, username_symbol: 'role_admin' }, [
      'role_moderator',
    ]).value,
    { show_username_symbol: true, username_symbol: '' }
  );

  const publicProfile = sanitizePublicContributorRecord({
    id: 'u1',
    username: 'Mavis',
    role: 'community_admin',
    show_username_symbol: true,
    username_symbol: 'role_moderator',
    miniatures_total_count: 25,
    terrain_total_count: 5,
    all_miniatures_painted: true,
    menagerie_types_count: 14,
  });
  assert.equal(publicProfile.role, 'community_admin');
  assert.equal(publicProfile.is_admin, false);
  assert.equal(publicProfile.show_username_symbol, true);
  assert.equal(publicProfile.username_symbol, 'role_moderator');
  assert.equal(publicProfile.miniatures_total_count, 25);
  assert.equal(publicProfile.terrain_total_count, 5);
  assert.equal(publicProfile.all_miniatures_painted, true);
  assert.equal(publicProfile.menagerie_types_count, 14);

  const ownProfile = sanitizeProfileRecord({
    id: 'u1',
    username: 'Mavis',
    role: 'community_admin',
    show_username_symbol: false,
    username_symbol: 'contest_winner',
  });
  const merged = resolveProfileForUsername('mavis', {
    contributorsByName: new Map([['mavis', publicProfile]]),
    currentProfile: ownProfile,
  });
  assert.equal(merged.show_username_symbol, false);
  assert.equal(merged.username_symbol, 'contest_winner');
  assert.equal(merged.miniatures_total_count, 25);
  assert.equal(merged.menagerie_types_count, 14);

  assert.equal(
    isMissingUsernameSymbolSchemaError({
      code: 'PGRST202',
      message: 'Could not find the function public.update_own_username_symbol',
    }),
    true
  );
  assert.equal(
    isMissingUsernameSymbolSchemaError({
      code: '42703',
      message: 'column profiles.show_username_symbol does not exist',
    }),
    true
  );
  assert.equal(
    isMissingUsernameSymbolSchemaError({ code: '22023', message: 'Invalid username symbol.' }),
    false
  );
});
