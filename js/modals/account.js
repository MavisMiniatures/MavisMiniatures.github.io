import { renderFramedAvatar } from '../avatar.js';
import { computeAllEarnedBadges, computeContributorBadges, getBadgeDisplay } from '../badges.js';
import { CONFIG, EXCHANGE_PREFERENCES, HOBBY_SPECIALTIES, SYSTEMS } from '../config.js';
import {
  AVATAR_FRAMES,
  getProfileTitleLabel,
  isDecorationUnlocked,
  PROFILE_BACKDROPS,
  PROFILE_THEMES,
  PROFILE_TITLES,
  sortDecorationsByUnlock,
  validateProfileDecorationsInput,
} from '../decorations.js';
import {
  canContribute,
  displayNameFromUser,
  formatCoarseLocation,
  getEmailConfirmationState,
  isAdmin,
  isBlocked,
  validateContactEmail,
  validatePasswordChange,
  validateProfileDetailsInput,
  validateUsername,
} from '../filters.js';
import { t, tp } from '../i18n.js';
import {
  collectCommunityGameStores,
  collectCommunityPlaces,
  searchVerifiedPlaces,
} from '../locations.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  cleanAuthCallbackUrl,
  clearInviteCodeUrl,
  els,
  ensureMiniaturesByIdsLoaded,
  ensureOwnerMiniaturesLoaded,
  findMiniatureById,
  getMiniaturesMap,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { refreshServerFacets } from '../gallery.js';
import { getTheme, toggleTheme } from '../theme.js';
import {
  getUnlockedUsernameSymbols,
  getUsernameSymbolDisplay,
  mergeContributorStatsForProfile,
  renderUsernameWithSymbol,
  validateUsernameSymbolInput,
} from '../username-symbols.js';
import { refreshLoans } from './loans.js';
import { loadPublicContributors, openProfilePage } from './profile.js';

let draftUsernameSymbol = '';

let selectedProfileLocation = {
  location_place_id: '',
  location_country: '',
  location_region: '',
  location_city: '',
};
let locationSuggestions = [];
let activeLocationIndex = -1;
let locationSearchTimer = null;
let locationAbortController = null;

function setSelectedProfileLocation(place = null) {
  selectedProfileLocation = {
    location_place_id: String(place?.location_place_id ?? place?.place_id ?? '').trim(),
    location_country: String(place?.location_country ?? place?.country ?? '').trim(),
    location_region: String(place?.location_region ?? place?.region ?? '').trim(),
    location_city: String(place?.location_city ?? place?.city ?? '').trim(),
  };
  renderSelectedProfileLocation();
}

function renderSelectedProfileLocation() {
  if (!els.accountSelectedLocationBox || !els.accountSelectedLocationText) return;
  const label = formatCoarseLocation(selectedProfileLocation);
  els.accountSelectedLocationBox.classList.toggle('hidden', !label);
  if (!label) {
    els.accountSelectedLocationText.textContent = '';
    if (els.accountSelectedLocationBadge) {
      els.accountSelectedLocationBadge.textContent = '';
      els.accountSelectedLocationBadge.classList.remove('is-legacy');
    }
    return;
  }
  els.accountSelectedLocationText.textContent = `📍 ${label}`;
  if (els.accountSelectedLocationBadge) {
    const isVerified = Boolean(selectedProfileLocation.location_place_id);
    els.accountSelectedLocationBadge.textContent = isVerified
      ? t('account.locationVerifiedBadge')
      : t('account.locationLegacyBadge');
    els.accountSelectedLocationBadge.classList.toggle('is-legacy', !isVerified);
  }
}

function setLocationSearchStatus(text) {
  if (els.accountLocationSearchStatus) {
    els.accountLocationSearchStatus.textContent = text;
  }
}

function closeLocationSuggestions() {
  locationSuggestions = [];
  activeLocationIndex = -1;
  if (els.accountLocationResults) {
    els.accountLocationResults.replaceChildren();
    els.accountLocationResults.classList.add('hidden');
  }
  els.accountLocationSearchInput?.setAttribute('aria-expanded', 'false');
  els.accountLocationSearchInput?.removeAttribute('aria-activedescendant');
}

function renderLocationSuggestions(items, { usedFallback = false, query = '' } = {}) {
  if (!els.accountLocationResults) return;
  locationSuggestions = Array.isArray(items) ? items : [];
  activeLocationIndex = -1;
  els.accountLocationResults.replaceChildren();

  if (locationSuggestions.length === 0) {
    els.accountLocationResults.classList.add('hidden');
    els.accountLocationSearchInput?.setAttribute('aria-expanded', 'false');
    if (String(query ?? '').trim().length >= 2) {
      setLocationSearchStatus(t('account.locationNoResults'));
    } else {
      setLocationSearchStatus(t('account.locationSearchHint'));
    }
    return;
  }

  locationSuggestions.forEach((place, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `accountLocationOption-${idx}`;
    btn.className = 'location-result-btn';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', 'false');

    const title = document.createElement('span');
    title.className = 'location-result-label';
    title.textContent = place.label;
    btn.appendChild(title);

    const meta = document.createElement('span');
    meta.className = 'location-result-meta';
    if (place.source === 'community' && place.contributorCount > 0) {
      const badge = document.createElement('span');
      badge.className = 'location-result-badge is-community';
      badge.textContent = tp(
        place.contributorCount,
        'account.locationCommunityCount',
        'account.locationCommunityCountPlural'
      );
      meta.appendChild(badge);
    } else if (place.source === 'geonames' || place.source === 'fallback') {
      const badge = document.createElement('span');
      badge.className = 'location-result-badge';
      badge.textContent = t('account.locationVerifiedBadge');
      meta.appendChild(badge);
    }
    if (meta.childNodes.length > 0) {
      btn.appendChild(meta);
    }

    btn.addEventListener('mousedown', (e) => {
      // Prevent input blur before click registers
      e.preventDefault();
    });
    btn.addEventListener('click', () => {
      selectLocationSuggestion(place);
    });
    els.accountLocationResults.appendChild(btn);
  });

  els.accountLocationResults.classList.remove('hidden');
  els.accountLocationSearchInput?.setAttribute('aria-expanded', 'true');
  setLocationSearchStatus(
    usedFallback ? t('account.locationOfflineHint') : t('account.locationSearchHint')
  );
}

function updateActiveLocationOption(nextIndex) {
  if (!els.accountLocationResults || locationSuggestions.length === 0) return;
  const maxIdx = locationSuggestions.length - 1;
  if (nextIndex < 0) activeLocationIndex = maxIdx;
  else if (nextIndex > maxIdx) activeLocationIndex = 0;
  else activeLocationIndex = nextIndex;

  const buttons = els.accountLocationResults.querySelectorAll('.location-result-btn');
  buttons.forEach((btn, idx) => {
    const active = idx === activeLocationIndex;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    if (active) {
      els.accountLocationSearchInput?.setAttribute('aria-activedescendant', btn.id);
      btn.scrollIntoView?.({ block: 'nearest' });
    }
  });
}

