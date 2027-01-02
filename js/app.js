import { mergePreviewContestWins } from './badges.js';
import { CONFIG, CREATURE_TYPES, SIZES, SYSTEMS } from './config.js';
import {
  buildBorrowedQuantityMap,
  canContribute,
  canEditMiniature,
  canUploadMiniatures,
  countUserUploadedImages,
  displayNameFromUser,
  expandLocalizedSearchQuery,
  isBlocked,
  isModerator,
  parseInviteCodeParam,
  parseModalRoute,
} from './filters.js';
import {
  cleanAuthCallbackUrl,
  els,
  ensureMiniaturesByIdsLoaded,
  ensureOwnerMiniaturesLoaded,
  getMiniaturesMap,
  isEditableTarget,
  populateSelectOptions,
  rememberMiniatures,
  showToast,
  state,
  store,
  syncContestBadgeOverrides,
  syncModalUrl,
} from './state.js';
import {
  applyFiltersFromUrl,
  clearAllFilters,
  clearLoadingSkeletons,
  computeScopedIdsForServer,
  render,
  renderLoadingSkeletons,
  wireGalleryEvents,
} from './gallery.js';
import {
  applyStaticTranslations,
  getLocale,
  getSupportedLocales,
  initI18n,
  renderRichText,
  setLocale,
  t,
  translateCreatureType,
  translateSize,
} from './i18n.js';
import { wireModalFocusTrap } from './modal-a11y.js';
import {
  addToBorrowBag,
  getBorrowBagQuantity,
  loadBorrowBag,
  reconcileBorrowBag,
  wireBorrowBagEvents,
} from './modals/borrow-bag.js';
import { closeConfirmDialog, isConfirmDialogOpen, wireConfirmEvents } from './modals/confirm.js';
import { captureError, initTelemetry, setMonitoringUser } from './telemetry.js';
import { createUsernameNode } from './username-symbols.js';
import {
  closeCameraModal,
  isMobileCameraSupported,
  openCameraModal,
  wireCameraEvents,
} from './camera.js';
import {
  closeDetailModal,
  closeImageLightbox,
  navigateDetailByArrow,
  openDetailModal,
  refreshDetailModalLanguage,
  renderDetailLoanSection,
  updateDetailNavigation,
  wireDetailEvents,
} from './modals/detail.js';
import {
  closeEditorModal,
  handleSelectedFile,
  openEditorModal,
  refreshEditorModalLanguage,
  wireEditorEvents,
} from './modals/editor.js';
import {
  closeLoansModal,
  openLoansModal,
  refreshLoans,
  renderLoansButton,
  renderLoansModal,
  wireLoansEvents,
} from './modals/loans.js';
import {
  closeAccountMenu,
  closeAccountModal,
  closeLoginModal,
  closeProfileSettingsModal,
  closeRecoveryModal,
  openAccountModal,
  openLoginModal,
  openProfileSettingsModal,
  openRecoveryModal,
  refreshLoginModalLanguage,
  renderAccountMenuAvatar,
  renderAccountModal,
  renderProfileSettingsModal,
  syncDarkModeToggleUI,
  wireAccountEvents,
} from './modals/account.js';
import { initTheme } from './theme.js';
import {
  closeUsersModal,
  openUsersModal,
  refreshPendingCount,
  refreshUsersModalLanguage,
  renderManageUsersButton,
  wireUsersEvents,
} from './modals/users.js';
import {
  closeFaqModal,
  openFaqModal,
  refreshFaqModalLanguage,
  renderFaqModal,
  wireFaqEvents,
} from './modals/faq.js';
import {
  closeLibrariesModal,
  applySharedLibraryFromUrl,
  clearSharedLibrary,
  handleShareLibrary,
  handleToggleFavourite,
  loadCollections,
  openLibrariesModal,
  openPublicLibraryInGallery,
  refreshLibrariesModalLanguage,
  renderDetailCollections,
  wireLibrariesEvents,
} from './modals/libraries.js';
import {
  closeLfgModal,
  openLfgModal,
  refreshLfgModalLanguage,
  wireLfgEvents,
} from './modals/lfg.js';
import {
  closeContestsModal,
  loadContestsBanner,
  openContestsModal,
  refreshContestsModalLanguage,
  wireContestsEvents,
} from './modals/contests.js';
import {
  closeForumPage,
  openForumPage,
  refreshForumPageLanguage,
  wireForumEvents,
} from './modals/forum.js';
import {
  closeDecorationsPreviewPage,
  isDecorationsPreviewPageOpen,
  openDecorationsPreviewPage,
  refreshDecorationsPreviewLanguage,
  wireDecorationsPreviewEvents,
} from './modals/preview.js';
import {
  closeMessagesModal,
  openMessagesModal,
  openMessagesWithUser,
  refreshMessagesModalLanguage,
  refreshUnreadMessageCount,
  renderMessagesButton,
  wireMessagesEvents,
} from './modals/messages.js';
import {
  closeProfilePage,
  isProfilePageOpen,
  loadFollows,
  loadPublicContributors,
  openProfilePage,
  refreshProfilePageLanguage,
  renderProfilePage,
  wireProfileEvents,
} from './modals/profile.js';

