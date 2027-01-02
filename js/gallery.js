import { renderFramedAvatar } from './avatar.js';
import { createWinnerBadgeElement } from './badges.js';
import { CONFIG } from './config.js';
import { getMiniatureCardDecorations } from './decorations.js';
import {
  canRequestBorrow,
  collectFacets,
  computeCollectionStats,
  describeAvailability,
  expandLocalizedSearchQuery,
  filterMiniatures,
  getEffectiveMiniatureLocation,
  getMiniatureAvailability,
  getMiniatureImages,
  getPaginationRange,
  isMyMiniaturesFilterActive,
  normalizeTag,
  paginateItems,
  parseFilterParams,
  partitionOwnerFacets,
} from './filters.js';
import { t, tp, translateCreatureType, translateSize } from './i18n.js';
import { collectCommunityGameStores, collectCommunityPlaces } from './locations.js';
import { getBorrowBagQuantity } from './modals/borrow-bag.js';
import {
  els,
  findMiniatureById,
  getFallbackSvgUrl,
  rememberMiniatures,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncFilterUrl,
} from './state.js';
import {
  createUsernameSymbolElement,
  resolveActiveUsernameSymbol,
  resolveProfileForUsername,
} from './username-symbols.js';

const SEARCH_DEBOUNCE_MS = 180;
const STATS_OPEN_PREF_KEY = 'mavis_stats_bar_open_v1';

let onSelectMiniCb = () => {};
let onUpdateDetailNavCb = () => {};
let onRefreshLoansCb = () => {};
let onToggleBagCb = () => {};
let onToggleFavouriteCb = () => {};
let onOpenLibrariesCb = () => {};
let onShareActiveLibraryCb = () => {};
let onClearSharedLibraryCb = () => {};
let onOpenProfileCb = () => {};
let searchDebounceTimer = null;
let gallerySearchSeq = 0;
let lastFacets = { owners: [], tags: [], creatureTypes: [], sizes: [], systems: [], locations: [] };

