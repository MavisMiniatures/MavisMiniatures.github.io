import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { BADGE_DEFINITIONS, computeAllEarnedBadges } from '../js/badges.js';
import {
  AVATAR_FRAMES,
  PROFILE_BACKDROPS,
  PROFILE_THEMES,
  PROFILE_TITLES,
  getAvatarFrameDefinition,
  getMiniatureCardDecorations,
  getProfileBackdropDefinition,
  getProfileThemeDefinition,
  getProfileTitleLabel,
  isDecorationUnlocked,
  sortDecorationsByUnlock,
  validateProfileDecorationsInput,
} from '../js/decorations.js';
import { setLocale } from '../js/i18n.js';

afterEach(() => {
  setLocale('en', { persist: false });
});

test('decoration catalogs expose expected starter and badge-gated entries', () => {
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'none' && f.requiredBadge === null));
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'brass_compass' && f.requiredBadge === null));
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'crimson_seal' && f.requiredBadge === null));
  assert.ok(
    AVATAR_FRAMES.some(
      (f) =>
        f.id === 'crimson_wax_seal' &&
        f.requiredBadge === 'founder' &&
        f.animated === true &&
        f.renderMode === 'asset' &&
        f.artUrl === '/frames/crimson-wax-seal.svg' &&
        f.staticArtUrl === '/frames/crimson-wax-seal.png' &&
        f.bleed === '-42%'
    )
  );
  for (const [id, requiredBadge, artUrl, staticArtUrl, bleed] of [
    [
      'crimson_wax_ring',
      'fiend_master',
      '/frames/crimson-wax-ring.svg',
      '/frames/crimson-wax-ring-static.png',
      '-42%',
    ],
    [
      'molten_lava',
      'elemental_master',
      '/frames/molten-lava.png',
      '/frames/molten-lava-static.png',
      '-42%',
    ],
    [
      'crimson_dragonscale',
      'dragon_master',
      '/frames/crimson-dragonscale.svg',
      '/frames/crimson-dragonscale-static.png',
      '-24%',
    ],
  ]) {
    const assigned = getAvatarFrameDefinition(id);
    assert.equal(assigned.id, id);
    assert.notEqual(assigned.unavailable, true);
    assert.equal(assigned.requiredBadge, requiredBadge);
    assert.equal(assigned.animated, true);
    assert.equal(assigned.renderMode, 'asset');
    assert.equal(assigned.artUrl, artUrl);
    assert.equal(assigned.staticArtUrl, staticArtUrl);
    assert.equal(assigned.bleed, bleed);
    assert.equal(isDecorationUnlocked(assigned, []), false);
    assert.equal(isDecorationUnlocked(assigned, ['founder']), false);
    assert.equal(isDecorationUnlocked(assigned, [requiredBadge]), true);
    assert.equal(
      validateProfileDecorationsInput({ avatar_frame: id }, ['founder']).value.avatar_frame,
      'none'
    );
    assert.equal(
      validateProfileDecorationsInput({ avatar_frame: id }, [requiredBadge]).value.avatar_frame,
      id
    );
  }
  assert.ok(
    AVATAR_FRAMES.some((f) => f.id === 'antique_compass' && f.requiredBadge === 'system_explorer')
  );
  assert.ok(
    AVATAR_FRAMES.some((f) => f.id === 'dragonscale' && f.requiredBadge === 'compendium_builder_5')
  );
  assert.ok(
    AVATAR_FRAMES.some((f) => f.id === 'gilded_laurels' && f.requiredBadge === 'contest_1')
  );
  assert.equal(getAvatarFrameDefinition('painted_sunburst').id, 'none');
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'arcane_rune' && f.requiredBadge === 'lender_1'));
  assert.ok(
    AVATAR_FRAMES.some(
      (f) => f.id === 'arcane_pulse' && f.requiredBadge === 'lender_5' && f.animated === true
    )
  );
  const reservedShield = getAvatarFrameDefinition('quartermaster_shield');
  assert.equal(reservedShield.unavailable, true);
  assert.equal(reservedShield.requiredBadge, null);
  assert.equal(isDecorationUnlocked(reservedShield, ['lender_15']), false);
  const colossusFrame = getAvatarFrameDefinition('colossus_monolith');
  assert.equal(colossusFrame.requiredBadge, 'gargantuan_master');
  assert.equal(isDecorationUnlocked(colossusFrame, []), false);
  assert.equal(isDecorationUnlocked(colossusFrame, ['gargantuan_master']), true);
  assert.ok(AVATAR_FRAMES.some((f) => f.id === 'ember_forge' && f.animated === true));
  for (const frame of AVATAR_FRAMES) {
    assert.equal(typeof frame.animated, 'boolean');
    assert.ok(['none', 'css', 'asset'].includes(frame.renderMode));
    assert.ok(frame.artUrl === null || typeof frame.artUrl === 'string');
    assert.ok(frame.staticArtUrl === null || typeof frame.staticArtUrl === 'string');
  }
  assert.equal(getAvatarFrameDefinition('ember_forge').animated, true);
  assert.equal(getAvatarFrameDefinition('dragonscale').animated, true);
  assert.equal(getAvatarFrameDefinition('dragonscale').renderMode, 'asset');
  assert.equal(getAvatarFrameDefinition('unknown_frame').id, 'none');

  assert.ok(
    PROFILE_BACKDROPS.some((b) => b.id === 'parchment_classic' && b.requiredBadge === null)
  );
  assert.ok(
    PROFILE_BACKDROPS.some(
      (b) => b.id === 'elven_forest' && b.requiredBadge === 'terrain_architect_5'
    )
  );
  assert.ok(
    PROFILE_BACKDROPS.some(
      (b) => b.id === 'astral_starfield' && b.requiredBadge === 'dungeon_master_5'
    )
  );
  assert.ok(
    PROFILE_BACKDROPS.some((b) => b.id === 'forged_anvil' && b.requiredBadge === 'lender_5')
  );
  const dragonLair = getProfileBackdropDefinition('dragon_lair');
  const moonlitCitadel = getProfileBackdropDefinition('moonlit_citadel');
  assert.equal(dragonLair.renderMode, 'image');
  assert.equal(dragonLair.imageUrl, '/backdrops/dragon-lair.jpg');
  assert.equal(dragonLair.aiGenerated, true);
  assert.equal(isDecorationUnlocked(dragonLair, []), true);
  assert.equal(moonlitCitadel.renderMode, 'image');
  assert.equal(moonlitCitadel.imageUrl, '/backdrops/moonlit-citadel.jpg');
  assert.equal(moonlitCitadel.aiGenerated, true);
  assert.equal(isDecorationUnlocked(moonlitCitadel, []), true);

  for (const backdrop of PROFILE_BACKDROPS) {
    if (backdrop.renderMode === 'image') {
      assert.equal(backdrop.aiGenerated, true, `${backdrop.id} should be marked aiGenerated`);
      assert.equal(backdrop.requiredBadge, null, `${backdrop.id} should be unlocked for all`);
      const filePath = path.resolve(process.cwd(), 'public', backdrop.imageUrl.slice(1));
      assert.ok(fs.existsSync(filePath), `Missing backdrop image file: ${filePath}`);
    } else {
      assert.equal(backdrop.aiGenerated, false, `${backdrop.id} CSS backdrop should not be AI`);
    }
  }
  assert.equal(getProfileBackdropDefinition('unknown_backdrop').id, 'parchment_classic');
  assert.equal(
    validateProfileDecorationsInput({ profile_backdrop: 'dragon_lair' }, []).value.profile_backdrop,
    'dragon_lair'
  );
  assert.equal(
    validateProfileDecorationsInput({ profile_backdrop: 'moonlit_citadel' }, []).value
      .profile_backdrop,
    'moonlit_citadel'
  );
  assert.ok(PROFILE_THEMES.every((t) => t.requiredBadge === null));
  assert.equal(getProfileThemeDefinition('unknown_theme').id, 'crimson');
  assert.equal(getProfileThemeDefinition('sunset_forge').style, 'gradient');
  assert.ok(PROFILE_TITLES.some((t) => t.id === '' && t.requiredBadge === null));
  assert.ok(PROFILE_TITLES.some((t) => t.id === 'founder' && t.requiredBadge === 'founder'));
  assert.ok(
    PROFILE_TITLES.some(
      (t) => t.id === 'dungeon_master_50' && t.requiredBadge === 'dungeon_master_50'
    )
  );
  assert.equal(getProfileTitleLabel('dungeon_master_50'), 'Forever DM');
  setLocale('de', { persist: false });
  assert.equal(getProfileTitleLabel('compendium_builder_5'), 'Kompendium-Bauer');
});

