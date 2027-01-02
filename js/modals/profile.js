import { renderFramedAvatar } from '../avatar.js';
import {
  computeAllEarnedBadges,
  computeContributorBadges,
  createBadgeElement,
  createWinnerBadgeElement,
} from '../badges.js';
import { getProfileBackdropDefinition, getProfileTitleLabel } from '../decorations.js';
import {
  canContribute,
  describeAvailability,
  getEffectiveMiniatureLocation,
  getMiniatureAvailability,
  isModerator,
} from '../filters.js';
import { t, tp, translateCreatureType, translateSize } from '../i18n.js';
import {
  copyShareUrl,
  els,
  ensureOwnerMiniaturesLoaded,
  findMiniatureById,
  getFallbackSvgUrl,
  getMiniaturesMap,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { renderUsernameWithSymbol } from '../username-symbols.js';

let onSelectMiniCb = () => {};
let onFilterOwnerCb = () => {};
let onEditProfileCb = () => {};
let onMessageUserCb = () => {};
let onOpenPublicLibraryCb = () => {};
let onFollowChangedCb = () => {};
let activeProfileUsername = '';
let followsLoadSeq = 0;
const moderatedProfileCache = new Map();

export function isFollowingUser(userId) {
  return Boolean(
    userId && state.followedUserIds instanceof Set && state.followedUserIds.has(userId)
  );
}

export async function loadFollows() {
  if (typeof store.loadFollows !== 'function') return;
  const seq = ++followsLoadSeq;
  try {
    const result = await store.loadFollows();
    if (seq !== followsLoadSeq) return;
    state.followedUserIds = new Set(
      Array.isArray(result?.followedUserIds) ? result.followedUserIds : []
    );
    onFollowChangedCb();
    if (isProfilePageOpen()) {
      renderProfilePage();
    }
  } catch {
    // Non-fatal; follow state degrades gracefully
  }
}

export async function handleToggleFollow() {
  const contrib = getContributorProfileByName(activeProfileUsername);
  const targetId = contrib?.id;
  if (!targetId || typeof store.toggleFollow !== 'function') return;
  const targetKey = activeProfileUsername.trim().toLowerCase();
  const isOwnProfile = Boolean(
    state.user &&
    ((state.user.id && targetId === state.user.id) ||
      (state.profile?.username &&
        String(state.profile.username).trim().toLowerCase() === targetKey))
  );
  if (isOwnProfile) return;

  if (!(state.followedUserIds instanceof Set)) {
    state.followedUserIds = new Set();
  }
  const prevFollowed = state.followedUserIds.has(targetId);
  const nextFollowed = !prevFollowed;
  const displayName = contrib?.username || activeProfileUsername;

  if (nextFollowed) {
    state.followedUserIds.add(targetId);
  } else {
    state.followedUserIds.delete(targetId);
  }
  renderProfilePage();
  onFollowChangedCb();

  try {
    await store.toggleFollow(targetId, nextFollowed);
    showToast(
      nextFollowed
        ? t('profile.followedToast', { name: displayName })
        : t('profile.unfollowedToast', { name: displayName })
    );
  } catch (err) {
    if (prevFollowed) {
      state.followedUserIds.add(targetId);
    } else {
      state.followedUserIds.delete(targetId);
    }
    renderProfilePage();
    onFollowChangedCb();
    showToast(err?.message || t('profile.followFailed'), true);
  }
}

export function isProfilePageOpen() {
  return Boolean(
    activeProfileUsername && els.profilePage && !els.profilePage.classList.contains('hidden')
  );
}

export function getActiveProfileUsername() {
  return activeProfileUsername;
}

export async function loadPublicContributors() {
  if (typeof store.listPublicContributorProfiles !== 'function') return;
  try {
    const list = await store.listPublicContributorProfiles();
    const map = new Map();
    for (const entry of Array.isArray(list) ? list : []) {
      const key = String(entry?.username ?? '')
        .trim()
        .toLowerCase();
      if (key) {
        map.set(key, entry);
      }
    }
    state.contributorsByName = map;
  } catch {
    // Non-fatal; locations/profiles degrade gracefully
  }
}

function getContributorProfileByName(username) {
  const key = String(username ?? '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  if (state.contributorsByName instanceof Map && state.contributorsByName.has(key)) {
    return state.contributorsByName.get(key);
  }
  if (moderatedProfileCache.has(key)) {
    return moderatedProfileCache.get(key);
  }
  if (
    state.profile &&
    String(state.profile.username ?? '')
      .trim()
      .toLowerCase() === key
  ) {
    return state.profile;
  }
  return null;
}

function buildProfileMiniCard(mini) {
  const card = document.createElement('article');
  card.className = 'mini-card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', t('gallery.viewMiniAria', { name: mini.name }));
  card.addEventListener('click', () => onSelectMiniCb(mini));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectMiniCb(mini);
    }
  });

  const topBar = document.createElement('span');
  topBar.className = 'orange-border';
  card.appendChild(topBar);

  const media = document.createElement('div');
  media.className = 'mini-card-media';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = mini.name;
  const fullSrc = resolveImageUrl(mini.image_url);
  const thumbSrc = mini.thumbnail_url ? resolveImageUrl(mini.thumbnail_url) : '';
  img.src = thumbSrc || fullSrc;
  img.addEventListener('error', () => {
    if (thumbSrc && img.src === thumbSrc && fullSrc !== thumbSrc) {
      img.src = fullSrc;
      return;
    }
    const fallback = getFallbackSvgUrl();
    if (img.src !== fallback) img.src = fallback;
  });
  media.appendChild(img);

  if (mini.is_public === false) {
    const privBadge = document.createElement('span');
    privBadge.className = 'private-badge';
    privBadge.textContent = `🔒 ${t('visibility.privateBadge')}`;
    privBadge.title = t('visibility.privateTooltip');
    privBadge.setAttribute('aria-label', t('visibility.privateBadge'));
    media.appendChild(privBadge);
  }
  if (mini.quantity > 1) {
    const qty = document.createElement('span');
    qty.className = 'qty-badge';
    qty.textContent = `×${mini.quantity}`;
    media.appendChild(qty);
  }
  const wins =
    mini?.id && state.contestWinsByMiniId instanceof Map
      ? state.contestWinsByMiniId.get(mini.id) || []
      : [];
  if (wins.length > 0) {
    const winRow = document.createElement('div');
    winRow.className = 'mini-winner-row';
    for (const win of wins) {
      winRow.appendChild(createWinnerBadgeElement(win, { compact: true }));
    }
    media.appendChild(winRow);
  }
  card.appendChild(media);

  const body = document.createElement('div');
  body.className = 'mini-card-body';

  const title = document.createElement('h4');
  title.className = 'mini-card-title';
  title.textContent = mini.name;
  body.appendChild(title);

  const subtitleText =
    mini.subtitle ||
    [translateSize(mini.size), translateCreatureType(mini.creature_type)]
      .filter(Boolean)
      .join(' ') ||
    t('common.miniature');
  const sub = document.createElement('p');
  sub.className = 'mini-card-subtitle';
  sub.textContent = subtitleText;
  body.appendChild(sub);

  const avail = getMiniatureAvailability(mini, state.availability);
  const info = describeAvailability(avail);
  const pill = document.createElement('span');
  pill.className = `avail-pill ${info.cls}`;
  pill.style.alignSelf = 'flex-start';
  pill.style.marginTop = 'auto';
  pill.textContent = info.text;
  body.appendChild(pill);

  card.appendChild(body);

  const bottomBar = document.createElement('span');
  bottomBar.className = 'orange-border';
  card.appendChild(bottomBar);

  return card;
}