function refreshLiveSubscription() {
  if (typeof state.liveUnsubscribe === 'function') {
    state.liveUnsubscribe();
    state.liveUnsubscribe = null;
  }
  if (state.dataLoaded && typeof store.subscribeToLiveUpdates === 'function') {
    state.liveUnsubscribe = store.subscribeToLiveUpdates(() => {
      if (state.dataLoaded) {
        refreshLoans({ silent: true, forceRender: false });
      }
    });
  }
}

function triggerLiveRefresh() {
  if (!state.dataLoaded) return;
  if (Date.now() - state.lastLiveRefreshAt < CONFIG.LIVE_REFRESH_COOLDOWN_MS) return;
  refreshLoans({ silent: true, forceRender: false });
  refreshPendingCount();
}

function populateLocalizedSelects() {
  populateSelectOptions(
    els.typeSelect,
    CREATURE_TYPES,
    t('filters.allTypes'),
    translateCreatureType
  );
  populateSelectOptions(els.sizeSelect, SIZES, t('filters.allSizes'), translateSize);
  populateSelectOptions(els.systemSelect, SYSTEMS, t('filters.allSystems'));
  populateSelectOptions(
    els.editorType,
    CREATURE_TYPES,
    t('editor.selectType'),
    translateCreatureType
  );
  populateSelectOptions(els.editorSize, SIZES, t('editor.selectSize'), translateSize);
  populateSelectOptions(els.editorSystem, SYSTEMS, t('editor.selectSystem'));
}

function populateLanguageSelect() {
  if (!els.langSelect) return;
  els.langSelect.replaceChildren();
  for (const locale of getSupportedLocales()) {
    const opt = document.createElement('option');
    opt.value = locale.code;
    opt.textContent = locale.shortLabel || locale.code.toUpperCase();
    els.langSelect.appendChild(opt);
  }
  els.langSelect.value = getLocale();
}

function applyLanguageUI() {
  applyStaticTranslations();
  if (els.langSelect) {
    els.langSelect.value = getLocale();
  }
  populateLocalizedSelects();
  renderAuth();
  refreshDetailModalLanguage();
  if (els.loansModal && !els.loansModal.classList.contains('hidden')) {
    renderLoansModal();
  }
  refreshUsersModalLanguage();
  refreshLoginModalLanguage();
  refreshEditorModalLanguage();
  refreshFaqModalLanguage();
  refreshLibrariesModalLanguage();
  refreshLfgModalLanguage();
  refreshContestsModalLanguage();
  refreshForumPageLanguage();
  refreshDecorationsPreviewLanguage();
  refreshMessagesModalLanguage();
  refreshProfilePageLanguage();
}

