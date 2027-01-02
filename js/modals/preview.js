import { renderFramedAvatar } from '../avatar.js';
import {
  BADGE_DEFINITIONS,
  CONTEST_BADGE_DEFINITIONS,
  RESERVED_BADGE_DESIGNS,
  createBadgeElement,
  getBadgeDisplay,
  getRealAwardedContestBadgeIds,
} from '../badges.js';
import { AVATAR_FRAMES, PROFILE_BACKDROPS, PROFILE_THEMES } from '../decorations.js';
import { isModerator } from '../filters.js';
import { t } from '../i18n.js';
import { copyShareUrl, els, showToast, state, store, syncModalUrl } from '../state.js';
import {
  USERNAME_SYMBOLS,
  getUsernameSymbolDisplay,
  renderUsernameWithSymbol,
} from '../username-symbols.js';

let activeTab = 'all';
let searchQuery = '';
let compactAvatars = false;
let unusedOnly = false;
let previewContests = [];
let previewContestsPromise = null;

const TRACK_ORDER = [
  'compendium_builder',
  'lender',
  'dungeon_master',
  'terrain_architect',
  'library_curator',
  'forum_activity',
  'tabletop_adventurer',
];

function getAllBadgeEntries() {
  const seen = new Set();
  const entries = [];
  for (const def of BADGE_DEFINITIONS) {
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    entries.push({ def, isContest: def.id === 'contest_1', isReservedDesign: false });
  }
  for (const def of CONTEST_BADGE_DEFINITIONS) {
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    entries.push({ def, isContest: true, isReservedDesign: false });
  }
  for (const def of RESERVED_BADGE_DESIGNS) {
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    entries.push({ def, isContest: false, isReservedDesign: true });
  }
  return entries;
}

function matchesQuery(...parts) {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return true;
  return parts.some((part) =>
    String(part ?? '')
      .toLowerCase()
      .includes(q)
  );
}

function makePill(text, modifier = '') {
  const pill = document.createElement('span');
  pill.className = modifier ? `preview-pill ${modifier}` : 'preview-pill';
  pill.textContent = text;
  return pill;
}

function makeMetaCode(text) {
  const code = document.createElement('code');
  code.className = 'preview-meta-code';
  code.textContent = text;
  return code;
}

function makeSectionHeader(title, count) {
  const header = document.createElement('div');
  header.className = 'preview-section-header';

  const heading = document.createElement('h3');
  heading.className = 'profile-section-heading';
  heading.textContent = title;

  const badge = document.createElement('span');
  badge.className = 'preview-section-count';
  badge.textContent = String(count);

  header.appendChild(heading);
  header.appendChild(badge);
  return header;
}

function buildUnlockBox({
  badgeId = null,
  statusLabel = '',
  statusMod = '',
  descText = '',
  extraNote = '',
}) {
  const box = document.createElement('div');
  box.className = 'preview-unlock-box';

  const label = document.createElement('span');
  label.className = 'preview-unlock-label';
  label.textContent = t('preview.unlockCondition');
  box.appendChild(label);

  if (badgeId) {
    const reqDisplay = getBadgeDisplay(badgeId);
    const chipWrap = document.createElement('div');
    chipWrap.className = 'preview-unlock-badge';
    chipWrap.appendChild(createBadgeElement(badgeId));
    box.appendChild(chipWrap);

    const desc = document.createElement('p');
    desc.className = 'preview-unlock-desc';
    desc.textContent = reqDisplay.desc || descText || badgeId;
    box.appendChild(desc);
  } else {
    if (statusLabel) {
      const pills = document.createElement('div');
      pills.className = 'preview-pills';
      pills.appendChild(makePill(statusLabel, statusMod));
      box.appendChild(pills);
    }
    if (descText) {
      const desc = document.createElement('p');
      desc.className = 'preview-unlock-desc';
      desc.textContent = descText;
      box.appendChild(desc);
    }
  }

  if (extraNote) {
    const note = document.createElement('p');
    note.className = 'preview-unlock-note';
    note.textContent = extraNote;
    box.appendChild(note);
  }

  return box;
}