export function renderProfilePage() {
  if (!els.profilePage || !activeProfileUsername) return;
  const targetName = activeProfileUsername;
  const targetKey = targetName.trim().toLowerCase();
  const contrib = getContributorProfileByName(targetName);
  const minis = Array.from(getMiniaturesMap().values())
    .filter(
      (m) =>
        String(m.owner ?? '')
          .trim()
          .toLowerCase() === targetKey
    )
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));

  const isOwnProfile = Boolean(
    state.user &&
    ((contrib?.id && state.user.id && contrib.id === state.user.id) ||
      (state.profile?.username &&
        String(state.profile.username).trim().toLowerCase() === targetKey))
  );

  const isUnavailable = !contrib && !isOwnProfile;
  els.profilePrivateNotice?.classList.toggle('hidden', !isUnavailable);
  els.profileHeroCard?.classList.toggle('hidden', isUnavailable);
  els.profileStatsGrid?.classList.toggle('hidden', isUnavailable);
  els.profileMinisGrid?.classList.toggle('hidden', isUnavailable);
  els.profileShowcaseSection?.classList.toggle('hidden', isUnavailable);
  if (isUnavailable) {
    els.profilePendingNotice?.classList.add('hidden');
    if (els.profileEditBtn) els.profileEditBtn.classList.add('hidden');
    if (els.profileFollowBtn) els.profileFollowBtn.classList.add('hidden');
    if (els.profileMessageBtn) els.profileMessageBtn.classList.add('hidden');
    if (els.profileFilterOwnerBtn) els.profileFilterOwnerBtn.classList.add('hidden');
    return;
  }

  const isPendingProfile = Boolean(
    (isOwnProfile && !canContribute(state.profile)) || (contrib && contrib.approved === false)
  );
  els.profilePendingNotice?.classList.toggle('hidden', !isPendingProfile);
  if (els.profileEditBtn) {
    els.profileEditBtn.classList.toggle('hidden', !isOwnProfile);
  }
  if (els.profileFollowBtn) {
    const canFollow = Boolean(!isOwnProfile && contrib?.id);
    els.profileFollowBtn.classList.toggle('hidden', !canFollow);
    if (canFollow) {
      const following = isFollowingUser(contrib.id);
      const displayName = contrib.username || targetName;
      els.profileFollowBtn.classList.toggle('btn-primary', following);
      els.profileFollowBtn.classList.toggle('btn-secondary', !following);
      els.profileFollowBtn.classList.toggle('is-following', following);
      els.profileFollowBtn.setAttribute('aria-pressed', String(following));
      els.profileFollowBtn.setAttribute(
        'aria-label',
        following
          ? t('profile.unfollowAria', { name: displayName })
          : t('profile.followAria', { name: displayName })
      );
      els.profileFollowBtn.textContent = following
        ? t('profile.followingBtn')
        : t('profile.followBtn');
    }
  }
  if (els.profileMessageBtn) {
    const canMsg = Boolean(
      !isOwnProfile && canContribute(state.profile) && contrib?.id && contrib.id !== state.user?.id
    );
    els.profileMessageBtn.classList.toggle('hidden', !canMsg);
  }

  if (els.profilePageTitle) {
    renderUsernameWithSymbol(els.profilePageTitle, contrib?.username || targetName, {
      contributorsByName: state.contributorsByName,
      currentProfile: state.profile,
      explicitProfile: contrib,
      miniatures: minis,
    });
  }
  const theme = contrib?.profile_theme || 'crimson';
  const backdrop = contrib?.profile_backdrop || 'parchment_classic';
  const backdropDef = getProfileBackdropDefinition(backdrop);
  const frame = contrib?.avatar_frame || 'none';
  els.profilePage.setAttribute('data-profile-theme', theme);
  if (els.profileHeroCard) {
    els.profileHeroCard.setAttribute('data-backdrop', backdropDef.id);
    const hasImage = backdropDef.renderMode === 'image' && Boolean(backdropDef.imageUrl);
    els.profileHeroCard.classList.toggle('has-backdrop-image', hasImage);
    if (hasImage) {
      els.profileHeroCard.style.setProperty(
        '--profile-backdrop-image',
        `url("${backdropDef.imageUrl}")`
      );
    } else {
      els.profileHeroCard.style.removeProperty('--profile-backdrop-image');
    }
    els.profileBackdropAiCredit?.classList.toggle('hidden', !(hasImage && backdropDef.aiGenerated));
  }

  if (els.profileAvatarWrap) {
    const avatarMini = contrib?.avatar_miniature_id
      ? findMiniatureById(contrib.avatar_miniature_id)
      : null;
    const nameStr = String(contrib?.username || targetName).trim();
    const avatarImageUrl = contrib?.avatar_url
      ? resolveImageUrl(contrib.avatar_url)
      : avatarMini
        ? resolveImageUrl(avatarMini.thumbnail_url || avatarMini.image_url)
        : '';
    renderFramedAvatar(els.profileAvatarWrap, {
      imageUrl: avatarImageUrl,
      initials: nameStr.slice(0, 2).toUpperCase() || 'MM',
      alt: contrib?.username || targetName,
      frameId: frame,
      baseClass: 'profile-avatar-wrap',
    });
  }

  const badgeProfile =
    isOwnProfile && contrib
      ? {
          ...contrib,
          libraries_count: Math.max(
            Number.parseInt(contrib.libraries_count, 10) || 0,
            Array.isArray(contrib.public_libraries) ? contrib.public_libraries.length : 0,
            Array.isArray(state.libraries) ? state.libraries.length : 0
          ),
        }
      : contrib;
  if (els.profilePageTitle) {
    renderUsernameWithSymbol(els.profilePageTitle, contrib?.username || targetName, {
      contributorsByName: state.contributorsByName,
      currentProfile: state.profile,
      explicitProfile: badgeProfile,
      miniatures: minis,
    });
  }
  const earnedBadges = computeContributorBadges(minis, badgeProfile);
  const allEarnedBadges = computeAllEarnedBadges(minis, badgeProfile);
  if (els.profileFeaturedBadgeWrap) {
    els.profileFeaturedBadgeWrap.replaceChildren();
    const pinnedId = String(contrib?.featured_badge ?? '').trim();
    if (pinnedId && allEarnedBadges.includes(pinnedId)) {
      els.profileFeaturedBadgeWrap.appendChild(createBadgeElement(pinnedId));
    }
  }

  if (els.profileTitleFlair) {
    const titleId = String(contrib?.profile_title ?? '').trim();
    els.profileTitleFlair.classList.toggle('hidden', !titleId);
    if (titleId) {
      els.profileTitleFlair.textContent = getProfileTitleLabel(titleId);
    }
  }

  if (els.profileShowcaseSection && els.profileShowcaseGrid) {
    const featuredIds = Array.isArray(contrib?.featured_miniature_ids)
      ? contrib.featured_miniature_ids
      : [];
    const showcaseMinis = featuredIds
      .map((id) => minis.find((m) => m.id === id))
      .filter(Boolean)
      .slice(0, 3);
    els.profileShowcaseSection.classList.toggle('hidden', showcaseMinis.length === 0);
    els.profileShowcaseGrid.replaceChildren();
    for (const mini of showcaseMinis) {
      els.profileShowcaseGrid.appendChild(buildProfileMiniCard(mini));
    }
  }

  if (els.profilePageSubtitle) {
    const rawDate = String(contrib?.created_at ?? '');
    els.profilePageSubtitle.textContent = rawDate
      ? t('profile.subtitleWithDate', { date: rawDate.slice(0, 10) })
      : t('profile.subtitleDefault');
  }

  // Hobby Badges
  if (els.profileBadgesWrap) {
    els.profileBadgesWrap.replaceChildren();
    const badges = earnedBadges;
    els.profileBadgesWrap.classList.toggle('hidden', badges.length === 0);
    if (badges.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.badgesHeading');
      els.profileBadgesWrap.appendChild(heading);

      const row = document.createElement('div');
      row.className = 'profile-pills-row';
      for (const badgeId of badges) {
        row.appendChild(createBadgeElement(badgeId));
      }
      els.profileBadgesWrap.appendChild(row);
    }
  }

  // Bio
  if (els.profileBioBox) {
    els.profileBioBox.replaceChildren();
    const bio = String(contrib?.bio ?? '').trim();
    els.profileBioBox.classList.toggle('hidden', !bio);
    if (bio) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.bioHeading');
      const p = document.createElement('p');
      p.className = 'property-line';
      p.textContent = bio;
      els.profileBioBox.appendChild(heading);
      els.profileBioBox.appendChild(p);
    }
  }

  // Location & exchange preferences
  if (els.profileLocationBox) {
    els.profileLocationBox.replaceChildren();
    const loc = getEffectiveMiniatureLocation(
      { owner: contrib?.username || targetName },
      state.contributorsByName
    );
    const hasLoc = Boolean(
      loc.label ||
      loc.localGameStore ||
      loc.pickupHubs ||
      loc.exchangePreferences.length > 0 ||
      loc.exchangeNotes
    );
    els.profileLocationBox.classList.toggle('hidden', !hasLoc);
    if (hasLoc) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.locationHeading');
      els.profileLocationBox.appendChild(heading);

      if (loc.label) {
        const line = document.createElement('p');
        line.className = 'property-line';
        line.textContent = `📍 ${loc.label}`;
        els.profileLocationBox.appendChild(line);
      }
      if (loc.localGameStore) {
        const storeLine = document.createElement('p');
        storeLine.className = 'user-sub';
        storeLine.textContent = `🏪 ${t('profile.localGameStoreLine', { store: loc.localGameStore })}`;
        els.profileLocationBox.appendChild(storeLine);
      }
      if (loc.pickupHubs) {
        const hubs = document.createElement('p');
        hubs.className = 'user-sub';
        hubs.textContent = t('detail.pickupHubsLabel', { hubs: loc.pickupHubs });
        els.profileLocationBox.appendChild(hubs);
      }
      if (loc.exchangePreferences.length > 0) {
        const pills = document.createElement('div');
        pills.className = 'detail-exchange-pills';
        for (const pref of loc.exchangePreferences) {
          const pill = document.createElement('span');
          pill.className = 'exchange-pill';
          pill.textContent = t(`profile.exchange.${pref}`);
          pills.appendChild(pill);
        }
        els.profileLocationBox.appendChild(pills);
      }
      if (loc.exchangeNotes) {
        const notes = document.createElement('p');
        notes.className = 'profile-exchange-notes';
        notes.textContent = loc.exchangeNotes;
        els.profileLocationBox.appendChild(notes);
      }
    }
  }

  // Specialties
  if (els.profileSpecialtiesWrap) {
    els.profileSpecialtiesWrap.replaceChildren();
    const specialties = Array.isArray(contrib?.specialties) ? contrib.specialties : [];
    els.profileSpecialtiesWrap.classList.toggle('hidden', specialties.length === 0);
    if (specialties.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.specialtiesHeading');
      els.profileSpecialtiesWrap.appendChild(heading);

      const row = document.createElement('div');
      row.className = 'profile-pills-row';
      for (const sp of specialties) {
        const pill = document.createElement('span');
        pill.className = 'exchange-pill';
        pill.textContent = t(`profile.specialties.${sp}`);
        row.appendChild(pill);
      }
      els.profileSpecialtiesWrap.appendChild(row);
    }
  }

  // Favorite Systems
  if (els.profileSystemsWrap) {
    els.profileSystemsWrap.replaceChildren();
    const systems = Array.isArray(contrib?.favorite_systems) ? contrib.favorite_systems : [];
    els.profileSystemsWrap.classList.toggle('hidden', systems.length === 0);
    if (systems.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.systemsHeading');
      els.profileSystemsWrap.appendChild(heading);

      const row = document.createElement('div');
      row.className = 'profile-pills-row';
      for (const sys of systems) {
        const pill = document.createElement('span');
        pill.className = 'status-pill unconfirmed';
        pill.textContent = sys;
        row.appendChild(pill);
      }
      els.profileSystemsWrap.appendChild(row);
    }
  }

  // Public Libraries (underneath Favorite Systems on the left)
  if (els.profileLibrariesWrap) {
    els.profileLibrariesWrap.replaceChildren();
    let publicLibs = Array.isArray(contrib?.public_libraries) ? contrib.public_libraries : [];
    if (isOwnProfile && Array.isArray(state.libraries) && state.libraries.length > 0) {
      const ownPublic = state.libraries
        .filter((lib) => lib && lib.is_public)
        .map((lib) => {
          const ids = Array.isArray(lib.miniatureIds) ? lib.miniatureIds : [];
          const count = ids.reduce((sum, id) => {
            const m = state.miniaturesById?.get(id) || state.miniatures.find((x) => x.id === id);
            return sum + (m ? Math.max(1, Number.parseInt(m.quantity, 10) || 1) : 0);
          }, 0);
          return {
            id: lib.id,
            name: lib.name,
            description: lib.description || '',
            miniatureIds: ids,
            miniatureCount: count,
          };
        });
      if (ownPublic.length > 0 || publicLibs.length > 0) {
        publicLibs = ownPublic;
      }
    }
    els.profileLibrariesWrap.classList.toggle('hidden', publicLibs.length === 0);
    if (publicLibs.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.publicLibrariesHeading');
      els.profileLibrariesWrap.appendChild(heading);

      const row = document.createElement('div');
      row.className = 'profile-pills-row';
      for (const lib of publicLibs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'profile-library-pill';
        btn.textContent = `📚 ${lib.name} (${lib.miniatureCount ?? lib.miniatureIds?.length ?? 0})`;
        if (lib.description) btn.title = lib.description;
        btn.setAttribute('aria-label', t('profile.openPublicLibraryAria', { name: lib.name }));
        btn.addEventListener('click', () => {
          const ownerName = contrib?.username || targetName;
          closeProfilePage({ syncUrl: false });
          onOpenPublicLibraryCb(lib, ownerName);
        });
        row.appendChild(btn);
      }
      els.profileLibrariesWrap.appendChild(row);
    }
  }

  // Collection mini stats (counting each miniature in multi-quantity entries as 1)
  if (els.profileStatsGrid) {
    let totalUnits = 0;
    let paintedUnits = 0;
    let lendableUnits = 0;
    for (const m of minis) {
      const qty = Math.max(1, Number.parseInt(m.quantity, 10) || 1);
      totalUnits += qty;
      if (Array.isArray(m.tags) && m.tags.includes('painted')) {
        paintedUnits += qty;
      }
      if (m.lendable !== false) {
        lendableUnits += qty;
      }
    }
    const paintedPct = totalUnits > 0 ? Math.round((paintedUnits / totalUnits) * 100) : 0;

    const makeStat = (label, value, sub) => {
      const card = document.createElement('div');
      card.className = 'stat-card';
      const l = document.createElement('span');
      l.className = 'stat-card-label';
      l.textContent = label;
      const v = document.createElement('strong');
      v.className = 'stat-card-value';
      v.textContent = value;
      card.appendChild(l);
      card.appendChild(v);
      if (sub) {
        const s = document.createElement('span');
        s.className = 'stat-card-sub';
        s.textContent = sub;
        card.appendChild(s);
      }
      return card;
    };

    els.profileStatsGrid.replaceChildren(
      makeStat(t('stats.miniatures'), String(totalUnits), tp('stats.uniqueEntries', minis.length)),
      makeStat(t('stats.painted'), `${paintedPct}%`, `${paintedUnits}/${totalUnits}`),
      makeStat(t('stats.available'), String(lendableUnits), '')
    );
  }

  // Full miniature grid
  if (els.profileMinisGrid) {
    els.profileMinisGrid.replaceChildren();
    if (minis.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'upload-hint';
      empty.textContent = t('profile.emptyMinis');
      els.profileMinisGrid.appendChild(empty);
    } else {
      for (const mini of minis) {
        els.profileMinisGrid.appendChild(buildProfileMiniCard(mini));
      }
    }
  }

  if (els.profileFilterOwnerBtn) {
    els.profileFilterOwnerBtn.classList.toggle('hidden', minis.length === 0);
  }
}