test('badge-gated avatar frames map to valid unique badges and all asset files exist', () => {
  const validBadgeIds = new Set(BADGE_DEFINITIONS.map((b) => b.id));
  const byBadge = new Map();
  for (const frame of AVATAR_FRAMES) {
    if (frame.renderMode === 'asset') {
      assert.ok(frame.artUrl && frame.artUrl.startsWith('/frames/'), `${frame.id} missing artUrl`);
      const artPath = path.resolve(process.cwd(), 'public', frame.artUrl.slice(1));
      assert.ok(fs.existsSync(artPath), `Missing frame asset: ${artPath}`);
      if (frame.staticArtUrl) {
        const staticPath = path.resolve(process.cwd(), 'public', frame.staticArtUrl.slice(1));
        assert.ok(fs.existsSync(staticPath), `Missing static fallback asset: ${staticPath}`);
      }
    }
    if (frame.requiredBadge !== null) {
      assert.ok(
        validBadgeIds.has(frame.requiredBadge),
        `Frame ${frame.id} references unknown badge ${frame.requiredBadge}`
      );
      assert.equal(
        byBadge.has(frame.requiredBadge),
        false,
        `Badge ${frame.requiredBadge} should map to only one frame`
      );
      assert.notEqual(frame.unavailable, true, `${frame.id} should be available`);
      assert.equal(
        isDecorationUnlocked(frame, []),
        false,
        `${frame.id} should be locked without ${frame.requiredBadge}`
      );
      assert.equal(
        validateProfileDecorationsInput({ avatar_frame: frame.id }, []).value.avatar_frame,
        'none'
      );
      assert.equal(
        isDecorationUnlocked(frame, [frame.requiredBadge]),
        true,
        `${frame.id} should unlock with ${frame.requiredBadge}`
      );
      assert.equal(
        validateProfileDecorationsInput({ avatar_frame: frame.id }, [frame.requiredBadge]).value
          .avatar_frame,
        frame.id
      );
      byBadge.set(frame.requiredBadge, frame);
    }
  }

  assert.equal(byBadge.size, 42);
  assert.equal(AVATAR_FRAMES.length, 47);

  // Verify EN/DE translations exist for every avatar frame
  for (const frame of AVATAR_FRAMES) {
    setLocale('en', { persist: false });
    const enLabel = getProfileTitleLabel(`__missing_title__`);
    assert.equal(typeof enLabel, 'string');
    const enKey = `decorations.frames.${frame.id}`;
    assert.ok(
      fs.readFileSync('js/locales/en.js', 'utf8').includes(`${frame.id}:`),
      `Missing EN ${enKey}`
    );
    assert.ok(
      fs.readFileSync('js/locales/de.js', 'utf8').includes(`${frame.id}:`),
      `Missing DE ${enKey}`
    );
  }

  // Multi-tier track frames unlock at Tier 3+ (Tier 1 & 2 remain locked, Tier 3/4/5 unlock)
  for (const [frameId, profileLow, profileT3, profileT5] of [
    ['archivist_codex', { libraries_count: 2 }, { libraries_count: 5 }, { libraries_count: 20 }],
    [
      'chronicler_quill',
      { forum_activity_count: 5 },
      { forum_activity_count: 15 },
      { forum_activity_count: 100 },
    ],
    [
      'spell_scroll',
      { completed_loans_count: 5 },
      { completed_loans_count: 15 },
      { completed_loans_count: 60 },
    ],
    [
      'adventurer_pennant',
      { lfg_signups_count: 5 },
      { lfg_signups_count: 10 },
      { lfg_signups_count: 50 },
    ],
  ]) {
    const frame = getAvatarFrameDefinition(frameId);
    assert.equal(isDecorationUnlocked(frame, computeAllEarnedBadges([], profileLow)), false);
    assert.equal(isDecorationUnlocked(frame, computeAllEarnedBadges([], profileT3)), true);
    assert.equal(isDecorationUnlocked(frame, computeAllEarnedBadges([], profileT5)), true);
  }
});

