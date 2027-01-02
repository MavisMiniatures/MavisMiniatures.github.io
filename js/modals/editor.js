import { CONFIG, SUGGESTED_TAGS } from '../config.js';
import {
  canContribute,
  canEditMiniature,
  canUploadMiniatures,
  countUserUploadedImages,
  displayNameFromUser,
  getMiniatureImages,
  isAdmin,
  isBlocked,
  normalizeAdditionalImages,
  normalizeTag,
  sanitizeAiNameHint,
  validateModelInfoUrl,
} from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  els,
  findMiniatureById,
  getMiniaturesMap,
  isSafeImageUrl,
  rememberMiniatures,
  showToast,
  state,
  store,
} from '../state.js';
import { refreshServerFacets } from '../gallery.js';
import { captureError } from '../telemetry.js';

const AI_AUTO_PREF_KEY = 'mavis_ai_autofill_auto';

let onSavedCb = () => {};
let onOpenCameraCb = () => {};
let onRequireLoginCb = () => {};
let editorSubmitMode = 'close';

function getEditorMaxImages() {
  if (canContribute(state.profile)) {
    return CONFIG.MAX_MINIATURE_IMAGES;
  }
  const existingId = els.editorId?.value || null;
  const usedOther = countUserUploadedImages(
    Array.from(getMiniaturesMap().values()),
    state.profile,
    {
      excludeMiniatureId: existingId,
    }
  );
  return Math.max(0, CONFIG.UNAPPROVED_MAX_IMAGES - usedOther);
}