function loadStatsOpenPref() {
  try {
    return localStorage.getItem(STATS_OPEN_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveStatsOpenPref(open) {
  try {
    localStorage.setItem(STATS_OPEN_PREF_KEY, open ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function cancelPendingSearch() {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
}

function buildSkeletonCard() {
  const card = document.createElement('article');
  card.className = 'mini-card skeleton-card';
  card.setAttribute('aria-hidden', 'true');

  const topBar = document.createElement('span');
  topBar.className = 'orange-border';
  card.appendChild(topBar);

  const media = document.createElement('div');
  media.className = 'mini-card-media skeleton-shimmer';
  card.appendChild(media);

  const body = document.createElement('div');
  body.className = 'mini-card-body';

  const title = document.createElement('div');
  title.className = 'skeleton-shimmer skeleton-line skeleton-line-title';
  body.appendChild(title);

  const sub = document.createElement('div');
  sub.className = 'skeleton-shimmer skeleton-line skeleton-line-sub';
  body.appendChild(sub);

  body.appendChild(createTaperedDivider());

  const ownerRow = document.createElement('div');
  ownerRow.className = 'skeleton-pill-row';
  const ownerPill = document.createElement('div');
  ownerPill.className = 'skeleton-shimmer skeleton-pill skeleton-pill-wide';
  const availPill = document.createElement('div');
  availPill.className = 'skeleton-shimmer skeleton-pill';
  ownerRow.appendChild(ownerPill);
  ownerRow.appendChild(availPill);
  body.appendChild(ownerRow);

  const tagRow = document.createElement('div');
  tagRow.className = 'skeleton-pill-row';
  for (let i = 0; i < 2; i++) {
    const pill = document.createElement('div');
    pill.className = 'skeleton-shimmer skeleton-pill';
    tagRow.appendChild(pill);
  }
  body.appendChild(tagRow);

  card.appendChild(body);

  const bottomBar = document.createElement('span');
  bottomBar.className = 'orange-border';
  card.appendChild(bottomBar);

  return card;
}

export function renderLoadingSkeletons(count = 8) {
  els.emptyState.classList.add('hidden');
  els.paginationBarTop?.classList.add('hidden');
  els.paginationBarBottom?.classList.add('hidden');
  els.galleryGrid.setAttribute('aria-busy', 'true');
  els.galleryGrid.replaceChildren();
  for (let i = 0; i < count; i++) {
    els.galleryGrid.appendChild(buildSkeletonCard());
  }
}

export function clearLoadingSkeletons() {
  els.galleryGrid.removeAttribute('aria-busy');
  els.galleryGrid.replaceChildren();
}

export function applyFiltersFromUrl(search = window.location.search) {
  cancelPendingSearch();
  const { filters, page } = parseFilterParams(search);
  state.filters.query = filters.query;
  state.filters.owners = filters.owners;
  state.filters.creatureType = filters.creatureType;
  state.filters.size = filters.size;
  state.filters.system = filters.system;
  state.filters.location = String(filters.location ?? '');
  state.filters.availability = filters.availability;
  state.filters.visibility = String(filters.visibility ?? '');
  state.filters.tags = filters.tags;
  state.filters.tagMode = filters.tagMode;
  state.filters.sortBy = filters.sortBy;
  state.filters.favouritesOnly = Boolean(filters.favouritesOnly);
  state.filters.libraryId = String(filters.libraryId ?? '');
  state.currentPage = page;

  state.ownerAutocompleteOpen = false;
  state.ownerAutocompleteDirty = false;
  state.ownerAutocompleteQuery = '';
  state.ownerAutocompleteHighlight = -1;

  els.searchInput.value = filters.query;
  els.typeSelect.value = filters.creatureType;
  els.sizeSelect.value = filters.size;
  els.systemSelect.value = filters.system;
  if (els.locationSelect) els.locationSelect.value = filters.location || '';
  if (els.visibilitySelect) els.visibilitySelect.value = filters.visibility || '';
  els.availabilitySelect.value = filters.availability;
  els.sortSelect.value = filters.sortBy;
}

function hasActiveFilters() {
  const f = state.filters;
  return Boolean(
    f.query.trim() ||
    f.owners.length > 0 ||
    f.creatureType ||
    f.size ||
    f.system ||
    f.location ||
    f.availability ||
    f.visibility ||
    f.tags.length > 0 ||
    f.favouritesOnly ||
    f.libraryId ||
    state.sharedLibrary
  );
}

function selectOwnerOption(ownerValue) {
  const clean = String(ownerValue ?? '').trim();
  state.filters.owners = clean ? [clean] : [];
  state.ownerAutocompleteOpen = false;
  state.ownerAutocompleteDirty = false;
  state.ownerAutocompleteQuery = '';
  state.ownerAutocompleteHighlight = -1;
  state.currentPage = 1;
  render();
}

function toggleTagFilter(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return;
  const idx = state.filters.tags.indexOf(norm);
  if (idx >= 0) {
    state.filters.tags.splice(idx, 1);
  } else {
    state.filters.tags.push(norm);
  }
  state.currentPage = 1;
  render();
}

export function clearAllFilters() {
  cancelPendingSearch();
  state.filters.query = '';
  state.filters.owners = [];
  state.filters.creatureType = '';
  state.filters.size = '';
  state.filters.system = '';
  state.filters.location = '';
  state.filters.availability = '';
  state.filters.visibility = '';
  state.filters.tags = [];
  state.filters.tagMode = 'and';
  state.filters.sortBy = 'name-asc';
  state.filters.favouritesOnly = false;
  state.filters.libraryId = '';
  if (state.sharedLibrary) {
    onClearSharedLibraryCb({ render: false });
  }
  state.ownerAutocompleteOpen = false;
  state.ownerAutocompleteDirty = false;
  state.ownerAutocompleteQuery = '';
  state.ownerAutocompleteHighlight = -1;
  state.tagSearch = '';
  state.currentPage = 1;
  els.searchInput.value = '';
  els.typeSelect.value = '';
  els.sizeSelect.value = '';
  els.systemSelect.value = '';
  if (els.locationSelect) els.locationSelect.value = '';
  if (els.visibilitySelect) els.visibilitySelect.value = '';
  els.availabilitySelect.value = '';
  els.sortSelect.value = 'name-asc';
  els.ownerFilterInput.value = '';
  els.tagFilterSearch.value = '';
  render();
}

function getOwnerAutocompleteOptions(facets) {
  const query = state.ownerAutocompleteDirty
    ? state.ownerAutocompleteQuery.trim().toLowerCase()
    : '';
  const options = [];

  const allOwnersLabel = t('filters.allOwnersOption');
  if (!query || 'all owners'.includes(query) || allOwnersLabel.toLowerCase().includes(query)) {
    options.push({
      value: '',
      label: allOwnersLabel,
      count: query
        ? null
        : state.serverSearchActive
          ? state.serverTotalCount
          : state.miniatures.length,
    });
  }

  const { followed, others } = partitionOwnerFacets(
    facets.owners,
    state.followedUserIds,
    state.contributorsByName
  );
  const matchingFollowed = followed.filter(
    (item) => !query || item.value.toLowerCase().includes(query)
  );
  const matchingOthers = others.filter(
    (item) => !query || item.value.toLowerCase().includes(query)
  );

  for (const item of matchingFollowed) {
    options.push({
      value: item.value,
      label: item.value,
      count: item.count,
      dividerBefore: false,
    });
  }

  matchingOthers.forEach((item, idx) => {
    options.push({
      value: item.value,
      label: item.value,
      count: item.count,
      dividerBefore: idx === 0 && matchingFollowed.length > 0,
    });
  });

  return options;
}

function renderOwnerAutocompleteList(facets) {
  if (!els.ownerAutocompleteList || !els.ownerFilterInput) return;
  const options = getOwnerAutocompleteOptions(facets);
  if (state.ownerAutocompleteHighlight >= options.length) {
    state.ownerAutocompleteHighlight = options.length - 1;
  }

  els.ownerAutocompleteList.replaceChildren();
  const isOpen = Boolean(state.ownerAutocompleteOpen && state.filtersSectionOpen);

  if (options.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'autocomplete-empty';
    empty.setAttribute('role', 'presentation');
    empty.textContent = t('filters.noMatchingOwners');
    els.ownerAutocompleteList.appendChild(empty);
  } else {
    const selectedSet = new Set(state.filters.owners.map((o) => o.toLowerCase()));
    options.forEach((opt, idx) => {
      if (opt.dividerBefore) {
        const divider = document.createElement('li');
        divider.className = 'autocomplete-divider';
        divider.setAttribute('role', 'separator');
        divider.setAttribute('aria-hidden', 'true');
        els.ownerAutocompleteList.appendChild(divider);
      }

      const li = document.createElement('li');
      const isSelected =
        opt.value === '' ? selectedSet.size === 0 : selectedSet.has(opt.value.toLowerCase());
      const isHighlighted = idx === state.ownerAutocompleteHighlight;
      li.id = `owner-opt-${idx}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(isSelected));
      li.className = [
        'autocomplete-option',
        isSelected ? 'is-selected' : '',
        isHighlighted ? 'is-highlighted' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const labelSpan = document.createElement('span');
      labelSpan.textContent = opt.label;
      li.appendChild(labelSpan);

      if (opt.count !== null) {
        const countSpan = document.createElement('span');
        countSpan.className = 'autocomplete-option-count';
        countSpan.textContent = `(${opt.count})`;
        li.appendChild(countSpan);
      }

      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        selectOwnerOption(opt.value);
      });

      els.ownerAutocompleteList.appendChild(li);
    });
  }

  els.ownerAutocompleteList.classList.toggle('hidden', !isOpen);
  els.ownerFilterInput.setAttribute('aria-expanded', String(isOpen));
  if (
    isOpen &&
    state.ownerAutocompleteHighlight >= 0 &&
    options[state.ownerAutocompleteHighlight]
  ) {
    const activeId = `owner-opt-${state.ownerAutocompleteHighlight}`;
    els.ownerFilterInput.setAttribute('aria-activedescendant', activeId);
    const activeEl = document.getElementById(activeId);
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  } else {
    els.ownerFilterInput.removeAttribute('aria-activedescendant');
  }
}

function renderFiltersFacet(facets) {
  els.filtersSectionToggle.setAttribute('aria-expanded', String(state.filtersSectionOpen));
  els.filtersToggleChevron.textContent = state.filtersSectionOpen ? '▾' : '▸';
  els.filtersSectionBody.classList.toggle('hidden', !state.filtersSectionOpen);

  const activeFiltersCount =
    state.filters.owners.length +
    (state.filters.availability ? 1 : 0) +
    (state.filters.visibility ? 1 : 0) +
    (state.filters.system ? 1 : 0) +
    (state.filters.location ? 1 : 0);
  els.filtersActiveBadge.textContent = t('filters.activeCount', { count: activeFiltersCount });
  els.filtersActiveBadge.classList.toggle('hidden', activeFiltersCount === 0);

  if (els.locationSelect) {
    const prevVal = state.filters.location || '';
    els.locationSelect.replaceChildren();
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = t('filters.allLocations');
    els.locationSelect.appendChild(defaultOpt);
    const seenLocs = new Set();
    for (const item of facets.locations || []) {
      seenLocs.add(item.value);
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = `${item.value} (${item.count})`;
      els.locationSelect.appendChild(opt);
    }
    if (prevVal && !seenLocs.has(prevVal)) {
      const opt = document.createElement('option');
      opt.value = prevVal;
      opt.textContent = prevVal;
      els.locationSelect.appendChild(opt);
    }
    els.locationSelect.value = prevVal;
  }

  if (!state.ownerAutocompleteDirty) {
    els.ownerFilterInput.value = state.filters.owners.join(', ');
  }

  const showClear = state.filters.owners.length > 0 || Boolean(els.ownerFilterInput.value.trim());
  els.ownerFilterClearBtn.classList.toggle('hidden', !showClear);

  renderOwnerAutocompleteList(facets);
}

function renderTagFacet(facets) {
  els.tagChips.replaceChildren();
  const tagQuery = state.tagSearch.trim().toLowerCase();
  const visibleTags = facets.tags.filter((item) =>
    tagQuery ? item.value.includes(tagQuery) : true
  );

  if (visibleTags.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'upload-hint';
    empty.textContent = facets.tags.length ? t('filters.noMatchingTags') : t('filters.noTagsYet');
    els.tagChips.appendChild(empty);
  } else {
    for (const item of visibleTags) {
      const active = state.filters.tags.includes(item.value);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = active ? 'filter-chip active' : 'filter-chip';
      btn.setAttribute('aria-pressed', String(active));
      btn.addEventListener('click', () => toggleTagFilter(item.value));

      const label = document.createElement('span');
      label.textContent = item.value;
      const count = document.createElement('span');
      count.className = 'chip-count';
      count.textContent = `(${item.count})`;

      btn.appendChild(label);
      btn.appendChild(count);
      els.tagChips.appendChild(btn);
    }
  }

  els.tagSectionToggle.setAttribute('aria-expanded', String(state.tagSectionOpen));
  els.tagToggleChevron.textContent = state.tagSectionOpen ? '▾' : '▸';
  els.tagSectionBody.classList.toggle('hidden', !state.tagSectionOpen);
  els.tagTotalCount.textContent = `(${facets.tags.length})`;

  const activeTagCount = state.filters.tags.length;
  els.tagActiveBadge.textContent = t('filters.activeCount', { count: activeTagCount });
  els.tagActiveBadge.classList.toggle('hidden', activeTagCount === 0);

  els.tagModeAnd.classList.toggle('active', state.filters.tagMode === 'and');
  els.tagModeOr.classList.toggle('active', state.filters.tagMode === 'or');
}

function renderFacets(facets) {
  renderFiltersFacet(facets);
  renderTagFacet(facets);

  els.ownerSuggestions.replaceChildren();
  for (const item of facets.owners) {
    const opt = document.createElement('option');
    opt.value = item.value;
    els.ownerSuggestions.appendChild(opt);
  }

  if (els.locationOverrideSuggestions) {
    els.locationOverrideSuggestions.replaceChildren();
    const seen = new Set();
    const candidates = [
      ...collectCommunityPlaces(state.contributorsByName).map((p) => p.label),
      ...collectCommunityGameStores(state.contributorsByName),
    ];
    for (const val of candidates) {
      const clean = String(val ?? '').trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      const opt = document.createElement('option');
      opt.value = clean;
      els.locationOverrideSuggestions.appendChild(opt);
    }
  }
}

function createTaperedDivider() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'tapered-rule');
  svg.setAttribute('viewBox', '0 0 400 5');
  svg.setAttribute('preserveAspectRatio', 'none');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('points', '0,0 400,2.5 0,5');
  svg.appendChild(poly);
  return svg;
}

function buildAvailabilityPill(avail) {
  const info = describeAvailability(avail);
  const pill = document.createElement('span');
  pill.className = `avail-pill ${info.cls}`;
  pill.textContent = info.text;
  return pill;
}

function buildMiniatureCard(mini) {
  const card = document.createElement('article');
  card.className = mini.is_active === false ? 'mini-card is-deactivated' : 'mini-card';
  const decor = getMiniatureCardDecorations(mini, state.contributorsByName);
  if (decor.showDecorations && decor.profileTheme) {
    card.setAttribute('data-profile-theme', decor.profileTheme);
  }
  if (decor.showDecorations && decor.profileBackdrop) {
    card.setAttribute('data-backdrop', decor.profileBackdrop);
    if (decor.profileBackdropImageUrl) {
      card.classList.add('has-backdrop-image');
      card.style.setProperty('--profile-backdrop-image', `url("${decor.profileBackdropImageUrl}")`);
    }
  }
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
  const isFav = state.favouriteIds instanceof Set && state.favouriteIds.has(mini.id);
  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = isFav ? 'card-fav-btn active' : 'card-fav-btn';
  favBtn.textContent = isFav ? '★' : '☆';
  favBtn.setAttribute('aria-pressed', String(isFav));
  favBtn.setAttribute(
    'aria-label',
    isFav
      ? t('gallery.removeFavouriteAria', { name: mini.name })
      : t('gallery.addFavouriteAria', { name: mini.name })
  );
  favBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onToggleFavouriteCb(mini);
  });
  media.appendChild(favBtn);

  if (mini.quantity > 1) {
    const qty = document.createElement('span');
    qty.className = 'qty-badge';
    qty.textContent = `×${mini.quantity}`;
    media.appendChild(qty);
  }
  if (mini.is_active === false) {
    const decBadge = document.createElement('span');
    decBadge.className = 'deactivated-badge';
    decBadge.textContent = t('detail.deactivatedBadge');
    media.appendChild(decBadge);
  }
  const imageCount = getMiniatureImages(mini).length;
  if (imageCount > 1) {
    const imgCountBadge = document.createElement('span');
    imgCountBadge.className =
      mini.is_active === false ? 'multi-image-badge has-deactivated' : 'multi-image-badge';
    imgCountBadge.textContent = `1/${imageCount}`;
    imgCountBadge.title = t('gallery.multiImageTitle', { count: imageCount });
    imgCountBadge.setAttribute('aria-label', t('gallery.multiImageTitle', { count: imageCount }));
    media.appendChild(imgCountBadge);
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

  const title = document.createElement('h3');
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

  body.appendChild(createTaperedDivider());

  const ownerRow = document.createElement('div');
  ownerRow.className = 'mini-card-owner-row';
  const ownerBadge = document.createElement('button');
  ownerBadge.type = 'button';
  ownerBadge.className = 'owner-badge';
  const ownerName = mini.owner || t('common.unknown');
  const ownerAvatarEl = document.createElement('span');
  const ownerProfile = decor.ownerProfile;
  const avatarMini = ownerProfile?.avatar_miniature_id
    ? findMiniatureById(ownerProfile.avatar_miniature_id)
    : null;
  const ownerAvatarUrl = ownerProfile?.avatar_url
    ? resolveImageUrl(ownerProfile.avatar_url)
    : avatarMini
      ? resolveImageUrl(avatarMini.thumbnail_url || avatarMini.image_url)
      : '';
  renderFramedAvatar(ownerAvatarEl, {
    imageUrl: ownerAvatarUrl,
    initials: String(ownerName).trim().slice(0, 2).toUpperCase() || 'MM',
    alt: '',
    frameId: decor.avatarFrame,
    baseClass: 'card-owner-avatar-wrap',
  });
  ownerBadge.appendChild(ownerAvatarEl);
  const ownerText = document.createElement('span');
  ownerText.className = 'owner-badge-name';
  ownerText.textContent = ownerName;
  ownerBadge.appendChild(ownerText);
  if (mini.owner) {
    const resolvedOwnerProfile = resolveProfileForUsername(mini.owner, {
      contributorsByName: state.contributorsByName,
      currentProfile: state.profile,
      explicitProfile: ownerProfile,
    });
    const ownerMinis = state.serverSearchActive
      ? []
      : state.miniatures.filter(
          (m) =>
            m &&
            m.is_active !== false &&
            String(m.owner ?? '')
              .trim()
              .toLowerCase() === String(mini.owner).trim().toLowerCase()
        );
    const ownerSymbol = resolveActiveUsernameSymbol(resolvedOwnerProfile, ownerMinis);
    if (ownerSymbol) {
      ownerBadge.appendChild(createUsernameSymbolElement(ownerSymbol));
    }
  }
  const ownerAria = t('detail.viewProfileAria', { name: ownerName });
  ownerBadge.setAttribute('aria-label', ownerAria);
  ownerBadge.title = ownerAria;
  ownerBadge.addEventListener('click', (e) => {
    e.stopPropagation();
    if (mini.owner) onOpenProfileCb(mini.owner);
  });
  ownerRow.appendChild(ownerBadge);
  const avail = getMiniatureAvailability(mini, state.availability);
  ownerRow.appendChild(buildAvailabilityPill(avail));
  body.appendChild(ownerRow);

  const effectiveLoc = getEffectiveMiniatureLocation(mini, state.contributorsByName);
  if (effectiveLoc.label) {
    const locLine = document.createElement('p');
    locLine.className = 'card-location-line';
    locLine.textContent = `📍 ${effectiveLoc.label}`;
    body.appendChild(locLine);
  }

  if (canRequestBorrow(mini, state.profile, avail)) {
    const queuedQty = getBorrowBagQuantity(mini.id);
    const bagBtn = document.createElement('button');
    bagBtn.type = 'button';
    bagBtn.className = queuedQty > 0 ? 'card-bag-btn in-bag' : 'card-bag-btn';
    bagBtn.textContent =
      queuedQty > 0 ? t('gallery.inBagShort', { qty: queuedQty }) : t('gallery.addToBagShort');
    bagBtn.setAttribute(
      'aria-label',
      queuedQty > 0
        ? t('gallery.inBagAria', { name: mini.name, qty: queuedQty })
        : t('gallery.addToBagAria', { name: mini.name })
    );
    bagBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleBagCb(mini);
    });
    body.appendChild(bagBtn);
  }

  const tagsWrap = document.createElement('div');
  tagsWrap.className = 'mini-card-tags';
  for (const tag of mini.tags) {
    const active = state.filters.tags.includes(normalizeTag(tag));
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = active ? 'tag-pill active' : 'tag-pill';
    pill.setAttribute('aria-pressed', String(active));
    pill.textContent = tag;
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTagFilter(tag);
    });
    tagsWrap.appendChild(pill);
  }
  body.appendChild(tagsWrap);
  card.appendChild(body);

  const bottomBar = document.createElement('span');
  bottomBar.className = 'orange-border';
  card.appendChild(bottomBar);

  return card;
}

function goToPage(page, { scrollToTop = true } = {}) {
  state.currentPage = page;
  render();
  if (scrollToTop && els.resultsSummary && els.resultsSummary.getBoundingClientRect().top < 0) {
    els.resultsSummary.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderPaginationBar(container, pageInfo) {
  if (!container) return;
  container.replaceChildren();
  if (pageInfo.totalPages <= 1) {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'pagination-btn';
  prevBtn.textContent = t('gallery.prevPage');
  prevBtn.disabled = !pageInfo.hasPrev;
  prevBtn.setAttribute('aria-label', t('gallery.prevPageAria'));
  prevBtn.addEventListener('click', () => goToPage(pageInfo.currentPage - 1));
  container.appendChild(prevBtn);

  for (const entry of getPaginationRange(pageInfo.currentPage, pageInfo.totalPages)) {
    if (entry === '...') {
      const ellipsis = document.createElement('span');
      ellipsis.className = 'pagination-ellipsis';
      ellipsis.setAttribute('aria-hidden', 'true');
      ellipsis.textContent = '…';
      container.appendChild(ellipsis);
      continue;
    }

    const pageBtn = document.createElement('button');
    pageBtn.type = 'button';
    pageBtn.className = entry === pageInfo.currentPage ? 'pagination-btn active' : 'pagination-btn';
    pageBtn.textContent = String(entry);
    pageBtn.setAttribute('aria-label', t('gallery.pageAria', { page: entry }));
    if (entry === pageInfo.currentPage) {
      pageBtn.setAttribute('aria-current', 'page');
    }
    pageBtn.addEventListener('click', () => goToPage(entry));
    container.appendChild(pageBtn);
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'pagination-btn';
  nextBtn.textContent = t('gallery.nextPage');
  nextBtn.disabled = !pageInfo.hasNext;
  nextBtn.setAttribute('aria-label', t('gallery.nextPageAria'));
  nextBtn.addEventListener('click', () => goToPage(pageInfo.currentPage + 1));
  container.appendChild(nextBtn);
}

function buildStatCard({ label, value, sub, onClick = null, active = false }) {
  const el = document.createElement(onClick ? 'button' : 'div');
  if (onClick) {
    el.type = 'button';
    el.addEventListener('click', onClick);
  }
  el.className = active
    ? 'stat-card stat-card-interactive active'
    : onClick
      ? 'stat-card stat-card-interactive'
      : 'stat-card';

  const labelEl = document.createElement('span');
  labelEl.className = 'stat-card-label';
  labelEl.textContent = label;
  el.appendChild(labelEl);

  const valueEl = document.createElement('strong');
  valueEl.className = 'stat-card-value';
  valueEl.textContent = value;
  el.appendChild(valueEl);

  if (sub) {
    const subEl = document.createElement('span');
    subEl.className = 'stat-card-sub';
    subEl.textContent = sub;
    el.appendChild(subEl);
  }

  return el;
}

function renderMyMiniaturesButton(stats) {
  if (!els.myMinisFilterBtn) return;
  const hasProfile = Boolean(state.user && state.profile?.username);
  els.myMinisFilterBtn.classList.toggle('hidden', !hasProfile);
  if (!hasProfile) return;

  const active = isMyMiniaturesFilterActive(state.filters, state.profile);
  els.myMinisFilterBtn.classList.toggle('active', active);
  els.myMinisFilterBtn.setAttribute('aria-pressed', String(active));
  els.myMinisFilterBtn.textContent = t('gallery.myMiniaturesCount', { count: stats.myMiniCount });
}

function renderCollectionStatsBar(stats, isMyScope) {
  if (!els.collectionStatsBar || !els.statsToggleBtn) return;
  els.statsToggleBtn.setAttribute('aria-expanded', String(state.statsBarOpen));
  els.statsToggleBtn.textContent = state.statsBarOpen
    ? t('gallery.statsOpen')
    : t('gallery.statsClosed');
  els.collectionStatsBar.classList.toggle('hidden', !state.statsBarOpen);
  if (!state.statsBarOpen) return;

  const scopeLabel = isMyScope ? t('stats.myMiniatures') : t('stats.miniatures');
  const paintedActive = state.filters.tags.includes('painted');
  const availableActive = state.filters.availability === 'available';
  const borrowedActive = state.filters.availability === 'borrowed';

  const loanSubParts = [tp('stats.unitsOut', stats.borrowedUnits)];
  if (stats.myPendingIncomingCount > 0) {
    loanSubParts.push(t('stats.pendingCount', { count: stats.myPendingIncomingCount }));
  }

  els.collectionStatsBar.replaceChildren(
    buildStatCard({
      label: scopeLabel,
      value: String(stats.totalUnits),
      sub: tp('stats.uniqueEntries', stats.uniqueCount),
    }),
    buildStatCard({
      label: t('stats.painted'),
      value: `${stats.paintedPercent}%`,
      sub: t('stats.paintedSub', { painted: stats.paintedCount, total: stats.totalUnits }),
      active: paintedActive,
      onClick: () => toggleTagFilter('painted'),
    }),
    buildStatCard({
      label: t('stats.available'),
      value: String(stats.availableCount),
      sub: t('stats.displayOnlySub', { count: stats.displayOnlyCount }),
      active: availableActive,
      onClick: () => {
        state.filters.availability = state.filters.availability === 'available' ? '' : 'available';
        els.availabilitySelect.value = state.filters.availability;
        state.currentPage = 1;
        render();
      },
    }),
    buildStatCard({
      label: t('stats.activeLoans'),
      value: String(stats.borrowedUnits),
      sub: loanSubParts.join(' • '),
      active: borrowedActive,
      onClick: () => {
        state.filters.availability = state.filters.availability === 'borrowed' ? '' : 'borrowed';
        els.availabilitySelect.value = state.filters.availability;
        state.currentPage = 1;
        render();
      },
    })
  );
}

export function computeScopedIdsForServer() {
  let idList = null;
  if (state.filters.favouritesOnly) {
    idList = state.favouriteIds instanceof Set ? Array.from(state.favouriteIds) : [];
  }
  if (state.filters.libraryId) {
    const lib = state.libraries.find((l) => l.id === state.filters.libraryId);
    const rawLibIds = lib?.miniatureIds ?? lib?.miniature_ids;
    const libIds = Array.isArray(rawLibIds) ? rawLibIds : [];
    idList = idList === null ? [...libIds] : idList.filter((id) => libIds.includes(id));
  }
  const rawSharedIds = state.sharedLibrary?.miniatureIds ?? state.sharedLibrary?.miniature_ids;
  if (state.sharedLibrary && Array.isArray(rawSharedIds)) {
    const sharedSet = new Set(rawSharedIds);
    idList = idList === null ? [...rawSharedIds] : idList.filter((id) => sharedSet.has(id));
  }
  return idList;
}

function enrichServerStats(rawStats) {
  const base = rawStats || {
    uniqueCount: 0,
    totalUnits: 0,
    paintedCount: 0,
    paintedPercent: 0,
    lendableCount: 0,
    displayOnlyCount: 0,
    availableCount: 0,
    borrowedCount: 0,
    borrowedUnits: 0,
  };
  const ownerKey = String(state.profile?.username ?? '')
    .trim()
    .toLowerCase();
  const ownerFacet = ownerKey
    ? state.serverFacets?.owners?.find(
        (o) =>
          String(o.value ?? '')
            .trim()
            .toLowerCase() === ownerKey
      )
    : null;
  return {
    ...base,
    myMiniCount: ownerFacet ? (ownerFacet.unit_count ?? ownerFacet.count ?? 0) : 0,
    myPendingIncomingCount: ownerKey
      ? state.loans.filter(
          (l) =>
            l.status === 'pending' &&
            String(l.owner_name ?? '')
              .trim()
              .toLowerCase() === ownerKey
        ).length
      : 0,
  };
}

export function applyServerSearchResult(res, { syncUrl = true } = {}) {
  rememberMiniatures(res.items);
  state.serverFilteredCount = res.totalCount;
  state.serverTotalPages = res.totalPages;
  state.serverFilteredStats = res.stats || state.serverFacets?.stats || null;
  const startItem = res.totalCount === 0 ? 0 : (res.page - 1) * res.pageSize + 1;
  const endItem = Math.min(res.totalCount, res.page * res.pageSize);
  const pageInfo = {
    items: res.items,
    currentPage: res.page,
    totalPages: res.totalPages,
    totalItems: res.totalCount,
    startItem,
    endItem,
    hasPrev: res.page > 1,
    hasNext: res.page < res.totalPages,
  };
  const totalAll = Math.max(state.serverTotalCount || 0, res.totalCount);
  const isMyScope = isMyMiniaturesFilterActive(state.filters, state.profile);
  renderCollectionStatsBar(enrichServerStats(state.serverFilteredStats), isMyScope);
  applyGalleryPageOutput(res.items, res.totalCount, totalAll, pageInfo);
  if (syncUrl && state.dataLoaded) {
    syncFilterUrl(state.filters, pageInfo.currentPage, 'replace');
  }
}

function applyGalleryPageOutput(items, totalFiltered, totalAll, pageInfo) {
  state.currentPage = pageInfo.currentPage;
  state.visibleMiniatures = items;

  if (pageInfo.totalPages > 1) {
    if (totalFiltered !== totalAll) {
      els.resultsSummary.textContent = t('gallery.resultsPagedFiltered', {
        start: pageInfo.startItem,
        end: pageInfo.endItem,
        filtered: totalFiltered,
        total: totalAll,
        page: pageInfo.currentPage,
        totalPages: pageInfo.totalPages,
      });
    } else {
      els.resultsSummary.textContent = t('gallery.resultsPaged', {
        start: pageInfo.startItem,
        end: pageInfo.endItem,
        total: totalAll,
        page: pageInfo.currentPage,
        totalPages: pageInfo.totalPages,
      });
    }
  } else {
    els.resultsSummary.textContent = t('gallery.resultsSimple', {
      filtered: totalFiltered,
      total: totalAll,
    });
  }
  els.clearFiltersBtn.classList.toggle('hidden', !hasActiveFilters());

  els.galleryGrid.replaceChildren();
  if (totalFiltered === 0) {
    els.emptyState.classList.remove('hidden');
  } else {
    els.emptyState.classList.add('hidden');
    for (const mini of items) {
      els.galleryGrid.appendChild(buildMiniatureCard(mini));
    }
  }

  renderPaginationBar(els.paginationBarTop, pageInfo);
  renderPaginationBar(els.paginationBarBottom, pageInfo);

  if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
    onUpdateDetailNavCb();
  }
}

export async function refreshServerFacets() {
  if (!state.serverSearchActive || typeof store.getMiniatureFacets !== 'function') return null;
  try {
    const facets = await store.getMiniatureFacets();
    if (facets) {
      state.serverFacets = facets;
      state.serverTotalCount = facets.totalCount;
    }
    return facets;
  } catch {
    return null;
  }
}

export function render({ syncUrl = true, initialServerPage = null } = {}) {
  els.galleryGrid.removeAttribute('aria-busy');
  lastFacets =
    state.serverSearchActive && state.serverFacets
      ? state.serverFacets
      : collectFacets(state.miniatures, state.contributorsByName);
  renderFacets(lastFacets);

  const isMyScope = isMyMiniaturesFilterActive(state.filters, state.profile);
  const fullStats = state.serverSearchActive
    ? enrichServerStats(state.serverFacets?.stats)
    : computeCollectionStats(state.miniatures, state.availability, state.loans, state.profile);
  const scopedStats = state.serverSearchActive
    ? enrichServerStats(state.serverFilteredStats || state.serverFacets?.stats)
    : isMyScope
      ? computeCollectionStats(
          state.miniatures.filter(
            (m) =>
              String(m.owner ?? '')
                .trim()
                .toLowerCase() ===
              String(state.profile?.username ?? '')
                .trim()
                .toLowerCase()
          ),
          state.availability,
          state.loans,
          state.profile
        )
      : fullStats;
  renderMyMiniaturesButton(fullStats);
  if (els.favFilterBtn) {
    const favCount = state.favouriteIds instanceof Set ? state.favouriteIds.size : 0;
    const favActive = Boolean(state.filters.favouritesOnly);
    els.favFilterBtn.classList.toggle('active', favActive);
    els.favFilterBtn.setAttribute('aria-pressed', String(favActive));
    els.favFilterBtn.textContent =
      favCount > 0 ? t('gallery.favouritesCount', { count: favCount }) : t('gallery.favourites');
  }
  if (els.librariesOpenBtn) {
    const libCount = Array.isArray(state.libraries) ? state.libraries.length : 0;
    els.librariesOpenBtn.textContent =
      libCount > 0 ? t('gallery.librariesCount', { count: libCount }) : t('gallery.libraries');
  }
  if (els.activeLibraryChip) {
    const activeLib = state.filters.libraryId
      ? state.libraries.find((lib) => lib.id === state.filters.libraryId)
      : null;
    els.activeLibraryChip.classList.toggle('hidden', !activeLib);
    if (els.shareActiveLibraryBtn) {
      els.shareActiveLibraryBtn.classList.toggle('hidden', !activeLib);
    }
    if (activeLib) {
      els.activeLibraryChip.textContent = t('gallery.activeLibraryChip', { name: activeLib.name });
      els.activeLibraryChip.setAttribute(
        'aria-label',
        t('gallery.clearLibraryAria', { name: activeLib.name })
      );
    }
  }
  renderCollectionStatsBar(scopedStats, isMyScope);

  if (state.serverSearchActive && typeof store.searchMiniatures === 'function') {
    if (initialServerPage && !initialServerPage.fallback) {
      applyServerSearchResult(initialServerPage, { syncUrl });
      return;
    }
    const seq = ++gallerySearchSeq;
    const scopedIds = computeScopedIdsForServer();
    const expandedQuery = expandLocalizedSearchQuery(state.filters.query);
    if (syncUrl && state.dataLoaded) {
      syncFilterUrl(state.filters, state.currentPage, 'replace');
    }
    store
      .searchMiniatures({
        query: expandedQuery,
        owners: state.filters.owners,
        creatureType: state.filters.creatureType,
        size: state.filters.size,
        system: state.filters.system,
        location: state.filters.location,
        availability: state.filters.availability,
        visibility: state.filters.visibility,
        tags: state.filters.tags,
        tagMode: state.filters.tagMode,
        ids: scopedIds,
        sortBy: state.filters.sortBy,
        page: state.currentPage,
        pageSize: CONFIG.PAGE_SIZE,
      })
      .then((res) => {
        if (seq !== gallerySearchSeq) return;
        if (!res || res.fallback) {
          state.serverSearchActive = false;
          render({ syncUrl: false });
          return;
        }
        applyServerSearchResult(res, { syncUrl });
      })
      .catch(() => {
        if (seq !== gallerySearchSeq) return;
        els.resultsSummary.textContent = t('gallery.loadFailed');
      });
    return;
  }

  const filtered = filterMiniatures(state.miniatures, state.filters, state.availability, {
    favouriteIds: state.favouriteIds,
    libraries: state.libraries,
    sharedLibrary: state.sharedLibrary,
    contributorsByName: state.contributorsByName,
  });
  const pageInfo = paginateItems(filtered, state.currentPage, CONFIG.PAGE_SIZE);
  state.filteredMiniatures = filtered;
  // Stats always reflect the currently filtered result set.
  renderCollectionStatsBar(
    computeCollectionStats(filtered, state.availability, state.loans, state.profile),
    isMyScope
  );
  applyGalleryPageOutput(pageInfo.items, filtered.length, state.miniatures.length, pageInfo);

  if (syncUrl && state.dataLoaded) {
    syncFilterUrl(state.filters, state.currentPage, 'replace');
  }
}

export function wireGalleryEvents({
  onSelectMini = () => {},
  onUpdateDetailNav = () => {},
  onRefreshLoans = () => {},
  onToggleBag = () => {},
  onToggleFavourite = () => {},
  onOpenLibraries = () => {},
  onShareActiveLibrary = () => {},
  onClearSharedLibrary = () => {},
  onOpenProfile = () => {},
} = {}) {
  onSelectMiniCb = onSelectMini;
  onUpdateDetailNavCb = onUpdateDetailNav;
  onRefreshLoansCb = onRefreshLoans;
  onToggleBagCb = onToggleBag;
  onToggleFavouriteCb = onToggleFavourite;
  onOpenLibrariesCb = onOpenLibraries;
  onShareActiveLibraryCb = onShareActiveLibrary;
  onClearSharedLibraryCb = onClearSharedLibrary;
  onOpenProfileCb = onOpenProfile;

  state.statsBarOpen = loadStatsOpenPref();

  if (els.favFilterBtn) {
    els.favFilterBtn.addEventListener('click', () => {
      state.filters.favouritesOnly = !state.filters.favouritesOnly;
      state.currentPage = 1;
      render();
    });
  }

  if (els.librariesOpenBtn) {
    els.librariesOpenBtn.addEventListener('click', () => onOpenLibrariesCb());
  }

  if (els.activeLibraryChip) {
    els.activeLibraryChip.addEventListener('click', () => {
      state.filters.libraryId = '';
      state.currentPage = 1;
      render();
    });
  }

  if (els.shareActiveLibraryBtn) {
    els.shareActiveLibraryBtn.addEventListener('click', () => {
      const activeLib = state.filters.libraryId
        ? state.libraries.find((lib) => lib.id === state.filters.libraryId)
        : null;
      if (activeLib) {
        onShareActiveLibraryCb(activeLib);
      }
    });
  }

  if (els.myMinisFilterBtn) {
    els.myMinisFilterBtn.addEventListener('click', () => {
      const username = String(state.profile?.username ?? '').trim();
      if (!username) return;
      if (isMyMiniaturesFilterActive(state.filters, state.profile)) {
        state.filters.owners = [];
      } else {
        state.filters.owners = [username];
      }
      state.ownerAutocompleteDirty = false;
      state.ownerAutocompleteOpen = false;
      state.ownerAutocompleteQuery = '';
      state.ownerAutocompleteHighlight = -1;
      state.currentPage = 1;
      render();
    });
  }

  if (els.statsToggleBtn) {
    els.statsToggleBtn.addEventListener('click', () => {
      state.statsBarOpen = !state.statsBarOpen;
      saveStatsOpenPref(state.statsBarOpen);
      const isMyScope = isMyMiniaturesFilterActive(state.filters, state.profile);
      const scopedStats = state.serverSearchActive
        ? enrichServerStats(state.serverFilteredStats || state.serverFacets?.stats)
        : computeCollectionStats(
            state.filteredMiniatures ?? state.miniatures,
            state.availability,
            state.loans,
            state.profile
          );
      renderCollectionStatsBar(scopedStats, isMyScope);
    });
  }

  els.searchInput.addEventListener('input', (e) => {
    state.filters.query = e.target.value;
    state.currentPage = 1;
    cancelPendingSearch();
    if (!state.filters.query.trim()) {
      render();
      return;
    }
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      render();
    }, SEARCH_DEBOUNCE_MS);
  });

  els.searchInput.addEventListener('search', (e) => {
    state.filters.query = e.target.value;
    state.currentPage = 1;
    cancelPendingSearch();
    render();
  });

  els.typeSelect.addEventListener('change', (e) => {
    state.filters.creatureType = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.sizeSelect.addEventListener('change', (e) => {
    state.filters.size = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.availabilitySelect.addEventListener('change', (e) => {
    state.filters.availability = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.systemSelect.addEventListener('change', (e) => {
    state.filters.system = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.locationSelect?.addEventListener('change', (e) => {
    state.filters.location = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.visibilitySelect?.addEventListener('change', (e) => {
    state.filters.visibility = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.sortSelect.addEventListener('change', (e) => {
    state.filters.sortBy = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.filtersSectionToggle.addEventListener('click', () => {
    state.filtersSectionOpen = !state.filtersSectionOpen;
    if (!state.filtersSectionOpen) {
      state.ownerAutocompleteOpen = false;
      state.ownerAutocompleteDirty = false;
      state.ownerAutocompleteQuery = '';
      state.ownerAutocompleteHighlight = -1;
    }
    renderFiltersFacet(lastFacets);
  });

  els.ownerFilterInput.addEventListener('focus', () => {
    state.ownerAutocompleteOpen = true;
    state.ownerAutocompleteHighlight = -1;
    renderOwnerAutocompleteList(lastFacets);
  });

  els.ownerFilterInput.addEventListener('click', () => {
    if (!state.ownerAutocompleteOpen) {
      state.ownerAutocompleteOpen = true;
      state.ownerAutocompleteHighlight = -1;
      renderOwnerAutocompleteList(lastFacets);
    }
  });

  els.ownerFilterInput.addEventListener('input', (e) => {
    state.ownerAutocompleteOpen = true;
    state.ownerAutocompleteDirty = true;
    state.ownerAutocompleteQuery = e.target.value;
    state.ownerAutocompleteHighlight = -1;
    const showClear = state.filters.owners.length > 0 || Boolean(els.ownerFilterInput.value.trim());
    els.ownerFilterClearBtn.classList.toggle('hidden', !showClear);
    renderOwnerAutocompleteList(lastFacets);
  });

  els.ownerFilterInput.addEventListener('keydown', (e) => {
    const options = getOwnerAutocompleteOptions(lastFacets);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.ownerAutocompleteOpen = true;
      if (options.length > 0) {
        state.ownerAutocompleteHighlight =
          state.ownerAutocompleteHighlight < options.length - 1
            ? state.ownerAutocompleteHighlight + 1
            : 0;
      }
      renderOwnerAutocompleteList(lastFacets);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.ownerAutocompleteOpen = true;
      if (options.length > 0) {
        state.ownerAutocompleteHighlight =
          state.ownerAutocompleteHighlight > 0
            ? state.ownerAutocompleteHighlight - 1
            : options.length - 1;
      }
      renderOwnerAutocompleteList(lastFacets);
      return;
    }
    if (e.key === 'Enter') {
      if (state.ownerAutocompleteOpen) {
        e.preventDefault();
        if (state.ownerAutocompleteHighlight >= 0 && options[state.ownerAutocompleteHighlight]) {
          selectOwnerOption(options[state.ownerAutocompleteHighlight].value);
        } else {
          const typed = els.ownerFilterInput.value.trim();
          if (!typed) {
            selectOwnerOption('');
          } else {
            const exact = lastFacets.owners.find(
              (o) => o.value.toLowerCase() === typed.toLowerCase()
            );
            if (exact) {
              selectOwnerOption(exact.value);
            } else if (options.length === 1) {
              selectOwnerOption(options[0].value);
            }
          }
        }
      }
      return;
    }
    if (e.key === 'Escape' && state.ownerAutocompleteOpen) {
      e.preventDefault();
      e.stopPropagation();
      state.ownerAutocompleteOpen = false;
      state.ownerAutocompleteDirty = false;
      state.ownerAutocompleteQuery = '';
      state.ownerAutocompleteHighlight = -1;
      renderFiltersFacet(lastFacets);
    }
  });

  els.ownerFilterInput.addEventListener('blur', () => {
    state.ownerAutocompleteOpen = false;
    state.ownerAutocompleteDirty = false;
    state.ownerAutocompleteQuery = '';
    state.ownerAutocompleteHighlight = -1;
    renderFiltersFacet(lastFacets);
  });

  els.ownerFilterClearBtn.addEventListener('click', () => {
    selectOwnerOption('');
    els.ownerFilterInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (
      state.ownerAutocompleteOpen &&
      els.ownerAutocomplete &&
      !els.ownerAutocomplete.contains(e.target)
    ) {
      state.ownerAutocompleteOpen = false;
      state.ownerAutocompleteDirty = false;
      state.ownerAutocompleteQuery = '';
      state.ownerAutocompleteHighlight = -1;
      renderFiltersFacet(lastFacets);
    }
  });

  els.tagFilterSearch.addEventListener('input', (e) => {
    state.tagSearch = e.target.value;
    renderTagFacet(lastFacets);
  });

  els.tagModeAnd.addEventListener('click', () => {
    state.filters.tagMode = 'and';
    state.currentPage = 1;
    render();
  });

  els.tagModeOr.addEventListener('click', () => {
    state.filters.tagMode = 'or';
    state.currentPage = 1;
    render();
  });

  els.tagSectionToggle.addEventListener('click', () => {
    state.tagSectionOpen = !state.tagSectionOpen;
    renderTagFacet(lastFacets);
  });

  els.clearFiltersBtn.addEventListener('click', clearAllFilters);
  els.emptyClearBtn.addEventListener('click', clearAllFilters);

  els.dismissDemoBtn.addEventListener('click', () => {
    els.demoBanner.classList.add('hidden');
  });

  els.resetDemoBtn.addEventListener('click', async () => {
    if (typeof store.resetDemoData === 'function') {
      state.miniatures = store.resetDemoData();
      await onRefreshLoansCb();
      clearAllFilters();
      showToast(t('gallery.demoRestoredToast'));
    }
  });
}
