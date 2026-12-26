import { CONFIG, CREATURE_TYPES, SIZES, SUGGESTED_TAGS } from './config.js?v=20261226-1';
import {
  buildBorrowedQuantityMap,
  buildModalSearch,
  buildShareUrl,
  canContribute,
  canEditMiniature,
  canRequestBorrow,
  categorizeLoansForUser,
  collectFacets,
  describeAvailability,
  displayNameFromUser,
  filterMiniatures,
  getDetailNavigationState,
  getEmailConfirmationState,
  getMiniatureAvailability,
  getPaginationRange,
  getRegisteredEmail,
  isAdmin,
  normalizeTag,
  paginateItems,
  parseAuthCallbackParams,
  parseModalRoute,
  sanitizeAiNameHint,
  sortProfilesForAdmin,
  sortRoadmapItems,
  validateContactEmail,
  validatePasswordChange,
  validateUsername,
} from './filters.js?v=20261226-3';
import { createStore } from './store.js?v=20261226-3';

const FALLBACK_SVG_URL =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
      '<rect width="400" height="300" fill="#e9dec7"/>' +
      '<path d="M160 215l22-72-18-12 10-38c4-14 14-23 26-23s22 9 26 23l10 38-18 12 22 72z" fill="#cbb799"/>' +
      '<circle cx="200" cy="52" r="18" fill="#cbb799"/>' +
      '<text x="200" y="255" text-anchor="middle" font-family="Georgia,serif" font-size="18" fill="#7a200d">Image Unavailable</text>' +
      '</svg>'
  );

function isSafeImageUrl(url) {
  const value = String(url ?? '').trim();
  return (
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('data:image/')
  );
}

function resolveImageUrl(url) {
  return isSafeImageUrl(url) ? url : FALLBACK_SVG_URL;
}

function isMobileCameraSupported() {
  const hasGetUserMedia = Boolean(
    typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
  );
  if (!hasGetUserMedia) return false;

  const uaMobile = navigator.userAgentData?.mobile === true;
  const uaRegex = /Android|iPhone|iPad|iPod|Mobile/i.test(
    navigator.userAgent || ''
  );
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  return uaMobile || uaRegex || coarsePointer;
}

const store = createStore();

const state = {
  user: null,
  profile: null,
  pendingCount: 0,
  authMode: 'signin',
  pendingConfirmEmail: '',
  initialCallbackHandled: false,
  miniatures: [],
  loans: [],
  availability: new Map(),
  loansTableMissing: false,
  loansTab: 'incoming',
  detailBorrowMode: 'request',
  filters: {
    query: '',
    owners: [],
    creatureType: '',
    size: '',
    availability: '',
    tags: [],
    tagMode: 'and',
    sortBy: 'name-asc',
  },
  ownerSearch: '',
  ownerSectionOpen: false,
  tagSearch: '',
  tagSectionOpen: false,
  currentPage: 1,
  filteredMiniatures: [],
  visibleMiniatures: [],
  selectedMiniature: null,
  dataLoaded: false,
  pendingModalRoute: null,
  editorTags: [],
  editorFile: null,
  editorExistingImagePath: null,
  aiAnalyzing: false,
  aiUndoSnapshot: null,
  cameraStream: null,
  cameraFacing: 'environment',
  roadmapItems: [],
  roadmapTableMissing: false,
};

const els = {
  userBadge: document.getElementById('userBadge'),
  loansOpenBtn: document.getElementById('loansOpenBtn'),
  manageUsersBtn: document.getElementById('manageUsersBtn'),
  addMiniBtn: document.getElementById('addMiniBtn'),
  loginOpenBtn: document.getElementById('loginOpenBtn'),
  logoutBtn: document.getElementById('logoutBtn'),
  accountOpenBtn: document.getElementById('accountOpenBtn'),
  demoBanner: document.getElementById('demoBanner'),
  resetDemoBtn: document.getElementById('resetDemoBtn'),
  dismissDemoBtn: document.getElementById('dismissDemoBtn'),
  pendingBanner: document.getElementById('pendingBanner'),
  pendingBannerText: document.getElementById('pendingBannerText'),
  checkApprovalBtn: document.getElementById('checkApprovalBtn'),
  searchInput: document.getElementById('searchInput'),
  typeSelect: document.getElementById('typeSelect'),
  sizeSelect: document.getElementById('sizeSelect'),
  availabilitySelect: document.getElementById('availabilitySelect'),
  sortSelect: document.getElementById('sortSelect'),
  ownerSectionToggle: document.getElementById('ownerSectionToggle'),
  ownerToggleChevron: document.getElementById('ownerToggleChevron'),
  ownerActiveBadge: document.getElementById('ownerActiveBadge'),
  ownerSectionBody: document.getElementById('ownerSectionBody'),
  ownerTotalCount: document.getElementById('ownerTotalCount'),
  ownerFilterSearch: document.getElementById('ownerFilterSearch'),
  ownerChips: document.getElementById('ownerChips'),
  tagSectionToggle: document.getElementById('tagSectionToggle'),
  tagToggleChevron: document.getElementById('tagToggleChevron'),
  tagTotalCount: document.getElementById('tagTotalCount'),
  tagActiveBadge: document.getElementById('tagActiveBadge'),
  tagSectionBody: document.getElementById('tagSectionBody'),
  tagFilterSearch: document.getElementById('tagFilterSearch'),
  tagModeAnd: document.getElementById('tagModeAnd'),
  tagModeOr: document.getElementById('tagModeOr'),
  tagChips: document.getElementById('tagChips'),
  resultsSummary: document.getElementById('resultsSummary'),
  clearFiltersBtn: document.getElementById('clearFiltersBtn'),
  paginationBarTop: document.getElementById('paginationBarTop'),
  paginationBarBottom: document.getElementById('paginationBarBottom'),
  galleryGrid: document.getElementById('galleryGrid'),
  emptyState: document.getElementById('emptyState'),
  emptyClearBtn: document.getElementById('emptyClearBtn'),
  detailModal: document.getElementById('detailModal'),
  detailName: document.getElementById('detailName'),
  detailSubtitle: document.getElementById('detailSubtitle'),
  detailShareBtn: document.getElementById('detailShareBtn'),
  detailCloseBtn: document.getElementById('detailCloseBtn'),
  detailNavBar: document.getElementById('detailNavBar'),
  detailPrevBtn: document.getElementById('detailPrevBtn'),
  detailNextBtn: document.getElementById('detailNextBtn'),
  detailNavCounter: document.getElementById('detailNavCounter'),
  detailImg: document.getElementById('detailImg'),
  detailOwner: document.getElementById('detailOwner'),
  detailType: document.getElementById('detailType'),
  detailSize: document.getElementById('detailSize'),
  detailQuantity: document.getElementById('detailQuantity'),
  detailNotesWrap: document.getElementById('detailNotesWrap'),
  detailAvailBadge: document.getElementById('detailAvailBadge'),
  detailRequestBorrowBtn: document.getElementById('detailRequestBorrowBtn'),
  detailLogHandOffBtn: document.getElementById('detailLogHandOffBtn'),
  detailBorrowForm: document.getElementById('detailBorrowForm'),
  detailHandOffBorrowerWrap: document.getElementById('detailHandOffBorrowerWrap'),
  detailBorrowName: document.getElementById('detailBorrowName'),
  detailBorrowQty: document.getElementById('detailBorrowQty'),
  detailBorrowDate: document.getElementById('detailBorrowDate'),
  detailBorrowNote: document.getElementById('detailBorrowNote'),
  detailBorrowError: document.getElementById('detailBorrowError'),
  detailBorrowCancelBtn: document.getElementById('detailBorrowCancelBtn'),
  detailBorrowSubmitBtn: document.getElementById('detailBorrowSubmitBtn'),
  detailTags: document.getElementById('detailTags'),
  detailAuthActions: document.getElementById('detailAuthActions'),
  detailDeleteBtn: document.getElementById('detailDeleteBtn'),
  detailEditBtn: document.getElementById('detailEditBtn'),
  loginModal: document.getElementById('loginModal'),
  loginModalTitle: document.getElementById('loginModalTitle'),
  loginCloseBtn: document.getElementById('loginCloseBtn'),
  loginCancelBtn: document.getElementById('loginCancelBtn'),
  forgotBackBtn: document.getElementById('forgotBackBtn'),
  loginTabs: document.getElementById('loginTabs'),
  tabSignInBtn: document.getElementById('tabSignInBtn'),
  tabSignUpBtn: document.getElementById('tabSignUpBtn'),
  loginForm: document.getElementById('loginForm'),
  loginDemoHint: document.getElementById('loginDemoHint'),
  signUpNote: document.getElementById('signUpNote'),
  forgotNote: document.getElementById('forgotNote'),
  loginUsernameLabel: document.getElementById('loginUsernameLabel'),
  loginUsername: document.getElementById('loginUsername'),
  loginEmailWrap: document.getElementById('loginEmailWrap'),
  loginEmail: document.getElementById('loginEmail'),
  loginPasswordWrap: document.getElementById('loginPasswordWrap'),
  loginPassword: document.getElementById('loginPassword'),
  forgotPasswordBtn: document.getElementById('forgotPasswordBtn'),
  loginPasswordConfirmWrap: document.getElementById('loginPasswordConfirmWrap'),
  loginPasswordConfirm: document.getElementById('loginPasswordConfirm'),
  loginNotice: document.getElementById('loginNotice'),
  loginNoticeText: document.getElementById('loginNoticeText'),
  loginNoticeActions: document.getElementById('loginNoticeActions'),
  loginResendBtn: document.getElementById('loginResendBtn'),
  loginError: document.getElementById('loginError'),
  loginSubmitBtn: document.getElementById('loginSubmitBtn'),
  usersModal: document.getElementById('usersModal'),
  usersRefreshBtn: document.getElementById('usersRefreshBtn'),
  usersCloseBtn: document.getElementById('usersCloseBtn'),
  usersError: document.getElementById('usersError'),
  usersList: document.getElementById('usersList'),
  editorModal: document.getElementById('editorModal'),
  editorTitle: document.getElementById('editorTitle'),
  editorCloseBtn: document.getElementById('editorCloseBtn'),
  editorCancelBtn: document.getElementById('editorCancelBtn'),
  editorForm: document.getElementById('editorForm'),
  editorId: document.getElementById('editorId'),
  uploadDropzone: document.getElementById('uploadDropzone'),
  uploadPreview: document.getElementById('uploadPreview'),
  uploadPrompt: document.getElementById('uploadPrompt'),
  editorFileInput: document.getElementById('editorFileInput'),
  mobileCameraWrap: document.getElementById('mobileCameraWrap'),
  editorTakePhotoBtn: document.getElementById('editorTakePhotoBtn'),
  editorAiFillBtn: document.getElementById('editorAiFillBtn'),
  editorAiBtnSpinner: document.getElementById('editorAiBtnSpinner'),
  editorAiBtnLabel: document.getElementById('editorAiBtnLabel'),
  editorAiInfoBtn: document.getElementById('editorAiInfoBtn'),
  editorAiInfoBox: document.getElementById('editorAiInfoBox'),
  editorAiAutoToggle: document.getElementById('editorAiAutoToggle'),
  editorAiStatus: document.getElementById('editorAiStatus'),
  editorAiStatusSpinner: document.getElementById('editorAiStatusSpinner'),
  editorAiStatusText: document.getElementById('editorAiStatusText'),
  editorAiUndoBtn: document.getElementById('editorAiUndoBtn'),
  editorImageUrl: document.getElementById('editorImageUrl'),
  editorName: document.getElementById('editorName'),
  editorOwner: document.getElementById('editorOwner'),
  ownerSuggestions: document.getElementById('ownerSuggestions'),
  editorType: document.getElementById('editorType'),
  editorSize: document.getElementById('editorSize'),
  editorSubtitle: document.getElementById('editorSubtitle'),
  editorQuantity: document.getElementById('editorQuantity'),
  editorLendable: document.getElementById('editorLendable'),
  editorActiveTags: document.getElementById('editorActiveTags'),
  editorTagInput: document.getElementById('editorTagInput'),
  editorAddTagBtn: document.getElementById('editorAddTagBtn'),
  editorSuggestedTags: document.getElementById('editorSuggestedTags'),
  editorNotes: document.getElementById('editorNotes'),
  editorError: document.getElementById('editorError'),
  editorSubmitBtn: document.getElementById('editorSubmitBtn'),
  roadmapOpenBtn: document.getElementById('roadmapOpenBtn'),
  roadmapModal: document.getElementById('roadmapModal'),
  roadmapShareBtn: document.getElementById('roadmapShareBtn'),
  roadmapCloseBtn: document.getElementById('roadmapCloseBtn'),
  roadmapSetupNotice: document.getElementById('roadmapSetupNotice'),
  roadmapError: document.getElementById('roadmapError'),
  roadmapList: document.getElementById('roadmapList'),
  roadmapAdminWrap: document.getElementById('roadmapAdminWrap'),
  roadmapAddToggleBtn: document.getElementById('roadmapAddToggleBtn'),
  roadmapForm: document.getElementById('roadmapForm'),
  roadmapItemId: document.getElementById('roadmapItemId'),
  roadmapTitleInput: document.getElementById('roadmapTitleInput'),
  roadmapDescInput: document.getElementById('roadmapDescInput'),
  roadmapCancelEditBtn: document.getElementById('roadmapCancelEditBtn'),
  roadmapSaveBtn: document.getElementById('roadmapSaveBtn'),
  cameraModal: document.getElementById('cameraModal'),
  cameraCloseBtn: document.getElementById('cameraCloseBtn'),
  cameraCancelBtn: document.getElementById('cameraCancelBtn'),
  cameraFlipBtn: document.getElementById('cameraFlipBtn'),
  cameraCaptureBtn: document.getElementById('cameraCaptureBtn'),
  cameraVideo: document.getElementById('cameraVideo'),
  cameraError: document.getElementById('cameraError'),
  loansModal: document.getElementById('loansModal'),
  loansShareBtn: document.getElementById('loansShareBtn'),
  loansRefreshBtn: document.getElementById('loansRefreshBtn'),
  loansCloseBtn: document.getElementById('loansCloseBtn'),
  loansSetupNotice: document.getElementById('loansSetupNotice'),
  tabLoansIncoming: document.getElementById('tabLoansIncoming'),
  tabLoansLent: document.getElementById('tabLoansLent'),
  tabLoansMine: document.getElementById('tabLoansMine'),
  loansError: document.getElementById('loansError'),
  loansList: document.getElementById('loansList'),
  accountModal: document.getElementById('accountModal'),
  accountSubtitle: document.getElementById('accountSubtitle'),
  accountCloseBtn: document.getElementById('accountCloseBtn'),
  accountUsernameForm: document.getElementById('accountUsernameForm'),
  accountUsernameInput: document.getElementById('accountUsernameInput'),
  accountUsernameError: document.getElementById('accountUsernameError'),
  accountUsernameSubmitBtn: document.getElementById('accountUsernameSubmitBtn'),
  accountEmailForm: document.getElementById('accountEmailForm'),
  accountEmailStatus: document.getElementById('accountEmailStatus'),
  accountEmailInput: document.getElementById('accountEmailInput'),
  accountEmailHint: document.getElementById('accountEmailHint'),
  accountEmailPendingBox: document.getElementById('accountEmailPendingBox'),
  accountEmailPendingText: document.getElementById('accountEmailPendingText'),
  accountEmailResendBtn: document.getElementById('accountEmailResendBtn'),
  accountEmailError: document.getElementById('accountEmailError'),
  accountEmailSubmitBtn: document.getElementById('accountEmailSubmitBtn'),
  accountNotificationsForm: document.getElementById('accountNotificationsForm'),
  accountNotificationsHint: document.getElementById('accountNotificationsHint'),
  notifyBorrowRequests: document.getElementById('notifyBorrowRequests'),
  notifyAdminApprovalsWrap: document.getElementById('notifyAdminApprovalsWrap'),
  notifyAdminApprovals: document.getElementById('notifyAdminApprovals'),
  accountNotificationsError: document.getElementById('accountNotificationsError'),
  accountNotificationsSubmitBtn: document.getElementById('accountNotificationsSubmitBtn'),
  accountPasswordForm: document.getElementById('accountPasswordForm'),
  accountNewPassword: document.getElementById('accountNewPassword'),
  accountConfirmPassword: document.getElementById('accountConfirmPassword'),
  accountPasswordError: document.getElementById('accountPasswordError'),
  accountPasswordSubmitBtn: document.getElementById('accountPasswordSubmitBtn'),
  recoveryModal: document.getElementById('recoveryModal'),
  recoveryCloseBtn: document.getElementById('recoveryCloseBtn'),
  recoveryCancelBtn: document.getElementById('recoveryCancelBtn'),
  recoveryForm: document.getElementById('recoveryForm'),
  recoveryNewPassword: document.getElementById('recoveryNewPassword'),
  recoveryConfirmPassword: document.getElementById('recoveryConfirmPassword'),
  recoveryError: document.getElementById('recoveryError'),
  recoverySubmitBtn: document.getElementById('recoverySubmitBtn'),
  imageLightbox: document.getElementById('imageLightbox'),
  lightboxImg: document.getElementById('lightboxImg'),
  lightboxCaption: document.getElementById('lightboxCaption'),
  lightboxCloseBtn: document.getElementById('lightboxCloseBtn'),
  lightboxPrevBtn: document.getElementById('lightboxPrevBtn'),
  lightboxNextBtn: document.getElementById('lightboxNextBtn'),
  toastContainer: document.getElementById('toastContainer'),
};