export function refreshProfilePageLanguage() {
  if (!isProfilePageOpen()) return;
  renderProfilePage();
}

export function openProfilePage(username, { historyMode = 'push' } = {}) {
  const clean = String(username ?? '').trim();
  if (!clean || !els.profilePage) return;
  activeProfileUsername = clean;
  els.compendiumView?.classList.add('hidden');
  els.forumPage?.classList.add('hidden');
  els.decorationsPreviewPage?.classList.add('hidden');
  els.profilePage.classList.remove('hidden');
  renderProfilePage();
  const targetKey = clean.toLowerCase();
  if (
    !getContributorProfileByName(clean) &&
    isModerator(state.profile) &&
    typeof store.getProfileByUsernameForModeration === 'function'
  ) {
    store
      .getProfileByUsernameForModeration(clean)
      .then((found) => {
        if (found) {
          moderatedProfileCache.set(targetKey, found);
          if (activeProfileUsername.toLowerCase() === targetKey) {
            renderProfilePage();
          }
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }
  if (state.serverSearchActive && typeof store.searchMiniatures === 'function') {
    ensureOwnerMiniaturesLoaded(clean)
      .then(() => {
        if (activeProfileUsername.toLowerCase() === clean.toLowerCase()) {
          renderProfilePage();
        }
      })
      .catch(() => {
        // Non-fatal; profile renders with loaded minis
      });
  }
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'profile', username: clean }, historyMode);
  }
  window.scrollTo?.({ top: 0, behavior: 'instant' });
}

