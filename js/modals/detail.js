import { renderFramedAvatar } from '../avatar.js';
import { createWinnerBadgeElement } from '../badges.js';
import { getMiniatureCardDecorations } from '../decorations.js';
import {
  canContribute,
  canEditMiniature,
  canRequestBorrow,
  describeAvailability,
  formatModelInfoLinkLabel,
  getDetailNavigationState,
  getEffectiveMiniatureLocation,
  getImageNavigationState,
  getMiniatureAvailability,
  getMiniatureImages,
  isModerator,
  resolveDetailArrowAction,
  validateModelInfoUrl,
} from '../filters.js';
import { t, translateCreatureType, translateSize } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { refreshServerFacets } from '../gallery.js';
import { addToBorrowBag, getBorrowBagQuantity } from './borrow-bag.js';
import { openConfirmDialog } from './confirm.js';
import {
  closeDetailLibrariesPopover,
  handleToggleFavourite,
  renderDetailCollections,
  toggleDetailLibrariesPopover,
} from './libraries.js';
import {
  copyShareUrl,
  els,
  findMiniatureById,
  getFallbackSvgUrl,
  rememberMiniatures,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { renderUsernameWithSymbol } from '../username-symbols.js';

let onRenderCb = () => {};
let onEditCb = () => {};
let onLoansChangedCb = () => {};
let onOpenBorrowBagCb = () => {};
let onOpenProfileCb = () => {};
let onMessageUserCb = () => {};

function resolveMiniatureOwnerId(mini) {
  if (!mini) return null;
  if (mini.owner_id) return mini.owner_id;
  const ownerKey = String(mini.owner ?? '')
    .trim()
    .toLowerCase();
  if (ownerKey && state.contributorsByName instanceof Map) {
    return state.contributorsByName.get(ownerKey)?.id || null;
  }
  return null;
}

function renderDetailModelInfo(mini) {
  if (!els.detailModelInfoRow || !els.detailModelInfoLink) return;
  const check = validateModelInfoUrl(mini?.model_info_url);
  if (check.valid && check.value) {
    els.detailModelInfoLink.href = check.value;
    els.detailModelInfoLink.textContent = `${formatModelInfoLinkLabel(check.value)} ↗`;
    els.detailModelInfoLink.title = check.value;
    els.detailModelInfoRow.classList.remove('hidden');
  } else {
    els.detailModelInfoLink.removeAttribute('href');
    els.detailModelInfoLink.textContent = '';
    els.detailModelInfoLink.removeAttribute('title');
    els.detailModelInfoRow.classList.add('hidden');
  }
}

function renderDetailLocation(mini) {
  if (!els.detailLocationRow || !els.detailLocation || !els.detailExchangeWrap) return;
  const loc = getEffectiveMiniatureLocation(mini, state.contributorsByName);
  const parts = [];
  if (loc.label) {
    parts.push(loc.isOverride ? `${loc.label} (${t('detail.locationOverrideTag')})` : loc.label);
  }
  if (loc.pickupHubs) {
    parts.push(t('detail.pickupHubsLabel', { hubs: loc.pickupHubs }));
  }
  els.detailLocation.textContent = parts.join(' • ');
  els.detailLocationRow.classList.toggle('hidden', parts.length === 0);

  if (els.detailLocalGameStoreRow && els.detailLocalGameStore) {
    els.detailLocalGameStore.textContent = loc.localGameStore || '';
    els.detailLocalGameStoreRow.classList.toggle('hidden', !loc.localGameStore);
  }

  els.detailExchangeWrap.replaceChildren();
  els.detailExchangeWrap.classList.toggle('hidden', loc.exchangePreferences.length === 0);
  for (const pref of loc.exchangePreferences) {
    const pill = document.createElement('span');
    pill.className = 'exchange-pill';
    pill.textContent = t(`profile.exchange.${pref}`);
    els.detailExchangeWrap.appendChild(pill);
  }

  if (els.detailExchangeNotes) {
    els.detailExchangeNotes.textContent = loc.exchangeNotes || '';
    els.detailExchangeNotes.classList.toggle('hidden', !loc.exchangeNotes);
  }
}

function renderDetailDecorationsAndWins(mini) {
  const decor = getMiniatureCardDecorations(mini, state.contributorsByName);
  if (decor.showDecorations && decor.profileTheme) {
    els.detailModal.setAttribute('data-profile-theme', decor.profileTheme);
  } else {
    els.detailModal.removeAttribute('data-profile-theme');
  }
  if (decor.showDecorations && decor.profileBackdrop) {
    els.detailModal.setAttribute('data-backdrop', decor.profileBackdrop);
    const hasImage = Boolean(decor.profileBackdropImageUrl);
    els.detailModal.classList.toggle('has-backdrop-image', hasImage);
    if (hasImage) {
      els.detailModal.style.setProperty(
        '--profile-backdrop-image',
        `url("${decor.profileBackdropImageUrl}")`
      );
    } else {
      els.detailModal.style.removeProperty('--profile-backdrop-image');
    }
    els.detailBackdropAiCredit?.classList.toggle(
      'hidden',
      !(hasImage && decor.profileBackdropAiGenerated)
    );
  } else {
    els.detailModal.removeAttribute('data-backdrop');
    els.detailModal.classList.remove('has-backdrop-image');
    els.detailModal.style.removeProperty('--profile-backdrop-image');
    els.detailBackdropAiCredit?.classList.add('hidden');
  }

  if (els.detailOwnerAvatar) {
    const ownerProfile = decor.ownerProfile;
    const ownerName = String(mini?.owner || ownerProfile?.username || '').trim();
    const avatarMini = ownerProfile?.avatar_miniature_id
      ? findMiniatureById(ownerProfile.avatar_miniature_id)
      : null;
    const avatarUrl = ownerProfile?.avatar_url
      ? resolveImageUrl(ownerProfile.avatar_url)
      : avatarMini
        ? resolveImageUrl(avatarMini.thumbnail_url || avatarMini.image_url)
        : '';
    els.detailOwnerAvatar.classList.remove('hidden');
    renderFramedAvatar(els.detailOwnerAvatar, {
      imageUrl: avatarUrl,
      initials: ownerName.slice(0, 2).toUpperCase() || 'MM',
      alt: '',
      frameId: decor.avatarFrame,
      baseClass: 'profile-avatar-wrap detail-owner-avatar',
    });
  }

  if (els.detailWinnerBadges) {
    const wins =
      mini?.id && state.contestWinsByMiniId instanceof Map
        ? state.contestWinsByMiniId.get(mini.id) || []
        : [];
    els.detailWinnerBadges.replaceChildren();
    els.detailWinnerBadges.classList.toggle('hidden', wins.length === 0);
    for (const win of wins) {
      els.detailWinnerBadges.appendChild(createWinnerBadgeElement(win));
    }
  }
}

export function closeDetailBorrowForm() {
  els.detailBorrowForm.reset();
  els.detailBorrowError.classList.add('hidden');
  els.detailBorrowError.textContent = '';
  els.detailBorrowForm.classList.add('hidden');
}

export function openDetailBorrowForm(mode) {
  const mini = state.selectedMiniature;
  if (!mini) return;
  const avail = getMiniatureAvailability(mini, state.availability);
  if (avail.availableQty <= 0) {
    showToast(t('detail.noneAvailable'), true);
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
    ? t('detail.logHandOff')
    : t('detail.sendRequest');
  els.detailBorrowForm.classList.remove('hidden');

  if (isHandOff) {
    els.detailBorrowName.focus();
  } else {
    els.detailBorrowQty.focus();
  }
}

export function renderDetailLoanSection(mini) {
  const avail = getMiniatureAvailability(mini, state.availability);
  const info = describeAvailability(avail);
  els.detailAvailBadge.className = `avail-pill ${info.cls}`;
  els.detailAvailBadge.textContent = info.text;

  const canManage = canEditMiniature(mini, state.profile);
  const canBorrow = canRequestBorrow(mini, state.profile, avail);

  els.detailRequestBorrowBtn.classList.toggle('hidden', !canBorrow);
  if (els.detailAddToBagBtn) {
    els.detailAddToBagBtn.classList.toggle('hidden', !canBorrow);
    if (canBorrow) {
      const queuedQty = getBorrowBagQuantity(mini.id);
      els.detailAddToBagBtn.textContent =
        queuedQty > 0 ? t('detail.inBagView', { qty: queuedQty }) : t('detail.addToBag');
      els.detailAddToBagBtn.classList.toggle('in-bag', queuedQty > 0);
    }
  }
  els.detailLogHandOffBtn.classList.toggle('hidden', !(canManage && avail.availableQty > 0));
}

function renderDetailImageCarousel(mini) {
  const images = getMiniatureImages(mini);
  const imgNav = getImageNavigationState(images, state.detailImageIndex);
  state.detailImageIndex = imgNav.index >= 0 ? imgNav.index : 0;
  const activeImg = imgNav.index >= 0 ? images[imgNav.index] : null;
  const showCarousel = imgNav.total > 1;

  if (els.detailImg) {
    els.detailImg.src = resolveImageUrl(activeImg?.url || mini?.image_url);
    els.detailImg.alt = showCarousel
      ? `${mini.name} (${imgNav.index + 1} / ${imgNav.total})`
      : mini?.name || '';
    els.detailImg.onerror = () => {
      const fallback = getFallbackSvgUrl();
      if (els.detailImg.src !== fallback) {
        els.detailImg.src = fallback;
      }
    };
  }

  if (els.detailImgPrevBtn) {
    els.detailImgPrevBtn.classList.toggle('hidden', !showCarousel);
    els.detailImgPrevBtn.disabled = !imgNav.hasPrev;
  }
  if (els.detailImgNextBtn) {
    els.detailImgNextBtn.classList.toggle('hidden', !showCarousel);
    els.detailImgNextBtn.disabled = !imgNav.hasNext;
  }
  if (els.detailImgCounter) {
    els.detailImgCounter.classList.toggle('hidden', !showCarousel);
    els.detailImgCounter.textContent = showCarousel ? `${imgNav.index + 1} / ${imgNav.total}` : '';
  }

  if (els.detailImgThumbs) {
    els.detailImgThumbs.replaceChildren();
    els.detailImgThumbs.classList.toggle('hidden', !showCarousel);
    if (showCarousel) {
      images.forEach((imgObj, idx) => {
        const isSelected = idx === imgNav.index;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = isSelected ? 'detail-img-thumb is-active' : 'detail-img-thumb';
        btn.setAttribute('aria-pressed', String(isSelected));
        btn.setAttribute(
          'aria-label',
          t('detail.selectImageAria', { index: idx + 1, total: imgNav.total })
        );
        const thumbImg = document.createElement('img');
        thumbImg.src = resolveImageUrl(imgObj.thumbnail_url || imgObj.url);
        thumbImg.alt = '';
        thumbImg.loading = 'lazy';
        thumbImg.addEventListener('error', () => {
          const fallback = getFallbackSvgUrl();
          if (thumbImg.src !== fallback) thumbImg.src = fallback;
        });
        btn.appendChild(thumbImg);
        btn.addEventListener('click', () => {
          state.detailImageIndex = idx;
          renderDetailImageCarousel(mini);
          els.detailPrivateBadge?.classList.toggle('hidden', mini.is_public !== false);
          if (!els.imageLightbox.classList.contains('hidden')) {
            syncLightboxToMiniature(mini);
          }
        });
        els.detailImgThumbs.appendChild(btn);
      });
    }
  }

  return imgNav;
}

export function updateDetailNavigation() {
  const mini = state.selectedMiniature;
  const nav = getDetailNavigationState(state.visibleMiniatures, mini?.id);
  const showMiniNav = nav.index >= 0 && nav.total > 1;
  const images = getMiniatureImages(mini);
  const imgNav = getImageNavigationState(images, state.detailImageIndex);

  els.detailNavBar.classList.toggle('hidden', !showMiniNav);
  els.detailNavCounter.textContent = showMiniNav ? `${nav.index + 1} / ${nav.total}` : '';
  els.detailPrevBtn.disabled = !nav.hasPrev;
  els.detailNextBtn.disabled = !nav.hasNext;

  const showLightboxNav = showMiniNav || imgNav.total > 1;
  const canLightboxPrev = imgNav.hasPrev || nav.hasPrev;
  const canLightboxNext = imgNav.hasNext || nav.hasNext;
  els.lightboxPrevBtn.classList.toggle('hidden', !showLightboxNav);
  els.lightboxNextBtn.classList.toggle('hidden', !showLightboxNav);
  els.lightboxPrevBtn.disabled = !canLightboxPrev;
  els.lightboxNextBtn.disabled = !canLightboxNext;

  if (!els.imageLightbox.classList.contains('hidden') && mini) {
    const parts = [mini.name || ''];
    if (imgNav.total > 1) {
      parts.push(t('lightbox.imageCounter', { index: imgNav.index + 1, total: imgNav.total }));
    }
    if (showMiniNav) {
      parts.push(`(${nav.index + 1} / ${nav.total})`);
    }
    els.lightboxCaption.textContent = parts.filter(Boolean).join(' ');
  }

  return nav;
}

export function refreshDetailModalLanguage() {
  const mini = state.selectedMiniature;
  if (!mini || els.detailModal.classList.contains('hidden')) return;

  els.detailSubtitle.textContent =
    mini.subtitle ||
    [translateSize(mini.size), translateCreatureType(mini.creature_type)].filter(Boolean).join(' ');
  renderUsernameWithSymbol(els.detailOwner, mini.owner || t('common.unknown'), {
    contributorsByName: state.contributorsByName,
    currentProfile: state.profile,
    miniatures: state.miniatures,
  });
  const ownerAria = t('detail.viewProfileAria', { name: mini.owner || t('common.unknown') });
  els.detailOwner.setAttribute('aria-label', ownerAria);
  els.detailOwner.title = ownerAria;
  els.detailOwnerAvatarBtn?.setAttribute('aria-label', ownerAria);
  if (els.detailOwnerAvatarBtn) {
    els.detailOwnerAvatarBtn.title = ownerAria;
  }
  renderDetailLocation(mini);
  renderDetailDecorationsAndWins(mini);
  els.detailType.textContent = mini.creature_type
    ? translateCreatureType(mini.creature_type)
    : t('common.noneDash');
  els.detailSize.textContent = mini.size ? translateSize(mini.size) : t('common.noneDash');
  els.detailSystem.textContent = mini.system || t('common.noneDash');
  renderDetailLoanSection(mini);
  renderDetailCollections(mini);
  renderDetailImageCarousel(mini);
  els.detailPrivateBadge?.classList.toggle('hidden', mini.is_public !== false);
  if (!els.detailBorrowForm.classList.contains('hidden')) {
    els.detailBorrowSubmitBtn.textContent =
      state.detailBorrowMode === 'handoff' ? t('detail.logHandOff') : t('detail.sendRequest');
  }
  updateDetailNavigation();
}

export function openDetailModal(mini, { historyMode = 'push', imageIndex = 0 } = {}) {
  state.selectedMiniature = mini;
  const images = getMiniatureImages(mini);
  state.detailImageIndex =
    imageIndex === 'last'
      ? Math.max(0, images.length - 1)
      : Math.min(Math.max(0, images.length - 1), Math.max(0, Number.parseInt(imageIndex, 10) || 0));
  closeDetailBorrowForm();
  closeDetailLibrariesPopover();
  els.detailName.textContent = mini.name;
  els.detailSubtitle.textContent =
    mini.subtitle ||
    [translateSize(mini.size), translateCreatureType(mini.creature_type)].filter(Boolean).join(' ');
  renderDetailImageCarousel(mini);
  els.detailPrivateBadge?.classList.toggle('hidden', mini.is_public !== false);

  renderUsernameWithSymbol(els.detailOwner, mini.owner || t('common.unknown'), {
    contributorsByName: state.contributorsByName,
    currentProfile: state.profile,
    miniatures: state.miniatures,
  });
  const ownerAria = t('detail.viewProfileAria', { name: mini.owner || t('common.unknown') });
  els.detailOwner.setAttribute('aria-label', ownerAria);
  els.detailOwner.title = ownerAria;
  els.detailOwnerAvatarBtn?.setAttribute('aria-label', ownerAria);
  if (els.detailOwnerAvatarBtn) {
    els.detailOwnerAvatarBtn.title = ownerAria;
  }
  renderDetailLocation(mini);
  renderDetailDecorationsAndWins(mini);
  els.detailType.textContent = mini.creature_type
    ? translateCreatureType(mini.creature_type)
    : t('common.noneDash');
  els.detailSize.textContent = mini.size ? translateSize(mini.size) : t('common.noneDash');
  els.detailSystem.textContent = mini.system || t('common.noneDash');
  els.detailQuantity.textContent = String(mini.quantity || 1);
  renderDetailModelInfo(mini);

  if (mini.notes) {
    els.detailNotesWrap.textContent = mini.notes;
    els.detailNotesWrap.classList.remove('hidden');
  } else {
    els.detailNotesWrap.textContent = '';
    els.detailNotesWrap.classList.add('hidden');
  }

  renderDetailLoanSection(mini);
  renderDetailCollections(mini);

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
      onRenderCb();
    });
    els.detailTags.appendChild(pill);
  }

  if (els.detailDeactivatedNotice) {
    const deactivated = mini.is_active === false;
    els.detailDeactivatedNotice.classList.toggle('hidden', !deactivated);
    if (deactivated) {
      els.detailDeactivatedNotice.textContent = mini.deactivated_reason
        ? t('detail.deactivatedNoticeWithReason', { reason: mini.deactivated_reason })
        : t('detail.deactivatedNotice');
    }
  }

  if (els.detailModerateBtn) {
    const mod = isModerator(state.profile);
    els.detailModerateBtn.classList.toggle('hidden', !mod);
    if (mod) {
      els.detailModerateBtn.textContent =
        mini.is_active === false ? t('detail.reactivateUpload') : t('detail.deactivateUpload');
    }
  }

  if (els.detailMessageOwnerBtn) {
    const ownerId = resolveMiniatureOwnerId(mini);
    const canMsg = Boolean(canContribute(state.profile) && ownerId && ownerId !== state.user?.id);
    els.detailMessageOwnerBtn.classList.toggle('hidden', !canMsg);
  }

  els.detailAuthActions.classList.toggle('hidden', !canEditMiniature(mini, state.profile));
  updateDetailNavigation();
  els.detailModal.classList.remove('hidden');
  activateModal(els.detailModal);

  if (historyMode !== 'none') {
    syncModalUrl({ type: 'mini', id: mini.id }, historyMode);
  }
}