function buildBadgeCard(
  def,
  { isContest = false, isReservedDesign = false, isUnused = false } = {}
) {
  const badgeOverrides = isContest ? { useDefaults: true } : null;
  const display = getBadgeDisplay(def.id, badgeOverrides);
  const card = document.createElement('article');
  card.className = 'preview-card preview-badge-card';

  const stage = document.createElement('div');
  stage.className = 'preview-badge-stage';
  stage.appendChild(createBadgeElement(def.id, document, badgeOverrides));
  card.appendChild(stage);

  const info = document.createElement('div');
  info.className = 'preview-card-info';

  const title = document.createElement('h5');
  title.className = 'preview-card-title';
  title.textContent = display.label;
  info.appendChild(title);

  info.appendChild(makeMetaCode(def.id));

  const pills = document.createElement('div');
  pills.className = 'preview-pills';
  if (isReservedDesign) {
    pills.appendChild(makePill(t('preview.statusReserved'), 'is-reserved'));
  } else if (isContest) {
    pills.appendChild(makePill(t('preview.tagContest'), 'is-contest'));
  } else if (def.source === 'awarded') {
    pills.appendChild(makePill(t('preview.tagAwarded'), 'is-awarded'));
  } else {
    pills.appendChild(makePill(t('preview.tagAuto')));
  }
  if (def.tier === 'prestige') {
    pills.appendChild(makePill(t('preview.tagPrestige'), 'is-prestige'));
  }
  if (isUnused) {
    pills.appendChild(makePill(t('preview.tagUnused'), 'is-unused'));
  }
  info.appendChild(pills);

  info.appendChild(
    buildUnlockBox({
      statusLabel: isReservedDesign ? t('preview.statusReserved') : '',
      statusMod: isReservedDesign ? 'is-reserved' : '',
      descText: isReservedDesign ? t('preview.unusedDesignNote') : display.desc,
    })
  );
  card.appendChild(info);
  return card;
}

function buildTrackCard(groupId, items) {
  const sorted = items.slice().sort((a, b) => (a.def.level || 0) - (b.def.level || 0));
  const card = document.createElement('article');
  card.className = 'preview-card preview-track-card';

  const header = document.createElement('div');
  header.className = 'preview-track-header';
  const title = document.createElement('h5');
  title.className = 'preview-card-title';
  title.textContent = getTrackTitle(groupId);
  header.appendChild(title);
  header.appendChild(makeMetaCode(groupId));
  card.appendChild(header);

  const list = document.createElement('div');
  list.className = 'preview-track-levels';

  for (const { def } of sorted) {
    const display = getBadgeDisplay(def.id);
    const row = document.createElement('div');
    row.className = 'preview-track-row';

    const levelTag = document.createElement('span');
    levelTag.className = 'preview-track-level';
    levelTag.textContent = `L${def.level || '?'}`;
    row.appendChild(levelTag);

    const badgeStage = document.createElement('div');
    badgeStage.className = 'preview-badge-stage preview-badge-stage--compact';
    badgeStage.appendChild(createBadgeElement(def.id));
    row.appendChild(badgeStage);

    const meta = document.createElement('div');
    meta.className = 'preview-track-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'preview-track-name-row';
    const nameEl = document.createElement('span');
    nameEl.className = 'preview-track-name';
    nameEl.textContent = display.label;
    nameRow.appendChild(nameEl);
    nameRow.appendChild(makeMetaCode(def.id));
    meta.appendChild(nameRow);

    const descEl = document.createElement('p');
    descEl.className = 'preview-unlock-desc';
    descEl.textContent = display.desc;
    meta.appendChild(descEl);

    row.appendChild(meta);
    list.appendChild(row);
  }

  card.appendChild(list);
  return card;
}

function getTrackTitle(groupId) {
  const key = `preview.trackTitles.${groupId}`;
  const label = t(key);
  return label !== key ? label : groupId.replace(/_/g, ' ');
}