function syncEditorVisibilityUI() {
  const approved = canContribute(state.profile);
  const existingId = els.editorId?.value || null;
  if (els.editorPendingNotice) {
    if (!approved && state.user && !isBlocked(state.profile)) {
      const usedOther = countUserUploadedImages(
        Array.from(getMiniaturesMap().values()),
        state.profile,
        { excludeMiniatureId: existingId }
      );
      const totalUsed = Math.min(
        CONFIG.UNAPPROVED_MAX_IMAGES,
        usedOther + state.editorImages.length
      );
      els.editorPendingNotice.textContent = t('editor.pendingUploadNotice', {
        used: totalUsed,
        max: CONFIG.UNAPPROVED_MAX_IMAGES,
      });
      els.editorPendingNotice.classList.remove('hidden');
    } else {
      els.editorPendingNotice.classList.add('hidden');
    }
  }

  if (els.editorIsPublic) {
    if (!approved) {
      els.editorIsPublic.checked = false;
      els.editorIsPublic.disabled = true;
    } else {
      els.editorIsPublic.disabled = false;
    }
    els.editorIsPublic.closest('.checkbox-row')?.classList.toggle('is-disabled', !approved);
  }

  const isPublic = Boolean(approved && els.editorIsPublic?.checked);
  if (els.editorLendable) {
    if (!isPublic) {
      els.editorLendable.checked = false;
      els.editorLendable.disabled = true;
    } else {
      els.editorLendable.disabled = false;
    }
    els.editorLendable.closest('.checkbox-row')?.classList.toggle('is-disabled', !isPublic);
  }

  if (els.editorVisibilityHint) {
    els.editorVisibilityHint.textContent = isPublic
      ? t('editor.visibilityHint')
      : t('editor.privateLendableDisabledHint');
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
    removeBtn.setAttribute('aria-label', t('editor.removeTagAria', { tag }));
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      state.editorTags = state.editorTags.filter((t) => t !== tag);
      renderEditorTags();
    });
    chip.appendChild(text);
    chip.appendChild(removeBtn);
    els.editorActiveTags.appendChild(chip);
  }
  if (state.editorTags.length > 0) {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn-link editor-clear-tags-btn';
    clearBtn.textContent = t('editor.clearTags');
    clearBtn.addEventListener('click', () => {
      state.editorTags = [];
      renderEditorTags();
    });
    els.editorActiveTags.appendChild(clearBtn);
  }

  const allSuggestions = new Set(SUGGESTED_TAGS);
  if (state.serverSearchActive && Array.isArray(state.serverFacets?.tags)) {
    for (const tagItem of state.serverFacets.tags) {
      if (tagItem?.value) allSuggestions.add(tagItem.value);
    }
  } else {
    for (const mini of state.miniatures) {
      for (const tag of mini.tags) allSuggestions.add(tag);
    }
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

function revokeEditorImagePreview(item) {
  if (item && item.objectUrl) {
    URL.revokeObjectURL(item.objectUrl);
    item.objectUrl = null;
  }
}

function clearEditorImages() {
  for (const item of state.editorImages) {
    revokeEditorImagePreview(item);
  }
  state.editorImages = [];
  state.editorActiveImageIndex = 0;
  state.editorFile = null;
}

function syncEditorPrimaryRefs() {
  const primary = state.editorImages[0] || null;
  state.editorFile = primary?.file || null;
  state.editorExistingImagePath = primary?.path || null;
  state.editorExistingThumbnailUrl = primary?.thumbnail_url || null;
  state.editorExistingThumbnailPath = primary?.thumbnail_path || null;
}

function getEditorImageDisplaySrc(item) {
  if (!item) return '';
  return item.objectUrl || item.url || '';
}

function showEditorPreview(src) {
  if (src && isSafeImageUrl(src)) {
    els.uploadPreview.src = src;
    els.uploadPreview.classList.remove('hidden');
  } else {
    els.uploadPreview.removeAttribute('src');
    els.uploadPreview.classList.add('hidden');
  }
  els.uploadPrompt?.classList.toggle('hidden', Boolean(src && isSafeImageUrl(src)));
  updateAiAutofillButtonState();
}

function renderEditorImagesStrip() {
  syncEditorPrimaryRefs();
  const images = state.editorImages;
  if (state.editorActiveImageIndex >= images.length) {
    state.editorActiveImageIndex = Math.max(0, images.length - 1);
  }

  const active = images[state.editorActiveImageIndex] || null;
  if (active) {
    showEditorPreview(getEditorImageDisplaySrc(active));
  } else {
    const typedUrl = els.editorImageUrl?.value.trim() || '';
    showEditorPreview(typedUrl);
  }

  if (!els.editorImagesStripWrap || !els.editorImagesStrip) return;
  const hasImages = images.length > 0;
  els.editorImagesStripWrap.classList.toggle('hidden', !hasImages);
  if (!hasImages) {
    els.editorImagesStrip.replaceChildren();
    if (els.editorImagesCount) els.editorImagesCount.textContent = '';
    return;
  }

  if (els.editorImagesCount) {
    els.editorImagesCount.textContent = t('editor.imagesCount', {
      count: images.length,
      max: CONFIG.MAX_MINIATURE_IMAGES,
    });
  }
  if (els.editorAddMoreImagesBtn) {
    els.editorAddMoreImagesBtn.disabled = images.length >= CONFIG.MAX_MINIATURE_IMAGES;
  }

  els.editorImagesStrip.replaceChildren();
  images.forEach((item, index) => {
    const isCover = index === 0;
    const isActive = index === state.editorActiveImageIndex;
    const tile = document.createElement('div');
    tile.className = isActive ? 'editor-image-tile is-active' : 'editor-image-tile';
    tile.setAttribute('role', 'listitem');

    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'editor-image-thumb-btn';
    thumbBtn.setAttribute(
      'aria-label',
      t('editor.selectImageAria', { index: index + 1, total: images.length })
    );
    thumbBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.editorActiveImageIndex = index;
      renderEditorImagesStrip();
    });
    const img = document.createElement('img');
    img.src = getEditorImageDisplaySrc(item);
    img.alt = '';
    thumbBtn.appendChild(img);
    tile.appendChild(thumbBtn);

    if (isCover) {
      const coverBadge = document.createElement('span');
      coverBadge.className = 'editor-image-cover-badge';
      coverBadge.textContent = t('editor.coverBadge');
      tile.appendChild(coverBadge);
    }

    const controls = document.createElement('div');
    controls.className = 'editor-image-tile-controls';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'editor-image-ctrl-btn';
    leftBtn.textContent = '‹';
    leftBtn.disabled = index === 0;
    leftBtn.title = t('editor.moveImageLeft');
    leftBtn.setAttribute('aria-label', t('editor.moveImageLeft'));
    leftBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (index === 0) return;
      const [moved] = state.editorImages.splice(index, 1);
      state.editorImages.splice(index - 1, 0, moved);
      state.editorActiveImageIndex = index - 1;
      renderEditorImagesStrip();
    });
    controls.appendChild(leftBtn);

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'editor-image-ctrl-btn';
    rightBtn.textContent = '›';
    rightBtn.disabled = index >= images.length - 1;
    rightBtn.title = t('editor.moveImageRight');
    rightBtn.setAttribute('aria-label', t('editor.moveImageRight'));
    rightBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (index >= images.length - 1) return;
      const [moved] = state.editorImages.splice(index, 1);
      state.editorImages.splice(index + 1, 0, moved);
      state.editorActiveImageIndex = index + 1;
      renderEditorImagesStrip();
    });
    controls.appendChild(rightBtn);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'editor-image-ctrl-btn is-danger';
    removeBtn.textContent = '×';
    removeBtn.title = t('editor.removeImageAria', { index: index + 1 });
    removeBtn.setAttribute('aria-label', t('editor.removeImageAria', { index: index + 1 }));
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [removed] = state.editorImages.splice(index, 1);
      revokeEditorImagePreview(removed);
      if (state.editorActiveImageIndex >= state.editorImages.length) {
        state.editorActiveImageIndex = Math.max(0, state.editorImages.length - 1);
      }
      if (index === 0 && els.editorImageUrl) {
        const nextPrimary = state.editorImages[0];
        els.editorImageUrl.value =
          nextPrimary && !nextPrimary.file && !nextPrimary.url.startsWith('data:')
            ? nextPrimary.url
            : '';
      }
      renderEditorImagesStrip();
    });
    controls.appendChild(removeBtn);

    tile.appendChild(controls);
    els.editorImagesStrip.appendChild(tile);
  });
  syncEditorVisibilityUI();
}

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
  const primary = state.editorImages[0];
  if (primary?.url) return primary.url;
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
      ? t('editor.aiAnalyzingBtn')
      : t('editor.aiFillBtn');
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
    system: els.editorSystem.value,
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
  els.editorSystem.value = snapshot.system;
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
    setAiStatus(t('editor.aiSelectImageFirst'), { variant: 'error' });
    return;
  }

  const nameHint = sanitizeAiNameHint(els.editorName.value);
  state.aiUndoSnapshot = captureEditorSnapshot();
  state.aiAnalyzing = true;
  updateAiAutofillButtonState();
  setAiStatus(
    nameHint ? t('editor.aiAnalyzingWithName', { name: nameHint }) : t('editor.aiAnalyzing'),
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
        ? t('editor.aiDemoAppliedWithName', { name: nameHint })
        : t('editor.aiDemoApplied')
      : nameHint
        ? t('editor.aiAppliedWithName', { name: nameHint })
        : t('editor.aiApplied');
    setAiStatus(msg, { variant: 'success', showUndo: true });
  } catch (err) {
    state.aiUndoSnapshot = null;
    captureError(err, { area: 'ai-autofill', hasFile: Boolean(state.editorFile) });
    setAiStatus(err?.message || t('editor.aiFailed'), {
      variant: 'error',
      showUndo: false,
    });
  } finally {
    state.aiAnalyzing = false;
    updateAiAutofillButtonState();
  }
}