function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = isError ? 'toast toast-error' : 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return true;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"]')
  );
}

function syncModalUrl(route, mode = 'replace') {
  if (typeof window === 'undefined' || !window.history) return;
  const nextSearch = buildModalSearch(window.location.search, route);
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;

  if (mode === 'push') {
    window.history.pushState({ modalRoute: route }, '', nextUrl);
  } else {
    window.history.replaceState({ modalRoute: route }, '', nextUrl);
  }
}

async function copyShareUrl(route, label) {
  const url = buildShareUrl(
    window.location.origin,
    window.location.pathname,
    route
  );
  let copied = false;

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      textarea.remove();
    }
  }

  if (!copied) {
    window.prompt('Copy this link:', url);
    return;
  }

  showToast(`${label} link copied to clipboard!`);
}

function populateSelectOptions(selectEl, values, placeholder) {
  selectEl.replaceChildren();
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = placeholder;
  selectEl.appendChild(defaultOpt);

  for (const val of values) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  }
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
  const idx = state.filters.owners.findIndex(
    (o) => o.toLowerCase() === owner.toLowerCase()
  );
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

function clearAllFilters() {
  state.filters.query = '';
  state.filters.owners = [];
  state.filters.creatureType = '';
  state.filters.size = '';
  state.filters.availability = '';
  state.filters.tags = [];
  state.ownerSearch = '';
  state.tagSearch = '';
  state.currentPage = 1;
  els.searchInput.value = '';
  els.typeSelect.value = '';
  els.sizeSelect.value = '';
  els.availabilitySelect.value = '';
  els.ownerFilterSearch.value = '';
  els.tagFilterSearch.value = '';
  render();
}

function getMiniaturesMap() {
  const map = new Map();
  for (const m of state.miniatures) {
    map.set(m.id, m);
  }
  return map;
}

function renderLoansButton() {
  els.loansOpenBtn.replaceChildren();
  const label = document.createElement('span');
  label.textContent = 'Loans';
  els.loansOpenBtn.appendChild(label);

  if (!canContribute(state.profile)) return;
  const { incoming } = categorizeLoansForUser(
    state.loans,
    getMiniaturesMap(),
    state.profile
  );
  if (incoming.length > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(incoming.length);
    els.loansOpenBtn.appendChild(pill);
  }
}

async function refreshLoans() {
  try {
    const [loanResult, availResult] = await Promise.all([
      store.listLoans(),
      store.listAvailability(),
    ]);
    state.loans = loanResult.loans;
    state.loansTableMissing = Boolean(loanResult.tableMissing);
    state.availability =
      availResult.availability instanceof Map
        ? availResult.availability
        : buildBorrowedQuantityMap(loanResult.loans);
    renderLoansButton();
    render();
    if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
      renderDetailLoanSection(state.selectedMiniature);
    }
    if (!els.loansModal.classList.contains('hidden')) {
      renderLoansModal();
    }
  } catch {
    // Non-fatal if loans fail to load
  }
}

function renderManageUsersButton() {
  els.manageUsersBtn.replaceChildren();
  const label = document.createElement('span');
  label.textContent = 'Users';
  els.manageUsersBtn.appendChild(label);

  if (state.pendingCount > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(state.pendingCount);
    els.manageUsersBtn.appendChild(pill);
  }
}

async function refreshPendingCount() {
  if (!isAdmin(state.profile)) {
    state.pendingCount = 0;
    return;
  }
  try {
    const profiles = await store.listProfiles();
    state.pendingCount = profiles.filter((p) => !p.approved).length;
    renderManageUsersButton();
  } catch {
    // Non-fatal if profile list cannot load yet
  }
}

function renderAuth() {
  const approved = canContribute(state.profile);
  const admin = isAdmin(state.profile);

  if (state.user) {
    const displayName =
      state.profile?.username || displayNameFromUser(state.user);
    els.userBadge.textContent = approved
      ? `Signed in: ${displayName}`
      : `${displayName} (Pending Approval)`;
    els.userBadge.classList.toggle('pending', !approved);
    els.userBadge.classList.remove('hidden');

    els.addMiniBtn.classList.toggle('hidden', !approved);
    els.loansOpenBtn.classList.toggle('hidden', !approved);
    els.manageUsersBtn.classList.toggle('hidden', !admin);
    els.logoutBtn.classList.remove('hidden');
    els.accountOpenBtn.classList.remove('hidden');
    els.accountOpenBtn.title = `Account settings (${displayName})`;
    els.loginOpenBtn.classList.add('hidden');
    els.pendingBanner.classList.toggle('hidden', approved);

    if (approved) {
      renderLoansButton();
    }

    if (!approved && els.pendingBannerText) {
      if (state.profile?.error) {
        els.pendingBannerText.textContent = `Profile check failed: ${state.profile.error}`;
      } else {
        els.pendingBannerText.textContent =
          "Account Pending Approval: You can browse the compendium now, and once an admin grants you access you'll be able to upload and edit miniatures.";
      }
    }

    if (admin) {
      renderManageUsersButton();
    }

    if (!els.accountModal.classList.contains('hidden')) {
      renderAccountModal();
    }
  } else {
    els.userBadge.classList.add('hidden');
    els.loansOpenBtn.classList.add('hidden');
    els.addMiniBtn.classList.add('hidden');
    els.manageUsersBtn.classList.add('hidden');
    els.logoutBtn.classList.add('hidden');
    els.accountOpenBtn.classList.add('hidden');
    els.accountOpenBtn.title = 'Account settings';
    els.loginOpenBtn.classList.remove('hidden');
    els.pendingBanner.classList.add('hidden');
    if (!els.accountModal.classList.contains('hidden')) {
      closeAccountModal({ syncUrl: false });
    }
  }

  if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
    els.detailAuthActions.classList.toggle(
      'hidden',
      !canEditMiniature(state.selectedMiniature, state.profile)
    );
    renderDetailLoanSection(state.selectedMiniature);
  }

  if (!els.roadmapModal.classList.contains('hidden')) {
    renderRoadmapItems();
  }
}