test('isDecorationUnlocked enforces required badges with founder frame unlock behavior', () => {
  const starterFrame = AVATAR_FRAMES.find((f) => f.id === 'brass_compass');
  const arcaneFrame = AVATAR_FRAMES.find((f) => f.id === 'arcane_rune');
  const dragonscaleFrame = AVATAR_FRAMES.find((f) => f.id === 'dragonscale');
  const gildedFrame = AVATAR_FRAMES.find((f) => f.id === 'gilded_laurels');
  const founderTitle = PROFILE_TITLES.find((t) => t.id === 'founder');
  const foreverDmTitle = PROFILE_TITLES.find((t) => t.id === 'dungeon_master_50');
  const astralBackdrop = PROFILE_BACKDROPS.find((b) => b.id === 'astral_starfield');

  assert.equal(isDecorationUnlocked(null, []), false);
  assert.equal(isDecorationUnlocked(starterFrame, []), true);
  assert.equal(isDecorationUnlocked(arcaneFrame, []), false);
  assert.equal(isDecorationUnlocked(arcaneFrame, ['lender_1']), true);
  assert.equal(isDecorationUnlocked(dragonscaleFrame, ['founder']), true);
  assert.equal(isDecorationUnlocked(gildedFrame, new Set(['founder'])), true);
  assert.equal(isDecorationUnlocked(arcaneFrame, ['founder']), false);
  assert.equal(isDecorationUnlocked(astralBackdrop, ['founder']), false);
  assert.equal(isDecorationUnlocked(astralBackdrop, ['dungeon_master_5']), true);
  assert.equal(isDecorationUnlocked(founderTitle, ['founder']), true);
  assert.equal(isDecorationUnlocked(founderTitle, ['system_explorer']), false);
  assert.equal(isDecorationUnlocked(foreverDmTitle, ['founder']), false);
  assert.equal(isDecorationUnlocked(foreverDmTitle, ['dungeon_master_50']), true);

  const arcanePulse = getAvatarFrameDefinition('arcane_pulse');
  const emberForge = getAvatarFrameDefinition('ember_forge');
  const crimsonWaxSeal = getAvatarFrameDefinition('crimson_wax_seal');
  assert.equal(isDecorationUnlocked(arcanePulse, []), false);
  assert.equal(isDecorationUnlocked(arcanePulse, ['lender_5']), true);
  assert.equal(emberForge.requiredBadge, null);
  assert.equal(isDecorationUnlocked(emberForge, []), true);
  assert.equal(isDecorationUnlocked(emberForge, ['founder']), true);
  assert.equal(isDecorationUnlocked(crimsonWaxSeal, []), false);
  assert.equal(isDecorationUnlocked(crimsonWaxSeal, ['founder']), true);

  assert.equal(
    validateProfileDecorationsInput({ avatar_frame: 'ember_forge' }, []).value.avatar_frame,
    'ember_forge'
  );
  assert.equal(
    validateProfileDecorationsInput({ avatar_frame: 'ember_forge' }, ['founder']).value
      .avatar_frame,
    'ember_forge'
  );
  assert.equal(
    validateProfileDecorationsInput({ avatar_frame: 'crimson_wax_seal' }, []).value.avatar_frame,
    'none'
  );
  assert.equal(
    validateProfileDecorationsInput({ avatar_frame: 'crimson_wax_seal' }, ['founder']).value
      .avatar_frame,
    'crimson_wax_seal'
  );
  assert.equal(
    validateProfileDecorationsInput({ avatar_frame: 'arcane_pulse' }, ['lender_5']).value
      .avatar_frame,
    'arcane_pulse'
  );

  const inferno = getAvatarFrameDefinition('inferno_flames');
  assert.equal(inferno.id, 'inferno_flames');
  assert.equal(inferno.animated, true);
  assert.equal(inferno.renderMode, 'asset');
  assert.equal(inferno.artUrl, '/frames/inferno-flames.svg');
  assert.equal(inferno.staticArtUrl, '/frames/inferno-flames-static.svg');
  assert.equal(inferno.bleed, '-18%');
  assert.equal(inferno.requiredBadge, 'dungeon_master_10');
  assert.equal(isDecorationUnlocked(inferno, []), false);
  assert.equal(isDecorationUnlocked(inferno, ['dungeon_master_10']), true);
});