export function handleSelectedFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const wasEmpty = state.editorImages.length === 0;
  let added = 0;
  let skippedInvalid = 0;
  let hitCap = false;

  for (const file of files) {
    if (!file || !file.type.startsWith('image/')) {
      skippedInvalid += 1;
      continue;
    }
    const maxImages = getEditorMaxImages();
    if (state.editorImages.length >= maxImages) {
      hitCap = true;
      break;
    }
    const objectUrl = URL.createObjectURL(file);
    state.editorImages.push({
      file,
      url: '',
      objectUrl,
      path: null,
      thumbnail_url: '',
      thumbnail_path: null,
    });
    added += 1;
  }

  if (skippedInvalid > 0) {
    showToast(t('editor.chooseImageToast'), true);
  }
  if (hitCap) {
    showToast(
      canContribute(state.profile)
        ? t('editor.maxImagesToast', { max: CONFIG.MAX_MINIATURE_IMAGES })
        : t('editor.unapprovedImageLimitError', { max: CONFIG.UNAPPROVED_MAX_IMAGES }),
      true
    );
  }
  if (added === 0) return;

  state.editorActiveImageIndex = wasEmpty ? 0 : state.editorImages.length - added;
  state.aiUndoSnapshot = null;
  setAiStatus('');
  renderEditorImagesStrip();

  if (
    wasEmpty &&
    els.editorAiAutoToggle?.checked &&
    !els.editorId.value &&
    !els.editorName.value.trim()
  ) {
    runAiAutofill();
  }
}