function buildBadgesSection() {
  const allEntries = getAllBadgeEntries();
  const realAwardedContestIds = getRealAwardedContestBadgeIds(
    previewContests,
    state.contributorsByName
  );
  const unusedLabel = t('preview.tagUnused');
  const awarded = [];
  const trackMap = new Map();
  const mastery = [];
  const unusedDesigns = [];

  for (const entry of allEntries) {
    const { def, isContest, isReservedDesign } = entry;
    const isUnused = isReservedDesign || (isContest && !realAwardedContestIds.has(def.id));
    if (unusedOnly && !isUnused) continue;
    const display = getBadgeDisplay(def.id);
    if (
      !matchesQuery(
        display.label,
        def.id,
        display.desc,
        def.group || '',
        isUnused ? unusedLabel : ''
      )
    ) {
      continue;
    }

    const enriched = { ...entry, isUnused };
    if (isReservedDesign) {
      unusedDesigns.push(enriched);
    } else if (def.source === 'awarded' || isContest) {
      awarded.push(enriched);
    } else if (def.group) {
      if (!trackMap.has(def.group)) trackMap.set(def.group, []);
      trackMap.get(def.group).push(enriched);
    } else {
      mastery.push(enriched);
    }
  }

  const totalCount =
    awarded.length +
    mastery.length +
    unusedDesigns.length +
    [...trackMap.values()].reduce((s, arr) => s + arr.length, 0);
  if (totalCount === 0) return { el: null, count: 0 };

  const section = document.createElement('section');
  section.className = 'preview-section';
  section.appendChild(makeSectionHeader(t('preview.sectionBadges'), totalCount));

  if (awarded.length > 0) {
    const sub = document.createElement('h4');
    sub.className = 'preview-subgroup-title';
    sub.textContent = `${t('preview.groupAwarded')} (${awarded.length})`;
    section.appendChild(sub);

    const grid = document.createElement('div');
    grid.className = 'preview-grid preview-grid--badges';
    for (const entry of awarded) {
      grid.appendChild(
        buildBadgeCard(entry.def, {
          isContest: entry.isContest,
          isUnused: entry.isUnused,
        })
      );
    }
    section.appendChild(grid);
  }

  if (trackMap.size > 0) {
    const trackCount = [...trackMap.values()].reduce((s, arr) => s + arr.length, 0);
    const sub = document.createElement('h4');
    sub.className = 'preview-subgroup-title';
    sub.textContent = `${t('preview.groupTracks')} (${trackCount})`;
    section.appendChild(sub);

    const grid = document.createElement('div');
    grid.className = 'preview-grid preview-grid--tracks';
    const orderedKeys = [
      ...TRACK_ORDER.filter((k) => trackMap.has(k)),
      ...[...trackMap.keys()].filter((k) => !TRACK_ORDER.includes(k)),
    ];
    for (const key of orderedKeys) {
      grid.appendChild(buildTrackCard(key, trackMap.get(key)));
    }
    section.appendChild(grid);
  }

  if (mastery.length > 0) {
    const sub = document.createElement('h4');
    sub.className = 'preview-subgroup-title';
    sub.textContent = `${t('preview.groupMastery')} (${mastery.length})`;
    section.appendChild(sub);

    const grid = document.createElement('div');
    grid.className = 'preview-grid preview-grid--badges';
    for (const entry of mastery) {
      grid.appendChild(buildBadgeCard(entry.def, { isUnused: entry.isUnused }));
    }
    section.appendChild(grid);
  }

  if (unusedDesigns.length > 0) {
    const sub = document.createElement('h4');
    sub.className = 'preview-subgroup-title';
    sub.textContent = `${t('preview.groupUnusedDesigns')} (${unusedDesigns.length})`;
    section.appendChild(sub);

    const grid = document.createElement('div');
    grid.className = 'preview-grid preview-grid--badges';
    for (const entry of unusedDesigns) {
      grid.appendChild(
        buildBadgeCard(entry.def, {
          isReservedDesign: true,
          isUnused: true,
        })
      );
    }
    section.appendChild(grid);
  }

  return { el: section, count: totalCount };
}