test('validateProfileDecorationsInput falls back for locked/invalid values, deduplicates, and caps showcase at 3', () => {
  const locked = validateProfileDecorationsInput(
    {
      avatar_miniature_id: '  mini-1  ',
      avatar_frame: 'arcane_rune',
      profile_backdrop: 'astral_starfield',
      profile_theme: 'nonexistent',
      profile_title: 'founder',
      featured_badge: 'founder',
      featured_miniature_ids: ['m1', 'm2', 'm1', 'm3', 'm4', '  '],
    },
    ['lender_5']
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
    show_decorations_on_cards: true,
  });

  const unlocked = validateProfileDecorationsInput(
    {
      avatar_miniature_id: '',
      avatar_frame: 'dragonscale',
      profile_backdrop: 'astral_starfield',
      profile_theme: 'sapphire',
      profile_title: 'dungeon_master_5',
      featured_badge: 'founder',
      featured_miniature_ids: [' a ', 'b', 'a'],
      show_decorations_on_cards: false,
    },
    ['founder', 'dungeon_master_5']
  );

  assert.equal(unlocked.valid, true);
  assert.deepEqual(unlocked.value, {
    avatar_miniature_id: null,
    avatar_frame: 'dragonscale',
    profile_backdrop: 'astral_starfield',
    profile_theme: 'sapphire',
    profile_title: 'dungeon_master_5',
    featured_miniature_ids: ['a', 'b'],
    featured_badge: 'founder',
    show_decorations_on_cards: false,
  });
});