function renderFacets(facets) {
  els.ownerChips.replaceChildren();
  const ownerQuery = state.ownerSearch.trim().toLowerCase();
  const visibleOwners = facets.owners.filter((item) =>
    ownerQuery ? item.value.toLowerCase().includes(ownerQuery) : true
  );

  if (visibleOwners.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'upload-hint';
    empty.textContent = facets.owners.length
      ? 'No matching owners.'
      : 'No owners yet.';
    els.ownerChips.appendChild(empty);
  } else {
    for (const item of visibleOwners) {
      const active = state.filters.owners.some(
        (o) => o.toLowerCase() === item.value.toLowerCase()
      );
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = active
        ? 'filter-chip owner-chip active'
        : 'filter-chip owner-chip';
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

  card.addEventListener('click', () => openDetailModal(mini));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openDetailModal(mini);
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
    mini.subtitle ||
    [mini.size, mini.creature_type].filter(Boolean).join(' ') ||
    'Miniature';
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
  ownerRow.appendChild(
    buildAvailabilityPill(getMiniatureAvailability(mini, state.availability))
  );
  body.appendChild(ownerRow);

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
  if (
    scrollToTop &&
    els.resultsSummary &&
    els.resultsSummary.getBoundingClientRect().top < 0
  ) {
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
    pageBtn.className =
      entry === pageInfo.currentPage ? 'pagination-btn active' : 'pagination-btn';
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

function render() {
  const facets = collectFacets(state.miniatures);
  renderFacets(facets);

  const filtered = filterMiniatures(
    state.miniatures,
    state.filters,
    state.availability
  );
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
    updateDetailNavigation();
  }
}

function closeDetailBorrowForm() {
  els.detailBorrowForm.reset();
  els.detailBorrowError.classList.add('hidden');
  els.detailBorrowError.textContent = '';
  els.detailBorrowForm.classList.add('hidden');
}

function openDetailBorrowForm(mode) {
  const mini = state.selectedMiniature;
  if (!mini) return;
  const avail = getMiniatureAvailability(mini, state.availability);
  if (avail.availableQty <= 0) {
    showToast('None available to borrow right now.', true);
    return;
  }

  state.detailBorrowMode = mode === 'handoff' ? 'handoff' : 'request';
  const isHandOff = state.detailBorrowMode === 'handoff';

  els.detailBorrowForm.reset();
  els.detailBorrowError.classList.add('hidden');
  els.detailBorrowError.textContent = '';
  els.detailHandOffBorrowerWrap.classList.toggle('hidden', !isHandOff);
  els.detailBorrowName.required = isHandOff;
  els.detailBorrowQty.max = String(avail.availableQty);
  els.detailBorrowQty.value = '1';
  els.detailBorrowSubmitBtn.textContent = isHandOff
    ? 'Log Hand-Off'
    : 'Send Request';
  els.detailBorrowForm.classList.remove('hidden');

  if (isHandOff) {
    els.detailBorrowName.focus();
  } else {
    els.detailBorrowQty.focus();
  }
}

function renderDetailLoanSection(mini) {
  const avail = getMiniatureAvailability(mini, state.availability);
  const info = describeAvailability(avail);
  els.detailAvailBadge.className = `avail-pill ${info.cls}`;
  els.detailAvailBadge.textContent = info.text;

  const canManage = canEditMiniature(mini, state.profile);
  const canBorrow = canRequestBorrow(mini, state.profile, avail);

  els.detailRequestBorrowBtn.classList.toggle('hidden', !canBorrow);
  els.detailLogHandOffBtn.classList.toggle(
    'hidden',
    !(canManage && avail.availableQty > 0)
  );
}

function updateDetailNavigation() {
  const nav = getDetailNavigationState(
    state.visibleMiniatures,
    state.selectedMiniature?.id
  );
  const showNav = nav.index >= 0 && nav.total > 1;

  els.detailNavBar.classList.toggle('hidden', !showNav);
  els.detailNavCounter.textContent = showNav
    ? `${nav.index + 1} / ${nav.total}`
    : '';
  els.detailPrevBtn.disabled = !nav.hasPrev;
  els.detailNextBtn.disabled = !nav.hasNext;

  els.lightboxPrevBtn.classList.toggle('hidden', !showNav);
  els.lightboxNextBtn.classList.toggle('hidden', !showNav);
  els.lightboxPrevBtn.disabled = !nav.hasPrev;
  els.lightboxNextBtn.disabled = !nav.hasNext;

  if (!els.imageLightbox.classList.contains('hidden') && state.selectedMiniature) {
    els.lightboxCaption.textContent = showNav
      ? `${state.selectedMiniature.name} (${nav.index + 1} / ${nav.total})`
      : state.selectedMiniature.name || '';
  }

  return nav;
}

function openDetailModal(mini, { historyMode = 'push' } = {}) {
  state.selectedMiniature = mini;
  closeDetailBorrowForm();
  els.detailName.textContent = mini.name;
  els.detailSubtitle.textContent =
    mini.subtitle || [mini.size, mini.creature_type].filter(Boolean).join(' ');
  els.detailImg.src = resolveImageUrl(mini.image_url);
  els.detailImg.alt = mini.name;
  els.detailImg.onerror = () => {
    if (els.detailImg.src !== FALLBACK_SVG_URL) {
      els.detailImg.src = FALLBACK_SVG_URL;
    }
  };

  els.detailOwner.textContent = mini.owner || 'Unknown';
  els.detailType.textContent = mini.creature_type || '—';
  els.detailSize.textContent = mini.size || '—';
  els.detailQuantity.textContent = String(mini.quantity || 1);

  if (mini.notes) {
    els.detailNotesWrap.textContent = mini.notes;
    els.detailNotesWrap.classList.remove('hidden');
  } else {
    els.detailNotesWrap.textContent = '';
    els.detailNotesWrap.classList.add('hidden');
  }

  renderDetailLoanSection(mini);

  els.detailTags.replaceChildren();
  for (const tag of mini.tags) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'tag-pill';
    pill.textContent = tag;
    pill.addEventListener('click', () => {
      closeDetailModal();
      if (!state.filters.tags.includes(tag)) {
        state.filters.tags.push(tag);
      }
      state.currentPage = 1;
      render();
    });
    els.detailTags.appendChild(pill);
  }

  els.detailAuthActions.classList.toggle(
    'hidden',
    !canEditMiniature(mini, state.profile)
  );
  updateDetailNavigation();
  els.detailModal.classList.remove('hidden');

  if (historyMode !== 'none') {
    syncModalUrl({ type: 'mini', id: mini.id }, historyMode);
  }
}

function closeDetailModal({ syncUrl = true } = {}) {
  closeImageLightbox();
  closeDetailBorrowForm();
  state.selectedMiniature = null;
  els.detailModal.classList.add('hidden');
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function showLoginNotice(message, resendEmail = '') {
  state.pendingConfirmEmail = resendEmail || '';
  els.loginNoticeText.textContent = message;
  els.loginNoticeActions.classList.toggle('hidden', !state.pendingConfirmEmail);
  els.loginNotice.classList.remove('hidden');
}

function hideLoginNotice() {
  state.pendingConfirmEmail = '';
  els.loginNoticeText.textContent = '';
  els.loginNoticeActions.classList.add('hidden');
  els.loginNotice.classList.add('hidden');
}

function setAuthMode(mode, { keepNotice = false } = {}) {
  state.authMode =
    mode === 'signup' ? 'signup' : mode === 'forgot' ? 'forgot' : 'signin';
  const isSignUp = state.authMode === 'signup';
  const isForgot = state.authMode === 'forgot';
  const isSignIn = state.authMode === 'signin';

  els.loginModalTitle.textContent = isForgot
    ? 'Reset Password'
    : 'Contributor Access';
  els.loginTabs.classList.toggle('hidden', isForgot);
  els.tabSignInBtn.classList.toggle('active', isSignIn);
  els.tabSignInBtn.setAttribute('aria-selected', String(isSignIn));
  els.tabSignUpBtn.classList.toggle('active', isSignUp);
  els.tabSignUpBtn.setAttribute('aria-selected', String(isSignUp));

  els.loginUsernameLabel.textContent = isSignUp
    ? 'Username'
    : 'Username or Email';
  els.loginUsername.placeholder = isSignUp
    ? 'e.g. alex'
    : 'e.g. mavis or you@example.com';

  els.loginEmailWrap.classList.toggle('hidden', !isSignUp);
  els.loginEmail.required = isSignUp;

  els.loginPasswordWrap.classList.toggle('hidden', isForgot);
  els.loginPassword.required = !isForgot;
  els.loginPassword.autocomplete = isSignUp ? 'new-password' : 'current-password';
  els.forgotPasswordBtn.classList.toggle('hidden', !isSignIn);

  els.loginPasswordConfirmWrap.classList.toggle('hidden', !isSignUp);
  els.loginPasswordConfirm.required = isSignUp;

  els.signUpNote.classList.toggle('hidden', !isSignUp);
  els.forgotNote.classList.toggle('hidden', !isForgot);
  els.loginDemoHint.classList.toggle(
    'hidden',
    !isSignIn || store.mode !== 'demo'
  );

  els.forgotBackBtn.classList.toggle('hidden', !isForgot);
  els.loginCancelBtn.classList.toggle('hidden', isForgot);
  els.loginSubmitBtn.textContent = isForgot
    ? 'Send Reset Link'
    : isSignUp
      ? 'Create Account'
      : 'Sign In';

  els.loginError.classList.add('hidden');
  els.loginError.textContent = '';
  if (!keepNotice) {
    hideLoginNotice();
  }
}

function openLoginModal() {
  els.loginForm.reset();
  setAuthMode('signin');
  els.loginModal.classList.remove('hidden');
  els.loginUsername.focus();
}

function closeLoginModal() {
  hideLoginNotice();
  els.loginModal.classList.add('hidden');
  if (!state.user && state.pendingModalRoute) {
    state.pendingModalRoute = null;
    syncModalUrl(null, 'replace');
  }
}

async function loadAndRenderUsers() {
  els.usersError.classList.add('hidden');
  els.usersList.replaceChildren();

  const loading = document.createElement('p');
  loading.className = 'upload-hint';
  loading.textContent = 'Loading contributors...';
  els.usersList.appendChild(loading);

  try {
    const rawProfiles = await store.listProfiles();
    const profiles = sortProfilesForAdmin(rawProfiles);
    state.pendingCount = profiles.filter((p) => !p.approved).length;
    renderManageUsersButton();

    els.usersList.replaceChildren();
    if (profiles.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'upload-hint';
      empty.textContent = 'No contributor accounts yet.';
      els.usersList.appendChild(empty);
      return;
    }

    const currentUserId = state.user?.id;

    for (const profile of profiles) {
      const row = document.createElement('div');
      row.className = 'user-row';

      const meta = document.createElement('div');
      meta.className = 'user-meta';

      const nameLine = document.createElement('div');
      nameLine.className = 'user-name-line';

      const nameEl = document.createElement('span');
      nameEl.textContent = profile.username;
      nameLine.appendChild(nameEl);

      if (profile.is_admin) {
        const adminPill = document.createElement('span');
        adminPill.className = 'status-pill admin';
        adminPill.textContent = 'Admin';
        nameLine.appendChild(adminPill);
      }

      const statusPill = document.createElement('span');
      statusPill.className = profile.approved
        ? 'status-pill approved'
        : 'status-pill pending';
      statusPill.textContent = profile.approved ? 'Approved' : 'Pending';
      nameLine.appendChild(statusPill);

      const emailState = getEmailConfirmationState(
        profile,
        CONFIG.USERNAME_EMAIL_DOMAIN
      );
      const emailPill = document.createElement('span');
      if (emailState.confirmedEmail) {
        emailPill.className = 'status-pill approved';
        emailPill.textContent = 'Email Confirmed';
      } else if (emailState.pendingEmail) {
        emailPill.className = 'status-pill email-pending';
        emailPill.textContent = 'Email Pending';
      } else {
        emailPill.className = 'status-pill unconfirmed';
        emailPill.textContent = 'No Confirmed Email';
      }
      nameLine.appendChild(emailPill);

      meta.appendChild(nameLine);

      const sub = document.createElement('span');
      sub.className = 'user-sub';
      sub.textContent =
        emailState.confirmedEmail ||
        emailState.pendingEmail ||
        getRegisteredEmail(profile, CONFIG.USERNAME_EMAIL_DOMAIN) ||
        profile.email ||
        profile.id;
      meta.appendChild(sub);

      row.appendChild(meta);

      const actions = document.createElement('div');
      if (profile.id === currentUserId) {
        const selfTag = document.createElement('span');
        selfTag.className = 'user-sub';
        selfTag.textContent = 'You';
        actions.appendChild(selfTag);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = profile.approved
          ? 'btn btn-danger btn-sm'
          : 'btn btn-primary btn-sm';
        btn.textContent = profile.approved ? 'Revoke' : 'Approve';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            await store.setUserApproval(profile.id, !profile.approved);
            showToast(
              profile.approved
                ? `Revoked access for ${profile.username}.`
                : `Approved ${profile.username}!`
            );
            await loadAndRenderUsers();
          } catch (err) {
            showToast(err?.message || 'Could not update contributor.', true);
            btn.disabled = false;
          }
        });
        actions.appendChild(btn);
      }
      row.appendChild(actions);

      els.usersList.appendChild(row);
    }
  } catch (err) {
    els.usersList.replaceChildren();
    els.usersError.textContent =
      err?.message || 'Could not load contributor profiles.';
    els.usersError.classList.remove('hidden');
  }
}