function buildFramesSection() {
  const matched = [];
  const unusedLabel = t('preview.tagUnused');
  for (const frame of AVATAR_FRAMES) {
    const isUnused = Boolean(frame.unavailable);
    if (unusedOnly && !isUnused) continue;
    const label = t(`decorations.frames.${frame.id}`);
    const reqDisplay = frame.requiredBadge ? getBadgeDisplay(frame.requiredBadge) : null;
    const statusText = frame.unavailable
      ? t('preview.statusReserved')
      : !frame.requiredBadge
        ? t('preview.statusStarter')
        : '';
    if (
      !matchesQuery(
        label,
        frame.id,
        frame.requiredBadge || '',
        reqDisplay?.label || '',
        reqDisplay?.desc || '',
        statusText,
        isUnused ? unusedLabel : ''
      )
    ) {
      continue;
    }
    matched.push({ frame, label, isUnused });
  }

  if (matched.length === 0) return { el: null, count: 0 };

  const section = document.createElement('section');
  section.className = 'preview-section';
  section.appendChild(makeSectionHeader(t('preview.sectionFrames'), matched.length));

  const grid = document.createElement('div');
  grid.className = 'preview-grid preview-grid--frames';

  for (const { frame, label, isUnused } of matched) {
    const card = document.createElement('article');
    card.className = 'preview-card preview-frame-card';

    const stage = document.createElement('div');
    stage.className = 'preview-frame-stage';
    const avatarSlot = document.createElement('div');
    renderFramedAvatar(avatarSlot, {
      frameId: frame.id,
      initials: 'MM',
      alt: label,
      baseClass: 'profile-avatar-wrap',
    });
    stage.appendChild(avatarSlot);
    card.appendChild(stage);

    const info = document.createElement('div');
    info.className = 'preview-card-info';

    const title = document.createElement('h5');
    title.className = 'preview-card-title';
    title.textContent = label;
    info.appendChild(title);

    info.appendChild(makeMetaCode(frame.id));

    const pills = document.createElement('div');
    pills.className = 'preview-pills';
    pills.appendChild(
      makePill(
        frame.animated ? t('preview.tagAnimated') : t('preview.tagStatic'),
        frame.animated ? 'is-animated' : ''
      )
    );
    pills.appendChild(
      makePill(frame.renderMode === 'asset' ? t('preview.tagAsset') : t('preview.tagCss'))
    );
    if (frame.unavailable) {
      pills.appendChild(makePill(t('preview.statusReserved'), 'is-reserved'));
    } else if (!frame.requiredBadge) {
      pills.appendChild(makePill(t('preview.statusStarter'), 'is-starter'));
    }
    if (isUnused) {
      pills.appendChild(makePill(t('preview.tagUnused'), 'is-unused'));
    }
    info.appendChild(pills);

    const founderExtra =
      frame.id === 'dragonscale' || frame.id === 'gilded_laurels'
        ? t('preview.founderAlsoUnlocks')
        : '';

    if (frame.unavailable) {
      info.appendChild(
        buildUnlockBox({
          statusLabel: t('preview.statusReserved'),
          statusMod: 'is-reserved',
          descText: t('preview.reservedNote'),
        })
      );
    } else if (!frame.requiredBadge) {
      info.appendChild(
        buildUnlockBox({
          statusLabel: t('preview.statusStarter'),
          statusMod: 'is-starter',
          descText: t('preview.starterNote'),
        })
      );
    } else {
      info.appendChild(
        buildUnlockBox({
          badgeId: frame.requiredBadge,
          extraNote: founderExtra,
        })
      );
    }

    card.appendChild(info);
    grid.appendChild(card);
  }

  section.appendChild(grid);
  return { el: section, count: matched.length };
}

function buildUsernameSymbolsSection() {
  if (unusedOnly) return { el: null, count: 0 };
  const matched = [];
  for (const sym of USERNAME_SYMBOLS) {
    const display = getUsernameSymbolDisplay(sym.id);
    if (!display) continue;
    if (
      !matchesQuery(
        display.label,
        sym.id,
        display.tooltip,
        display.unlock,
        sym.category,
        sym.emoji || ''
      )
    ) {
      continue;
    }
    matched.push({ sym, display });
  }

  if (matched.length === 0) return { el: null, count: 0 };

  const section = document.createElement('section');
  section.className = 'preview-section';
  section.appendChild(makeSectionHeader(t('preview.sectionSymbols'), matched.length));

  const grid = document.createElement('div');
  grid.className = 'preview-grid preview-grid--badges';

  for (const { sym, display } of matched) {
    const card = document.createElement('article');
    card.className = 'preview-card preview-badge-card';

    const stage = document.createElement('div');
    stage.className = 'preview-badge-stage';
    const sampleEl = document.createElement('span');
    sampleEl.className = 'preview-symbol-sample';
    renderUsernameWithSymbol(sampleEl, t('preview.symbolSampleName'), {
      symbolOverride: display,
    });
    stage.appendChild(sampleEl);
    card.appendChild(stage);

    const info = document.createElement('div');
    info.className = 'preview-card-info';

    const title = document.createElement('h5');
    title.className = 'preview-card-title';
    title.textContent = display.label;
    info.appendChild(title);

    info.appendChild(makeMetaCode(sym.id));

    const pills = document.createElement('div');
    pills.className = 'preview-pills';
    pills.appendChild(
      makePill(
        sym.category === 'role' ? t('preview.tagRole') : t('preview.tagBadge'),
        sym.category === 'role' ? 'is-awarded' : ''
      )
    );
    info.appendChild(pills);

    info.appendChild(buildUnlockBox({ descText: display.unlock || display.tooltip }));
    card.appendChild(info);
    grid.appendChild(card);
  }

  section.appendChild(grid);
  return { el: section, count: matched.length };
}