export function handleSelectedFile(file) {
  if (!file) return;
  handleSelectedFiles([file]);
}

function addEditorImageUrl(rawUrl) {
  const url = String(rawUrl ?? '').trim();
  if (!url) return false;
  if (!isSafeImageUrl(url)) {
    els.editorError.textContent = t('editor.imageUrlProtocolError');
    els.editorError.classList.remove('hidden');
    return false;
  }
  const maxImages = getEditorMaxImages();
  if (state.editorImages.length >= maxImages) {
    showToast(
      canContribute(state.profile)
        ? t('editor.maxImagesToast', { max: CONFIG.MAX_MINIATURE_IMAGES })
        : t('editor.unapprovedImageLimitError', { max: CONFIG.UNAPPROVED_MAX_IMAGES }),
      true
    );
    return false;
  }
  if (state.editorImages.some((img) => img.url === url)) {
    return true;
  }
  state.editorImages.push({
    file: null,
    url,
    objectUrl: null,
    path: null,
    thumbnail_url: '',
    thumbnail_path: null,
  });
  state.editorActiveImageIndex = state.editorImages.length - 1;
  els.editorError.classList.add('hidden');
  els.editorImageUrl.value = '';
  renderEditorImagesStrip();
  return true;
}

export function refreshEditorModalLanguage() {
  if (els.editorModal.classList.contains('hidden')) return;
  const existingId = els.editorId.value || null;
  if (existingId) {
    const mini = findMiniatureById(existingId);
    els.editorTitle.textContent = t('editor.editTitle', {
      name: mini?.name || els.editorName.value,
    });
  } else {
    els.editorTitle.textContent = t('editor.addTitle');
  }
  const admin = isAdmin(state.profile);
  els.editorOwner.title = admin ? '' : t('editor.ownerLockedTitle');
  els.editorSubmitBtn.textContent =
    els.editorSubmitBtn.disabled && editorSubmitMode !== 'add-another'
      ? t('editor.savingBtn')
      : t('editor.saveBtn');
  if (els.editorSaveAddAnotherBtn) {
    els.editorSaveAddAnotherBtn.textContent =
      els.editorSaveAddAnotherBtn.disabled && editorSubmitMode === 'add-another'
        ? t('editor.savingBtn')
        : t('editor.saveAndAddAnotherBtn');
  }
  updateAiAutofillButtonState();
  renderEditorImagesStrip();
  renderEditorTags();
}