export function closeDetailModal({ syncUrl = true } = {}) {
  closeImageLightbox();
  closeDetailBorrowForm();
  closeDetailLibrariesPopover();
  state.selectedMiniature = null;
  state.detailImageIndex = 0;
  els.detailImgPrevBtn?.classList.add('hidden');
  els.detailImgNextBtn?.classList.add('hidden');
  els.detailImgCounter?.classList.add('hidden');
  els.detailImgThumbs?.classList.add('hidden');
  els.detailModal.removeAttribute('data-profile-theme');
  els.detailModal.removeAttribute('data-backdrop');
  els.detailModal.classList.remove('has-backdrop-image');
  els.detailModal.style.removeProperty('--profile-backdrop-image');
  els.detailBackdropAiCredit?.classList.add('hidden');
  if (!els.detailModal.classList.contains('hidden')) {
    els.detailModal.classList.add('hidden');
    deactivateModal(els.detailModal);
  }
  if (syncUrl && (!els.profilePage || els.profilePage.classList.contains('hidden'))) {
    syncModalUrl(null, 'replace');
  }
}

export function syncLightboxToMiniature(mini) {
  if (!mini) return;
  const images = getMiniatureImages(mini);
  const imgNav = getImageNavigationState(images, state.detailImageIndex);
  state.detailImageIndex = imgNav.index >= 0 ? imgNav.index : 0;
  const activeImg = imgNav.index >= 0 ? images[imgNav.index] : null;
  els.lightboxImg.src = resolveImageUrl(activeImg?.url || mini.image_url);
  els.lightboxImg.alt =
    imgNav.total > 1
      ? `${mini.name || t('detail.lightboxFallbackAlt')} (${imgNav.index + 1} / ${imgNav.total})`
      : mini.name || t('detail.lightboxFallbackAlt');
  els.lightboxImg.onerror = () => {
    const fallback = getFallbackSvgUrl();
    if (els.lightboxImg.src !== fallback) {
      els.lightboxImg.src = fallback;
    }
  };
  updateDetailNavigation();
}