function buildBackdropsSection() {
  const unusedLabel = t('preview.tagUnused');
  const matched = [];
  for (const backdrop of PROFILE_BACKDROPS) {
    const isUnused = Boolean(backdrop.unavailable);
    if (unusedOnly && !isUnused) continue;
    const label = t(`decorations.backdrops.${backdrop.id}`);
    const reqDisplay = backdrop.requiredBadge ? getBadgeDisplay(backdrop.requiredBadge) : null;
    const statusText = backdrop.unavailable
      ? t('preview.statusReserved')
      : !backdrop.requiredBadge
        ? t('preview.statusStarter')
        : '';
    const animText = backdrop.animated ? t('preview.tagAnimated') : t('preview.tagStatic');
    if (
      !matchesQuery(
        label,
        backdrop.id,
        backdrop.requiredBadge || '',
        reqDisplay?.label || '',
        reqDisplay?.desc || '',
        statusText,
        animText,
        isUnused ? unusedLabel : ''
      )
    ) {
      continue;
    }
    matched.push({ backdrop, label, isUnused });
  }

  if (matched.length === 0) return { el: null, count: 0 };

  const section = document.createElement('section');
  section.className = 'preview-section';
  section.appendChild(makeSectionHeader(t('preview.sectionBackdrops'), matched.length));

  const grid = document.createElement('div');
  grid.className = 'preview-grid preview-grid--backdrops';

  for (const { backdrop, label, isUnused } of matched) {
    const card = document.createElement('article');
    card.className = 'preview-card preview-backdrop-card';

    const stage = document.createElement('div');
    stage.className = 'profile-hero-card preview-backdrop-stage';
    stage.setAttribute('data-backdrop', backdrop.id);
    const hasImage = backdrop.renderMode === 'image' && Boolean(backdrop.imageUrl);
    if (hasImage) {
      stage.classList.add('has-backdrop-image');
      stage.style.setProperty('--profile-backdrop-image', `url("${backdrop.imageUrl}")`);
    }

    const panel = document.createElement('div');
    panel.className = 'profile-text-panel preview-backdrop-sample';
    const sampleTitle = document.createElement('span');
    sampleTitle.className = 'preview-backdrop-sample-title';
    sampleTitle.textContent = t('preview.backdropSampleTitle');
    const sampleSub = document.createElement('span');
    sampleSub.className = 'preview-backdrop-sample-sub';
    sampleSub.textContent = t('preview.backdropSampleSub');
    panel.appendChild(sampleTitle);
    panel.appendChild(sampleSub);
    stage.appendChild(panel);
    card.appendChild(stage);

    const info = document.createElement('div');
    info.className = 'preview-card-info';

    const title = document.createElement('h5');
    title.className = 'preview-card-title';
    title.textContent = label;
    info.appendChild(title);

    info.appendChild(makeMetaCode(backdrop.id));

    const pills = document.createElement('div');
    pills.className = 'preview-pills';
    pills.appendChild(
      makePill(
        backdrop.animated ? t('preview.tagAnimated') : t('preview.tagStatic'),
        backdrop.animated ? 'is-animated' : ''
      )
    );
    pills.appendChild(makePill(hasImage ? t('preview.tagImage') : t('preview.tagCss')));
    if (backdrop.aiGenerated) {
      pills.appendChild(makePill(t('preview.tagAiGenerated'), 'is-ai'));
    }
    if (backdrop.unavailable) {
      pills.appendChild(makePill(t('preview.statusReserved'), 'is-reserved'));
    } else if (!backdrop.requiredBadge) {
      pills.appendChild(makePill(t('preview.statusStarter'), 'is-starter'));
    }
    if (isUnused) {
      pills.appendChild(makePill(t('preview.tagUnused'), 'is-unused'));
    }
    info.appendChild(pills);

    if (backdrop.unavailable) {
      info.appendChild(
        buildUnlockBox({
          statusLabel: t('preview.statusReserved'),
          statusMod: 'is-reserved',
          descText: t('preview.unusedBackdropNote'),
        })
      );
    } else if (!backdrop.requiredBadge) {
      info.appendChild(
        buildUnlockBox({
          statusLabel: t('preview.statusStarter'),
          statusMod: 'is-starter',
          descText: t('preview.starterNote'),
        })
      );
    } else {
      info.appendChild(buildUnlockBox({ badgeId: backdrop.requiredBadge }));
    }

    card.appendChild(info);
    grid.appendChild(card);
  }

  section.appendChild(grid);
  return { el: section, count: matched.length };
}