async function openUsersModal({ historyMode = 'push' } = {}) {
  if (!isAdmin(state.profile)) return;
  els.usersModal.classList.remove('hidden');
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'users' }, historyMode);
  }
  await loadAndRenderUsers();
}

function closeUsersModal({ syncUrl = true } = {}) {
  els.usersModal.classList.add('hidden');
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function renderEditorTags() {
  els.editorActiveTags.replaceChildren();
  for (const tag of state.editorTags) {
    const chip = document.createElement('span');
    chip.className = 'active-tag-chip';
    const text = document.createElement('span');
    text.textContent = tag;
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.setAttribute('aria-label', `Remove tag ${tag}`);
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      state.editorTags = state.editorTags.filter((t) => t !== tag);
      renderEditorTags();
    });
    chip.appendChild(text);
    chip.appendChild(removeBtn);
    els.editorActiveTags.appendChild(chip);
  }

  const allSuggestions = new Set(SUGGESTED_TAGS);
  for (const mini of state.miniatures) {
    for (const tag of mini.tags) allSuggestions.add(tag);
  }
  const available = Array.from(allSuggestions)
    .filter((tag) => !state.editorTags.includes(tag))
    .sort((a, b) => a.localeCompare(b));

  els.editorSuggestedTags.replaceChildren();
  for (const tag of available) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip';
    btn.textContent = `+ ${tag}`;
    btn.addEventListener('click', () => {
      addEditorTag(tag);
    });
    els.editorSuggestedTags.appendChild(btn);
  }
}

function addEditorTag(raw) {
  const parts = String(raw ?? '').split(',');
  let added = false;
  for (const part of parts) {
    const clean = normalizeTag(part);
    if (clean && !state.editorTags.includes(clean)) {
      state.editorTags.push(clean);
      added = true;
    }
  }
  if (added) {
    state.editorTags.sort((a, b) => a.localeCompare(b));
    renderEditorTags();
  }
}

function showEditorPreview(src) {
  if (src && isSafeImageUrl(src)) {
    els.uploadPreview.src = src;
    els.uploadPreview.classList.remove('hidden');
  } else {
    els.uploadPreview.removeAttribute('src');
    els.uploadPreview.classList.add('hidden');
  }
  updateAiAutofillButtonState();
}

const AI_AUTO_PREF_KEY = 'mavis_ai_autofill_auto';

