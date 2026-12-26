import { CONFIG } from './config.js';
import {
  canRequestBorrow,
  collectFacets,
  computeCollectionStats,
  describeAvailability,
  filterMiniatures,
  getMiniatureAvailability,
  getPaginationRange,
  isMyMiniaturesFilterActive,
  normalizeTag,
  paginateItems,
  parseFilterParams,
} from './filters.js';
import { getBorrowBagQuantity } from './modals/borrow-bag.js';
import {
  FALLBACK_SVG_URL,
  els,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncFilterUrl,
} from './state.js';

const SEARCH_DEBOUNCE_MS = 180;
const STATS_OPEN_PREF_KEY = 'mavis_stats_bar_open_v1';

let onSelectMiniCb = () => {};
let onUpdateDetailNavCb = () => {};
let onRefreshLoansCb = () => {};
let onToggleBagCb = () => {};
let searchDebounceTimer = null;
let lastFacets = { owners: [], tags: [], creatureTypes: [], sizes: [] };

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
  state.filters.availability = filters.availability;
  state.filters.tags = filters.tags;
  state.filters.tagMode = filters.tagMode;
  state.filters.sortBy = filters.sortBy;
  state.currentPage = page;

  els.searchInput.value = filters.query;
  els.typeSelect.value = filters.creatureType;
  els.sizeSelect.value = filters.size;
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
    f.availability ||
    f.tags.length > 0
  );
}

function toggleOwnerFilter(owner) {
  const idx = state.filters.owners.findIndex((o) => o.toLowerCase() === owner.toLowerCase());
  if (idx >= 0) {
    state.filters.owners.splice(idx, 1);
  } else {
    state.filters.owners.push(owner);
  }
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
  state.filters.availability = '';
  state.filters.tags = [];
  state.filters.tagMode = 'and';
  state.filters.sortBy = 'name-asc';
  state.ownerSearch = '';
  state.tagSearch = '';
  state.currentPage = 1;
  els.searchInput.value = '';
  els.typeSelect.value = '';
  els.sizeSelect.value = '';
  els.availabilitySelect.value = '';
  els.sortSelect.value = 'name-asc';
  els.ownerFilterSearch.value = '';
  els.tagFilterSearch.value = '';
  render();
}