test('getMiniatureCardDecorations respects show_decorations_on_cards toggle (#55)', () => {
  const contribs = new Map([
    [
      'mavis',
      {
        username: 'Mavis',
        avatar_frame: 'ember_forge',
        profile_theme: 'sapphire',
        profile_backdrop: 'dragon_lair',
        show_decorations_on_cards: true,
      },
    ],
    [
      'tavern',
      {
        username: 'Tavern',
        avatar_frame: 'brass_compass',
        profile_theme: 'amber',
        profile_backdrop: 'warm_tavern',
        show_decorations_on_cards: true,
      },
    ],
    [
      'defaulted',
      {
        username: 'Defaulted',
        avatar_frame: 'none',
        profile_theme: 'crimson',
        show_decorations_on_cards: true,
      },
    ],
    [
      'alex',
      {
        username: 'Alex',
        avatar_frame: 'dragonscale',
        profile_theme: 'emerald',
        profile_backdrop: 'moonlit_citadel',
        show_decorations_on_cards: false,
      },
    ],
  ]);

  const on = getMiniatureCardDecorations({ owner: 'mavis' }, contribs);
  assert.equal(on.showDecorations, true);
  assert.equal(on.avatarFrame, 'ember_forge');
  assert.equal(on.profileTheme, 'sapphire');
  assert.equal(on.profileBackdrop, 'dragon_lair');
  assert.equal(on.profileBackdropImageUrl, '/backdrops/dragon-lair.jpg');
  assert.equal(on.profileBackdropAiGenerated, true);

  const cssBackdrop = getMiniatureCardDecorations({ owner: 'Tavern' }, contribs);
  assert.equal(cssBackdrop.showDecorations, true);
  assert.equal(cssBackdrop.profileBackdrop, 'warm_tavern');
  assert.equal(cssBackdrop.profileBackdropImageUrl, null);
  assert.equal(cssBackdrop.profileBackdropAiGenerated, false);

  const fallbackBackdrop = getMiniatureCardDecorations({ owner: 'defaulted' }, contribs);
  assert.equal(fallbackBackdrop.profileBackdrop, 'parchment_classic');
  assert.equal(fallbackBackdrop.profileBackdropImageUrl, null);
  assert.equal(fallbackBackdrop.profileBackdropAiGenerated, false);

  const off = getMiniatureCardDecorations({ owner: 'Alex' }, contribs);
  assert.equal(off.showDecorations, false);
  assert.equal(off.avatarFrame, 'none');
  assert.equal(off.profileTheme, '');
  assert.equal(off.profileBackdrop, '');
  assert.equal(off.profileBackdropImageUrl, null);
  assert.equal(off.profileBackdropAiGenerated, false);

  const missing = getMiniatureCardDecorations({ owner: 'Ghost' }, contribs);
  assert.equal(missing.showDecorations, false);
  assert.equal(missing.avatarFrame, 'none');
  assert.equal(missing.profileTheme, '');
  assert.equal(missing.profileBackdrop, '');
  assert.equal(missing.profileBackdropImageUrl, null);
  assert.equal(missing.profileBackdropAiGenerated, false);
});