export function openImageLightbox(mini) {
  if (!mini) return;
  els.imageLightbox.classList.remove('hidden');
  activateModal(els.imageLightbox, { initialFocusEl: els.lightboxCloseBtn });
  syncLightboxToMiniature(mini);
}

export function openCustomImageLightbox(imageUrl, caption = '') {
  if (!imageUrl) return;
  els.imageLightbox.classList.remove('hidden');
  activateModal(els.imageLightbox, { initialFocusEl: els.lightboxCloseBtn });
  els.lightboxImg.src = resolveImageUrl(imageUrl);
  els.lightboxImg.alt = caption || t('detail.lightboxFallbackAlt');
  els.lightboxImg.onerror = () => {
    const fallback = getFallbackSvgUrl();
    if (els.lightboxImg.src !== fallback) {
      els.lightboxImg.src = fallback;
    }
  };
  els.lightboxCaption.textContent = caption || '';
  els.lightboxPrevBtn.classList.add('hidden');
  els.lightboxNextBtn.classList.add('hidden');
}

export function closeImageLightbox() {
  if (!els.imageLightbox.classList.contains('hidden')) {
    els.imageLightbox.classList.add('hidden');
    deactivateModal(els.imageLightbox);
  }
  els.lightboxImg.onerror = null;
  els.lightboxImg.removeAttribute('src');
  els.lightboxCaption.textContent = '';
  els.lightboxPrevBtn.classList.add('hidden');
  els.lightboxNextBtn.classList.add('hidden');
}

