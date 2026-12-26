import { CONFIG, CREATURE_TYPES, SIZES, SYSTEMS } from './config.js';
import {
  buildBorrowedQuantityMap,
  canContribute,
  canEditMiniature,
  displayNameFromUser,
  isAdmin,
  parseModalRoute,
} from './filters.js';
import {
  cleanAuthCallbackUrl,
  els,
  isEditableTarget,
  populateSelectOptions,
  showToast,
  state,
  store,
  syncModalUrl,
} from './state.js';
import {
  applyFiltersFromUrl,
  clearLoadingSkeletons,
  render,
  renderLoadingSkeletons,
  wireGalleryEvents,
} from './gallery.js';
import { wireModalFocusTrap } from './modal-a11y.js';
import {
  addToBorrowBag,
  closeBorrowBagModal,
  getBorrowBagQuantity,
  loadBorrowBag,
  openBorrowBagModal,
  reconcileBorrowBag,
  renderBorrowBagButton,
  wireBorrowBagEvents,
} from './modals/borrow-bag.js';
import { closeConfirmDialog, isConfirmDialogOpen, wireConfirmEvents } from './modals/confirm.js';
import { captureError, initTelemetry, setMonitoringUser } from './telemetry.js';
import {
  closeCameraModal,
  isMobileCameraSupported,
  openCameraModal,
  wireCameraEvents,
} from './camera.js';
import {
  closeDetailModal,
  closeImageLightbox,
  navigateDetail,
  openDetailModal,
  renderDetailLoanSection,
  updateDetailNavigation,
  wireDetailEvents,
} from './modals/detail.js';
import {
  closeEditorModal,
  handleSelectedFile,
  openEditorModal,
  wireEditorEvents,
} from './modals/editor.js';
import {
  closeLoansModal,
  openLoansModal,
  refreshLoans,
  renderLoansButton,
  wireLoansEvents,
} from './modals/loans.js';
import {
  closeAccountModal,
  closeLoginModal,
  closeRecoveryModal,
  openAccountModal,
  openLoginModal,
  openRecoveryModal,
  renderAccountModal,
  wireAccountEvents,
} from './modals/account.js';
import {
  closeUsersModal,
  openUsersModal,
  refreshPendingCount,
  renderManageUsersButton,
  wireUsersEvents,
} from './modals/users.js';
import {
  closeRoadmapModal,
  openRoadmapModal,
  renderRoadmapItems,
  wireRoadmapEvents,
} from './modals/roadmap.js';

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

function renderAuth() {
  const approved = canContribute(state.profile);
  const admin = isAdmin(state.profile);
  setMonitoringUser(state.profile);

  if (state.user) {
    const displayName = state.profile?.username || displayNameFromUser(state.user);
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
      reconcileBorrowBag();
    } else {
      renderBorrowBagButton();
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
    els.borrowBagOpenBtn?.classList.add('hidden');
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
    if (els.borrowBagModal && !els.borrowBagModal.classList.contains('hidden')) {
      closeBorrowBagModal();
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

  if (state.dataLoaded) {
    render({ syncUrl: false });
  }
}

function closeAllModals({ syncUrl = true } = {}) {
  closeConfirmDialog(false);
  closeImageLightbox();
  closeCameraModal();
  closeRecoveryModal();
  closeDetailModal({ syncUrl: false });
  closeLoginModal();
  closeUsersModal({ syncUrl: false });
  closeBorrowBagModal();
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
        const filteredIdx = state.filteredMiniatures.findIndex((m) => m.id === mini.id);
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
  wireModalFocusTrap();
  wireConfirmEvents();
  wireGalleryEvents({
    onSelectMini: openDetailModal,
    onUpdateDetailNav: updateDetailNavigation,
    onRefreshLoans: refreshLoans,
    onToggleBag: (mini) => {
      if (getBorrowBagQuantity(mini.id) > 0) {
        openBorrowBagModal();
        return;
      }
      if (addToBorrowBag(mini, 1)) {
        render();
        showToast(`Added "${mini.name}" to Borrow Bag.`);
      }
    },
  });
  wireDetailEvents({
    onRender: render,
    onEdit: openEditorModal,
    onLoansChanged: refreshLoans,
  });
  wireBorrowBagEvents({
    onRender: render,
    onLoansChanged: refreshLoans,
    onSelectMini: openDetailModal,
  });
  wireEditorEvents({
    onSaved: render,
    onOpenCamera: openCameraModal,
    onRequireLogin: openLoginModal,
  });
  wireCameraEvents({ onPhotoCaptured: handleSelectedFile });
  wireLoansEvents({
    onRender: render,
    onDetailRefresh: renderDetailLoanSection,
    onSelectMini: openDetailModal,
  });
  wireAccountEvents({ onRender: render });
  wireUsersEvents();
  wireRoadmapEvents();

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isConfirmDialogOpen()) {
        closeConfirmDialog(false);
      } else if (!els.imageLightbox.classList.contains('hidden')) {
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
      const detailOpen = !els.detailModal.classList.contains('hidden') && state.selectedMiniature;
      if (!detailOpen) return;

      const blockedByOtherModal =
        isConfirmDialogOpen() ||
        !els.editorModal.classList.contains('hidden') ||
        !els.loginModal.classList.contains('hidden') ||
        !els.usersModal.classList.contains('hidden') ||
        !els.borrowBagModal.classList.contains('hidden') ||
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
    applyFiltersFromUrl(window.location.search);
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

async function init() {
  initTelemetry({ storeMode: store.mode });
  loadBorrowBag();
  populateSelectOptions(els.typeSelect, CREATURE_TYPES, 'All Types');
  populateSelectOptions(els.sizeSelect, SIZES, 'All Sizes');
  populateSelectOptions(els.systemSelect, SYSTEMS, 'All Systems');
  populateSelectOptions(els.editorType, CREATURE_TYPES, 'Select type...');
  populateSelectOptions(els.editorSize, SIZES, 'Select size...');
  populateSelectOptions(els.editorSystem, SYSTEMS, 'Select system...');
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
          showToast(
            initialCallback.errorMessage || 'Authentication link is invalid or has expired.',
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
          showToast(user ? 'Email address confirmed!' : 'Email confirmed! You can now sign in.');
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
    state.lastLiveRefreshAt = Date.now();
    reconcileBorrowBag();
    renderAuth();
    refreshLiveSubscription();
    applyModalRoute(parseModalRoute(window.location.search));
  } catch (err) {
    captureError(err, { area: 'startup' });
    clearLoadingSkeletons();
    els.resultsSummary.textContent = 'Could not load miniatures.';
    showToast(err?.message || 'Failed to initialize compendium.', true);
  }
}

init();