export function openEditorModal(mini = null) {
  if (!state.user) {
    onRequireLoginCb();
    return;
  }
  if (!canUploadMiniatures(state.profile)) {
    showToast(t('editor.blockedUploadToast'), true);
    return;
  }
  if (mini && !canEditMiniature(mini, state.profile)) {
    showToast(t('editor.ownMinisOnlyToast'), true);
    return;
  }

  const admin = isAdmin(state.profile);
  els.editorOwner.readOnly = !admin;
  els.editorOwner.title = admin ? '' : t('editor.ownerLockedTitle');

  els.editorError.classList.add('hidden');
  els.editorError.textContent = '';
  els.editorFileInput.value = '';
  editorSubmitMode = 'close';
  clearEditorImages();
  state.editorPreviousAdditionalImages = [];
  state.aiAnalyzing = false;
  state.aiUndoSnapshot = null;
  if (els.editorSaveAddAnotherBtn) {
    els.editorSaveAddAnotherBtn.classList.toggle('hidden', Boolean(mini));
  }
  if (els.editorAiAutoToggle) {
    els.editorAiAutoToggle.checked = loadAiAutoPref();
  }
  setAiInfoOpen(false);
  setAiStatus('');

  if (mini) {
    els.editorTitle.textContent = t('editor.editTitle', { name: mini.name });
    els.editorId.value = mini.id;
    els.editorName.value = mini.name;
    els.editorOwner.value = mini.owner || '';
    els.editorType.value = mini.creature_type || '';
    els.editorSize.value = mini.size || '';
    els.editorSystem.value = mini.system || '';
    els.editorSubtitle.value = mini.subtitle || '';
    els.editorQuantity.value = String(mini.quantity || 1);
    if (els.editorIsPublic) {
      els.editorIsPublic.checked = canContribute(state.profile) && mini.is_public !== false;
    }
    els.editorLendable.checked =
      canContribute(state.profile) && mini.is_public !== false && mini.lendable !== false;
    els.editorNotes.value = mini.notes || '';
    if (els.editorLocationOverride) {
      els.editorLocationOverride.value = mini.location_override || '';
    }
    if (els.editorModelInfoUrl) {
      els.editorModelInfoUrl.value = mini.model_info_url || '';
    }
    els.editorImageUrl.value = '';
    state.editorPreviousAdditionalImages = normalizeAdditionalImages(
      mini.additional_images,
      CONFIG.MAX_MINIATURE_IMAGES
    );
    state.editorImages = getMiniatureImages(mini).map((img) => ({
      file: null,
      url: img.url,
      objectUrl: null,
      path: img.path || null,
      thumbnail_url: img.thumbnail_url || '',
      thumbnail_path: img.thumbnail_path || null,
    }));
    state.editorActiveImageIndex = 0;
    state.editorTags = [...mini.tags];
    renderEditorImagesStrip();
  } else {
    els.editorTitle.textContent = t('editor.addTitle');
    els.editorForm.reset();
    els.editorId.value = '';
    els.editorOwner.value = state.profile?.username || displayNameFromUser(state.user);
    els.editorQuantity.value = '1';
    if (els.editorIsPublic) {
      els.editorIsPublic.checked = canContribute(state.profile);
    }
    els.editorLendable.checked = canContribute(state.profile);
    if (els.editorLocationOverride) {
      els.editorLocationOverride.value = '';
    }
    if (els.editorModelInfoUrl) {
      els.editorModelInfoUrl.value = '';
    }
    state.editorPreviousAdditionalImages = [];
    clearEditorImages();
    state.editorTags = [];
    renderEditorImagesStrip();
  }

  renderEditorTags();
  syncEditorVisibilityUI();
  updateAiAutofillButtonState();
  els.editorModal.classList.remove('hidden');
  activateModal(els.editorModal, { initialFocusEl: els.editorName });
}

export function closeEditorModal() {
  state.aiAnalyzing = false;
  state.aiUndoSnapshot = null;
  clearEditorImages();
  setAiInfoOpen(false);
  setAiStatus('');
  updateAiAutofillButtonState();
  if (!els.editorModal.classList.contains('hidden')) {
    els.editorModal.classList.add('hidden');
    deactivateModal(els.editorModal);
  }
}