function selectLocationSuggestion(place) {
  if (!place) return;
  setSelectedProfileLocation(place);
  if (els.accountLocationSearchInput) {
    els.accountLocationSearchInput.value = '';
  }
  closeLocationSuggestions();
  setLocationSearchStatus(t('account.locationSearchHint'));
  els.accountProfileError?.classList.add('hidden');
}

function renderLocalGameStoreSuggestions() {
  if (!els.localGameStoreSuggestions) return;
  els.localGameStoreSuggestions.replaceChildren();
  for (const storeName of collectCommunityGameStores(state.contributorsByName)) {
    const opt = document.createElement('option');
    opt.value = storeName;
    els.localGameStoreSuggestions.appendChild(opt);
  }
}

async function runLocationSearch(rawQuery) {
  const query = String(rawQuery ?? '').trim();
  if (locationAbortController) {
    locationAbortController.abort();
    locationAbortController = null;
  }

  const communityPlaces = collectCommunityPlaces(state.contributorsByName);
  if (query.length < 2) {
    const { results } = await searchVerifiedPlaces(query, { communityPlaces });
    renderLocationSuggestions(results, { usedFallback: false, query });
    return;
  }

  setLocationSearchStatus(t('account.locationSearching'));
  const controller = new AbortController();
  locationAbortController = controller;
  try {
    const { results, usedFallback } = await searchVerifiedPlaces(query, {
      signal: controller.signal,
      communityPlaces,
    });
    if (locationAbortController !== controller) return;
    locationAbortController = null;
    renderLocationSuggestions(results, { usedFallback, query });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    locationAbortController = null;
    setLocationSearchStatus(t('account.locationNoResults'));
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

function setAuthMode(mode, { keepNotice = false, keepError = false } = {}) {
  state.authMode = mode === 'signup' ? 'signup' : mode === 'forgot' ? 'forgot' : 'signin';
  const isSignUp = state.authMode === 'signup';
  const isForgot = state.authMode === 'forgot';
  const isSignIn = state.authMode === 'signin';

  els.loginModalTitle.textContent = isForgot ? t('auth.resetTitle') : t('auth.title');
  els.loginTabs.classList.toggle('hidden', isForgot);
  els.tabSignInBtn.classList.toggle('active', isSignIn);
  els.tabSignInBtn.setAttribute('aria-selected', String(isSignIn));
  els.tabSignUpBtn.classList.toggle('active', isSignUp);
  els.tabSignUpBtn.setAttribute('aria-selected', String(isSignUp));

  els.loginUsernameLabel.textContent = isSignUp ? t('auth.username') : t('auth.usernameOrEmail');
  els.loginUsername.placeholder = isSignUp
    ? t('auth.usernamePlaceholder')
    : t('auth.usernameOrEmailPlaceholder');

  els.loginEmailWrap.classList.toggle('hidden', !isSignUp);
  els.loginEmail.required = isSignUp;

  els.loginPasswordWrap.classList.toggle('hidden', isForgot);
  els.loginPassword.required = !isForgot;
  els.loginPassword.autocomplete = isSignUp ? 'new-password' : 'current-password';
  els.forgotPasswordBtn.classList.toggle('hidden', !isSignIn);

  els.loginPasswordConfirmWrap.classList.toggle('hidden', !isSignUp);
  els.loginPasswordConfirm.required = isSignUp;
  els.loginInviteCodeWrap?.classList.toggle('hidden', !isSignUp);

  els.signUpNote.classList.toggle('hidden', !isSignUp);
  els.forgotNote.classList.toggle('hidden', !isForgot);
  els.loginDemoHint.classList.toggle('hidden', !isSignIn || store.mode !== 'demo');

  els.forgotBackBtn.classList.toggle('hidden', !isForgot);
  els.loginCancelBtn.classList.toggle('hidden', isForgot);
  els.loginSubmitBtn.textContent = isForgot
    ? t('auth.sendResetLink')
    : isSignUp
      ? t('auth.createAccount')
      : t('auth.signIn');

  if (!keepError) {
    els.loginError.classList.add('hidden');
    els.loginError.textContent = '';
  }
  if (!keepNotice) {
    hideLoginNotice();
  }
}

export function refreshLoginModalLanguage() {
  if (els.loginModal.classList.contains('hidden')) return;
  setAuthMode(state.authMode, { keepNotice: true, keepError: true });
}

export function openLoginModal({ mode = 'signin', inviteCode = '' } = {}) {
  els.loginForm.reset();
  setAuthMode(mode === 'signup' ? 'signup' : 'signin');
  if (inviteCode && els.loginInviteCode) {
    els.loginInviteCode.value = String(inviteCode).trim().toUpperCase();
  }
  els.loginModal.classList.remove('hidden');
  activateModal(els.loginModal, { initialFocusEl: els.loginUsername });
}

export function closeLoginModal() {
  hideLoginNotice();
  if (!els.loginModal.classList.contains('hidden')) {
    els.loginModal.classList.add('hidden');
    deactivateModal(els.loginModal);
  }
  if (!state.user && state.pendingModalRoute) {
    state.pendingModalRoute = null;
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

function clearProfileSettingsErrors() {
  els.accountProfileError?.classList.add('hidden');
  if (els.accountProfileError) els.accountProfileError.textContent = '';
  els.accountDecorationsError?.classList.add('hidden');
  if (els.accountDecorationsError) els.accountDecorationsError.textContent = '';
}

export function syncDarkModeToggleUI() {
  if (!els.darkModeToggleBtn) return;
  const isDark = getTheme() === 'dark';
  els.darkModeToggleBtn.setAttribute('aria-checked', isDark ? 'true' : 'false');
  els.darkModeToggleBtn.classList.toggle('is-on', isDark);
}

export function closeAccountMenu() {
  if (els.accountMenuDropdown && !els.accountMenuDropdown.classList.contains('hidden')) {
    els.accountMenuDropdown.classList.add('hidden');
  }
  if (els.accountMenuBtn) {
    els.accountMenuBtn.setAttribute('aria-expanded', 'false');
  }
}

export function renderAccountMenuAvatar() {
  if (!els.accountMenuAvatar) return;
  const profile = state.profile;
  const displayName =
    profile?.username || displayNameFromUser(state.user) || t('common.adventurer');
  const avatarMiniId = profile?.avatar_miniature_id;
  const avatarMini = avatarMiniId ? findMiniatureById(avatarMiniId) : null;
  const imageUrl = profile?.avatar_url
    ? resolveImageUrl(profile.avatar_url)
    : avatarMini
      ? resolveImageUrl(avatarMini.thumbnail_url || avatarMini.image_url)
      : '';

  renderFramedAvatar(els.accountMenuAvatar, {
    imageUrl,
    initials: String(displayName).trim().slice(0, 2).toUpperCase() || 'MM',
    alt: '',
    frameId: profile?.avatar_frame || 'none',
    baseClass: 'account-menu-avatar',
  });
}

function enrichProfileForBadges(profile, publicSelf) {
  if (!profile) return profile;
  const merged = mergeContributorStatsForProfile(profile, publicSelf);
  const localLibsCount = Array.isArray(state.libraries) ? state.libraries.length : 0;
  const publicLibsCount = Array.isArray(publicSelf?.public_libraries)
    ? publicSelf.public_libraries.length
    : 0;
  return {
    ...merged,
    libraries_count: Math.max(merged.libraries_count || 0, localLibsCount, publicLibsCount),
  };
}

function getCurrentUserMiniatures() {
  const ownerKey = String(state.profile?.username ?? '')
    .trim()
    .toLowerCase();
  if (!ownerKey) return [];
  return Array.from(getMiniaturesMap().values()).filter(
    (m) =>
      m &&
      m.is_active !== false &&
      String(m.owner ?? '')
        .trim()
        .toLowerCase() === ownerKey
  );
}

function getCurrentUserUnlockedSymbols() {
  const profile = state.profile;
  if (!profile) return [];
  const ownerKey = String(profile.username ?? '')
    .trim()
    .toLowerCase();
  const publicSelf =
    ownerKey && state.contributorsByName instanceof Map
      ? state.contributorsByName.get(ownerKey)
      : null;
  const enriched = enrichProfileForBadges(profile, publicSelf);
  return getUnlockedUsernameSymbols(enriched, getCurrentUserMiniatures());
}

function renderSubtitleWithSymbol(el, displayName, roleLabel) {
  if (!el) return;
  el.replaceChildren();
  const nameWrap = document.createElement('span');
  renderUsernameWithSymbol(nameWrap, displayName, {
    contributorsByName: state.contributorsByName,
    currentProfile: state.profile,
    explicitProfile: state.profile,
    miniatures: state.miniatures,
  });
  nameWrap.className = 'username-with-symbol';
  el.appendChild(nameWrap);
  el.appendChild(document.createTextNode(` • ${roleLabel}`));
}

function renderAccountUsernameSymbolPreview(unlocked) {
  if (!els.accountUsernameSymbolPreview) return;
  const previewName =
    els.accountUsernameInput?.value.trim() ||
    state.profile?.username ||
    displayNameFromUser(state.user) ||
    t('common.adventurer');
  const enabled = els.accountShowUsernameSymbol ? els.accountShowUsernameSymbol.checked : true;
  let activeSymbol = null;
  if (enabled && unlocked.length > 0) {
    const preferred =
      draftUsernameSymbol && unlocked.some((s) => s.id === draftUsernameSymbol)
        ? draftUsernameSymbol
        : unlocked[0].id;
    activeSymbol = getUsernameSymbolDisplay(preferred);
  }
  renderUsernameWithSymbol(els.accountUsernameSymbolPreview, previewName, {
    symbolOverride: activeSymbol,
  });
}

function renderAccountUsernameSymbolControls() {
  if (!els.accountUsernameSymbolSection) return;
  const unlocked = getCurrentUserUnlockedSymbols();
  const hasSymbols = unlocked.length > 0;

  if (els.accountShowUsernameSymbol) {
    els.accountShowUsernameSymbol.disabled = !hasSymbols;
    if (!hasSymbols) {
      els.accountShowUsernameSymbol.checked = false;
    }
  }
  els.accountUsernameSymbolEmptyHint?.classList.toggle('hidden', hasSymbols);
  els.accountUsernameSymbolPickerWrap?.classList.toggle('hidden', !hasSymbols);

  if (els.accountUsernameSymbolPicker) {
    els.accountUsernameSymbolPicker.replaceChildren();
    if (hasSymbols) {
      const enabled = els.accountShowUsernameSymbol ? els.accountShowUsernameSymbol.checked : true;
      els.accountUsernameSymbolPicker.classList.toggle('is-disabled', !enabled);
      const selectedId =
        draftUsernameSymbol && unlocked.some((s) => s.id === draftUsernameSymbol)
          ? draftUsernameSymbol
          : unlocked[0].id;
      draftUsernameSymbol = selectedId;

      for (const sym of unlocked) {
        const display = getUsernameSymbolDisplay(sym.id);
        if (!display) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        const isSelected = sym.id === selectedId;
        btn.className = isSelected ? 'account-symbol-option is-selected' : 'account-symbol-option';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(isSelected));
        btn.disabled = !enabled;
        btn.title = display.tooltip;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'account-symbol-option-icon';
        iconSpan.setAttribute('aria-hidden', 'true');
        if (display.artUrl) {
          const img = document.createElement('img');
          img.className = 'username-symbol-img';
          img.src = display.artUrl;
          img.alt = '';
          iconSpan.appendChild(img);
        } else {
          iconSpan.textContent = display.emoji;
        }
        btn.appendChild(iconSpan);

        const labelSpan = document.createElement('span');
        labelSpan.textContent = display.label;
        btn.appendChild(labelSpan);

        btn.addEventListener('click', () => {
          draftUsernameSymbol = sym.id;
          renderAccountUsernameSymbolControls();
        });
        els.accountUsernameSymbolPicker.appendChild(btn);
      }
    }
  }

  renderAccountUsernameSymbolPreview(unlocked);
}

function renderDecorationAvatarPreview() {
  if (!els.accountAvatarPreview) return;
  const profile = state.profile;
  const displayName =
    profile?.username || displayNameFromUser(state.user) || t('common.adventurer');
  const selectedMiniId = els.accountAvatarMiniSelect?.value || profile?.avatar_miniature_id || '';
  const avatarMini = selectedMiniId ? findMiniatureById(selectedMiniId) : null;
  const selectedFrame = els.accountAvatarFrameSelect?.value || profile?.avatar_frame || 'none';
  const imageUrl = profile?.avatar_url
    ? resolveImageUrl(profile.avatar_url)
    : avatarMini
      ? resolveImageUrl(avatarMini.thumbnail_url || avatarMini.image_url)
      : '';

  renderFramedAvatar(els.accountAvatarPreview, {
    imageUrl,
    initials: String(displayName).trim().slice(0, 2).toUpperCase() || 'MM',
    alt: displayName,
    frameId: selectedFrame,
    baseClass: 'profile-avatar-wrap',
  });
}

function renderCheckboxGroup(container, options, selectedValues, getLabel = (v) => v) {
  if (!container) return;
  const selectedSet = new Set(Array.isArray(selectedValues) ? selectedValues : []);
  container.replaceChildren();
  for (const val of options) {
    const label = document.createElement('label');
    label.className = 'profile-check-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = val;
    cb.checked = selectedSet.has(val);
    const span = document.createElement('span');
    span.textContent = getLabel(val);
    label.appendChild(cb);
    label.appendChild(span);
    container.appendChild(label);
  }
}

function readCheckedValues(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(
    (cb) => cb.value
  );
}

export function renderAccountModal() {
  const profile = state.profile;
  const displayName =
    profile?.username || displayNameFromUser(state.user) || t('common.adventurer');
  const roleLabel = isAdmin(profile)
    ? t('account.roleAdmin')
    : canContribute(profile)
      ? t('account.roleApproved')
      : t('account.rolePending');
  renderSubtitleWithSymbol(els.accountSubtitle, displayName, roleLabel);
  els.accountPendingInfo?.classList.toggle(
    'hidden',
    !(state.user && !canContribute(profile) && !isBlocked(profile))
  );
  els.accountUsernameInput.value = profile?.username || displayName;
  if (els.accountShowUsernameSymbol) {
    els.accountShowUsernameSymbol.checked = profile?.show_username_symbol !== false;
  }
  draftUsernameSymbol = String(profile?.username_symbol ?? '').trim();
  renderAccountUsernameSymbolControls();

  const emailState = getEmailConfirmationState(profile, CONFIG.USERNAME_EMAIL_DOMAIN);
  els.accountEmailStatus.classList.remove('registered', 'pending', 'unconfirmed');

  if (emailState.status === 'confirmed') {
    els.accountEmailStatus.textContent = t('account.emailConfirmed');
    els.accountEmailStatus.classList.add('registered');
    els.accountEmailInput.value = emailState.confirmedEmail;
    els.accountEmailHint.textContent = t('account.emailHintConfirmed');
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = t('account.changeEmail');
  } else if (emailState.status === 'pending') {
    els.accountEmailStatus.textContent = t('account.emailPending');
    els.accountEmailStatus.classList.add('pending');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent = emailState.confirmedEmail
      ? t('account.emailHintPendingWithConfirmed', { email: emailState.confirmedEmail })
      : t('account.emailHintPending');
    els.accountEmailPendingText.textContent = t('account.emailAwaitingConfirmation', {
      email: emailState.pendingEmail,
    });
    els.accountEmailPendingBox.classList.remove('hidden');
    els.accountEmailSubmitBtn.textContent = t('account.updatePendingEmail');
  } else {
    els.accountEmailStatus.textContent = t('account.emailNotConfirmed');
    els.accountEmailStatus.classList.add('unconfirmed');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent = t('account.emailHintUnconfirmed');
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = t('account.sendConfirmationLink');
  }

  const admin = isAdmin(profile);
  els.notifyBorrowRequests.checked = profile?.notify_borrow_requests !== false;
  els.notifyAdminApprovals.checked = profile?.notify_admin_approvals !== false;
  els.notifyAdminApprovalsWrap.classList.toggle('hidden', !admin);
  els.notifyBorrowRequests.disabled = !emailState.canReceiveNotifications;
  els.notifyAdminApprovals.disabled = !admin || !emailState.canReceiveNotifications;
  els.accountNotificationsSubmitBtn.disabled = !emailState.canReceiveNotifications;
  els.accountNotificationsHint.classList.toggle('hidden', emailState.canReceiveNotifications);
}

export function renderProfileSettingsModal() {
  const profile = state.profile;
  const displayName =
    profile?.username || displayNameFromUser(state.user) || t('common.adventurer');
  if (els.profileSettingsSubtitle) {
    const roleLabel = isAdmin(profile)
      ? t('account.roleAdmin')
      : canContribute(profile)
        ? t('account.roleApproved')
        : t('account.rolePending');
    renderSubtitleWithSymbol(els.profileSettingsSubtitle, displayName, roleLabel);
  }

  setSelectedProfileLocation(profile);
  if (els.accountLocationSearchInput) els.accountLocationSearchInput.value = '';
  closeLocationSuggestions();
  setLocationSearchStatus(t('account.locationSearchHint'));
  renderLocalGameStoreSuggestions();
  if (els.accountLocalGameStoreInput) {
    els.accountLocalGameStoreInput.value = profile?.local_game_store || '';
  }
  if (els.accountPickupHubsInput) els.accountPickupHubsInput.value = profile?.pickup_hubs || '';
  if (els.accountExchangeNotesInput) {
    els.accountExchangeNotesInput.value = profile?.exchange_notes || '';
  }
  if (els.accountBioInput) els.accountBioInput.value = profile?.bio || '';
  renderCheckboxGroup(
    els.accountExchangeGroup,
    EXCHANGE_PREFERENCES,
    profile?.exchange_preferences || [],
    (v) => t(`profile.exchange.${v}`)
  );
  renderCheckboxGroup(
    els.accountSpecialtiesGroup,
    HOBBY_SPECIALTIES,
    profile?.specialties || [],
    (v) => t(`profile.specialties.${v}`)
  );
  renderCheckboxGroup(els.accountFavSystemsGroup, SYSTEMS, profile?.favorite_systems || []);

  // Decorations form (#54)
  if (els.accountDecorationsForm) {
    const ownerKey = String(profile?.username ?? '')
      .trim()
      .toLowerCase();
    const myMinis = Array.from(getMiniaturesMap().values())
      .filter(
        (m) =>
          String(m.owner ?? '')
            .trim()
            .toLowerCase() === ownerKey
      )
      .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));
    const publicSelf =
      ownerKey && state.contributorsByName instanceof Map
        ? state.contributorsByName.get(ownerKey)
        : null;
    const enrichedProfile = enrichProfileForBadges(profile, publicSelf);
    const displayedBadges = computeContributorBadges(myMinis, enrichedProfile);
    const earnedBadges = computeAllEarnedBadges(myMinis, enrichedProfile);

    const hasCustomAvatar = Boolean(profile?.avatar_url);
    if (els.accountAvatarUploadBtn) {
      els.accountAvatarUploadBtn.textContent = hasCustomAvatar
        ? t('account.replaceAvatarBtn')
        : t('account.uploadAvatarBtn');
    }
    els.accountAvatarRemoveBtn?.classList.toggle('hidden', !hasCustomAvatar);
    els.accountAvatarCustomHint?.classList.toggle('hidden', !hasCustomAvatar);

    if (els.accountAvatarMiniSelect) {
      els.accountAvatarMiniSelect.replaceChildren();
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = t('account.avatarNoneOption');
      els.accountAvatarMiniSelect.appendChild(noneOpt);
      for (const m of myMinis) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.name;
        els.accountAvatarMiniSelect.appendChild(opt);
      }
      els.accountAvatarMiniSelect.value = profile?.avatar_miniature_id || '';
      els.accountAvatarMiniSelect.disabled = hasCustomAvatar;
    }

    const fillDecorSelect = (selectEl, items, labelPrefix, currentVal, allowEmpty = false) => {
      if (!selectEl) return;
      selectEl.replaceChildren();
      const sortedItems = sortDecorationsByUnlock(items, earnedBadges);
      for (const item of sortedItems) {
        if (item.unavailable) continue;
        const opt = document.createElement('option');
        opt.value = item.id;
        if (allowEmpty && !item.id) {
          opt.textContent = t('account.titleNoneOption');
        } else {
          const unlocked = isDecorationUnlocked(item, earnedBadges);
          const animSuffix = item.animated ? t('account.animatedOptionSuffix') : '';
          const baseLabel = `${t(`${labelPrefix}.${item.id}`)}${animSuffix}`;
          opt.textContent = unlocked
            ? baseLabel
            : `${baseLabel}${t('account.lockedOptionSuffix', {
                badge: getBadgeDisplay(item.requiredBadge).label,
              })}`;
          opt.disabled = !unlocked;
        }
        selectEl.appendChild(opt);
      }
      selectEl.value = currentVal;
    };

    fillDecorSelect(
      els.accountAvatarFrameSelect,
      AVATAR_FRAMES,
      'decorations.frames',
      profile?.avatar_frame || 'none'
    );
    fillDecorSelect(
      els.accountBackdropSelect,
      PROFILE_BACKDROPS,
      'decorations.backdrops',
      profile?.profile_backdrop || 'parchment_classic'
    );
    fillDecorSelect(
      els.accountThemeSelect,
      PROFILE_THEMES,
      'decorations.themes',
      profile?.profile_theme || 'crimson'
    );

    if (els.accountTitleSelect) {
      els.accountTitleSelect.replaceChildren();
      const seenTitleIds = new Set();
      const sortedTitles = sortDecorationsByUnlock(PROFILE_TITLES, earnedBadges);
      const unlockedExtras = earnedBadges
        .filter((badgeId) => !sortedTitles.some((item) => item.id === badgeId))
        .map((badgeId) => ({ id: badgeId, requiredBadge: badgeId, fromBadge: true }));
      const allTitleEntries = sortDecorationsByUnlock(
        [...sortedTitles, ...unlockedExtras],
        earnedBadges
      );

      for (const item of allTitleEntries) {
        if (seenTitleIds.has(item.id)) continue;
        seenTitleIds.add(item.id);
        const opt = document.createElement('option');
        opt.value = item.id;
        if (!item.id) {
          opt.textContent = t('account.titleNoneOption');
        } else {
          const unlocked = isDecorationUnlocked(item, earnedBadges);
          const baseLabel = getProfileTitleLabel(item.id);
          if (unlocked) {
            opt.textContent = baseLabel;
          } else {
            const req = item.fromBadge
              ? getBadgeDisplay(item.requiredBadge).desc ||
                getBadgeDisplay(item.requiredBadge).label
              : getBadgeDisplay(item.requiredBadge).label;
            opt.textContent = `${baseLabel}${t('account.lockedTitleSuffix', { requirement: req })}`;
          }
          opt.disabled = !unlocked;
        }
        els.accountTitleSelect.appendChild(opt);
      }
      els.accountTitleSelect.value = profile?.profile_title || '';
    }

    if (els.accountFeaturedBadgeSelect) {
      els.accountFeaturedBadgeSelect.replaceChildren();
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = t('account.featuredBadgeNoneOption');
      els.accountFeaturedBadgeSelect.appendChild(noneOpt);
      const featuredCandidates = [...displayedBadges];
      const currentPinned = String(profile?.featured_badge ?? '').trim();
      if (
        currentPinned &&
        earnedBadges.includes(currentPinned) &&
        !featuredCandidates.includes(currentPinned)
      ) {
        featuredCandidates.unshift(currentPinned);
      }
      for (const badgeId of featuredCandidates) {
        const badge = getBadgeDisplay(badgeId);
        const opt = document.createElement('option');
        opt.value = badgeId;
        opt.textContent = badge.icon ? `${badge.icon} ${badge.label}` : badge.label;
        els.accountFeaturedBadgeSelect.appendChild(opt);
      }
      els.accountFeaturedBadgeSelect.value = currentPinned;
    }

    if (els.accountFeaturedMinisGroup) {
      els.accountFeaturedMinisGroup.replaceChildren();
      if (myMinis.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'upload-hint';
        empty.textContent = t('account.featuredMinisEmpty');
        els.accountFeaturedMinisGroup.appendChild(empty);
      } else {
        renderCheckboxGroup(
          els.accountFeaturedMinisGroup,
          myMinis.map((m) => m.id),
          profile?.featured_miniature_ids || [],
          (id) => myMinis.find((m) => m.id === id)?.name || id
        );
      }
    }

    if (els.accountShowDecorationsOnCards) {
      els.accountShowDecorationsOnCards.checked = profile?.show_decorations_on_cards !== false;
    }

    renderDecorationAvatarPreview();
  }
}