export function navigateDetailImage(direction) {
  const mini = state.selectedMiniature;
  if (!mini || els.detailModal.classList.contains('hidden')) return false;
  const images = getMiniatureImages(mini);
  const imgNav = getImageNavigationState(images, state.detailImageIndex);
  const nextIndex = imgNav.index + (direction < 0 ? -1 : 1);
  if (nextIndex < 0 || nextIndex >= imgNav.total) return false;
  state.detailImageIndex = nextIndex;
  renderDetailImageCarousel(mini);
  els.detailPrivateBadge?.classList.toggle('hidden', mini.is_public !== false);
  if (!els.imageLightbox.classList.contains('hidden')) {
    syncLightboxToMiniature(mini);
  } else {
    updateDetailNavigation();
  }
  return true;
}

export function navigateDetail(direction, { imageIndex = 0 } = {}) {
  if (!state.selectedMiniature || els.detailModal.classList.contains('hidden')) {
    return;
  }
  const nav = getDetailNavigationState(state.visibleMiniatures, state.selectedMiniature.id);
  const target = direction < 0 ? nav.prev : nav.next;
  if (!target) return;

  openDetailModal(target, { historyMode: 'replace', imageIndex });
  if (!els.imageLightbox.classList.contains('hidden')) {
    syncLightboxToMiniature(target);
  }
}

