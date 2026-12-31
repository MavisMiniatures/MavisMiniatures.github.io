import { computeContributorBadges, getEffectiveMiniatureLocation } from '../filters.js';
import { t, tp } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  copyShareUrl,
  els,
  getFallbackSvgUrl,
  resolveImageUrl,
  state,
  store,
  syncModalUrl,
} from '../state.js';

let onSelectMiniCb = () => {};
let onFilterOwnerCb = () => {};
let activeProfileUsername = '';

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

export function renderProfileModal() {
  if (!els.profileModal || !activeProfileUsername) return;
  const targetName = activeProfileUsername;
  const targetKey = targetName.trim().toLowerCase();
  const contrib = getContributorProfileByName(targetName);
  const minis = state.miniatures
    .filter(
      (m) =>
        String(m.owner ?? '')
          .trim()
          .toLowerCase() === targetKey
    )
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));

  if (els.profileModalTitle) {
    els.profileModalTitle.textContent = contrib?.username || targetName;
  }
  if (els.profileModalSubtitle) {
    const rawDate = String(contrib?.created_at ?? '');
    els.profileModalSubtitle.textContent = rawDate
      ? t('profile.subtitleWithDate', { date: rawDate.slice(0, 10) })
      : t('profile.subtitleDefault');
  }

  // Location & exchange preferences
  if (els.profileLocationBox) {
    els.profileLocationBox.replaceChildren();
    const loc = getEffectiveMiniatureLocation(
      { owner: contrib?.username || targetName },
      state.contributorsByName
    );
    const hasLoc = Boolean(loc.label || loc.pickupHubs || loc.exchangePreferences.length > 0);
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

  // Hobby Badges
  if (els.profileBadgesWrap) {
    els.profileBadgesWrap.replaceChildren();
    const badges = computeContributorBadges(minis, contrib);
    els.profileBadgesWrap.classList.toggle('hidden', badges.length === 0);
    if (badges.length > 0) {
      const heading = document.createElement('h3');
      heading.className = 'account-section-title';
      heading.textContent = t('profile.badgesHeading');
      els.profileBadgesWrap.appendChild(heading);

      const row = document.createElement('div');
      row.className = 'profile-pills-row';
      for (const badgeId of badges) {
        const pill = document.createElement('span');
        pill.className = 'hobby-badge';
        pill.title = t(`profile.badges.${badgeId}.desc`);
        pill.textContent = `🏅 ${t(`profile.badges.${badgeId}.label`)}`;
        row.appendChild(pill);
      }
      els.profileBadgesWrap.appendChild(row);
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

  // Collection mini stats
  if (els.profileStatsGrid) {
    const totalUnits = minis.reduce(
      (sum, m) => sum + Math.max(1, Number.parseInt(m.quantity, 10) || 1),
      0
    );
    const paintedCount = minis.filter((m) =>
      Array.isArray(m.tags) ? m.tags.includes('painted') : false
    ).length;
    const lendableCount = minis.filter((m) => m.lendable !== false).length;
    const paintedPct = minis.length > 0 ? Math.round((paintedCount / minis.length) * 100) : 0;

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
      makeStat(t('stats.miniatures'), String(minis.length), tp('stats.totalMinis', totalUnits)),
      makeStat(t('stats.painted'), `${paintedPct}%`, `${paintedCount}/${minis.length}`),
      makeStat(t('stats.available'), String(lendableCount), '')
    );
  }

  // Miniature preview grid
  if (els.profileMinisGrid) {
    els.profileMinisGrid.replaceChildren();
    if (minis.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'upload-hint';
      empty.textContent = t('profile.emptyMinis');
      els.profileMinisGrid.appendChild(empty);
    } else {
      for (const mini of minis.slice(0, 12)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'profile-mini-thumb';
        btn.title = mini.name;
        btn.addEventListener('click', () => {
          closeProfileModal({ syncUrl: false });
          onSelectMiniCb(mini);
        });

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

        const caption = document.createElement('span');
        caption.className = 'profile-mini-name';
        caption.textContent = mini.name;

        btn.appendChild(img);
        btn.appendChild(caption);
        els.profileMinisGrid.appendChild(btn);
      }
    }
  }

  if (els.profileFilterOwnerBtn) {
    els.profileFilterOwnerBtn.classList.toggle('hidden', minis.length === 0);
  }
}

export function refreshProfileModalLanguage() {
  if (!els.profileModal || els.profileModal.classList.contains('hidden')) return;
  renderProfileModal();
}

export function openProfileModal(username, { historyMode = 'push' } = {}) {
  const clean = String(username ?? '').trim();
  if (!clean || !els.profileModal) return;
  activeProfileUsername = clean;
  renderProfileModal();
  els.profileModal.classList.remove('hidden');
  activateModal(els.profileModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'profile', username: clean }, historyMode);
  }
}

export function closeProfileModal({ syncUrl = true } = {}) {
  activeProfileUsername = '';
  if (els.profileModal && !els.profileModal.classList.contains('hidden')) {
    els.profileModal.classList.add('hidden');
    deactivateModal(els.profileModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireProfileEvents({ onSelectMini = () => {}, onFilterOwner = () => {} } = {}) {
  onSelectMiniCb = onSelectMini;
  onFilterOwnerCb = onFilterOwner;
  if (!els.profileModal) return;

  els.profileCloseBtn?.addEventListener('click', () => closeProfileModal());
  els.profileShareBtn?.addEventListener('click', () => {
    if (!activeProfileUsername) return;
    copyShareUrl({ type: 'profile', username: activeProfileUsername }, t('profile.shareLabel'));
  });
  els.profileModal.addEventListener('click', (e) => {
    if (e.target === els.profileModal) closeProfileModal();
  });
  els.profileFilterOwnerBtn?.addEventListener('click', () => {
    const owner = activeProfileUsername;
    closeProfileModal({ syncUrl: false });
    if (owner) onFilterOwnerCb(owner);
  });
}