export function openAccountModal({ historyMode = 'push' } = {}) {
  if (!state.user) return;
  closeAccountMenu();
  closeProfileSettingsModal({ syncUrl: false });
  clearAccountErrors();
  els.accountPasswordForm.reset();
  renderAccountModal();
  els.accountModal.classList.remove('hidden');
  activateModal(els.accountModal, { initialFocusEl: els.accountUsernameInput });
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'account' }, historyMode);
  }
  if (state.serverSearchActive && state.profile?.username) {
    ensureOwnerMiniaturesLoaded(state.profile.username)
      .then(() => {
        if (!els.accountModal.classList.contains('hidden')) {
          renderAccountModal();
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }
}

export function closeAccountModal({ syncUrl = true } = {}) {
  if (!els.accountModal.classList.contains('hidden')) {
    els.accountModal.classList.add('hidden');
    deactivateModal(els.accountModal);
  }
  clearAccountErrors();
  els.accountPasswordForm.reset();
  if (
    syncUrl &&
    (!els.profilePage || els.profilePage.classList.contains('hidden')) &&
    (!els.profileSettingsModal || els.profileSettingsModal.classList.contains('hidden'))
  ) {
    syncModalUrl(null, 'replace');
  }
}

export function openProfileSettingsModal({ historyMode = 'push' } = {}) {
  if (!state.user || !els.profileSettingsModal) return;
  closeAccountMenu();
  closeAccountModal({ syncUrl: false });
  clearProfileSettingsErrors();
  renderProfileSettingsModal();
  els.profileSettingsModal.classList.remove('hidden');
  activateModal(els.profileSettingsModal, { initialFocusEl: els.accountLocationSearchInput });
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'profile-settings' }, historyMode);
  }
  if (state.serverSearchActive && state.profile?.username) {
    const profileIds = [
      state.profile.avatar_miniature_id,
      ...(Array.isArray(state.profile.featured_miniature_ids)
        ? state.profile.featured_miniature_ids
        : []),
    ].filter(Boolean);
    Promise.all([
      ensureOwnerMiniaturesLoaded(state.profile.username),
      ensureMiniaturesByIdsLoaded(profileIds),
    ])
      .then(() => {
        if (els.profileSettingsModal && !els.profileSettingsModal.classList.contains('hidden')) {
          renderProfileSettingsModal();
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }
}

export function closeProfileSettingsModal({ syncUrl = true } = {}) {
  if (els.profileSettingsModal && !els.profileSettingsModal.classList.contains('hidden')) {
    els.profileSettingsModal.classList.add('hidden');
    deactivateModal(els.profileSettingsModal);
  }
  clearProfileSettingsErrors();
  if (
    syncUrl &&
    (!els.profilePage || els.profilePage.classList.contains('hidden')) &&
    (!els.accountModal || els.accountModal.classList.contains('hidden'))
  ) {
    syncModalUrl(null, 'replace');
  }
}

export function openRecoveryModal() {
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
  els.recoveryModal.classList.remove('hidden');
  activateModal(els.recoveryModal, { initialFocusEl: els.recoveryNewPassword });
}

export function closeRecoveryModal() {
  if (!els.recoveryModal.classList.contains('hidden')) {
    els.recoveryModal.classList.add('hidden');
    deactivateModal(els.recoveryModal);
  }
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
}

export function wireAccountEvents({ onRender = () => {} } = {}) {
  els.checkApprovalBtn.addEventListener('click', async () => {
    els.checkApprovalBtn.disabled = true;
    try {
      const refreshed = await store.refreshProfile();
      if (canContribute(refreshed)) {
        showToast(t('auth.accessApprovedToast'));
      } else if (refreshed?.error) {
        showToast(refreshed.error, true);
      } else {
        showToast(t('auth.stillPendingToast'));
      }
    } catch (err) {
      showToast(err?.message || t('auth.checkStatusFailed'), true);
    } finally {
      els.checkApprovalBtn.disabled = false;
    }
  });

  // Auth & Sign-Up Modal
  els.loginOpenBtn.addEventListener('click', () => openLoginModal());
  els.pendingInviteForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.pendingInviteError?.classList.add('hidden');
    const code = els.pendingInviteInput?.value || '';
    if (els.pendingInviteSubmitBtn) els.pendingInviteSubmitBtn.disabled = true;
    try {
      await store.redeemInviteCode(code);
      if (els.pendingInviteInput) els.pendingInviteInput.value = '';
      clearInviteCodeUrl();
      showToast(t('auth.inviteRedeemedToast'));
    } catch (err) {
      if (els.pendingInviteError) {
        els.pendingInviteError.textContent = err?.message || t('auth.inviteCodeInvalid');
        els.pendingInviteError.classList.remove('hidden');
      }
    } finally {
      if (els.pendingInviteSubmitBtn) els.pendingInviteSubmitBtn.disabled = false;
    }
  });
  els.loginCloseBtn.addEventListener('click', closeLoginModal);
  els.loginCancelBtn.addEventListener('click', closeLoginModal);
  els.loginModal.addEventListener('click', (e) => {
    if (e.target === els.loginModal) closeLoginModal();
  });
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
    els.loginResendBtn.textContent = t('auth.sending');
    try {
      await store.resendSignupConfirmation(state.pendingConfirmEmail);
      showToast(t('auth.resendSuccessToast', { email: state.pendingConfirmEmail }));
    } catch (err) {
      els.loginError.textContent = err?.message || t('auth.resendFailed');
      els.loginError.classList.remove('hidden');
    } finally {
      els.loginResendBtn.disabled = false;
      els.loginResendBtn.textContent = t('auth.resendConfirmation');
    }
  });

  els.accountMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!els.accountMenuDropdown) return;
    const isHidden = els.accountMenuDropdown.classList.contains('hidden');
    els.accountMenuDropdown.classList.toggle('hidden', !isHidden);
    els.accountMenuBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
  });

  document.addEventListener('click', (e) => {
    if (!els.accountMenuWrap || !els.accountMenuDropdown) return;
    if (els.accountMenuDropdown.classList.contains('hidden')) return;
    if (!els.accountMenuWrap.contains(e.target)) {
      closeAccountMenu();
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    closeAccountMenu();
    await store.signOut();
    showToast(t('auth.signedOutToast'));
  });

  els.darkModeToggleBtn?.addEventListener('click', () => {
    toggleTheme();
    syncDarkModeToggleUI();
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
        els.loginError.textContent = t('validation.passwordMinLength');
        els.loginError.classList.remove('hidden');
        return;
      }
      if (password !== els.loginPasswordConfirm.value) {
        els.loginError.textContent = t('validation.passwordMismatch');
        els.loginError.classList.remove('hidden');
        return;
      }
    }

    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = isForgot
      ? t('auth.sending')
      : isSignUp
        ? t('auth.creating')
        : t('auth.signingIn');

    try {
      if (isForgot) {
        await store.requestPasswordReset(username);
        showLoginNotice(t('auth.resetSentNotice'));
        showToast(t('auth.resetSentToast'));
      } else if (isSignUp) {
        const inviteCode = els.loginInviteCode?.value || '';
        const res = await store.signUp(username, email, password, inviteCode);
        if (res.usedInviteCode) {
          clearInviteCodeUrl();
        }
        if (res.needsEmailConfirmation) {
          setAuthMode('signin', { keepNotice: true });
          showLoginNotice(t('auth.accountCreatedConfirmNotice', { email: res.email }), res.email);
          showToast(
            res.usedInviteCode ? t('auth.inviteApprovedToast') : t('auth.confirmationSentToast')
          );
        } else {
          closeLoginModal();
          if (canContribute(res.profile)) {
            showToast(
              res.usedInviteCode ? t('auth.inviteApprovedToast') : t('auth.adminCreatedToast')
            );
          } else {
            showToast(t('auth.accessRequestedToast'));
          }
        }
      } else {
        const res = await store.signIn(username, password);
        closeLoginModal();
        if (canContribute(res.profile)) {
          showToast(t('auth.welcomeBackToast'));
        } else {
          showToast(t('auth.signedInPendingToast'));
        }
      }
    } catch (err) {
      if (err?.isEmailNotConfirmed) {
        els.loginError.textContent = t('auth.confirmEmailFirstError');
        els.loginError.classList.remove('hidden');
        if (err.unconfirmedEmail) {
          showLoginNotice(
            t('auth.confirmationPendingNotice', { email: err.unconfirmedEmail }),
            err.unconfirmedEmail
          );
        }
      } else {
        els.loginError.textContent = err?.message || t('auth.authFailed');
        els.loginError.classList.remove('hidden');
      }
    } finally {
      els.loginSubmitBtn.disabled = false;
      els.loginSubmitBtn.textContent =
        state.authMode === 'forgot'
          ? t('auth.sendResetLink')
          : state.authMode === 'signup'
            ? t('auth.createAccount')
            : t('auth.signIn');
    }
  });

  // Account Settings & Profile Settings modals
  els.accountOpenBtn.addEventListener('click', () => {
    closeAccountMenu();
    openAccountModal();
  });
  els.accountCloseBtn.addEventListener('click', () => closeAccountModal());
  els.accountModal.addEventListener('click', (e) => {
    if (e.target === els.accountModal) closeAccountModal();
  });
  els.myProfileOpenBtn?.addEventListener('click', () => {
    closeAccountMenu();
    const username = String(state.profile?.username ?? '').trim();
    if (username) openProfilePage(username);
  });
  els.profileSettingsOpenBtn?.addEventListener('click', () => {
    closeAccountMenu();
    openProfileSettingsModal();
  });
  els.profileSettingsCloseBtn?.addEventListener('click', () => closeProfileSettingsModal());
  els.profileSettingsModal?.addEventListener('click', (e) => {
    if (e.target === els.profileSettingsModal) closeProfileSettingsModal();
  });
  els.accountAvatarMiniSelect?.addEventListener('change', renderDecorationAvatarPreview);
  els.accountAvatarFrameSelect?.addEventListener('change', renderDecorationAvatarPreview);
  els.accountAvatarUploadBtn?.addEventListener('click', () => {
    els.accountAvatarFileInput?.click();
  });
  els.accountAvatarFileInput?.addEventListener('change', async () => {
    const file = els.accountAvatarFileInput.files?.[0];
    els.accountAvatarFileInput.value = '';
    if (!file) return;
    els.accountDecorationsError?.classList.add('hidden');
    if (els.accountAvatarUploadBtn) {
      els.accountAvatarUploadBtn.disabled = true;
      els.accountAvatarUploadBtn.textContent = t('account.uploadingAvatar');
    }
    try {
      await store.uploadProfileAvatar(file);
      await loadPublicContributors();
      onRender();
      renderProfileSettingsModal();
      renderAccountMenuAvatar();
      showToast(t('account.avatarUploadedToast'));
    } catch (err) {
      if (els.accountDecorationsError) {
        els.accountDecorationsError.textContent = err?.message || t('account.avatarUploadFailed');
        els.accountDecorationsError.classList.remove('hidden');
      }
    } finally {
      if (els.accountAvatarUploadBtn) {
        els.accountAvatarUploadBtn.disabled = false;
        els.accountAvatarUploadBtn.textContent = state.profile?.avatar_url
          ? t('account.replaceAvatarBtn')
          : t('account.uploadAvatarBtn');
      }
    }
  });
  els.accountAvatarRemoveBtn?.addEventListener('click', async () => {
    els.accountDecorationsError?.classList.add('hidden');
    if (els.accountAvatarRemoveBtn) {
      els.accountAvatarRemoveBtn.disabled = true;
    }
    try {
      await store.removeProfileAvatar();
      await loadPublicContributors();
      onRender();
      renderProfileSettingsModal();
      renderAccountMenuAvatar();
      showToast(t('account.avatarRemovedToast'));
    } catch (err) {
      if (els.accountDecorationsError) {
        els.accountDecorationsError.textContent = err?.message || t('account.avatarUploadFailed');
        els.accountDecorationsError.classList.remove('hidden');
      }
    } finally {
      if (els.accountAvatarRemoveBtn) {
        els.accountAvatarRemoveBtn.disabled = false;
      }
    }
  });

  els.accountUsernameInput?.addEventListener('input', () => {
    renderAccountUsernameSymbolPreview(getCurrentUserUnlockedSymbols());
  });
  els.accountShowUsernameSymbol?.addEventListener('change', () => {
    renderAccountUsernameSymbolControls();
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
    const usernameChanged = check.value !== oldUsername;
    const unlocked = getCurrentUserUnlockedSymbols();
    const hasSymbols = unlocked.length > 0;
    const symbolCheck = validateUsernameSymbolInput(
      {
        show_username_symbol: hasSymbols
          ? els.accountShowUsernameSymbol
            ? els.accountShowUsernameSymbol.checked
            : true
          : state.profile?.show_username_symbol !== false,
        username_symbol: hasSymbols ? draftUsernameSymbol : state.profile?.username_symbol || '',
      },
      unlocked.map((s) => s.id)
    );
    const prevShow = state.profile?.show_username_symbol !== false;
    const prevSymbol = String(state.profile?.username_symbol ?? '').trim();
    const symbolChanged =
      hasSymbols &&
      (prevShow !== symbolCheck.value.show_username_symbol ||
        prevSymbol !== symbolCheck.value.username_symbol);

    els.accountUsernameSubmitBtn.disabled = true;
    els.accountUsernameSubmitBtn.textContent = t('account.saving');
    try {
      if (usernameChanged) {
        await store.updateUsername(check.value);
        if (oldUsername) {
          const oldLower = oldUsername.trim().toLowerCase();
          state.filters.owners = state.filters.owners.map((owner) =>
            String(owner).trim().toLowerCase() === oldLower ? check.value : owner
          );
        }
        if (state.serverSearchActive) {
          await Promise.all([refreshServerFacets(), ensureOwnerMiniaturesLoaded(check.value)]);
        } else {
          state.miniatures = await store.listMiniatures();
        }
        await refreshLoans();
      }
      if (symbolChanged && typeof store.updateUsernameSymbol === 'function') {
        await store.updateUsernameSymbol(symbolCheck.value);
      }
      await loadPublicContributors();
      onRender();
      renderAccountModal();
      showToast(
        usernameChanged ? t('account.usernameUpdatedToast') : t('account.usernameSymbolSavedToast')
      );
    } catch (err) {
      els.accountUsernameError.textContent = err?.message || t('account.usernameFailed');
      els.accountUsernameError.classList.remove('hidden');
    } finally {
      els.accountUsernameSubmitBtn.disabled = false;
      els.accountUsernameSubmitBtn.textContent = t('account.saveUsername');
    }
  });

  els.accountEmailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountEmailError.classList.add('hidden');
    const check = validateContactEmail(els.accountEmailInput.value, CONFIG.USERNAME_EMAIL_DOMAIN);
    if (!check.valid) {
      els.accountEmailError.textContent = check.error;
      els.accountEmailError.classList.remove('hidden');
      return;
    }

    els.accountEmailSubmitBtn.disabled = true;
    els.accountEmailSubmitBtn.textContent = t('auth.sending');
    try {
      const res = await store.updateContactEmail(check.value);
      renderAccountModal();
      showToast(
        res?.needsConfirmation
          ? t('account.confirmationLinkSentToast', { email: check.value })
          : t('account.emailConfirmedToast')
      );
    } catch (err) {
      els.accountEmailError.textContent = err?.message || t('account.emailUpdateFailed');
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailSubmitBtn.disabled = false;
      renderAccountModal();
    }
  });

  els.accountEmailResendBtn.addEventListener('click', async () => {
    const emailState = getEmailConfirmationState(state.profile, CONFIG.USERNAME_EMAIL_DOMAIN);
    if (!emailState.pendingEmail) return;
    els.accountEmailError.classList.add('hidden');
    els.accountEmailResendBtn.disabled = true;
    els.accountEmailResendBtn.textContent = t('auth.sending');
    try {
      if (emailState.isEmailChange) {
        await store.resendEmailChangeConfirmation(emailState.pendingEmail);
      } else {
        await store.resendSignupConfirmation(emailState.pendingEmail);
      }
      showToast(t('auth.resendSuccessToast', { email: emailState.pendingEmail }));
    } catch (err) {
      els.accountEmailError.textContent = err?.message || t('auth.resendFailed');
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailResendBtn.disabled = false;
      els.accountEmailResendBtn.textContent = t('account.resendConfirmation');
    }
  });

  els.accountLocationSearchInput?.addEventListener('focus', () => {
    if (locationSearchTimer) clearTimeout(locationSearchTimer);
    runLocationSearch(els.accountLocationSearchInput?.value || '');
  });
  els.accountLocationSearchInput?.addEventListener('input', () => {
    if (locationSearchTimer) clearTimeout(locationSearchTimer);
    const val = els.accountLocationSearchInput?.value || '';
    locationSearchTimer = setTimeout(() => {
      runLocationSearch(val);
    }, 250);
  });
  els.accountLocationSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      if (locationSuggestions.length > 0) {
        e.preventDefault();
        updateActiveLocationOption(activeLocationIndex + 1);
      }
    } else if (e.key === 'ArrowUp') {
      if (locationSuggestions.length > 0) {
        e.preventDefault();
        updateActiveLocationOption(activeLocationIndex - 1);
      }
    } else if (e.key === 'Enter') {
      if (activeLocationIndex >= 0 && locationSuggestions[activeLocationIndex]) {
        e.preventDefault();
        selectLocationSuggestion(locationSuggestions[activeLocationIndex]);
      }
    } else if (e.key === 'Escape') {
      if (locationSuggestions.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        closeLocationSuggestions();
      }
    }
  });
  els.accountLocationClearBtn?.addEventListener('click', () => {
    setSelectedProfileLocation(null);
    if (els.accountLocationSearchInput) {
      els.accountLocationSearchInput.value = '';
      els.accountLocationSearchInput.focus();
    }
    closeLocationSuggestions();
    setLocationSearchStatus(t('account.locationSearchHint'));
  });
  document.addEventListener('click', (e) => {
    if (
      els.accountLocationResults &&
      !els.accountLocationResults.classList.contains('hidden') &&
      !els.accountLocationResults.contains(e.target) &&
      e.target !== els.accountLocationSearchInput
    ) {
      closeLocationSuggestions();
    }
  });

  els.accountProfileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountProfileError?.classList.add('hidden');
    if (els.accountLocationSearchInput?.value.trim()) {
      if (els.accountProfileError) {
        els.accountProfileError.textContent = t('validation.selectVerifiedPlace');
        els.accountProfileError.classList.remove('hidden');
      }
      els.accountLocationSearchInput.focus();
      return;
    }
    const draft = {
      location_place_id: selectedProfileLocation.location_place_id || '',
      location_country: selectedProfileLocation.location_country || '',
      location_region: selectedProfileLocation.location_region || '',
      location_city: selectedProfileLocation.location_city || '',
      local_game_store: els.accountLocalGameStoreInput?.value || '',
      pickup_hubs: els.accountPickupHubsInput?.value || '',
      exchange_preferences: readCheckedValues(els.accountExchangeGroup),
      exchange_notes: els.accountExchangeNotesInput?.value || '',
      bio: els.accountBioInput?.value || '',
      specialties: readCheckedValues(els.accountSpecialtiesGroup),
      favorite_systems: readCheckedValues(els.accountFavSystemsGroup),
    };
    const check = validateProfileDetailsInput(draft);
    if (!check.valid) {
      if (els.accountProfileError) {
        els.accountProfileError.textContent = check.error;
        els.accountProfileError.classList.remove('hidden');
      }
      return;
    }

    if (els.accountProfileSubmitBtn) {
      els.accountProfileSubmitBtn.disabled = true;
      els.accountProfileSubmitBtn.textContent = t('account.saving');
    }
    try {
      await store.updateProfileDetails(check.value);
      await loadPublicContributors();
      onRender();
      renderProfileSettingsModal();
      renderAccountMenuAvatar();
      showToast(t('account.profileSavedToast'));
    } catch (err) {
      if (els.accountProfileError) {
        els.accountProfileError.textContent = err?.message || t('account.profileFailed');
        els.accountProfileError.classList.remove('hidden');
      }
    } finally {
      if (els.accountProfileSubmitBtn) {
        els.accountProfileSubmitBtn.disabled = false;
        els.accountProfileSubmitBtn.textContent = t('account.saveProfile');
      }
    }
  });

  els.accountDecorationsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountDecorationsError?.classList.add('hidden');
    const ownerKey = String(state.profile?.username ?? '')
      .trim()
      .toLowerCase();
    const myMinis = state.miniatures.filter(
      (m) =>
        String(m.owner ?? '')
          .trim()
          .toLowerCase() === ownerKey
    );
    const publicSelf =
      ownerKey && state.contributorsByName instanceof Map
        ? state.contributorsByName.get(ownerKey)
        : null;
    const enrichedProfile = enrichProfileForBadges(state.profile, publicSelf);
    const earnedBadges = computeAllEarnedBadges(myMinis, enrichedProfile);
    const check = validateProfileDecorationsInput(
      {
        avatar_miniature_id: els.accountAvatarMiniSelect?.value || null,
        avatar_frame: els.accountAvatarFrameSelect?.value || 'none',
        profile_backdrop: els.accountBackdropSelect?.value || 'parchment_classic',
        profile_theme: els.accountThemeSelect?.value || 'crimson',
        profile_title: els.accountTitleSelect?.value || '',
        featured_badge: els.accountFeaturedBadgeSelect?.value || '',
        featured_miniature_ids: readCheckedValues(els.accountFeaturedMinisGroup),
        show_decorations_on_cards: els.accountShowDecorationsOnCards
          ? els.accountShowDecorationsOnCards.checked
          : true,
      },
      earnedBadges
    );
    if (els.accountDecorationsSubmitBtn) {
      els.accountDecorationsSubmitBtn.disabled = true;
      els.accountDecorationsSubmitBtn.textContent = t('account.saving');
    }
    try {
      await store.updateProfileDecorations(check.value);
      await loadPublicContributors();
      onRender();
      renderProfileSettingsModal();
      renderAccountMenuAvatar();
      showToast(t('account.decorationsSavedToast'));
    } catch (err) {
      if (els.accountDecorationsError) {
        els.accountDecorationsError.textContent = err?.message || t('account.decorationsFailed');
        els.accountDecorationsError.classList.remove('hidden');
      }
    } finally {
      if (els.accountDecorationsSubmitBtn) {
        els.accountDecorationsSubmitBtn.disabled = false;
        els.accountDecorationsSubmitBtn.textContent = t('account.saveDecorations');
      }
    }
  });

  els.accountNotificationsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountNotificationsError.classList.add('hidden');
    els.accountNotificationsSubmitBtn.disabled = true;
    els.accountNotificationsSubmitBtn.textContent = t('account.saving');
    try {
      await store.updateNotificationPreferences({
        notify_borrow_requests: els.notifyBorrowRequests.checked,
        notify_admin_approvals: isAdmin(state.profile) ? els.notifyAdminApprovals.checked : null,
      });
      renderAccountModal();
      showToast(t('account.preferencesSavedToast'));
    } catch (err) {
      els.accountNotificationsError.textContent = err?.message || t('account.preferencesFailed');
      els.accountNotificationsError.classList.remove('hidden');
    } finally {
      els.accountNotificationsSubmitBtn.disabled = false;
      els.accountNotificationsSubmitBtn.textContent = t('account.savePreferences');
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
    els.recoverySubmitBtn.textContent = t('account.saving');
    try {
      await store.updatePassword(els.recoveryNewPassword.value);
      closeRecoveryModal();
      cleanAuthCallbackUrl();
      showToast(t('recovery.updatedToast'));
    } catch (err) {
      els.recoveryError.textContent = err?.message || t('account.passwordFailed');
      els.recoveryError.classList.remove('hidden');
    } finally {
      els.recoverySubmitBtn.disabled = false;
      els.recoverySubmitBtn.textContent = t('recovery.savePassword');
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
    els.accountPasswordSubmitBtn.textContent = t('account.updating');
    try {
      await store.updatePassword(els.accountNewPassword.value);
      els.accountPasswordForm.reset();
      showToast(t('account.passwordUpdatedToast'));
    } catch (err) {
      els.accountPasswordError.textContent = err?.message || t('account.passwordFailed');
      els.accountPasswordError.classList.remove('hidden');
    } finally {
      els.accountPasswordSubmitBtn.disabled = false;
      els.accountPasswordSubmitBtn.textContent = t('account.updatePassword');
    }
  });
}