function renderAuth({ skipRender = false } = {}) {
  const approved = canContribute(state.profile);
  const canUpload = canUploadMiniatures(state.profile);
  const blocked = isBlocked(state.profile);
  const admin = isModerator(state.profile);
  setMonitoringUser(state.profile);

  if (els.visibilityFilterWrap) {
    els.visibilityFilterWrap.classList.toggle('hidden', !state.user);
  }
  if (!state.user && state.filters.visibility) {
    state.filters.visibility = '';
    if (els.visibilitySelect) els.visibilitySelect.value = '';
  }

  if (state.user) {
    const displayName = state.profile?.username || displayNameFromUser(state.user);
    renderRichText(els.userBadge, approved ? 'header.signedInAs' : 'header.pendingApprovalBadge', {
      name: createUsernameNode(displayName, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        explicitProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
    els.userBadge.classList.toggle('pending', !approved);
    els.userBadge.classList.remove('hidden');

    els.addMiniBtn.classList.toggle('hidden', !canUpload);
    els.messagesOpenBtn?.classList.toggle('hidden', !approved);
    els.loansOpenBtn.classList.toggle('hidden', !approved);
    els.manageUsersBtn.classList.toggle('hidden', !admin);
    els.decorationsPreviewDivider?.classList.toggle('hidden', !admin);
    els.decorationsPreviewBtn?.classList.toggle('hidden', !admin);
    els.accountMenuWrap?.classList.remove('hidden');
    if (els.accountMenuBtn) {
      const menuLabel = t('header.accountMenuUser', { name: displayName });
      els.accountMenuBtn.title = menuLabel;
      els.accountMenuBtn.setAttribute('aria-label', menuLabel);
    }
    renderAccountMenuAvatar();
    els.loginOpenBtn.classList.add('hidden');
    els.pendingBanner.classList.toggle('hidden', approved);

    if (approved) {
      reconcileBorrowBag();
      renderLoansButton();
      renderMessagesButton();
      refreshUnreadMessageCount();
    }

    if (!approved && els.pendingBannerText) {
      if (blocked) {
        const titleEl = document.createElement('strong');
        titleEl.textContent = t('banners.blockedTitle');
        if (state.profile?.blocked_reason) {
          renderRichText(els.pendingBannerText, 'banners.blockedWithReason', {
            title: titleEl,
            reason: state.profile.blocked_reason,
          });
        } else {
          renderRichText(els.pendingBannerText, 'banners.blockedText', { title: titleEl });
        }
      } else if (state.profile?.error) {
        els.pendingBannerText.textContent = t('banners.profileCheckFailed', {
          error: state.profile.error,
        });
      } else {
        const titleEl = document.createElement('strong');
        titleEl.textContent = t('banners.pendingTitle');
        const usedImages = countUserUploadedImages(
          Array.from(getMiniaturesMap().values()),
          state.profile
        );
        renderRichText(els.pendingBannerText, 'banners.pendingTextWithQuota', {
          title: titleEl,
          used: String(usedImages),
          max: String(CONFIG.UNAPPROVED_MAX_IMAGES),
        });
      }
      els.pendingInviteForm?.classList.toggle('hidden', Boolean(blocked || state.profile?.error));
    } else {
      els.pendingInviteForm?.classList.add('hidden');
    }

    if (admin) {
      renderManageUsersButton();
    } else {
      els.communityPendingBadge?.classList.add('hidden');
    }

    if (!els.accountModal.classList.contains('hidden')) {
      renderAccountModal();
    }
    if (els.profileSettingsModal && !els.profileSettingsModal.classList.contains('hidden')) {
      renderProfileSettingsModal();
    }
  } else {
    els.userBadge.classList.add('hidden');
    els.messagesOpenBtn?.classList.add('hidden');
    els.loansOpenBtn.classList.add('hidden');
    els.addMiniBtn.classList.add('hidden');
    els.manageUsersBtn.classList.add('hidden');
    els.communityPendingBadge?.classList.add('hidden');
    els.decorationsPreviewDivider?.classList.add('hidden');
    els.decorationsPreviewBtn?.classList.add('hidden');
    closeAccountMenu();
    els.accountMenuWrap?.classList.add('hidden');
    if (els.accountMenuBtn) {
      els.accountMenuBtn.title = t('header.accountMenuAria');
      els.accountMenuBtn.setAttribute('aria-label', t('header.accountMenuAria'));
    }
    els.loginOpenBtn.classList.remove('hidden');
    els.pendingBanner.classList.add('hidden');
    if (!els.accountModal.classList.contains('hidden')) {
      closeAccountModal({ syncUrl: false });
    }
    if (els.profileSettingsModal && !els.profileSettingsModal.classList.contains('hidden')) {
      closeProfileSettingsModal({ syncUrl: false });
    }
    if (els.messagesModal && !els.messagesModal.classList.contains('hidden')) {
      closeMessagesModal({ syncUrl: false });
    }
  }

  if (!admin && isDecorationsPreviewPageOpen()) {
    closeDecorationsPreviewPage({ syncUrl: true });
  }

  if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
    els.detailAuthActions.classList.toggle(
      'hidden',
      !canEditMiniature(state.selectedMiniature, state.profile)
    );
    renderDetailLoanSection(state.selectedMiniature);
  }

  if (!els.faqModal.classList.contains('hidden')) {
    renderFaqModal();
  }

  if (state.dataLoaded && !skipRender) {
    render({ syncUrl: false });
  }
  if (isProfilePageOpen()) {
    renderProfilePage();
  }
}

function closeCommunityMenu() {
  if (els.communityMenuDropdown && !els.communityMenuDropdown.classList.contains('hidden')) {
    els.communityMenuDropdown.classList.add('hidden');
  }
  if (els.communityMenuBtn) {
    els.communityMenuBtn.setAttribute('aria-expanded', 'false');
  }
}

function closeAllModals({ syncUrl = true, includeProfilePage = false } = {}) {
  closeConfirmDialog(false);
  closeImageLightbox();
  closeCameraModal();
  closeRecoveryModal();
  closeDetailModal({ syncUrl: false });
  closeLoginModal();
  closeUsersModal({ syncUrl: false });
  closeLoansModal({ syncUrl: false });
  closeCommunityMenu();
  closeAccountMenu();
  closeAccountModal({ syncUrl: false });
  closeProfileSettingsModal({ syncUrl: false });
  closeEditorModal();
  closeFaqModal({ syncUrl: false });
  closeLibrariesModal({ syncUrl: false });
  closeLfgModal({ syncUrl: false });
  closeContestsModal({ syncUrl: false });
  closeMessagesModal({ syncUrl: false });
  if (includeProfilePage) {
    closeForumPage({ syncUrl: false });
    closeDecorationsPreviewPage({ syncUrl: false });
    closeProfilePage({ syncUrl: false });
  }
  if (syncUrl && !isProfilePageOpen() && !isDecorationsPreviewPageOpen()) {
    syncModalUrl(null, 'replace');
  }
}

async function loadWinningMiniatures() {
  let wins = [];
  if (typeof store.listWinningMiniatures === 'function') {
    try {
      wins = await store.listWinningMiniatures();
    } catch {
      // Non-fatal
    }
  }
  const mergedWins = mergePreviewContestWins(wins);
  state.winningMiniatures = mergedWins;
  const map = new Map();
  for (const win of mergedWins) {
    if (!win || !win.miniature_id) continue;
    if (!map.has(win.miniature_id)) map.set(win.miniature_id, []);
    map.get(win.miniature_id).push(win);
  }
  state.contestWinsByMiniId = map;
  syncContestBadgeOverrides();
}

async function hydrateMissingBagMiniatures() {
  if (!state.serverSearchActive) return;
  const idsToLoad = [];
  if (Array.isArray(state.borrowBag)) {
    for (const entry of state.borrowBag) {
      if (entry?.miniature_id) idsToLoad.push(entry.miniature_id);
    }
  }
  if (state.profile?.avatar_miniature_id) {
    idsToLoad.push(state.profile.avatar_miniature_id);
  }
  if (idsToLoad.length > 0) {
    await ensureMiniaturesByIdsLoaded(idsToLoad);
  }
}

function applyModalRoute(route, { fromPopstate = false } = {}) {
  if (fromPopstate) {
    closeAllModals({ syncUrl: false, includeProfilePage: true });
  }
  if (!route || route.type === 'none') return;

  switch (route.type) {
    case 'mini': {
      const mini =
        state.miniaturesById?.get(route.id) || state.miniatures.find((m) => m.id === route.id);
      if (mini) {
        const filteredIdx = state.filteredMiniatures.findIndex((m) => m.id === mini.id);
        if (filteredIdx >= 0) {
          const targetPage = Math.floor(filteredIdx / CONFIG.PAGE_SIZE) + 1;
          if (targetPage !== state.currentPage) {
            state.currentPage = targetPage;
            render();
          }
        }
        openDetailModal(mini, { historyMode: 'none' });
      } else if (state.serverSearchActive && typeof store.getMiniatureById === 'function') {
        store
          .getMiniatureById(route.id)
          .then((found) => {
            if (found) {
              rememberMiniatures([found]);
              openDetailModal(found, { historyMode: 'none' });
            } else {
              syncModalUrl(null, 'replace');
              showToast(t('detail.notFoundToast'), true);
            }
          })
          .catch(() => {
            syncModalUrl(null, 'replace');
            showToast(t('detail.notFoundToast'), true);
          });
      } else {
        syncModalUrl(null, 'replace');
        showToast(t('detail.notFoundToast'), true);
      }
      break;
    }
    case 'faq':
      openFaqModal({ tab: route.tab || 'faq', historyMode: 'none' });
      break;
    case 'libraries':
      openLibrariesModal({ historyMode: 'none' });
      break;
    case 'profile':
      openProfilePage(route.username, { historyMode: 'none' });
      break;
    case 'loans':
      if (canContribute(state.profile)) {
        openLoansModal({ tab: route.tab, historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForLoans'));
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast(t('auth.approvedForLoans'), true);
      }
      break;
    case 'users':
      if (isModerator(state.profile)) {
        openUsersModal({ historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForUsers'));
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast(t('auth.adminForUsers'), true);
      }
      break;
    case 'lfg':
      openLfgModal({ historyMode: 'none' });
      break;
    case 'contests':
      openContestsModal({ historyMode: 'none', contestId: route.contestId || '' });
      break;
    case 'forum':
      openForumPage({ historyMode: 'none' });
      break;
    case 'preview':
      if (isModerator(state.profile)) {
        openDecorationsPreviewPage({ historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForPreview'));
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast(t('preview.moderatorsOnly'), true);
      }
      break;
    case 'messages':
      if (canContribute(state.profile)) {
        openMessagesModal({ historyMode: 'none' });
      } else if (!state.user) {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForAccount'));
        openLoginModal();
      } else {
        syncModalUrl(null, 'replace');
        showToast(t('auth.approvedForMessages'), true);
      }
      break;
    case 'account':
      if (state.user) {
        openAccountModal({ historyMode: 'none' });
      } else {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForAccount'));
        openLoginModal();
      }
      break;
    case 'profile-settings':
      if (state.user) {
        openProfileSettingsModal({ historyMode: 'none' });
      } else {
        state.pendingModalRoute = route;
        showToast(t('auth.signInForAccount'));
        openLoginModal();
      }
      break;
    default:
      break;
  }
}

function wireEvents() {
  wireModalFocusTrap();
  wireConfirmEvents();
  const renderAndSync = (opts) => {
    render(opts);
    if (isProfilePageOpen()) {
      renderProfilePage();
    }
  };
  wireGalleryEvents({
    onSelectMini: openDetailModal,
    onUpdateDetailNav: updateDetailNavigation,
    onRefreshLoans: refreshLoans,
    onToggleBag: (mini) => {
      if (getBorrowBagQuantity(mini.id) > 0) {
        openLoansModal({ tab: 'bag' });
        return;
      }
      if (addToBorrowBag(mini, 1)) {
        render();
        showToast(t('gallery.addedToBagToast', { name: mini.name }));
      }
    },
    onToggleFavourite: handleToggleFavourite,
    onOpenLibraries: () => openLibrariesModal(),
    onShareActiveLibrary: handleShareLibrary,
    onClearSharedLibrary: clearSharedLibrary,
    onOpenProfile: openProfilePage,
  });
  wireDetailEvents({
    onRender: renderAndSync,
    onEdit: openEditorModal,
    onLoansChanged: refreshLoans,
    onOpenBorrowBag: () => openLoansModal({ tab: 'bag' }),
    onOpenProfile: openProfilePage,
    onMessageUser: openMessagesWithUser,
  });
  wireBorrowBagEvents({
    onRender: render,
    onBagChanged: () => {
      renderLoansButton();
      if (!els.loansModal.classList.contains('hidden')) {
        renderLoansModal();
      }
    },
    onLoansChanged: refreshLoans,
    onSelectMini: openDetailModal,
    onCloseLoans: (opts) => closeLoansModal(opts),
  });
  wireEditorEvents({
    onSaved: (opts) => {
      renderAuth({ skipRender: true });
      renderAndSync(opts);
    },
    onOpenCamera: openCameraModal,
    onRequireLogin: openLoginModal,
  });
  wireCameraEvents({ onPhotoCaptured: handleSelectedFile });
  wireLoansEvents({
    onRender: render,
    onDetailRefresh: renderDetailLoanSection,
    onSelectMini: openDetailModal,
  });
  wireAccountEvents({ onRender: renderAndSync });
  wireUsersEvents({
    onOpenProfile: (username) => {
      closeUsersModal({ syncUrl: false });
      openProfilePage(username);
    },
  });
  wireFaqEvents({ onRequireLogin: openLoginModal });
  wireLibrariesEvents({
    onRender: render,
    onFilterLibrary: (libraryId) => {
      clearSharedLibrary({ render: false });
      state.filters.libraryId = libraryId || '';
      state.currentPage = 1;
      closeDetailModal({ syncUrl: false });
      render();
    },
    onDetailRefresh: renderDetailCollections,
    onLibrariesVisibilityChanged: () => loadPublicContributors(),
  });
  wireLfgEvents({
    onOpenProfile: openProfilePage,
    onChanged: () => loadPublicContributors(),
  });
  wireContestsEvents({
    onOpenProfile: openProfilePage,
    onSelectMini: (mini) => openDetailModal(mini, { historyMode: 'none' }),
    onContestsChanged: async () => {
      await Promise.all([loadWinningMiniatures(), loadPublicContributors()]);
      render();
      if (isProfilePageOpen()) {
        renderProfilePage();
      }
    },
  });
  wireForumEvents({
    onOpenProfile: openProfilePage,
    onSelectMini: (mini) => openDetailModal(mini, { historyMode: 'none' }),
  });
  wireDecorationsPreviewEvents();
  wireMessagesEvents();

  els.communityMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!els.communityMenuDropdown) return;
    const isHidden = els.communityMenuDropdown.classList.contains('hidden');
    closeAccountMenu();
    els.communityMenuDropdown.classList.toggle('hidden', !isHidden);
    els.communityMenuBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
  });
  document.addEventListener('click', (e) => {
    if (!els.communityMenuWrap || !els.communityMenuDropdown) return;
    if (els.communityMenuDropdown.classList.contains('hidden')) return;
    if (!els.communityMenuWrap.contains(e.target)) {
      closeCommunityMenu();
    }
  });
  for (const item of [
    els.lfgOpenBtn,
    els.forumOpenBtn,
    els.contestsOpenBtn,
    els.faqMenuBtn,
    els.disclaimerMenuBtn,
    els.manageUsersBtn,
    els.decorationsPreviewBtn,
  ]) {
    item?.addEventListener('click', closeCommunityMenu);
  }

  els.siteBrandGroup?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    closeAllModals({ syncUrl: true, includeProfilePage: true });
    clearAllFilters();
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  });

  wireProfileEvents({
    onSelectMini: (mini) => openDetailModal(mini, { historyMode: 'none' }),
    onFilterOwner: (owner) => {
      clearSharedLibrary({ render: false });
      state.filters.owners = [owner];
      state.filters.libraryId = '';
      state.ownerAutocompleteDirty = false;
      state.ownerAutocompleteOpen = false;
      state.ownerAutocompleteQuery = '';
      state.currentPage = 1;
      render();
    },
    onEditProfile: () => openProfileSettingsModal({ historyMode: 'none' }),
    onMessageUser: openMessagesWithUser,
    onOpenPublicLibrary: (lib, ownerName) => openPublicLibraryInGallery(lib, ownerName),
    onFollowChanged: () => {
      if (state.dataLoaded) render({ syncUrl: false });
    },
  });

  els.userBadge?.addEventListener('click', () => {
    if (state.profile?.username) {
      closeAllModals({ syncUrl: false });
      openProfilePage(state.profile.username);
    }
  });

  if (els.langSelect) {
    els.langSelect.addEventListener('change', (e) => {
      setLocale(e.target.value);
      applyLanguageUI();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isConfirmDialogOpen()) {
        closeConfirmDialog(false);
      } else if (!els.imageLightbox.classList.contains('hidden')) {
        closeImageLightbox();
      } else if (!els.cameraModal.classList.contains('hidden')) {
        closeCameraModal();
      } else if (
        els.communityMenuDropdown &&
        !els.communityMenuDropdown.classList.contains('hidden')
      ) {
        closeCommunityMenu();
        els.communityMenuBtn?.focus();
      } else if (els.accountMenuDropdown && !els.accountMenuDropdown.classList.contains('hidden')) {
        closeAccountMenu();
        els.accountMenuBtn?.focus();
      } else {
        closeAllModals();
      }
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (e.altKey || e.ctrlKey || e.metaKey || isEditableTarget(e.target)) {
        return;
      }
      const detailOpen = !els.detailModal.classList.contains('hidden') && state.selectedMiniature;
      if (!detailOpen) return;

      const blockedByOtherModal =
        isConfirmDialogOpen() ||
        !els.editorModal.classList.contains('hidden') ||
        !els.loginModal.classList.contains('hidden') ||
        !els.usersModal.classList.contains('hidden') ||
        !els.loansModal.classList.contains('hidden') ||
        !els.accountModal.classList.contains('hidden') ||
        !els.profileSettingsModal?.classList.contains('hidden') ||
        !els.recoveryModal.classList.contains('hidden') ||
        !els.faqModal.classList.contains('hidden') ||
        !els.librariesModal?.classList.contains('hidden') ||
        !els.lfgModal?.classList.contains('hidden') ||
        !els.contestsModal?.classList.contains('hidden') ||
        !els.forumPage?.classList.contains('hidden') ||
        !els.decorationsPreviewPage?.classList.contains('hidden') ||
        !els.messagesModal?.classList.contains('hidden') ||
        !els.cameraModal.classList.contains('hidden');
      if (blockedByOtherModal) return;

      e.preventDefault();
      navigateDetailByArrow(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });

  window.addEventListener('popstate', () => {
    if (!state.dataLoaded) return;
    applyFiltersFromUrl(window.location.search);
    applySharedLibraryFromUrl(window.location.search);
    render({ syncUrl: false });
    applyModalRoute(parseModalRoute(window.location.search), {
      fromPopstate: true,
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerLiveRefresh();
    }
  });
  window.addEventListener('focus', triggerLiveRefresh);
}

/** Shows Discord invite links only when a valid https invite URL is configured (#50). */
function initDiscordLinks() {
  const url = String(CONFIG.DISCORD_INVITE_URL ?? '').trim();
  if (!url.startsWith('https://')) return;
  for (const el of document.querySelectorAll('[data-discord-link]')) {
    el.setAttribute('href', url);
    el.classList.remove('hidden');
  }
  document.querySelector('.discord-link-sep')?.classList.remove('hidden');
}

async function init() {
  initDiscordLinks();
  initTheme();
  syncDarkModeToggleUI();
  initI18n();
  populateLanguageSelect();
  applyLanguageUI();
  initTelemetry({ storeMode: store.mode });
  loadBorrowBag();
  applyFiltersFromUrl(window.location.search);

  if (isMobileCameraSupported()) {
    els.mobileCameraWrap.classList.remove('hidden');
  }

  if (store.mode === 'demo') {
    els.demoBanner.classList.remove('hidden');
  }

  wireEvents();
  renderLoadingSkeletons(8);

  try {
    await store.initAuth(({ user, profile, event, initialCallback }) => {
      state.user = user;
      state.profile = profile;
      renderAuth();
      refreshPendingCount();
      if (state.dataLoaded) {
        refreshLoans();
        loadCollections();
        loadFollows();
        refreshLiveSubscription();
      }

      if (event === 'PASSWORD_RECOVERY') {
        cleanAuthCallbackUrl();
        openRecoveryModal();
      } else if (!state.initialCallbackHandled && initialCallback?.hasAuthParams) {
        state.initialCallbackHandled = true;
        if (initialCallback.hasError) {
          cleanAuthCallbackUrl();
          captureError(new Error(initialCallback.errorMessage || 'Auth callback error'), {
            area: 'auth-callback',
            errorCode: initialCallback.errorCode || '',
          });
          showToast(initialCallback.errorMessage || t('auth.invalidAuthLink'), true);
        } else if (initialCallback.hasInfoMessage) {
          cleanAuthCallbackUrl();
          showToast(initialCallback.infoMessage);
        } else if (initialCallback.isRecovery && user) {
          cleanAuthCallbackUrl();
          openRecoveryModal();
        } else if (initialCallback.isEmailConfirmation) {
          cleanAuthCallbackUrl();
          showToast(user ? t('auth.emailConfirmedSignedIn') : t('auth.emailConfirmedSignIn'));
        }
      }

      if (state.dataLoaded && state.pendingModalRoute && state.user) {
        const pending = state.pendingModalRoute;
        state.pendingModalRoute = null;
        applyModalRoute(pending);
        if (
          (pending.type === 'loans' && !els.loansModal.classList.contains('hidden')) ||
          (pending.type === 'users' && !els.usersModal.classList.contains('hidden')) ||
          (pending.type === 'preview' && isDecorationsPreviewPageOpen()) ||
          (pending.type === 'account' && !els.accountModal.classList.contains('hidden')) ||
          (pending.type === 'profile-settings' &&
            els.profileSettingsModal &&
            !els.profileSettingsModal.classList.contains('hidden')) ||
          (pending.type === 'messages' &&
            els.messagesModal &&
            !els.messagesModal.classList.contains('hidden'))
        ) {
          syncModalUrl(pending, 'replace');
        }
      }
    });
    const [loanResult, availResult, serverFacets] = await Promise.all([
      store.listLoans(),
      store.listAvailability(),
      store.mode === 'supabase' && typeof store.getMiniatureFacets === 'function'
        ? store.getMiniatureFacets().catch(() => null)
        : Promise.resolve(null),
      loadPublicContributors(),
      loadWinningMiniatures(),
      loadContestsBanner(),
      loadCollections(),
      loadFollows(),
    ]);

    await applySharedLibraryFromUrl(window.location.search, { render: false });

    let initialServerPage = null;
    if (serverFacets && serverFacets.source === 'postgres') {
      const scopedIds = computeScopedIdsForServer();
      const expandedQuery = expandLocalizedSearchQuery(state.filters.query);
      const initialPage = await store.searchMiniatures({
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
      });
      if (initialPage && !initialPage.fallback) {
        state.serverSearchActive = true;
        state.serverFacets = serverFacets;
        state.serverTotalCount = serverFacets.totalCount;
        state.serverFilteredCount = initialPage.totalCount;
        state.serverTotalPages = initialPage.totalPages;
        state.serverFilteredStats = initialPage.stats || serverFacets.stats || null;
        state.miniatures = initialPage.items;
        rememberMiniatures(initialPage.items);
        initialServerPage = initialPage;
      } else {
        const minis = await store.listMiniatures();
        state.miniatures = minis;
        rememberMiniatures(minis);
      }
    } else {
      const minis = await store.listMiniatures();
      state.miniatures = minis;
      rememberMiniatures(minis);
    }

    state.loans = loanResult.loans;
    state.loansTableMissing = Boolean(loanResult.tableMissing);
    state.availability =
      availResult.availability instanceof Map
        ? availResult.availability
        : buildBorrowedQuantityMap(loanResult.loans);
    state.dataLoaded = true;
    state.lastLiveRefreshAt = Date.now();
    await hydrateMissingBagMiniatures();
    if (
      state.serverSearchActive &&
      state.user &&
      !canContribute(state.profile) &&
      !isBlocked(state.profile) &&
      state.profile?.username
    ) {
      await ensureOwnerMiniaturesLoaded(state.profile.username);
    }
    reconcileBorrowBag();
    renderAuth({ skipRender: true });
    render({ syncUrl: false, initialServerPage });
    refreshLiveSubscription();
    const inviteCodeParam = parseInviteCodeParam(window.location.search);
    if (inviteCodeParam) {
      if (!state.user) {
        openLoginModal({ mode: 'signup', inviteCode: inviteCodeParam });
      } else if (!canContribute(state.profile) && !isBlocked(state.profile)) {
        if (els.pendingInviteInput) {
          els.pendingInviteInput.value = inviteCodeParam;
          els.pendingInviteInput.focus();
        }
      }
    }
    applyModalRoute(parseModalRoute(window.location.search));
  } catch (err) {
    captureError(err, { area: 'startup' });
    clearLoadingSkeletons();
    els.resultsSummary.textContent = t('gallery.loadFailed');
    showToast(err?.message || t('gallery.initFailed'), true);
  }
}

init();