function renderOwnerFacet(facets) {
  els.ownerChips.replaceChildren();
  const ownerQuery = state.ownerSearch.trim().toLowerCase();
  const visibleOwners = facets.owners.filter((item) =>
    ownerQuery ? item.value.toLowerCase().includes(ownerQuery) : true
  );

  if (visibleOwners.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'upload-hint';
    empty.textContent = facets.owners.length ? 'No matching owners.' : 'No owners yet.';
    els.ownerChips.appendChild(empty);
  } else {
    for (const item of visibleOwners) {
      const active = state.filters.owners.some((o) => o.toLowerCase() === item.value.toLowerCase());
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = active ? 'filter-chip owner-chip active' : 'filter-chip owner-chip';
      btn.setAttribute('aria-pressed', String(active));
      btn.addEventListener('click', () => toggleOwnerFilter(item.value));

      const label = document.createElement('span');
      label.textContent = item.value;
      const count = document.createElement('span');
      count.className = 'chip-count';
      count.textContent = `(${item.count})`;

      btn.appendChild(label);
      btn.appendChild(count);
      els.ownerChips.appendChild(btn);
    }
  }

  els.ownerSectionToggle.setAttribute('aria-expanded', String(state.ownerSectionOpen));
  els.ownerToggleChevron.textContent = state.ownerSectionOpen ? '▾' : '▸';
  els.ownerSectionBody.classList.toggle('hidden', !state.ownerSectionOpen);
  els.ownerTotalCount.textContent = `(${facets.owners.length})`;

  const activeOwnerCount = state.filters.owners.length;
  els.ownerActiveBadge.textContent = `${activeOwnerCount} active`;
  els.ownerActiveBadge.classList.toggle('hidden', activeOwnerCount === 0);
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
    empty.textContent = facets.tags.length ? 'No matching tags.' : 'No tags yet.';
    els.tagChips.appendChild(empty);
  } else {
    for (const item of visibleTags) {
      const active = state.filters.tags.includes(item.value);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = active ? 'filter-chip active' : 'filter-chip';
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
  els.tagActiveBadge.textContent = `${activeTagCount} active`;
  els.tagActiveBadge.classList.toggle('hidden', activeTagCount === 0);

  els.tagModeAnd.classList.toggle('active', state.filters.tagMode === 'and');
  els.tagModeOr.classList.toggle('active', state.filters.tagMode === 'or');
}

function renderFacets(facets) {
  renderOwnerFacet(facets);
  renderTagFacet(facets);

  els.ownerSuggestions.replaceChildren();
  for (const item of facets.owners) {
    const opt = document.createElement('option');
    opt.value = item.value;
    els.ownerSuggestions.appendChild(opt);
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
  card.className = 'mini-card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `View ${mini.name}`);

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
  img.src = resolveImageUrl(mini.image_url);
  img.addEventListener('error', () => {
    if (img.src !== FALLBACK_SVG_URL) img.src = FALLBACK_SVG_URL;
  });
  media.appendChild(img);

  if (mini.quantity > 1) {
    const qty = document.createElement('span');
    qty.className = 'qty-badge';
    qty.textContent = `×${mini.quantity}`;
    media.appendChild(qty);
  }
  card.appendChild(media);

  const body = document.createElement('div');
  body.className = 'mini-card-body';

  const title = document.createElement('h3');
  title.className = 'mini-card-title';
  title.textContent = mini.name;
  body.appendChild(title);

  const subtitleText =
    mini.subtitle || [mini.size, mini.creature_type].filter(Boolean).join(' ') || 'Miniature';
  const sub = document.createElement('p');
  sub.className = 'mini-card-subtitle';
  sub.textContent = subtitleText;
  body.appendChild(sub);

  body.appendChild(createTaperedDivider());

  const ownerRow = document.createElement('div');
  ownerRow.className = 'mini-card-owner-row';
  const ownerBadge = document.createElement('span');
  ownerBadge.className = 'owner-badge';
  ownerBadge.textContent = `Owner: ${mini.owner || 'Unknown'}`;
  ownerRow.appendChild(ownerBadge);
  const avail = getMiniatureAvailability(mini, state.availability);
  ownerRow.appendChild(buildAvailabilityPill(avail));
  body.appendChild(ownerRow);

  if (canRequestBorrow(mini, state.profile, avail)) {
    const queuedQty = getBorrowBagQuantity(mini.id);
    const bagBtn = document.createElement('button');
    bagBtn.type = 'button';
    bagBtn.className = queuedQty > 0 ? 'card-bag-btn in-bag' : 'card-bag-btn';
    bagBtn.textContent = queuedQty > 0 ? `✓ In Bag (${queuedQty})` : '+ Bag';
    bagBtn.setAttribute(
      'aria-label',
      queuedQty > 0
        ? `${mini.name} is in Borrow Bag (${queuedQty}). Click to open Borrow Bag.`
        : `Add ${mini.name} to Borrow Bag`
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
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'tag-pill';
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
  prevBtn.textContent = '‹ Prev';
  prevBtn.disabled = !pageInfo.hasPrev;
  prevBtn.setAttribute('aria-label', 'Previous page');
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
    pageBtn.setAttribute('aria-label', `Page ${entry}`);
    if (entry === pageInfo.currentPage) {
      pageBtn.setAttribute('aria-current', 'page');
    }
    pageBtn.addEventListener('click', () => goToPage(entry));
    container.appendChild(pageBtn);
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'pagination-btn';
  nextBtn.textContent = 'Next ›';
  nextBtn.disabled = !pageInfo.hasNext;
  nextBtn.setAttribute('aria-label', 'Next page');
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
  els.myMinisFilterBtn.textContent = `My Miniatures (${stats.myMiniCount})`;
}

function renderCollectionStatsBar(stats, isMyScope) {
  if (!els.collectionStatsBar || !els.statsToggleBtn) return;
  els.statsToggleBtn.setAttribute('aria-expanded', String(state.statsBarOpen));
  els.statsToggleBtn.textContent = state.statsBarOpen ? 'Stats ▾' : 'Stats ▸';
  els.collectionStatsBar.classList.toggle('hidden', !state.statsBarOpen);
  if (!state.statsBarOpen) return;

  const scopeLabel = isMyScope ? 'My Miniatures' : 'Miniatures';
  const paintedActive = state.filters.tags.includes('painted');
  const availableActive = state.filters.availability === 'available';
  const borrowedActive = state.filters.availability === 'borrowed';

  const loanSubParts = [
    `${stats.borrowedUnits} ${stats.borrowedUnits === 1 ? 'unit' : 'units'} out`,
  ];
  if (stats.myPendingIncomingCount > 0) {
    loanSubParts.push(`${stats.myPendingIncomingCount} pending`);
  }

  els.collectionStatsBar.replaceChildren(
    buildStatCard({
      label: scopeLabel,
      value: String(stats.uniqueCount),
      sub: `${stats.totalUnits} total ${stats.totalUnits === 1 ? 'mini' : 'minis'}`,
    }),
    buildStatCard({
      label: 'Painted',
      value: `${stats.paintedPercent}%`,
      sub: `${stats.paintedCount} of ${stats.uniqueCount} entries`,
      active: paintedActive,
      onClick: () => toggleTagFilter('painted'),
    }),
    buildStatCard({
      label: 'Available',
      value: String(stats.availableCount),
      sub: `${stats.displayOnlyCount} display-only`,
      active: availableActive,
      onClick: () => {
        state.filters.availability = state.filters.availability === 'available' ? '' : 'available';
        els.availabilitySelect.value = state.filters.availability;
        state.currentPage = 1;
        render();
      },
    }),
    buildStatCard({
      label: 'Active Loans',
      value: String(stats.borrowedCount),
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

export function render({ syncUrl = true } = {}) {
  els.galleryGrid.removeAttribute('aria-busy');
  lastFacets = collectFacets(state.miniatures);
  renderFacets(lastFacets);

  const isMyScope = isMyMiniaturesFilterActive(state.filters, state.profile);
  const fullStats = computeCollectionStats(
    state.miniatures,
    state.availability,
    state.loans,
    state.profile
  );
  const scopedStats = isMyScope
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
  renderCollectionStatsBar(scopedStats, isMyScope);

  const filtered = filterMiniatures(state.miniatures, state.filters, state.availability);
  const pageInfo = paginateItems(filtered, state.currentPage, CONFIG.PAGE_SIZE);
  state.currentPage = pageInfo.currentPage;
  state.filteredMiniatures = filtered;
  state.visibleMiniatures = pageInfo.items;

  if (pageInfo.totalPages > 1) {
    if (filtered.length !== state.miniatures.length) {
      els.resultsSummary.textContent = `Showing ${pageInfo.startItem}–${pageInfo.endItem} of ${filtered.length} matching miniatures (${state.miniatures.length} total) • Page ${pageInfo.currentPage} of ${pageInfo.totalPages}`;
    } else {
      els.resultsSummary.textContent = `Showing ${pageInfo.startItem}–${pageInfo.endItem} of ${state.miniatures.length} miniatures • Page ${pageInfo.currentPage} of ${pageInfo.totalPages}`;
    }
  } else {
    els.resultsSummary.textContent = `Showing ${filtered.length} of ${state.miniatures.length} miniatures`;
  }
  els.clearFiltersBtn.classList.toggle('hidden', !hasActiveFilters());

  els.galleryGrid.replaceChildren();
  if (filtered.length === 0) {
    els.emptyState.classList.remove('hidden');
  } else {
    els.emptyState.classList.add('hidden');
    for (const mini of pageInfo.items) {
      els.galleryGrid.appendChild(buildMiniatureCard(mini));
    }
  }

  renderPaginationBar(els.paginationBarTop, pageInfo);
  renderPaginationBar(els.paginationBarBottom, pageInfo);

  if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
    onUpdateDetailNavCb();
  }

  if (syncUrl && state.dataLoaded) {
    syncFilterUrl(state.filters, state.currentPage, 'replace');
  }
}

export function wireGalleryEvents({
  onSelectMini = () => {},
  onUpdateDetailNav = () => {},
  onRefreshLoans = () => {},
  onToggleBag = () => {},
} = {}) {
  onSelectMiniCb = onSelectMini;
  onUpdateDetailNavCb = onUpdateDetailNav;
  onRefreshLoansCb = onRefreshLoans;
  onToggleBagCb = onToggleBag;

  state.statsBarOpen = loadStatsOpenPref();

  if (els.myMinisFilterBtn) {
    els.myMinisFilterBtn.addEventListener('click', () => {
      const username = String(state.profile?.username ?? '').trim();
      if (!username) return;
      if (isMyMiniaturesFilterActive(state.filters, state.profile)) {
        state.filters.owners = [];
      } else {
        state.filters.owners = [username];
      }
      state.currentPage = 1;
      render();
    });
  }

  if (els.statsToggleBtn) {
    els.statsToggleBtn.addEventListener('click', () => {
      state.statsBarOpen = !state.statsBarOpen;
      saveStatsOpenPref(state.statsBarOpen);
      const isMyScope = isMyMiniaturesFilterActive(state.filters, state.profile);
      const fullStats = computeCollectionStats(
        state.miniatures,
        state.availability,
        state.loans,
        state.profile
      );
      const scopedStats = isMyScope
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

  els.sortSelect.addEventListener('change', (e) => {
    state.filters.sortBy = e.target.value;
    state.currentPage = 1;
    render();
  });

  els.ownerSectionToggle.addEventListener('click', () => {
    state.ownerSectionOpen = !state.ownerSectionOpen;
    renderOwnerFacet(lastFacets);
  });

  els.ownerFilterSearch.addEventListener('input', (e) => {
    state.ownerSearch = e.target.value;
    renderOwnerFacet(lastFacets);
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
      showToast('Demo catalog, loans, and contributor accounts restored.');
    }
  });
}