export function closeProfilePage({ syncUrl = true } = {}) {
  activeProfileUsername = '';
  if (els.profilePage && !els.profilePage.classList.contains('hidden')) {
    els.profilePage.classList.add('hidden');
  }
  els.compendiumView?.classList.remove('hidden');
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireProfileEvents({
  onSelectMini = () => {},
  onFilterOwner = () => {},
  onEditProfile = () => {},
  onMessageUser = () => {},
  onOpenPublicLibrary = () => {},
  onFollowChanged = () => {},
} = {}) {
  onSelectMiniCb = onSelectMini;
  onFilterOwnerCb = onFilterOwner;
  onEditProfileCb = onEditProfile;
  onMessageUserCb = onMessageUser;
  onOpenPublicLibraryCb = onOpenPublicLibrary;
  onFollowChangedCb = onFollowChanged;
  if (!els.profilePage) return;

  els.profileBackBtn?.addEventListener('click', () => closeProfilePage());
  els.profileEditBtn?.addEventListener('click', () => onEditProfileCb());
  els.profileFollowBtn?.addEventListener('click', () => handleToggleFollow());
  els.profileMessageBtn?.addEventListener('click', () => {
    const contrib = getContributorProfileByName(activeProfileUsername);
    if (contrib?.id) onMessageUserCb(contrib.id);
  });
  els.profileShareBtn?.addEventListener('click', () => {
    if (!activeProfileUsername) return;
    copyShareUrl({ type: 'profile', username: activeProfileUsername }, t('profile.shareLabel'));
  });
  els.profileFilterOwnerBtn?.addEventListener('click', () => {
    const owner = activeProfileUsername;
    closeProfilePage({ syncUrl: false });
    if (owner) onFilterOwnerCb(owner);
  });
}