function getThemeStyleMeta(style) {
  switch (style) {
    case 'gradient':
      return { label: t('preview.tagGradient'), mod: 'is-gradient' };
    case 'shifting':
      return { label: t('preview.tagShifting'), mod: 'is-shifting' };
    case 'flashing':
      return { label: t('preview.tagFlashing'), mod: 'is-flashing' };
    default:
      return { label: t('preview.tagSolid'), mod: '' };
  }
}

function buildThemeCard(theme, { label, styleMeta, isUnused }) {
  const card = document.createElement('article');
  card.className = 'preview-card preview-theme-card';

  const stage = document.createElement('div');
  stage.className = 'preview-theme-stage';
  stage.setAttribute('data-profile-theme', theme.id);

  const topBar = document.createElement('span');
  topBar.className = 'orange-border';
  stage.appendChild(topBar);

  const body = document.createElement('div');
  body.className = 'preview-theme-body';

  const sampleTitle = document.createElement('span');
  sampleTitle.className = 'preview-theme-sample-title';
  sampleTitle.textContent = t('preview.themeSampleTitle');
  body.appendChild(sampleTitle);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('height', '5');
  svg.setAttribute('width', '100%');
  svg.setAttribute('class', 'tapered-rule');
  svg.setAttribute('viewBox', '0 0 400 5');
  svg.setAttribute('preserveAspectRatio', 'none');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('points', '0,0 400,2.5 0,5');
  svg.appendChild(poly);
  body.appendChild(svg);

  const sampleRow = document.createElement('div');
  sampleRow.className = 'preview-theme-sample-row';
  const sampleStat = document.createElement('span');
  sampleStat.className = 'preview-theme-sample-stat';
  sampleStat.textContent = `${t('preview.themeSampleStat')}: 42`;
  const samplePill = document.createElement('span');
  samplePill.className = 'preview-theme-sample-pill';
  samplePill.textContent = t('preview.themeSampleBadge');
  sampleRow.appendChild(sampleStat);
  sampleRow.appendChild(samplePill);
  body.appendChild(sampleRow);

  stage.appendChild(body);

  const bottomBar = document.createElement('span');
  bottomBar.className = 'orange-border';
  stage.appendChild(bottomBar);

  card.appendChild(stage);

  const info = document.createElement('div');
  info.className = 'preview-card-info';

  const title = document.createElement('h5');
  title.className = 'preview-card-title';
  title.textContent = label;
  info.appendChild(title);

  info.appendChild(makeMetaCode(theme.id));

  const pills = document.createElement('div');
  pills.className = 'preview-pills';
  pills.appendChild(makePill(styleMeta.label, styleMeta.mod));
  pills.appendChild(
    makePill(
      theme.animated ? t('preview.tagAnimated') : t('preview.tagStatic'),
      theme.animated ? 'is-animated' : ''
    )
  );
  if (isUnused) {
    pills.appendChild(makePill(t('preview.statusReserved'), 'is-reserved'));
    pills.appendChild(makePill(t('preview.tagUnused'), 'is-unused'));
  } else {
    pills.appendChild(makePill(t('preview.statusStarter'), 'is-starter'));
  }
  info.appendChild(pills);

  if (isUnused) {
    info.appendChild(
      buildUnlockBox({
        statusLabel: t('preview.statusReserved'),
        statusMod: 'is-reserved',
        descText: t('preview.unusedThemeNote'),
      })
    );
  } else {
    info.appendChild(
      buildUnlockBox({
        statusLabel: t('preview.statusStarter'),
        statusMod: 'is-starter',
        descText: t('preview.starterNote'),
      })
    );
  }

  card.appendChild(info);
  return card;
}