test('sortDecorationsByUnlock places unlocked items before locked items while preserving order', () => {
  const earned = ['founder'];
  const sortedFrames = sortDecorationsByUnlock(AVATAR_FRAMES, earned);
  const firstLockedIdx = sortedFrames.findIndex((f) => !isDecorationUnlocked(f, earned));
  assert.ok(firstLockedIdx > 0, 'should have unlocked frames first');
  for (let i = 0; i < firstLockedIdx; i++) {
    assert.equal(isDecorationUnlocked(sortedFrames[i], earned), true);
  }
  for (let i = firstLockedIdx; i < sortedFrames.length; i++) {
    assert.equal(isDecorationUnlocked(sortedFrames[i], earned), false);
  }
  assert.ok(sortedFrames.some((f) => f.id === 'inferno_flames'));
  assert.ok(sortedFrames.some((f) => f.id === 'ember_forge'));
  assert.ok(sortedFrames.some((f) => f.id === 'crimson_wax_seal'));
  assert.ok(
    sortedFrames.findIndex((f) => f.id === 'ember_forge') < firstLockedIdx,
    'starter ember_forge frame should be before locked frames'
  );
  assert.ok(
    sortedFrames.findIndex((f) => f.id === 'crimson_wax_seal') < firstLockedIdx,
    'founder crimson wax seal frame should be before locked frames'
  );
  assert.ok(
    sortedFrames.findIndex((f) => f.id === 'crimson_wax_ring') >= firstLockedIdx,
    'fiend_master crimson_wax_ring frame should sort with locked frames for founder'
  );
  assert.ok(
    sortedFrames.findIndex((f) => f.id === 'molten_lava') >= firstLockedIdx,
    'elemental_master molten_lava frame should sort with locked frames for founder'
  );
  assert.ok(
    sortedFrames.findIndex((f) => f.id === 'quartermaster_shield') >= firstLockedIdx,
    'reserved quartermaster_shield frame should sort with locked frames'
  );

  const sortedTitles = sortDecorationsByUnlock(PROFILE_TITLES, ['dungeon_master_5']);
  assert.equal(sortedTitles[0].id, '');
  assert.equal(sortedTitles[1].id, 'hoard_keeper');
  assert.equal(sortedTitles[2].id, 'dungeon_master_5');
  assert.equal(isDecorationUnlocked(sortedTitles[3], ['dungeon_master_5']), false);
});