export function navigateDetailByArrow(direction) {
  const mini = state.selectedMiniature;
  if (!mini || els.detailModal.classList.contains('hidden')) return;
  const images = getMiniatureImages(mini);
  const nav = getDetailNavigationState(state.visibleMiniatures, mini.id);
  const action = resolveDetailArrowAction({
    imageCount: images.length,
    imageIndex: state.detailImageIndex,
    direction,
    hasPrevMini: nav.hasPrev,
    hasNextMini: nav.hasNext,
  });
  if (action.type === 'image') {
    state.detailImageIndex = action.index;
    renderDetailImageCarousel(mini);
    els.detailPrivateBadge?.classList.toggle('hidden', mini.is_public !== false);
    if (!els.imageLightbox.classList.contains('hidden')) {
      syncLightboxToMiniature(mini);
    } else {
      updateDetailNavigation();
    }
  } else if (action.type === 'mini') {
    navigateDetail(action.direction, { imageIndex: action.direction < 0 ? 'last' : 0 });
  }
}

export function wireDetailEvents({
  onRender = () => {},
  onEdit = () => {},
  onLoansChanged = () => {},
  onOpenBorrowBag = () => {},
  onOpenProfile = () => {},
  onMessageUser = () => {},
} = {}) {
  onRenderCb = onRender;
  onEditCb = onEdit;
  onLoansChangedCb = onLoansChanged;
  onOpenBorrowBagCb = onOpenBorrowBag;
  onOpenProfileCb = onOpenProfile;
  onMessageUserCb = onMessageUser;

  els.detailMessageOwnerBtn?.addEventListener('click', () => {
    const ownerId = resolveMiniatureOwnerId(state.selectedMiniature);
    if (ownerId) {
      closeDetailModal({ syncUrl: false });
      onMessageUserCb(ownerId);
    }
  });

  const openSelectedOwnerProfile = () => {
    const mini = state.selectedMiniature;
    if (mini?.owner) {
      closeDetailModal({ syncUrl: false });
      onOpenProfileCb(mini.owner);
    }
  };
  els.detailOwner?.addEventListener('click', openSelectedOwnerProfile);
  els.detailOwnerAvatarBtn?.addEventListener('click', openSelectedOwnerProfile);

  // Detail modal borrow & hand-off forms
  if (els.detailAddToBagBtn) {
    els.detailAddToBagBtn.addEventListener('click', () => {
      const mini = state.selectedMiniature;
      if (!mini) return;
      if (getBorrowBagQuantity(mini.id) > 0) {
        closeDetailModal({ syncUrl: false });
        onOpenBorrowBagCb();
        return;
      }
      if (addToBorrowBag(mini, 1)) {
        renderDetailLoanSection(mini);
        onRenderCb();
        showToast(t('gallery.addedToBagToast', { name: mini.name }));
      }
    });
  }
  els.detailRequestBorrowBtn.addEventListener('click', () => openDetailBorrowForm('request'));
  els.detailFavBtn?.addEventListener('click', () => {
    const mini = state.selectedMiniature;
    if (mini) handleToggleFavourite(mini);
  });
  els.detailLibrariesBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const mini = state.selectedMiniature;
    if (mini) toggleDetailLibrariesPopover(mini);
  });
  document.addEventListener('click', (e) => {
    if (
      els.detailLibrariesPopover &&
      !els.detailLibrariesPopover.classList.contains('hidden') &&
      !els.detailLibrariesPopover.contains(e.target) &&
      e.target !== els.detailLibrariesBtn
    ) {
      closeDetailLibrariesPopover();
    }
  });
  els.detailLogHandOffBtn.addEventListener('click', () => openDetailBorrowForm('handoff'));
  els.detailBorrowCancelBtn.addEventListener('click', closeDetailBorrowForm);
  els.detailBorrowForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mini = state.selectedMiniature;
    if (!mini) return;

    els.detailBorrowError.classList.add('hidden');
    const avail = getMiniatureAvailability(mini, state.availability);
    const qty = Number.parseInt(els.detailBorrowQty.value, 10) || 1;
    if (qty < 1 || qty > avail.availableQty) {
      els.detailBorrowError.textContent = t('detail.qtyRangeError', { max: avail.availableQty });
      els.detailBorrowError.classList.remove('hidden');
      return;
    }

    const isHandOff = state.detailBorrowMode === 'handoff';
    const borrowerName = els.detailBorrowName.value.trim();
    if (isHandOff && !borrowerName) {
      els.detailBorrowError.textContent = t('detail.borrowerRequired');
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
        showToast(t('detail.loggedHandOffToast', { name: borrowerName }));
      } else {
        await store.requestLoan({
          miniature_id: mini.id,
          quantity: qty,
          note: els.detailBorrowNote.value.trim(),
          needed_by: els.detailBorrowDate.value || null,
        });
        showToast(t('detail.requestSentToast', { owner: mini.owner }));
      }
      closeDetailBorrowForm();
      await onLoansChangedCb();
    } catch (err) {
      els.detailBorrowError.textContent = err?.message || t('detail.saveLoanError');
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
  els.detailImgPrevBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetailImage(-1);
  });
  els.detailImgNextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetailImage(1);
  });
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

  els.detailEditBtn.addEventListener('click', () => {
    const mini = state.selectedMiniature;
    closeDetailModal();
    if (mini) onEditCb(mini);
  });

  els.detailModerateBtn?.addEventListener('click', async () => {
    const mini = state.selectedMiniature;
    if (!mini || !isModerator(state.profile)) return;
    const activating = mini.is_active === false;
    let reason = null;
    if (!activating) {
      reason = window.prompt(t('detail.deactivateReasonPrompt', { name: mini.name }), '');
      if (reason === null) return;
    }
    els.detailModerateBtn.disabled = true;
    try {
      const updated = await store.setMiniatureActive(mini.id, activating, reason);
      rememberMiniatures([updated]);
      state.miniatures = state.miniatures.map((m) => (m.id === updated.id ? updated : m));
      state.selectedMiniature = updated;
      if (state.serverSearchActive) {
        await refreshServerFacets();
      }
      openDetailModal(updated, { historyMode: 'none' });
      onRenderCb();
      showToast(
        activating
          ? t('detail.reactivatedToast', { name: updated.name })
          : t('detail.deactivatedToast', { name: updated.name })
      );
    } catch (err) {
      showToast(err?.message || t('detail.moderateFailed'), true);
    } finally {
      els.detailModerateBtn.disabled = false;
    }
  });

  els.detailDeleteBtn.addEventListener('click', async () => {
    const mini = state.selectedMiniature;
    if (!mini) return;
    const confirmed = await openConfirmDialog({
      title: t('detail.deleteConfirmTitle'),
      message: t('detail.deleteConfirmMessage', { name: mini.name }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('detail.deleteKeepLabel'),
      danger: true,
    });
    if (!confirmed) return;

    els.detailDeleteBtn.disabled = true;
    try {
      await store.deleteMiniature(mini);
      state.miniaturesById?.delete(mini.id);
      state.miniatures = state.miniatures.filter((m) => m.id !== mini.id);
      if (state.serverSearchActive) {
        await refreshServerFacets();
      }
      closeDetailModal();
      onRenderCb();
      showToast(t('detail.deletedToast', { name: mini.name }));
    } catch (err) {
      showToast(err?.message || t('detail.deleteFailed'), true);
    } finally {
      els.detailDeleteBtn.disabled = false;
    }
  });

  // Full-size image lightbox
  els.lightboxCloseBtn.addEventListener('click', closeImageLightbox);
  els.lightboxPrevBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetailByArrow(-1);
  });
  els.lightboxNextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateDetailByArrow(1);
  });
  els.imageLightbox.addEventListener('click', (e) => {
    if (e.target === els.imageLightbox || e.target === els.lightboxImg) {
      closeImageLightbox();
    }
  });
}