function buildThemesSection() {
  const unusedLabel = t('preview.tagUnused');
  const buckets = {
    starter: [],
    solid: [],
    gradient: [],
    shifting: [],
    flashing: [],
  };

  let totalCount = 0;
  for (const theme of PROFILE_THEMES) {
    const isUnused = Boolean(theme.unavailable);
    if (unusedOnly && !isUnused) continue;
    const label = t(`decorations.themes.${theme.id}`);
    const styleMeta = getThemeStyleMeta(theme.style);
    const statusText = isUnused ? t('preview.statusReserved') : t('preview.statusStarter');
    const animText = theme.animated ? t('preview.tagAnimated') : t('preview.tagStatic');
    if (
      !matchesQuery(
        label,
        theme.id,
        theme.style || '',
        styleMeta.label,
        statusText,
        animText,
        isUnused ? unusedLabel : ''
      )
    ) {
      continue;
    }

    const entry = { theme, label, styleMeta, isUnused };
    if (!isUnused) {
      buckets.starter.push(entry);
    } else if (buckets[theme.style]) {
      buckets[theme.style].push(entry);
    } else {
      buckets.solid.push(entry);
    }
    totalCount += 1;
  }

  if (totalCount === 0) return { el: null, count: 0 };

  const section = document.createElement('section');
  section.className = 'preview-section';
  section.appendChild(makeSectionHeader(t('preview.sectionThemes'), totalCount));

  const groups = [
    ['starter', t('preview.groupStarterThemes')],
    ['solid', t('preview.groupUnusedSolidThemes')],
    ['gradient', t('preview.groupUnusedGradientThemes')],
    ['shifting', t('preview.groupUnusedShiftingThemes')],
    ['flashing', t('preview.groupUnusedFlashingThemes')],
  ];

  for (const [key, heading] of groups) {
    const items = buckets[key];
    if (!items || items.length === 0) continue;

    const sub = document.createElement('h4');
    sub.className = 'preview-subgroup-title';
    sub.textContent = `${heading} (${items.length})`;
    section.appendChild(sub);

    const grid = document.createElement('div');
    grid.className = 'preview-grid preview-grid--themes';
    for (const entry of items) {
      grid.appendChild(buildThemeCard(entry.theme, entry));
    }
    section.appendChild(grid);
  }

  return { el: section, count: totalCount };
}

export function isDecorationsPreviewPageOpen() {
  return Boolean(
    els.decorationsPreviewPage && !els.decorationsPreviewPage.classList.contains('hidden')
  );
}

export function renderDecorationsPreviewPage() {
  if (!els.decorationsPreviewContent) return;
  if (!isModerator(state.profile)) {
    closeDecorationsPreviewPage({ syncUrl: true });
    return;
  }

  els.decorationsPreviewPage?.classList.toggle('preview-compact-avatars', compactAvatars);
  if (els.decorationsPreviewSizeBtn) {
    els.decorationsPreviewSizeBtn.textContent = compactAvatars
      ? t('preview.sizeLarge')
      : t('preview.sizeCompact');
  }
  if (els.decorationsPreviewUnusedBtn) {
    els.decorationsPreviewUnusedBtn.classList.toggle('is-active', unusedOnly);
    els.decorationsPreviewUnusedBtn.setAttribute('aria-pressed', unusedOnly ? 'true' : 'false');
    els.decorationsPreviewUnusedBtn.textContent = t('preview.filterUnused');
  }

  if (els.decorationsPreviewTabs) {
    for (const btn of els.decorationsPreviewTabs.querySelectorAll('[data-preview-tab]')) {
      const tab = btn.getAttribute('data-preview-tab');
      const isSelected = tab === activeTab;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    }
  }

  els.decorationsPreviewContent.replaceChildren();

  let renderedCount = 0;
  if (activeTab === 'all' || activeTab === 'badges') {
    const badges = buildBadgesSection();
    if (badges.el) {
      els.decorationsPreviewContent.appendChild(badges.el);
      renderedCount += badges.count;
    }
  }
  if (activeTab === 'all' || activeTab === 'frames') {
    const frames = buildFramesSection();
    if (frames.el) {
      els.decorationsPreviewContent.appendChild(frames.el);
      renderedCount += frames.count;
    }
  }
  if (activeTab === 'all' || activeTab === 'symbols') {
    const symbols = buildUsernameSymbolsSection();
    if (symbols.el) {
      els.decorationsPreviewContent.appendChild(symbols.el);
      renderedCount += symbols.count;
    }
  }
  if (activeTab === 'all' || activeTab === 'backdrops') {
    const backdrops = buildBackdropsSection();
    if (backdrops.el) {
      els.decorationsPreviewContent.appendChild(backdrops.el);
      renderedCount += backdrops.count;
    }
  }
  if (activeTab === 'all' || activeTab === 'themes') {
    const themes = buildThemesSection();
    if (themes.el) {
      els.decorationsPreviewContent.appendChild(themes.el);
      renderedCount += themes.count;
    }
  }

  if (renderedCount === 0) {
    const empty = document.createElement('p');
    empty.className = 'preview-empty';
    empty.textContent = t('preview.noMatches');
    els.decorationsPreviewContent.appendChild(empty);
  }
}