test('stat-block accent themes keep new designs unavailable and cover locales & CSS (#73)', () => {
  const starterIds = ['crimson', 'deep_crimson', 'emerald', 'sapphire', 'amber', 'obsidian'];
  const expectedUnusedCounts = {
    solid: 8,
    gradient: 6,
    shifting: 5,
    flashing: 5,
  };

  assert.equal(PROFILE_THEMES.length, 30);

  const starters = PROFILE_THEMES.filter((t) => !t.unavailable);
  assert.deepEqual(
    starters.map((t) => t.id),
    starterIds
  );
  for (const theme of starters) {
    assert.equal(theme.style, 'solid');
    assert.equal(theme.animated, false);
    assert.equal(theme.requiredBadge, null);
    assert.equal(isDecorationUnlocked(theme, []), true);
    assert.equal(
      validateProfileDecorationsInput({ profile_theme: theme.id }, []).value.profile_theme,
      theme.id
    );
  }

  const unused = PROFILE_THEMES.filter((t) => t.unavailable);
  assert.equal(unused.length, 24);
  const allBadgeIds = BADGE_DEFINITIONS.map((b) => b.id);
  const counts = { solid: 0, gradient: 0, shifting: 0, flashing: 0 };

  for (const theme of unused) {
    assert.equal(theme.requiredBadge, null);
    assert.ok(Object.prototype.hasOwnProperty.call(counts, theme.style));
    counts[theme.style] += 1;
    assert.equal(theme.animated, theme.style === 'shifting' || theme.style === 'flashing');
    assert.equal(isDecorationUnlocked(theme, ['founder', ...allBadgeIds]), false);
    assert.equal(
      validateProfileDecorationsInput({ profile_theme: theme.id }, ['founder', ...allBadgeIds])
        .value.profile_theme,
      'crimson'
    );
    assert.equal(getProfileThemeDefinition(theme.id).id, theme.id);
  }
  assert.deepEqual(counts, expectedUnusedCounts);

  const enSource = fs.readFileSync('js/locales/en.js', 'utf8');
  const deSource = fs.readFileSync('js/locales/de.js', 'utf8');
  const cssSource = fs.readFileSync('css/styles.css', 'utf8');

  for (const theme of PROFILE_THEMES) {
    assert.ok(enSource.includes(`${theme.id}:`), `Missing EN decorations.themes.${theme.id}`);
    assert.ok(deSource.includes(`${theme.id}:`), `Missing DE decorations.themes.${theme.id}`);
    const enMatch = enSource.match(new RegExp(`${theme.id}:\\s*['"]([^'"]+)['"]`));
    const deMatch = deSource.match(new RegExp(`${theme.id}:\\s*['"]([^'"]+)['"]`));
    assert.ok(enMatch && deMatch);
    if (theme.style === 'solid') {
      assert.ok(enMatch[1].includes('(Solid)'), `EN ${theme.id} should include (Solid)`);
      assert.ok(deMatch[1].includes('(Vollfarbe)'), `DE ${theme.id} should include (Vollfarbe)`);
    } else if (theme.style === 'gradient') {
      assert.ok(enMatch[1].includes('(Gradient)'), `EN ${theme.id} should include (Gradient)`);
      assert.ok(
        deMatch[1].includes('(Farbverlauf)'),
        `DE ${theme.id} should include (Farbverlauf)`
      );
    }
    assert.ok(
      cssSource.includes(`[data-profile-theme='${theme.id}']`),
      `Missing light CSS rule for theme ${theme.id}`
    );
    assert.ok(
      cssSource.includes(`html[data-theme='dark'] [data-profile-theme='${theme.id}']`),
      `Missing dark CSS rule for theme ${theme.id}`
    );
  }

  // Verify deep_crimson uses #570303
  assert.ok(
    /\[data-profile-theme='deep_crimson'\][\s\S]*?#570303/.test(cssSource),
    'Expected deep_crimson theme to use #570303'
  );

  // Verify starter & animated unused backdrops
  for (const backdrop of PROFILE_BACKDROPS) {
    assert.equal(typeof backdrop.animated, 'boolean', `${backdrop.id} should declare animated`);
  }
  for (const id of ['crimson_velvet', 'ocean_slate']) {
    const bd = getProfileBackdropDefinition(id);
    assert.equal(bd.id, id);
    assert.equal(bd.requiredBadge, null);
    assert.equal(bd.animated, false);
    assert.notEqual(bd.unavailable, true);
    assert.equal(isDecorationUnlocked(bd, []), true);
    assert.equal(
      validateProfileDecorationsInput({ profile_backdrop: id }, []).value.profile_backdrop,
      id
    );
  }
  for (const id of ['aurora_veil', 'ember_drift']) {
    const bd = getProfileBackdropDefinition(id);
    assert.equal(bd.id, id);
    assert.equal(bd.requiredBadge, null);
    assert.equal(bd.animated, true);
    assert.equal(bd.unavailable, true);
    assert.equal(isDecorationUnlocked(bd, ['founder', ...allBadgeIds]), false);
    assert.equal(
      validateProfileDecorationsInput({ profile_backdrop: id }, ['founder', ...allBadgeIds]).value
        .profile_backdrop,
      'parchment_classic'
    );
  }
  for (const id of ['crimson_velvet', 'ocean_slate', 'aurora_veil', 'ember_drift']) {
    assert.ok(enSource.includes(`${id}:`), `Missing EN decorations.backdrops.${id}`);
    assert.ok(deSource.includes(`${id}:`), `Missing DE decorations.backdrops.${id}`);
    assert.ok(cssSource.includes(`[data-backdrop='${id}']`), `Missing light CSS for ${id}`);
    assert.ok(
      cssSource.includes(`html[data-theme='dark'] .profile-hero-card[data-backdrop='${id}']`),
      `Missing dark CSS for ${id}`
    );
  }

  // Ensure User Profile page top/bottom .orange-border bars follow the active theme accent
  assert.ok(
    /\.profile-page\s+\.orange-border[\s\S]*?background:\s*var\(--theme-bar-bg,\s*var\(--profile-accent\)\);/.test(
      cssSource
    ),
    'Expected .profile-page .orange-border to use --theme-bar-bg / --profile-accent'
  );
});