function loadAiAutoPref() {
  try {
    return localStorage.getItem(AI_AUTO_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveAiAutoPref(enabled) {
  try {
    localStorage.setItem(AI_AUTO_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

function getEditorCurrentImageUrl() {
  const inputUrl = els.editorImageUrl.value.trim();
  if (inputUrl) return inputUrl;
  const previewSrc = els.uploadPreview.getAttribute('src') || '';
  return previewSrc.trim();
}

function updateAiAutofillButtonState() {
  if (!els.editorAiFillBtn) return;
  const hasImage = Boolean(state.editorFile || getEditorCurrentImageUrl());
  els.editorAiFillBtn.disabled = state.aiAnalyzing || !hasImage;
  els.editorAiFillBtn.setAttribute('aria-busy', state.aiAnalyzing ? 'true' : 'false');
  if (els.editorAiBtnSpinner) {
    els.editorAiBtnSpinner.classList.toggle('hidden', !state.aiAnalyzing);
  }
  if (els.editorAiBtnLabel) {
    els.editorAiBtnLabel.textContent = state.aiAnalyzing
      ? 'Analyzing...'
      : '✨ Auto-Fill with AI';
  }
}

function setAiInfoOpen(open) {
  if (!els.editorAiInfoBox || !els.editorAiInfoBtn) return;
  els.editorAiInfoBox.classList.toggle('hidden', !open);
  els.editorAiInfoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setAiStatus(text = '', { variant = 'info', showUndo = false, loading = false } = {}) {
  if (!els.editorAiStatus || !els.editorAiStatusText || !els.editorAiUndoBtn) {
    return;
  }
  els.editorAiStatus.classList.remove('hidden', 'is-success', 'is-error');
  if (els.editorAiStatusSpinner) {
    els.editorAiStatusSpinner.classList.toggle('hidden', !loading);
  }
  if (!text) {
    els.editorAiStatus.classList.add('hidden');
    els.editorAiStatusText.textContent = '';
    els.editorAiUndoBtn.classList.add('hidden');
    return;
  }
  if (variant === 'success') els.editorAiStatus.classList.add('is-success');
  if (variant === 'error') els.editorAiStatus.classList.add('is-error');
  els.editorAiStatusText.textContent = text;
  els.editorAiUndoBtn.classList.toggle('hidden', !showUndo);
}

function captureEditorSnapshot() {
  return {
    name: els.editorName.value,
    creature_type: els.editorType.value,
    size: els.editorSize.value,
    subtitle: els.editorSubtitle.value,
    quantity: els.editorQuantity.value,
    tags: [...state.editorTags],
    notes: els.editorNotes.value,
  };
}

function restoreEditorSnapshot(snapshot) {
  if (!snapshot) return;
  els.editorName.value = snapshot.name;
  els.editorType.value = snapshot.creature_type;
  els.editorSize.value = snapshot.size;
  els.editorSubtitle.value = snapshot.subtitle;
  els.editorQuantity.value = snapshot.quantity;
  els.editorNotes.value = snapshot.notes;
  state.editorTags = [...snapshot.tags];
  renderEditorTags();
}

async function runAiAutofill() {
  if (state.aiAnalyzing) return;
  const currentImageUrl = getEditorCurrentImageUrl();
  if (!state.editorFile && !currentImageUrl) {
    setAiStatus('Select or upload a miniature photo first.', { variant: 'error' });
    return;
  }

  const nameHint = sanitizeAiNameHint(els.editorName.value);
  state.aiUndoSnapshot = captureEditorSnapshot();
  state.aiAnalyzing = true;
  updateAiAutofillButtonState();
  setAiStatus(
    nameHint
      ? `Analyzing photo with AI (using name "${nameHint}")...`
      : 'Analyzing photo with AI...',
    {
      variant: 'info',
      showUndo: false,
      loading: true,
    }
  );

  try {
    const result = await store.analyzeMiniatureImage({
      file: state.editorFile,
      imageUrl: currentImageUrl,
      nameHint,
    });
    const s = result.suggestion;
    if (!nameHint && s.name) els.editorName.value = s.name;
    if (s.creature_type) els.editorType.value = s.creature_type;
    if (s.size) els.editorSize.value = s.size;
    if (s.subtitle) els.editorSubtitle.value = s.subtitle;
    if (s.quantity >= 1) els.editorQuantity.value = String(s.quantity);
    if (s.notes) els.editorNotes.value = s.notes;
    if (Array.isArray(s.tags) && s.tags.length > 0) {
      state.editorTags = [...s.tags];
      renderEditorTags();
    }

    const msg = result.demo
      ? nameHint
        ? `Demo proposal applied using "${nameHint}" — connect Supabase + GEMINI_API_KEY for real photo analysis.`
        : 'Demo proposal applied — connect Supabase + GEMINI_API_KEY for real photo analysis.'
      : nameHint
      ? `AI proposal applied using "${nameHint}" — review and edit any fields before saving.`
      : 'AI proposal applied — review and edit any fields before saving.';
    setAiStatus(msg, { variant: 'success', showUndo: true });
  } catch (err) {
    state.aiUndoSnapshot = null;
    setAiStatus(
      err?.message || 'AI Auto-Fill failed. You can fill in the fields manually.',
      { variant: 'error', showUndo: false }
    );
  } finally {
    state.aiAnalyzing = false;
    updateAiAutofillButtonState();
  }
}

function handleSelectedFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please choose an image file.', true);
    return;
  }
  state.editorFile = file;
  state.aiUndoSnapshot = null;
  setAiStatus('');
  updateAiAutofillButtonState();

  const reader = new FileReader();
  reader.onload = () => showEditorPreview(String(reader.result));
  reader.readAsDataURL(file);

  if (
    els.editorAiAutoToggle?.checked &&
    !els.editorId.value &&
    !els.editorName.value.trim()
  ) {
    runAiAutofill();
  }
}

function openEditorModal(mini = null) {
  if (!state.user) {
    openLoginModal();
    return;
  }
  if (!canContribute(state.profile)) {
    showToast('Your account is still pending admin approval.', true);
    return;
  }
  if (mini && !canEditMiniature(mini, state.profile)) {
    showToast('You can only edit miniatures you own.', true);
    return;
  }

  const admin = isAdmin(state.profile);
  els.editorOwner.readOnly = !admin;
  els.editorOwner.title = admin
    ? ''
    : 'Owner is locked to your account name.';

  els.editorError.classList.add('hidden');
  els.editorError.textContent = '';
  els.editorFileInput.value = '';
  state.editorFile = null;
  state.aiAnalyzing = false;
  state.aiUndoSnapshot = null;
  if (els.editorAiAutoToggle) {
    els.editorAiAutoToggle.checked = loadAiAutoPref();
  }
  setAiInfoOpen(false);
  setAiStatus('');

  if (mini) {
    els.editorTitle.textContent = `Edit ${mini.name}`;
    els.editorId.value = mini.id;
    els.editorName.value = mini.name;
    els.editorOwner.value = mini.owner || '';
    els.editorType.value = mini.creature_type || '';
    els.editorSize.value = mini.size || '';
    els.editorSubtitle.value = mini.subtitle || '';
    els.editorQuantity.value = String(mini.quantity || 1);
    els.editorLendable.checked = mini.lendable !== false;
    els.editorNotes.value = mini.notes || '';
    els.editorImageUrl.value =
      mini.image_url && !mini.image_url.startsWith('data:') ? mini.image_url : '';
    state.editorExistingImagePath = mini.image_path || null;
    state.editorTags = [...mini.tags];
    showEditorPreview(mini.image_url);
  } else {
    els.editorTitle.textContent = 'Add Miniature';
    els.editorForm.reset();
    els.editorId.value = '';
    els.editorOwner.value =
      state.profile?.username || displayNameFromUser(state.user);
    els.editorQuantity.value = '1';
    els.editorLendable.checked = true;
    state.editorExistingImagePath = null;
    state.editorTags = [];
    showEditorPreview('');
  }

  renderEditorTags();
  updateAiAutofillButtonState();
  els.editorModal.classList.remove('hidden');
  els.editorName.focus();
}

function closeEditorModal() {
  state.aiAnalyzing = false;
  state.aiUndoSnapshot = null;
  setAiInfoOpen(false);
  setAiStatus('');
  updateAiAutofillButtonState();
  els.editorModal.classList.add('hidden');
}

function stopCameraStream() {
  if (state.cameraStream) {
    for (const track of state.cameraStream.getTracks()) {
      track.stop();
    }
    state.cameraStream = null;
  }
  if (els.cameraVideo) {
    els.cameraVideo.srcObject = null;
  }
}

async function startCameraStream() {
  stopCameraStream();
  els.cameraCaptureBtn.disabled = true;
  els.cameraError.classList.add('hidden');
  els.cameraError.textContent = '';

  if (!navigator.mediaDevices?.getUserMedia) {
    els.cameraError.textContent =
      'Camera access is not supported in this browser (HTTPS is required).';
    els.cameraError.classList.remove('hidden');
    return;
  }

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: state.cameraFacing },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
    } catch (err) {
      if (err && err.name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } else {
        throw err;
      }
    }

    if (els.cameraModal.classList.contains('hidden')) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    state.cameraStream = stream;
    els.cameraVideo.srcObject = stream;
    await els.cameraVideo.play();
    els.cameraCaptureBtn.disabled = false;
  } catch (err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      els.cameraError.textContent =
        'Camera permission was denied. Please allow camera access for this site in your browser settings.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      els.cameraError.textContent = 'No camera was detected on this device.';
    } else {
      els.cameraError.textContent =
        err?.message || 'Could not start the camera.';
    }
    els.cameraError.classList.remove('hidden');
  }
}

function openCameraModal() {
  state.cameraFacing = 'environment';
  els.cameraModal.classList.remove('hidden');
  startCameraStream();
}

function closeCameraModal() {
  stopCameraStream();
  els.cameraModal.classList.add('hidden');
}

function captureCameraPhoto() {
  const video = els.cameraVideo;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) {
    showToast('Camera is not ready yet.', true);
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    showToast('Could not capture photo.', true);
    return;
  }
  ctx.drawImage(video, 0, 0, width, height);

  els.cameraCaptureBtn.disabled = true;
  canvas.toBlob(
    (blob) => {
      if (!blob) {
        showToast('Failed to capture image.', true);
        els.cameraCaptureBtn.disabled = false;
        return;
      }
      const file = new File([blob], `camera-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      handleSelectedFile(file);
      closeCameraModal();
    },
    'image/jpeg',
    0.92
  );
}

function renderRoadmapItems() {
  const admin = isAdmin(state.profile);
  const contributor = canContribute(state.profile);
  els.roadmapAdminWrap.classList.toggle('hidden', !contributor);
  els.roadmapSetupNotice.classList.toggle(
    'hidden',
    !(admin && state.roadmapTableMissing)
  );

  const sorted = sortRoadmapItems(state.roadmapItems);
  els.roadmapList.replaceChildren();

  if (sorted.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'upload-hint';
    empty.textContent = 'No planned improvements yet.';
    els.roadmapList.appendChild(empty);
    return;
  }

  for (const item of sorted) {
    const li = document.createElement('li');
    li.className = item.done ? 'roadmap-item done' : 'roadmap-item';

    const header = document.createElement('div');
    header.className = 'roadmap-item-header';

    const titleRow = document.createElement('div');
    titleRow.className = 'roadmap-title-row';
    const titleEl = document.createElement('strong');
    titleEl.textContent = item.title;
    titleRow.appendChild(titleEl);

    if (item.done) {
      const donePill = document.createElement('span');
      donePill.className = 'status-pill approved';
      donePill.textContent = 'Done';
      titleRow.appendChild(donePill);
    }

    header.appendChild(titleRow);

    if (admin) {
      const actions = document.createElement('div');
      actions.className = 'roadmap-item-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      toggleBtn.textContent = item.done ? 'Reopen' : 'Mark Done';
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try {
          const updated = await store.saveRoadmapItem({
            ...item,
            done: !item.done,
          });
          state.roadmapItems = state.roadmapItems.map((entry) =>
            entry.id === updated.id ? updated : entry
          );
          renderRoadmapItems();
          showToast(
            updated.done
              ? `Marked "${updated.title}" as done.`
              : `Reopened "${updated.title}".`
          );
        } catch (err) {
          showToast(err?.message || 'Could not update item.', true);
          toggleBtn.disabled = false;
        }
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openRoadmapForm(item));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger btn-sm';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async () => {
        if (!window.confirm(`Delete "${item.title}" from the roadmap?`)) return;
        deleteBtn.disabled = true;
        try {
          await store.deleteRoadmapItem(item.id);
          state.roadmapItems = state.roadmapItems.filter(
            (entry) => entry.id !== item.id
          );
          renderRoadmapItems();
          showToast(`Removed "${item.title}".`);
        } catch (err) {
          showToast(err?.message || 'Could not delete item.', true);
          deleteBtn.disabled = false;
        }
      });

      actions.appendChild(toggleBtn);
      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);
      header.appendChild(actions);
    }

    li.appendChild(header);

    if (item.description) {
      const descEl = document.createElement('p');
      descEl.textContent = item.description;
      li.appendChild(descEl);
    }

    els.roadmapList.appendChild(li);
  }
}

function openRoadmapForm(item = null) {
  if (item && !isAdmin(state.profile)) {
    showToast('Only admins can edit roadmap items.', true);
    return;
  }
  if (!canContribute(state.profile)) {
    showToast('Only approved contributors can add requests.', true);
    return;
  }

  els.roadmapError.classList.add('hidden');
  els.roadmapError.textContent = '';

  if (item) {
    els.roadmapItemId.value = item.id;
    els.roadmapTitleInput.value = item.title;
    els.roadmapDescInput.value = item.description || '';
    els.roadmapSaveBtn.textContent = 'Update Item';
  } else {
    els.roadmapForm.reset();
    els.roadmapItemId.value = '';
    els.roadmapSaveBtn.textContent = 'Add Item';
  }

  els.roadmapForm.classList.remove('hidden');
  els.roadmapAddToggleBtn.classList.add('hidden');
  els.roadmapTitleInput.focus();
}

function closeRoadmapForm() {
  els.roadmapForm.reset();
  els.roadmapItemId.value = '';
  els.roadmapForm.classList.add('hidden');
  els.roadmapAddToggleBtn.classList.remove('hidden');
}

async function loadAndRenderRoadmap() {
  els.roadmapError.classList.add('hidden');
  els.roadmapList.replaceChildren();
  const loading = document.createElement('li');
  loading.className = 'upload-hint';
  loading.textContent = 'Loading roadmap...';
  els.roadmapList.appendChild(loading);

  try {
    const { items, tableMissing } = await store.listRoadmapItems();
    state.roadmapItems = items;
    state.roadmapTableMissing = Boolean(tableMissing);
    renderRoadmapItems();
  } catch (err) {
    els.roadmapList.replaceChildren();
    els.roadmapError.textContent =
      err?.message || 'Could not load roadmap items.';
    els.roadmapError.classList.remove('hidden');
  }
}

function openRoadmapModal({ historyMode = 'push' } = {}) {
  closeRoadmapForm();
  els.roadmapModal.classList.remove('hidden');
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'roadmap' }, historyMode);
  }
  loadAndRenderRoadmap();
}

function closeRoadmapModal({ syncUrl = true } = {}) {
  closeRoadmapForm();
  els.roadmapModal.classList.add('hidden');
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function renderLoansModal() {
  els.loansSetupNotice.classList.toggle('hidden', !state.loansTableMissing);
  els.loansError.classList.add('hidden');

  const minisById = getMiniaturesMap();
  const categorized = categorizeLoansForUser(
    state.loans,
    minisById,
    state.profile
  );

  els.tabLoansIncoming.textContent = `Incoming (${categorized.incoming.length})`;
  els.tabLoansLent.textContent = `Lent Out (${categorized.lentOut.length})`;
  els.tabLoansMine.textContent = `My Borrows (${categorized.myBorrows.length})`;

  els.tabLoansIncoming.classList.toggle('active', state.loansTab === 'incoming');
  els.tabLoansIncoming.setAttribute(
    'aria-selected',
    String(state.loansTab === 'incoming')
  );
  els.tabLoansLent.classList.toggle('active', state.loansTab === 'lent');
  els.tabLoansLent.setAttribute('aria-selected', String(state.loansTab === 'lent'));
  els.tabLoansMine.classList.toggle('active', state.loansTab === 'mine');
  els.tabLoansMine.setAttribute('aria-selected', String(state.loansTab === 'mine'));

  let activeList = categorized.incoming;
  let emptyText = 'No incoming borrow requests.';
  if (state.loansTab === 'lent') {
    activeList = categorized.lentOut;
    emptyText = 'None of your miniatures are currently lent out.';
  } else if (state.loansTab === 'mine') {
    activeList = categorized.myBorrows;
    emptyText = 'You have no pending requests or active borrows.';
  }

  els.loansList.replaceChildren();
  if (activeList.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = emptyText;
    els.loansList.appendChild(empty);
    return;
  }

  for (const loan of activeList) {
    const mini = minisById.get(loan.miniature_id);
    const row = document.createElement('div');
    row.className = 'user-row';

    const meta = document.createElement('div');
    meta.className = 'user-meta';

    const nameLine = document.createElement('div');
    nameLine.className = 'user-name-line';

    if (mini) {
      const miniBtn = document.createElement('button');
      miniBtn.type = 'button';
      miniBtn.className = 'loan-mini-link';
      miniBtn.textContent =
        loan.quantity > 1 ? `${mini.name} ×${loan.quantity}` : mini.name;
      miniBtn.addEventListener('click', () => {
        closeLoansModal({ syncUrl: false });
        openDetailModal(mini);
      });
      nameLine.appendChild(miniBtn);
    } else {
      const fallbackTitle = document.createElement('span');
      fallbackTitle.textContent = `Miniature ×${loan.quantity}`;
      nameLine.appendChild(fallbackTitle);
    }

    const statusPill = document.createElement('span');
    statusPill.className =
      loan.status === 'active'
        ? 'status-pill approved'
        : 'status-pill pending';
    statusPill.textContent = loan.status === 'active' ? 'Borrowed' : 'Pending';
    nameLine.appendChild(statusPill);
    meta.appendChild(nameLine);

    const details = [];
    if (state.loansTab === 'mine') {
      details.push(`Owner: ${mini?.owner || 'Unknown'}`);
    } else {
      details.push(`Borrower: ${loan.borrower_name}`);
    }
    if (loan.needed_by) details.push(`Needed by: ${loan.needed_by}`);
    if (loan.note) details.push(loan.note);

    const sub = document.createElement('span');
    sub.className = 'user-sub';
    sub.textContent = details.join(' • ');
    meta.appendChild(sub);

    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'roadmap-item-actions';

    if (state.loansTab === 'incoming') {
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-primary btn-sm';
      approveBtn.textContent = 'Approve';
      approveBtn.addEventListener('click', async () => {
        approveBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'active');
          showToast(`Approved request from ${loan.borrower_name}!`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not approve request.', true);
          approveBtn.disabled = false;
        }
      });

      const declineBtn = document.createElement('button');
      declineBtn.type = 'button';
      declineBtn.className = 'btn btn-danger btn-sm';
      declineBtn.textContent = 'Decline';
      declineBtn.addEventListener('click', async () => {
        declineBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'declined');
          showToast(`Declined request from ${loan.borrower_name}.`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not decline request.', true);
          declineBtn.disabled = false;
        }
      });

      actions.appendChild(approveBtn);
      actions.appendChild(declineBtn);
    } else if (state.loansTab === 'lent') {
      const returnBtn = document.createElement('button');
      returnBtn.type = 'button';
      returnBtn.className = 'btn btn-primary btn-sm';
      returnBtn.textContent = 'Mark Returned';
      returnBtn.addEventListener('click', async () => {
        returnBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'returned');
          showToast(`Marked returned from ${loan.borrower_name}.`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not mark returned.', true);
          returnBtn.disabled = false;
        }
      });
      actions.appendChild(returnBtn);
    } else if (state.loansTab === 'mine' && loan.status === 'pending') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary btn-sm';
      cancelBtn.textContent = 'Cancel Request';
      cancelBtn.addEventListener('click', async () => {
        cancelBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'cancelled');
          showToast('Borrow request cancelled.');
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not cancel request.', true);
          cancelBtn.disabled = false;
        }
      });
      actions.appendChild(cancelBtn);
    }

    row.appendChild(actions);
    els.loansList.appendChild(row);
  }
}

async function openLoansModal({ tab = null, historyMode = 'push' } = {}) {
  if (!canContribute(state.profile)) return;
  const { incoming } = categorizeLoansForUser(
    state.loans,
    getMiniaturesMap(),
    state.profile
  );
  if (tab && ['incoming', 'lent', 'mine'].includes(tab)) {
    state.loansTab = tab;
  } else {
    state.loansTab = incoming.length > 0 ? 'incoming' : state.loansTab || 'incoming';
  }
  els.loansModal.classList.remove('hidden');
  renderLoansModal();
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'loans', tab: state.loansTab }, historyMode);
  }
  await refreshLoans();
}

function closeLoansModal({ syncUrl = true } = {}) {
  els.loansModal.classList.add('hidden');
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function clearAccountErrors() {
  els.accountUsernameError.classList.add('hidden');
  els.accountUsernameError.textContent = '';
  els.accountEmailError.classList.add('hidden');
  els.accountEmailError.textContent = '';
  els.accountNotificationsError.classList.add('hidden');
  els.accountNotificationsError.textContent = '';
  els.accountPasswordError.classList.add('hidden');
  els.accountPasswordError.textContent = '';
}

function renderAccountModal() {
  const profile = state.profile;
  const displayName =
    profile?.username || displayNameFromUser(state.user) || 'Adventurer';
  const roleLabel = isAdmin(profile)
    ? 'Admin'
    : canContribute(profile)
      ? 'Approved Contributor'
      : 'Pending Approval';
  els.accountSubtitle.textContent = `${displayName} • ${roleLabel}`;
  els.accountUsernameInput.value = profile?.username || displayName;

  const emailState = getEmailConfirmationState(
    profile,
    CONFIG.USERNAME_EMAIL_DOMAIN
  );
  els.accountEmailStatus.classList.remove('registered', 'pending', 'unconfirmed');

  if (emailState.status === 'confirmed') {
    els.accountEmailStatus.textContent = 'Confirmed';
    els.accountEmailStatus.classList.add('registered');
    els.accountEmailInput.value = emailState.confirmedEmail;
    els.accountEmailHint.textContent =
      'Password recovery and email notifications are active for this address.';
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = 'Change Email';
  } else if (emailState.status === 'pending') {
    els.accountEmailStatus.textContent = 'Pending Confirmation';
    els.accountEmailStatus.classList.add('pending');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent = emailState.confirmedEmail
      ? `Current confirmed email (${emailState.confirmedEmail}) remains active until you confirm the new address.`
      : 'Check your inbox and click the confirmation link to activate password recovery and notifications.';
    els.accountEmailPendingText.textContent = `Awaiting confirmation for ${emailState.pendingEmail}.`;
    els.accountEmailPendingBox.classList.remove('hidden');
    els.accountEmailSubmitBtn.textContent = 'Update Pending Email';
  } else {
    els.accountEmailStatus.textContent = 'Not Confirmed';
    els.accountEmailStatus.classList.add('unconfirmed');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent =
      'Confirm a real email address to unlock password reset and email notifications.';
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = 'Send Confirmation Link';
  }

  const admin = isAdmin(profile);
  els.notifyBorrowRequests.checked = profile?.notify_borrow_requests !== false;
  els.notifyAdminApprovals.checked = profile?.notify_admin_approvals !== false;
  els.notifyAdminApprovalsWrap.classList.toggle('hidden', !admin);
  els.notifyBorrowRequests.disabled = !emailState.canReceiveNotifications;
  els.notifyAdminApprovals.disabled =
    !admin || !emailState.canReceiveNotifications;
  els.accountNotificationsSubmitBtn.disabled = !emailState.canReceiveNotifications;
  els.accountNotificationsHint.classList.toggle(
    'hidden',
    emailState.canReceiveNotifications
  );
}

function openAccountModal({ historyMode = 'push' } = {}) {
  if (!state.user) return;
  clearAccountErrors();
  els.accountPasswordForm.reset();
  renderAccountModal();
  els.accountModal.classList.remove('hidden');
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'account' }, historyMode);
  }
  els.accountUsernameInput.focus();
}

function closeAccountModal({ syncUrl = true } = {}) {
  els.accountModal.classList.add('hidden');
  clearAccountErrors();
  els.accountPasswordForm.reset();
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function openRecoveryModal() {
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
  els.recoveryModal.classList.remove('hidden');
  els.recoveryNewPassword.focus();
}

function closeRecoveryModal() {
  els.recoveryModal.classList.add('hidden');
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
}

function cleanAuthCallbackUrl() {
  if (typeof window === 'undefined' || !window.history || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  let changed = false;
  for (const key of ['auth', 'code', 'message', 'error', 'error_code', 'error_description']) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }

  const rawHash = window.location.hash || '';
  const hasAuthHash =
    rawHash.includes('access_token=') ||
    rawHash.includes('refresh_token=') ||
    rawHash.includes('type=') ||
    rawHash.includes('message=') ||
    rawHash.includes('error=');
  const nextHash = hasAuthHash ? '' : rawHash;
  if (hasAuthHash) changed = true;

  if (!changed) return;
  const search = params.toString();
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ''}${nextHash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
}

function syncLightboxToMiniature(mini) {
  if (!mini) return;
  els.lightboxImg.src = resolveImageUrl(mini.image_url);
  els.lightboxImg.alt = mini.name || 'Miniature full-size photo';
  els.lightboxImg.onerror = () => {
    if (els.lightboxImg.src !== FALLBACK_SVG_URL) {
      els.lightboxImg.src = FALLBACK_SVG_URL;
    }
  };
  const nav = updateDetailNavigation();
  els.lightboxCaption.textContent =
    nav.index >= 0 && nav.total > 1
      ? `${mini.name} (${nav.index + 1} / ${nav.total})`
      : mini.name || '';
}

function openImageLightbox(mini) {
  if (!mini) return;
  els.imageLightbox.classList.remove('hidden');
  syncLightboxToMiniature(mini);
}

function closeImageLightbox() {
  els.imageLightbox.classList.add('hidden');
  els.lightboxImg.onerror = null;
  els.lightboxImg.removeAttribute('src');
  els.lightboxCaption.textContent = '';
  els.lightboxPrevBtn.classList.add('hidden');
  els.lightboxNextBtn.classList.add('hidden');
}

function navigateDetail(direction) {
  if (!state.selectedMiniature || els.detailModal.classList.contains('hidden')) {
    return;
  }
  const nav = getDetailNavigationState(
    state.visibleMiniatures,
    state.selectedMiniature.id
  );
  const target = direction < 0 ? nav.prev : nav.next;
  if (!target) return;

  openDetailModal(target, { historyMode: 'replace' });
  if (!els.imageLightbox.classList.contains('hidden')) {
    syncLightboxToMiniature(target);
  }
}

function closeAllModals({ syncUrl = true } = {}) {
  closeImageLightbox();
  closeCameraModal();
  closeRecoveryModal();
  closeDetailModal({ syncUrl: false });
  closeLoginModal();
  closeUsersModal({ syncUrl: false });
  closeLoansModal({ syncUrl: false });
  closeAccountModal({ syncUrl: false });
  closeEditorModal();
  closeRoadmapModal({ syncUrl: false });
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function applyModalRoute(route, { fromPopstate = false } = {}) {
  if (fromPopstate) {
    closeAllModals({ syncUrl: false });
  }
  if (!route || route.type === 'none') return;

  switch (route.type) {
    case 'mini': {
      const mini = state.miniatures.find((m) => m.id === route.id);
      if (mini) {
        const filteredIdx = state.filteredMiniatures.findIndex(
          (m) => m.id === mini.id
        );
        if (filteredIdx >= 0) {
          const targetPage = Math.floor(filteredIdx / CONFIG.PAGE_SIZE) + 1;
          if (targetPage !== state.currentPage) {
            state.currentPage = targetPage;
            render();
          }
        }
        openDetailModal(mini, { historyMode: 'none' });
      } else {
        syncModalUrl(null, 'replace');
        showToast('That miniature link could not be found.', true);
      }
      break;
    }
    case 'roadmap':
      openRoadmapModal({ historyMode: 'none' });
      break;
    case 'loans':
      if (canContribute(state.profile)) {
        openLoansModal({ tab: route.tab, historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast('Sign in to view the Lending Ledger.');
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast('Approved contributor access is required to view Loans.', true);
      }
      break;
    case 'users':
      if (isAdmin(state.profile)) {
        openUsersModal({ historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast('Sign in as an admin to manage contributors.');
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast('Admin access is required to manage contributors.', true);
      }
      break;
    case 'account':
      if (state.user) {
        openAccountModal({ historyMode: 'none' });
      } else {
        state.pendingModalRoute = route;
        showToast('Sign in to manage your account settings.');
        openLoginModal();
      }
      break;
    default:
      break;
  }
}

function wireEvents() {
  els.searchInput.addEventListener('input', (e) => {
    state.filters.query = e.target.value;
    state.currentPage = 1;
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
    render();
  });

  els.ownerFilterSearch.addEventListener('input', (e) => {
    state.ownerSearch = e.target.value;
    render();
  });

  els.tagFilterSearch.addEventListener('input', (e) => {
    state.tagSearch = e.target.value;
    render();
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
    render();
  });

  els.clearFiltersBtn.addEventListener('click', clearAllFilters);
  els.emptyClearBtn.addEventListener('click', clearAllFilters);

  els.dismissDemoBtn.addEventListener('click', () => {
    els.demoBanner.classList.add('hidden');
  });

  els.resetDemoBtn.addEventListener('click', async () => {
    if (typeof store.resetDemoData === 'function') {
      state.miniatures = store.resetDemoData();
      await refreshLoans();
      clearAllFilters();
      showToast('Demo catalog, loans, and contributor accounts restored.');
    }
  });

  els.checkApprovalBtn.addEventListener('click', async () => {
    els.checkApprovalBtn.disabled = true;
    try {
      const refreshed = await store.refreshProfile();
      if (canContribute(refreshed)) {
        showToast('Access approved! You can now add miniatures.');
      } else if (refreshed?.error) {
        showToast(refreshed.error, true);
      } else {
        showToast('Still pending admin approval.');
      }
    } catch (err) {
      showToast(err?.message || 'Could not check status.', true);
    } finally {
      els.checkApprovalBtn.disabled = false;
    }
  });

  // Auth & Sign-Up Modal
  els.loginOpenBtn.addEventListener('click', openLoginModal);
  els.loginCloseBtn.addEventListener('click', closeLoginModal);
  els.loginCancelBtn.addEventListener('click', closeLoginModal);
  els.tabSignInBtn.addEventListener('click', () => setAuthMode('signin'));
  els.tabSignUpBtn.addEventListener('click', () => setAuthMode('signup'));
  els.forgotPasswordBtn.addEventListener('click', () => {
    setAuthMode('forgot');
    els.loginUsername.focus();
  });
  els.forgotBackBtn.addEventListener('click', () => {
    setAuthMode('signin');
    els.loginUsername.focus();
  });

  els.loginResendBtn.addEventListener('click', async () => {
    if (!state.pendingConfirmEmail) return;
    els.loginResendBtn.disabled = true;
    els.loginResendBtn.textContent = 'Sending...';
    try {
      await store.resendSignupConfirmation(state.pendingConfirmEmail);
      showToast(`Confirmation email resent to ${state.pendingConfirmEmail}.`);
    } catch (err) {
      els.loginError.textContent =
        err?.message || 'Could not resend confirmation email.';
      els.loginError.classList.remove('hidden');
    } finally {
      els.loginResendBtn.disabled = false;
      els.loginResendBtn.textContent = 'Resend Confirmation Email';
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await store.signOut();
    showToast('Signed out.');
  });

  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.loginError.classList.add('hidden');
    hideLoginNotice();

    const mode = state.authMode;
    const isSignUp = mode === 'signup';
    const isForgot = mode === 'forgot';
    const username = els.loginUsername.value.trim();
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;

    if (isSignUp) {
      const userCheck = validateUsername(username);
      if (!userCheck.valid) {
        els.loginError.textContent = userCheck.error;
        els.loginError.classList.remove('hidden');
        return;
      }
      const emailCheck = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!emailCheck.valid) {
        els.loginError.textContent = emailCheck.error;
        els.loginError.classList.remove('hidden');
        return;
      }
      if (password.length < 6) {
        els.loginError.textContent = 'Password must be at least 6 characters.';
        els.loginError.classList.remove('hidden');
        return;
      }
      if (password !== els.loginPasswordConfirm.value) {
        els.loginError.textContent = 'Passwords do not match.';
        els.loginError.classList.remove('hidden');
        return;
      }
    }

    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = isForgot
      ? 'Sending...'
      : isSignUp
        ? 'Creating...'
        : 'Signing in...';

    try {
      if (isForgot) {
        await store.requestPasswordReset(username);
        showLoginNotice(
          'Password reset link sent! Check your email inbox (and spam folder).'
        );
        showToast('Password reset link sent!');
      } else if (isSignUp) {
        const res = await store.signUp(username, email, password);
        if (res.needsEmailConfirmation) {
          setAuthMode('signin', { keepNotice: true });
          showLoginNotice(
            `Account created! We sent a confirmation link to ${res.email}. Confirm your email, then sign in while an admin approves your account.`,
            res.email
          );
          showToast('Confirmation email sent!');
        } else {
          closeLoginModal();
          if (canContribute(res.profile)) {
            showToast('Admin account created and approved!');
          } else {
            showToast('Access requested! An admin can now approve your account.');
          }
        }
      } else {
        const res = await store.signIn(username, password);
        closeLoginModal();
        if (canContribute(res.profile)) {
          showToast('Welcome back!');
        } else {
          showToast('Signed in (pending admin approval).');
        }
      }
    } catch (err) {
      if (err?.isEmailNotConfirmed && err?.unconfirmedEmail) {
        els.loginError.textContent =
          'Please confirm your email address before signing in.';
        els.loginError.classList.remove('hidden');
        showLoginNotice(
          `Confirmation pending for ${err.unconfirmedEmail}.`,
          err.unconfirmedEmail
        );
      } else {
        els.loginError.textContent = err?.message || 'Authentication failed.';
        els.loginError.classList.remove('hidden');
      }
    } finally {
      els.loginSubmitBtn.disabled = false;
      els.loginSubmitBtn.textContent =
        state.authMode === 'forgot'
          ? 'Send Reset Link'
          : state.authMode === 'signup'
            ? 'Create Account'
            : 'Sign In';
    }
  });

  // Admin Manage Contributors modal
  els.manageUsersBtn.addEventListener('click', () => openUsersModal());
  els.usersRefreshBtn.addEventListener('click', loadAndRenderUsers);
  els.usersCloseBtn.addEventListener('click', () => closeUsersModal());
  els.usersModal.addEventListener('click', (e) => {
    if (e.target === els.usersModal) closeUsersModal();
  });

  // Lending Ledger (Loans) modal
  els.loansOpenBtn.addEventListener('click', () => openLoansModal());
  els.loansShareBtn.addEventListener('click', () => {
    copyShareUrl({ type: 'loans', tab: state.loansTab }, 'Loans');
  });
  els.loansRefreshBtn.addEventListener('click', refreshLoans);
  els.loansCloseBtn.addEventListener('click', () => closeLoansModal());
  els.loansModal.addEventListener('click', (e) => {
    if (e.target === els.loansModal) closeLoansModal();
  });

  // Account Settings modal
  els.accountOpenBtn.addEventListener('click', () => openAccountModal());
  els.accountCloseBtn.addEventListener('click', () => closeAccountModal());
  els.accountModal.addEventListener('click', (e) => {
    if (e.target === els.accountModal) closeAccountModal();
  });

  els.accountUsernameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountUsernameError.classList.add('hidden');
    const check = validateUsername(els.accountUsernameInput.value);
    if (!check.valid) {
      els.accountUsernameError.textContent = check.error;
      els.accountUsernameError.classList.remove('hidden');
      return;
    }

    const oldUsername = state.profile?.username || '';
    els.accountUsernameSubmitBtn.disabled = true;
    els.accountUsernameSubmitBtn.textContent = 'Saving...';
    try {
      await store.updateUsername(check.value);
      if (oldUsername) {
        const oldLower = oldUsername.trim().toLowerCase();
        state.filters.owners = state.filters.owners.map((owner) =>
          String(owner).trim().toLowerCase() === oldLower ? check.value : owner
        );
      }
      state.miniatures = await store.listMiniatures();
      await refreshLoans();
      render();
      renderAccountModal();
      showToast('Username updated!');
    } catch (err) {
      els.accountUsernameError.textContent =
        err?.message || 'Could not update username.';
      els.accountUsernameError.classList.remove('hidden');
    } finally {
      els.accountUsernameSubmitBtn.disabled = false;
      els.accountUsernameSubmitBtn.textContent = 'Save Username';
    }
  });

  els.accountEmailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountEmailError.classList.add('hidden');
    const check = validateContactEmail(
      els.accountEmailInput.value,
      CONFIG.USERNAME_EMAIL_DOMAIN
    );
    if (!check.valid) {
      els.accountEmailError.textContent = check.error;
      els.accountEmailError.classList.remove('hidden');
      return;
    }

    els.accountEmailSubmitBtn.disabled = true;
    els.accountEmailSubmitBtn.textContent = 'Sending...';
    try {
      const res = await store.updateContactEmail(check.value);
      renderAccountModal();
      showToast(
        res?.needsConfirmation
          ? `Confirmation link sent to ${check.value}! Check your inbox to verify.`
          : 'Email address confirmed!'
      );
    } catch (err) {
      els.accountEmailError.textContent =
        err?.message || 'Could not update email address.';
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailSubmitBtn.disabled = false;
      renderAccountModal();
    }
  });

  els.accountEmailResendBtn.addEventListener('click', async () => {
    const emailState = getEmailConfirmationState(
      state.profile,
      CONFIG.USERNAME_EMAIL_DOMAIN
    );
    if (!emailState.pendingEmail) return;
    els.accountEmailError.classList.add('hidden');
    els.accountEmailResendBtn.disabled = true;
    els.accountEmailResendBtn.textContent = 'Sending...';
    try {
      if (emailState.isEmailChange) {
        await store.resendEmailChangeConfirmation(emailState.pendingEmail);
      } else {
        await store.resendSignupConfirmation(emailState.pendingEmail);
      }
      showToast(`Confirmation email resent to ${emailState.pendingEmail}.`);
    } catch (err) {
      els.accountEmailError.textContent =
        err?.message || 'Could not resend confirmation email.';
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailResendBtn.disabled = false;
      els.accountEmailResendBtn.textContent = 'Resend Confirmation';
    }
  });

  els.accountNotificationsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountNotificationsError.classList.add('hidden');
    els.accountNotificationsSubmitBtn.disabled = true;
    els.accountNotificationsSubmitBtn.textContent = 'Saving...';
    try {
      await store.updateNotificationPreferences({
        notify_borrow_requests: els.notifyBorrowRequests.checked,
        notify_admin_approvals: isAdmin(state.profile)
          ? els.notifyAdminApprovals.checked
          : null,
      });
      renderAccountModal();
      showToast('Notification preferences saved!');
    } catch (err) {
      els.accountNotificationsError.textContent =
        err?.message || 'Could not save notification preferences.';
      els.accountNotificationsError.classList.remove('hidden');
    } finally {
      els.accountNotificationsSubmitBtn.disabled = false;
      els.accountNotificationsSubmitBtn.textContent = 'Save Preferences';
    }
  });

  // Password Recovery modal
  els.recoveryCloseBtn.addEventListener('click', closeRecoveryModal);
  els.recoveryCancelBtn.addEventListener('click', closeRecoveryModal);
  els.recoveryModal.addEventListener('click', (e) => {
    if (e.target === els.recoveryModal) closeRecoveryModal();
  });
  els.recoveryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.recoveryError.classList.add('hidden');
    const check = validatePasswordChange(
      els.recoveryNewPassword.value,
      els.recoveryConfirmPassword.value
    );
    if (!check.valid) {
      els.recoveryError.textContent = check.error;
      els.recoveryError.classList.remove('hidden');
      return;
    }

    els.recoverySubmitBtn.disabled = true;
    els.recoverySubmitBtn.textContent = 'Saving...';
    try {
      await store.updatePassword(els.recoveryNewPassword.value);
      closeRecoveryModal();
      cleanAuthCallbackUrl();
      showToast('Password updated! You are now signed in.');
    } catch (err) {
      els.recoveryError.textContent =
        err?.message || 'Could not update password.';
      els.recoveryError.classList.remove('hidden');
    } finally {
      els.recoverySubmitBtn.disabled = false;
      els.recoverySubmitBtn.textContent = 'Save New Password';
    }
  });

  els.accountPasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountPasswordError.classList.add('hidden');
    const check = validatePasswordChange(
      els.accountNewPassword.value,
      els.accountConfirmPassword.value
    );
    if (!check.valid) {
      els.accountPasswordError.textContent = check.error;
      els.accountPasswordError.classList.remove('hidden');
      return;
    }

    els.accountPasswordSubmitBtn.disabled = true;
    els.accountPasswordSubmitBtn.textContent = 'Updating...';
    try {
      await store.updatePassword(els.accountNewPassword.value);
      els.accountPasswordForm.reset();
      showToast('Password updated!');
    } catch (err) {
      els.accountPasswordError.textContent =
        err?.message || 'Could not update password.';
      els.accountPasswordError.classList.remove('hidden');
    } finally {
      els.accountPasswordSubmitBtn.disabled = false;
      els.accountPasswordSubmitBtn.textContent = 'Update Password';
    }
  });
  els.tabLoansIncoming.addEventListener('click', () => {
    state.loansTab = 'incoming';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
  els.tabLoansLent.addEventListener('click', () => {
    state.loansTab = 'lent';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
  els.tabLoansMine.addEventListener('click', () => {
    state.loansTab = 'mine';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });

  // Detail modal borrow & hand-off forms
  els.detailRequestBorrowBtn.addEventListener('click', () =>
    openDetailBorrowForm('request')
  );
  els.detailLogHandOffBtn.addEventListener('click', () =>
    openDetailBorrowForm('handoff')
  );
  els.detailBorrowCancelBtn.addEventListener('click', closeDetailBorrowForm);
  els.detailBorrowForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mini = state.selectedMiniature;
    if (!mini) return;

    els.detailBorrowError.classList.add('hidden');
    const avail = getMiniatureAvailability(mini, state.availability);
    const qty = Number.parseInt(els.detailBorrowQty.value, 10) || 1;
    if (qty < 1 || qty > avail.availableQty) {
      els.detailBorrowError.textContent = `Please enter a quantity between 1 and ${avail.availableQty}.`;
      els.detailBorrowError.classList.remove('hidden');
      return;
    }

    const isHandOff = state.detailBorrowMode === 'handoff';
    const borrowerName = els.detailBorrowName.value.trim();
    if (isHandOff && !borrowerName) {
      els.detailBorrowError.textContent = 'Please enter the borrower name.';
      els.detailBorrowError.classList.remove('hidden');
      return;
    }

    els.detailBorrowSubmitBtn.disabled = true;
    try {
      if (isHandOff) {
        await store.logHandOff({
          miniature_id: mini.id,
          borrower_name: borrowerName,
          quantity: qty,
          note: els.detailBorrowNote.value.trim(),
          needed_by: els.detailBorrowDate.value || null,
        });
        showToast(`Logged hand-off to ${borrowerName}.`);
      } else {
        await store.requestLoan({
          miniature_id: mini.id,
          quantity: qty,
          note: els.detailBorrowNote.value.trim(),
          needed_by: els.detailBorrowDate.value || null,
        });
        showToast(`Borrow request sent to ${mini.owner}!`);
      }
      closeDetailBorrowForm();
      await refreshLoans();
    } catch (err) {
      els.detailBorrowError.textContent =
        err?.message || 'Could not save loan.';
      els.detailBorrowError.classList.remove('hidden');
    } finally {
      els.detailBorrowSubmitBtn.disabled = false;
    }
  });

  // Detail modal
  els.detailShareBtn.addEventListener('click', () => {
    const mini = state.selectedMiniature;
    if (mini) {
      copyShareUrl({ type: 'mini', id: mini.id }, mini.name);
    }
  });
  els.detailCloseBtn.addEventListener('click', () => closeDetailModal());
  els.detailModal.addEventListener('click', (e) => {
    if (e.target === els.detailModal) closeDetailModal();
  });
  els.detailPrevBtn.addEventListener('click', () => navigateDetail(-1));
  els.detailNextBtn.addEventListener('click', () => navigateDetail(1));
  els.detailImg.addEventListener('click', () => {
    const mini = state.selectedMiniature;
    if (mini) {
      openImageLightbox(mini);
    }
  });
  els.detailImg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const mini = state.selectedMiniature;
      if (mini) {
        openImageLightbox(mini);
      }
    }
  });

  // Full-size image lightbox
  els.lightboxCloseBtn.addEventListener('click', closeImageLightbox);
  els.lightboxPrevBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetail(-1);
  });
  els.lightboxNextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetail(1);
  });
  els.imageLightbox.addEventListener('click', (e) => {
    if (e.target === els.imageLightbox || e.target === els.lightboxImg) {
      closeImageLightbox();
    }
  });

  // Roadmap modal
  els.roadmapOpenBtn.addEventListener('click', () => openRoadmapModal());
  els.roadmapShareBtn.addEventListener('click', () => {
    copyShareUrl({ type: 'roadmap' }, 'Roadmap');
  });
  els.roadmapCloseBtn.addEventListener('click', () => closeRoadmapModal());
  els.roadmapModal.addEventListener('click', (e) => {
    if (e.target === els.roadmapModal) closeRoadmapModal();
  });
  els.roadmapAddToggleBtn.addEventListener('click', () => openRoadmapForm(null));
  els.roadmapCancelEditBtn.addEventListener('click', closeRoadmapForm);
  els.roadmapForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.roadmapError.classList.add('hidden');
    const title = els.roadmapTitleInput.value.trim();
    if (!title) {
      els.roadmapError.textContent = 'Please enter a title.';
      els.roadmapError.classList.remove('hidden');
      return;
    }

    const editId = els.roadmapItemId.value || null;
    const existing = editId
      ? state.roadmapItems.find((entry) => entry.id === editId)
      : null;

    els.roadmapSaveBtn.disabled = true;
    try {
      const saved = await store.saveRoadmapItem({
        id: editId,
        title,
        description: els.roadmapDescInput.value.trim(),
        done: existing ? existing.done : false,
      });

      if (editId) {
        state.roadmapItems = state.roadmapItems.map((entry) =>
          entry.id === saved.id ? saved : entry
        );
        showToast(`Updated "${saved.title}".`);
      } else {
        state.roadmapItems.push(saved);
        showToast(`Added "${saved.title}" to roadmap.`);
      }

      closeRoadmapForm();
      renderRoadmapItems();
    } catch (err) {
      els.roadmapError.textContent =
        err?.message || 'Could not save roadmap item.';
      els.roadmapError.classList.remove('hidden');
    } finally {
      els.roadmapSaveBtn.disabled = false;
    }
  });

  els.detailEditBtn.addEventListener('click', () => {
    const mini = state.selectedMiniature;
    closeDetailModal();
    if (mini) openEditorModal(mini);
  });

  els.detailDeleteBtn.addEventListener('click', async () => {
    const mini = state.selectedMiniature;
    if (!mini) return;
    if (!window.confirm(`Delete "${mini.name}" from the compendium?`)) return;

    els.detailDeleteBtn.disabled = true;
    try {
      await store.deleteMiniature(mini);
      state.miniatures = state.miniatures.filter((m) => m.id !== mini.id);
      closeDetailModal();
      render();
      showToast(`Deleted "${mini.name}".`);
    } catch (err) {
      showToast(err?.message || 'Failed to delete miniature.', true);
    } finally {
      els.detailDeleteBtn.disabled = false;
    }
  });

  // Editor modal
  els.addMiniBtn.addEventListener('click', () => openEditorModal(null));
  els.editorCloseBtn.addEventListener('click', closeEditorModal);
  els.editorCancelBtn.addEventListener('click', closeEditorModal);
  els.editorModal.addEventListener('click', (e) => {
    if (e.target === els.editorModal) closeEditorModal();
  });
  els.loginModal.addEventListener('click', (e) => {
    if (e.target === els.loginModal) closeLoginModal();
  });

  els.uploadDropzone.addEventListener('click', () => els.editorFileInput.click());
  els.uploadDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.editorFileInput.click();
    }
  });
  els.uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.uploadDropzone.classList.add('drag-over');
  });
  els.uploadDropzone.addEventListener('dragleave', () => {
    els.uploadDropzone.classList.remove('drag-over');
  });
  els.uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.uploadDropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleSelectedFile(file);
  });

  els.editorFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleSelectedFile(file);
  });

  els.editorTakePhotoBtn.addEventListener('click', openCameraModal);
  els.cameraCloseBtn.addEventListener('click', closeCameraModal);
  els.cameraCancelBtn.addEventListener('click', closeCameraModal);
  els.cameraModal.addEventListener('click', (e) => {
    if (e.target === els.cameraModal) closeCameraModal();
  });
  els.cameraFlipBtn.addEventListener('click', () => {
    state.cameraFacing =
      state.cameraFacing === 'environment' ? 'user' : 'environment';
    startCameraStream();
  });
  els.cameraCaptureBtn.addEventListener('click', captureCameraPhoto);

  els.editorImageUrl.addEventListener('input', (e) => {
    if (!state.editorFile) {
      showEditorPreview(e.target.value.trim());
    }
    updateAiAutofillButtonState();
  });

  if (els.editorAiFillBtn) {
    els.editorAiFillBtn.addEventListener('click', () => {
      runAiAutofill();
    });
  }

  if (els.editorAiInfoBtn && els.editorAiInfoBox) {
    els.editorAiInfoBtn.addEventListener('click', () => {
      const isHidden = els.editorAiInfoBox.classList.contains('hidden');
      setAiInfoOpen(isHidden);
    });
  }

  if (els.editorAiUndoBtn) {
    els.editorAiUndoBtn.addEventListener('click', () => {
      if (!state.aiUndoSnapshot) return;
      restoreEditorSnapshot(state.aiUndoSnapshot);
      state.aiUndoSnapshot = null;
      setAiStatus('Reverted AI proposal.', { variant: 'info', showUndo: false });
    });
  }

  if (els.editorAiAutoToggle) {
    els.editorAiAutoToggle.addEventListener('change', (e) => {
      saveAiAutoPref(Boolean(e.target.checked));
    });
  }

  els.editorTagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addEditorTag(els.editorTagInput.value);
      els.editorTagInput.value = '';
    }
  });

  els.editorAddTagBtn.addEventListener('click', () => {
    addEditorTag(els.editorTagInput.value);
    els.editorTagInput.value = '';
  });

  els.editorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.editorError.classList.add('hidden');

    if (els.editorTagInput.value.trim()) {
      addEditorTag(els.editorTagInput.value);
      els.editorTagInput.value = '';
    }

    const existingId = els.editorId.value || null;
    const existingMini = existingId
      ? state.miniatures.find((m) => m.id === existingId)
      : null;

    const imageUrlInput = els.editorImageUrl.value.trim();
    const effectiveUrl =
      imageUrlInput || (existingMini ? existingMini.image_url : '');

    if (!state.editorFile && !effectiveUrl) {
      els.editorError.textContent =
        'Please upload an image file or enter an image URL.';
      els.editorError.classList.remove('hidden');
      return;
    }

    if (!state.editorFile && imageUrlInput && !isSafeImageUrl(imageUrlInput)) {
      els.editorError.textContent =
        'Image URL must start with https:// or http://.';
      els.editorError.classList.remove('hidden');
      return;
    }

    els.editorSubmitBtn.disabled = true;
    els.editorSubmitBtn.textContent = 'Saving...';

    try {
      const saved = await store.saveMiniature(
        {
          id: existingId,
          name: els.editorName.value.trim(),
          owner: els.editorOwner.value.trim(),
          creature_type: els.editorType.value,
          size: els.editorSize.value,
          subtitle: els.editorSubtitle.value.trim(),
          quantity: els.editorQuantity.value,
          lendable: els.editorLendable.checked,
          tags: state.editorTags,
          notes: els.editorNotes.value.trim(),
          image_url: effectiveUrl,
          image_path: state.editorExistingImagePath,
        },
        state.editorFile
      );

      if (existingId) {
        state.miniatures = state.miniatures.map((m) =>
          m.id === saved.id ? saved : m
        );
        showToast(`Updated "${saved.name}".`);
      } else {
        state.miniatures.push(saved);
        showToast(`Added "${saved.name}" to the compendium!`);
      }

      closeEditorModal();
      render();
    } catch (err) {
      els.editorError.textContent = err?.message || 'Failed to save miniature.';
      els.editorError.classList.remove('hidden');
    } finally {
      els.editorSubmitBtn.disabled = false;
      els.editorSubmitBtn.textContent = 'Save Miniature';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.imageLightbox.classList.contains('hidden')) {
        closeImageLightbox();
      } else if (!els.cameraModal.classList.contains('hidden')) {
        closeCameraModal();
      } else {
        closeAllModals();
      }
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (e.altKey || e.ctrlKey || e.metaKey || isEditableTarget(e.target)) {
        return;
      }
      const detailOpen =
        !els.detailModal.classList.contains('hidden') && state.selectedMiniature;
      if (!detailOpen) return;

      const blockedByOtherModal =
        !els.editorModal.classList.contains('hidden') ||
        !els.loginModal.classList.contains('hidden') ||
        !els.usersModal.classList.contains('hidden') ||
        !els.loansModal.classList.contains('hidden') ||
        !els.accountModal.classList.contains('hidden') ||
        !els.recoveryModal.classList.contains('hidden') ||
        !els.roadmapModal.classList.contains('hidden') ||
        !els.cameraModal.classList.contains('hidden');
      if (blockedByOtherModal) return;

      e.preventDefault();
      navigateDetail(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });

  window.addEventListener('popstate', () => {
    if (!state.dataLoaded) return;
    applyModalRoute(parseModalRoute(window.location.search), {
      fromPopstate: true,
    });
  });
}

async function init() {
  populateSelectOptions(els.typeSelect, CREATURE_TYPES, 'All Types');
  populateSelectOptions(els.sizeSelect, SIZES, 'All Sizes');
  populateSelectOptions(els.editorType, CREATURE_TYPES, 'Select type...');
  populateSelectOptions(els.editorSize, SIZES, 'Select size...');

  if (isMobileCameraSupported()) {
    els.mobileCameraWrap.classList.remove('hidden');
  }

  if (store.mode === 'demo') {
    els.demoBanner.classList.remove('hidden');
  }

  wireEvents();

  try {
    await store.initAuth(({ user, profile, event, initialCallback }) => {
      state.user = user;
      state.profile = profile;
      renderAuth();
      refreshPendingCount();
      refreshLoans();

      if (event === 'PASSWORD_RECOVERY') {
        cleanAuthCallbackUrl();
        openRecoveryModal();
      } else if (!state.initialCallbackHandled && initialCallback?.hasAuthParams) {
        state.initialCallbackHandled = true;
        if (initialCallback.hasError) {
          cleanAuthCallbackUrl();
          showToast(
            initialCallback.errorMessage ||
              'Authentication link is invalid or has expired.',
            true
          );
        } else if (initialCallback.hasInfoMessage) {
          cleanAuthCallbackUrl();
          showToast(initialCallback.infoMessage);
        } else if (initialCallback.isRecovery && user) {
          cleanAuthCallbackUrl();
          openRecoveryModal();
        } else if (initialCallback.isEmailConfirmation) {
          cleanAuthCallbackUrl();
          showToast(
            user
              ? 'Email address confirmed!'
              : 'Email confirmed! You can now sign in.'
          );
        }
      }

      if (state.dataLoaded && state.pendingModalRoute && state.user) {
        const pending = state.pendingModalRoute;
        state.pendingModalRoute = null;
        applyModalRoute(pending);
        if (
          (pending.type === 'loans' && !els.loansModal.classList.contains('hidden')) ||
          (pending.type === 'users' && !els.usersModal.classList.contains('hidden')) ||
          (pending.type === 'account' && !els.accountModal.classList.contains('hidden'))
        ) {
          syncModalUrl(pending, 'replace');
        }
      }
    });
    const [minis, loanResult, availResult] = await Promise.all([
      store.listMiniatures(),
      store.listLoans(),
      store.listAvailability(),
    ]);
    state.miniatures = minis;
    state.loans = loanResult.loans;
    state.loansTableMissing = Boolean(loanResult.tableMissing);
    state.availability =
      availResult.availability instanceof Map
        ? availResult.availability
        : buildBorrowedQuantityMap(loanResult.loans);
    state.dataLoaded = true;
    renderAuth();
    render();
    applyModalRoute(parseModalRoute(window.location.search));
  } catch (err) {
    els.resultsSummary.textContent = 'Could not load miniatures.';
    showToast(err?.message || 'Failed to initialize compendium.', true);
  }
}

init();