export function refreshDecorationsPreviewLanguage() {
  if (els.decorationsPreviewSizeBtn) {
    els.decorationsPreviewSizeBtn.textContent = compactAvatars
      ? t('preview.sizeLarge')
      : t('preview.sizeCompact');
  }
  if (els.decorationsPreviewUnusedBtn) {
    els.decorationsPreviewUnusedBtn.textContent = t('preview.filterUnused');
  }
  if (!isDecorationsPreviewPageOpen()) return;
  renderDecorationsPreviewPage();
}

async function loadPreviewContests() {
  if (previewContestsPromise) return previewContestsPromise;
  if (typeof store?.listPaintingContests !== 'function') {
    return null;
  }
  previewContestsPromise = store
    .listPaintingContests()
    .then((result) => {
      previewContests = Array.isArray(result?.contests) ? result.contests : [];
      if (isDecorationsPreviewPageOpen()) {
        renderDecorationsPreviewPage();
      }
    })
    .catch(() => {
      previewContests = [];
    })
    .finally(() => {
      previewContestsPromise = null;
    });
  return previewContestsPromise;
}

export function openDecorationsPreviewPage({ historyMode = 'push' } = {}) {
  if (!els.decorationsPreviewPage) return;
  if (!isModerator(state.profile)) {
    showToast(t('preview.moderatorsOnly'), true);
    return;
  }
  els.compendiumView?.classList.add('hidden');
  els.profilePage?.classList.add('hidden');
  els.forumPage?.classList.add('hidden');
  els.decorationsPreviewPage.classList.remove('hidden');
  renderDecorationsPreviewPage();
  loadPreviewContests();
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'preview' }, historyMode);
  }
  window.scrollTo?.({ top: 0, behavior: 'instant' });
}

export function closeDecorationsPreviewPage({ syncUrl = true } = {}) {
  const wasOpen = isDecorationsPreviewPageOpen();
  if (wasOpen) {
    els.decorationsPreviewPage.classList.add('hidden');
    els.compendiumView?.classList.remove('hidden');
  }
  if (syncUrl && wasOpen) {
    syncModalUrl(null, 'replace');
  }
}

export function wireDecorationsPreviewEvents() {
  els.decorationsPreviewBtn?.addEventListener('click', () => openDecorationsPreviewPage());
  els.decorationsPreviewCloseBtn?.addEventListener('click', () => closeDecorationsPreviewPage());
  els.decorationsPreviewShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'preview' }, t('preview.shareLabel'));
  });
  els.decorationsPreviewTabs?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-preview-tab]');
    if (!btn) return;
    const nextTab = btn.getAttribute('data-preview-tab');
    if (!nextTab || nextTab === activeTab) return;
    activeTab = nextTab;
    renderDecorationsPreviewPage();
  });
  els.decorationsPreviewSearch?.addEventListener('input', (e) => {
    searchQuery = String(e.target?.value ?? '');
    renderDecorationsPreviewPage();
  });
  els.decorationsPreviewUnusedBtn?.addEventListener('click', () => {
    unusedOnly = !unusedOnly;
    renderDecorationsPreviewPage();
  });
  els.decorationsPreviewSizeBtn?.addEventListener('click', () => {
    compactAvatars = !compactAvatars;
    renderDecorationsPreviewPage();
  });
}