export function wireEditorEvents({
  onSaved = () => {},
  onOpenCamera = () => {},
  onRequireLogin = () => {},
} = {}) {
  onSavedCb = onSaved;
  onOpenCameraCb = onOpenCamera;
  onRequireLoginCb = onRequireLogin;

  els.addMiniBtn.addEventListener('click', () => openEditorModal(null));
  els.editorCloseBtn.addEventListener('click', closeEditorModal);
  els.editorCancelBtn.addEventListener('click', closeEditorModal);
  els.editorIsPublic?.addEventListener('change', syncEditorVisibilityUI);
  els.editorModal.addEventListener('click', (e) => {
    if (e.target === els.editorModal) closeEditorModal();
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
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) handleSelectedFiles(files);
  });

  els.editorFileInput.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length > 0) handleSelectedFiles(files);
    els.editorFileInput.value = '';
  });

  els.editorAddMoreImagesBtn?.addEventListener('click', () => {
    els.editorFileInput.click();
  });

  els.editorAddImageUrlBtn?.addEventListener('click', () => {
    const typed = els.editorImageUrl.value.trim();
    if (!typed) {
      els.editorImageUrl.focus();
      return;
    }
    addEditorImageUrl(typed);
  });

  els.editorTakePhotoBtn.addEventListener('click', () => onOpenCameraCb());

  els.editorImageUrl.addEventListener('input', (e) => {
    if (state.editorImages.length === 0) {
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
      setAiStatus(t('editor.aiReverted'), { variant: 'info', showUndo: false });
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

  if (els.editorSaveAddAnotherBtn) {
    els.editorSaveAddAnotherBtn.addEventListener('click', () => {
      editorSubmitMode = 'add-another';
      if (typeof els.editorForm.requestSubmit === 'function') {
        els.editorForm.requestSubmit();
      } else if (els.editorForm.reportValidity()) {
        els.editorForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    });
  }

  els.editorForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.editorError.classList.add('hidden');

    if (els.editorTagInput.value.trim()) {
      addEditorTag(els.editorTagInput.value);
      els.editorTagInput.value = '';
    }

    const existingId = els.editorId.value || null;
    const addAnother = !existingId && editorSubmitMode === 'add-another';
    editorSubmitMode = 'close';
    const existingMini = existingId ? findMiniatureById(existingId) : null;

    const imageUrlInput = els.editorImageUrl.value.trim();
    if (imageUrlInput) {
      if (!isSafeImageUrl(imageUrlInput)) {
        els.editorError.textContent = t('editor.imageUrlProtocolError');
        els.editorError.classList.remove('hidden');
        return;
      }
      if (state.editorImages.length < getEditorMaxImages()) {
        if (!state.editorImages.some((img) => img.url === imageUrlInput)) {
          state.editorImages.push({
            file: null,
            url: imageUrlInput,
            objectUrl: null,
            path: null,
            thumbnail_url: '',
            thumbnail_path: null,
          });
        }
        els.editorImageUrl.value = '';
      }
    }

    if (state.editorImages.length === 0) {
      els.editorError.textContent = t('editor.imageRequiredError');
      els.editorError.classList.remove('hidden');
      return;
    }
    if (!canContribute(state.profile) && state.editorImages.length > getEditorMaxImages()) {
      els.editorError.textContent = t('editor.unapprovedImageLimitError', {
        max: CONFIG.UNAPPROVED_MAX_IMAGES,
      });
      els.editorError.classList.remove('hidden');
      return;
    }

    const modelInfoCheck = validateModelInfoUrl(els.editorModelInfoUrl?.value || '');
    if (!modelInfoCheck.valid) {
      els.editorError.textContent = modelInfoCheck.error;
      els.editorError.classList.remove('hidden');
      return;
    }

    els.editorSubmitBtn.disabled = true;
    if (els.editorSaveAddAnotherBtn) {
      els.editorSaveAddAnotherBtn.disabled = true;
    }
    if (addAnother && els.editorSaveAddAnotherBtn) {
      editorSubmitMode = 'add-another';
      els.editorSaveAddAnotherBtn.textContent = t('editor.savingBtn');
    } else {
      els.editorSubmitBtn.textContent = t('editor.savingBtn');
    }

    try {
      const imageItems = state.editorImages.map((img) => ({
        file: img.file || null,
        url: img.url || '',
        path: img.path || null,
        thumbnail_url: img.thumbnail_url || '',
        thumbnail_path: img.thumbnail_path || null,
      }));
      const primaryItem = imageItems[0];
      const saved = await store.saveMiniature(
        {
          id: existingId,
          name: els.editorName.value.trim(),
          owner: els.editorOwner.value.trim(),
          creature_type: els.editorType.value,
          size: els.editorSize.value,
          system: els.editorSystem.value,
          subtitle: els.editorSubtitle.value.trim(),
          quantity: els.editorQuantity.value,
          is_public: canContribute(state.profile) && Boolean(els.editorIsPublic?.checked),
          lendable:
            canContribute(state.profile) &&
            Boolean(els.editorIsPublic?.checked) &&
            Boolean(els.editorLendable.checked),
          tags: state.editorTags,
          notes: els.editorNotes.value.trim(),
          location_override: els.editorLocationOverride?.value.trim() || '',
          model_info_url: modelInfoCheck.value,
          image_url: primaryItem.url || '',
          image_path: existingMini ? existingMini.image_path || null : null,
          thumbnail_url: existingMini ? existingMini.thumbnail_url || null : null,
          thumbnail_path: existingMini ? existingMini.thumbnail_path || null : null,
          previous_additional_images: state.editorPreviousAdditionalImages,
          image_items: imageItems,
        },
        primaryItem.file
      );
      rememberMiniatures([saved]);
      if (state.serverSearchActive) {
        await refreshServerFacets();
      }

      if (existingId) {
        state.miniatures = state.miniatures.map((m) => (m.id === saved.id ? saved : m));
        showToast(t('editor.updatedToast', { name: saved.name }));
        closeEditorModal();
        onSavedCb();
      } else if (addAnother) {
        state.miniatures.push(saved);
        showToast(t('editor.addedReadyNextToast', { name: saved.name }));
        const preservedOwner = els.editorOwner.value.trim() || saved.owner;
        const preservedSystem = els.editorSystem.value;
        const preservedPublic =
          canContribute(state.profile) && Boolean(els.editorIsPublic?.checked);
        const preservedLendable = preservedPublic && els.editorLendable.checked;
        const preservedTags = [...state.editorTags];

        els.editorForm.reset();
        els.editorId.value = '';
        els.editorOwner.value = preservedOwner;
        els.editorSystem.value = preservedSystem;
        if (els.editorIsPublic) {
          els.editorIsPublic.checked = preservedPublic;
        }
        els.editorLendable.checked = preservedLendable;
        syncEditorVisibilityUI();
        els.editorQuantity.value = '1';
        if (els.editorModelInfoUrl) {
          els.editorModelInfoUrl.value = '';
        }
        els.editorFileInput.value = '';
        state.editorPreviousAdditionalImages = [];
        clearEditorImages();
        state.aiAnalyzing = false;
        state.aiUndoSnapshot = null;
        state.editorTags = preservedTags;
        setAiStatus('');
        renderEditorImagesStrip();
        renderEditorTags();
        updateAiAutofillButtonState();
        onSavedCb();
        els.editorModal.querySelector('.modal-card')?.scrollTo?.({ top: 0 });
        els.editorName.focus();
      } else {
        state.miniatures.push(saved);
        showToast(t('editor.addedToast', { name: saved.name }));
        closeEditorModal();
        onSavedCb();
      }
    } catch (err) {
      captureError(err, { area: 'editor', op: existingId ? 'update' : 'create' });
      els.editorError.textContent = err?.message || t('editor.saveFailed');
      els.editorError.classList.remove('hidden');
    } finally {
      editorSubmitMode = 'close';
      els.editorSubmitBtn.disabled = false;
      els.editorSubmitBtn.textContent = t('editor.saveBtn');
      if (els.editorSaveAddAnotherBtn) {
        els.editorSaveAddAnotherBtn.disabled = false;
        els.editorSaveAddAnotherBtn.textContent = t('editor.saveAndAddAnotherBtn');
      }
    }
  });
}
