import { SUGGESTED_TAGS } from '../config.js';
import {
  canContribute,
  canEditMiniature,
  displayNameFromUser,
  isAdmin,
  normalizeTag,
  sanitizeAiNameHint,
  validateModelInfoUrl,
} from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { els, isSafeImageUrl, showToast, state, store } from '../state.js';
import { captureError } from '../telemetry.js';

const AI_AUTO_PREF_KEY = 'mavis_ai_autofill_auto';

let onSavedCb = () => {};
let onOpenCameraCb = () => {};
let onRequireLoginCb = () => {};
let editorSubmitMode = 'close';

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

export function handleSelectedFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast(t('editor.chooseImageToast'), true);
    return;
  }
  state.editorFile = file;
  state.aiUndoSnapshot = null;
  setAiStatus('');
  updateAiAutofillButtonState();

  const reader = new FileReader();
  reader.onload = () => showEditorPreview(String(reader.result));
  reader.readAsDataURL(file);

  if (els.editorAiAutoToggle?.checked && !els.editorId.value && !els.editorName.value.trim()) {
    runAiAutofill();
  }
}

export function refreshEditorModalLanguage() {
  if (els.editorModal.classList.contains('hidden')) return;
  const existingId = els.editorId.value || null;
  if (existingId) {
    const mini = state.miniatures.find((m) => m.id === existingId);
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
  renderEditorTags();
}

export function openEditorModal(mini = null) {
  if (!state.user) {
    onRequireLoginCb();
    return;
  }
  if (!canContribute(state.profile)) {
    showToast(t('editor.pendingApprovalToast'), true);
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
  state.editorFile = null;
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
    els.editorLendable.checked = mini.lendable !== false;
    els.editorNotes.value = mini.notes || '';
    if (els.editorLocationOverride) {
      els.editorLocationOverride.value = mini.location_override || '';
    }
    if (els.editorModelInfoUrl) {
      els.editorModelInfoUrl.value = mini.model_info_url || '';
    }
    els.editorImageUrl.value =
      mini.image_url && !mini.image_url.startsWith('data:') ? mini.image_url : '';
    state.editorExistingImagePath = mini.image_path || null;
    state.editorExistingThumbnailUrl = mini.thumbnail_url || null;
    state.editorExistingThumbnailPath = mini.thumbnail_path || null;
    state.editorTags = [...mini.tags];
    showEditorPreview(mini.image_url);
  } else {
    els.editorTitle.textContent = t('editor.addTitle');
    els.editorForm.reset();
    els.editorId.value = '';
    els.editorOwner.value = state.profile?.username || displayNameFromUser(state.user);
    els.editorQuantity.value = '1';
    els.editorLendable.checked = true;
    if (els.editorLocationOverride) {
      els.editorLocationOverride.value = '';
    }
    if (els.editorModelInfoUrl) {
      els.editorModelInfoUrl.value = '';
    }
    state.editorExistingImagePath = null;
    state.editorExistingThumbnailUrl = null;
    state.editorExistingThumbnailPath = null;
    state.editorTags = [];
    showEditorPreview('');
  }

  renderEditorTags();
  updateAiAutofillButtonState();
  els.editorModal.classList.remove('hidden');
  activateModal(els.editorModal, { initialFocusEl: els.editorName });
}

export function closeEditorModal() {
  state.aiAnalyzing = false;
  state.aiUndoSnapshot = null;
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
    const file = e.dataTransfer?.files?.[0];
    if (file) handleSelectedFile(file);
  });

  els.editorFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleSelectedFile(file);
  });

  els.editorTakePhotoBtn.addEventListener('click', () => onOpenCameraCb());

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
    const existingMini = existingId ? state.miniatures.find((m) => m.id === existingId) : null;

    const imageUrlInput = els.editorImageUrl.value.trim();
    const effectiveUrl = imageUrlInput || (existingMini ? existingMini.image_url : '');

    if (!state.editorFile && !effectiveUrl) {
      els.editorError.textContent = t('editor.imageRequiredError');
      els.editorError.classList.remove('hidden');
      return;
    }

    if (!state.editorFile && imageUrlInput && !isSafeImageUrl(imageUrlInput)) {
      els.editorError.textContent = t('editor.imageUrlProtocolError');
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
      const replacedExternalUrl =
        !state.editorFile &&
        Boolean(imageUrlInput) &&
        Boolean(existingMini) &&
        imageUrlInput !== existingMini.image_url;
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
          lendable: els.editorLendable.checked,
          tags: state.editorTags,
          notes: els.editorNotes.value.trim(),
          location_override: els.editorLocationOverride?.value.trim() || '',
          model_info_url: modelInfoCheck.value,
          image_url: effectiveUrl,
          image_path: replacedExternalUrl ? null : state.editorExistingImagePath,
          thumbnail_url: replacedExternalUrl ? null : state.editorExistingThumbnailUrl,
          thumbnail_path: replacedExternalUrl ? null : state.editorExistingThumbnailPath,
        },
        state.editorFile
      );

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
        const preservedLendable = els.editorLendable.checked;
        const preservedTags = [...state.editorTags];

        els.editorForm.reset();
        els.editorId.value = '';
        els.editorOwner.value = preservedOwner;
        els.editorSystem.value = preservedSystem;
        els.editorLendable.checked = preservedLendable;
        els.editorQuantity.value = '1';
        if (els.editorModelInfoUrl) {
          els.editorModelInfoUrl.value = '';
        }
        els.editorFileInput.value = '';
        state.editorFile = null;
        state.editorExistingImagePath = null;
        state.editorExistingThumbnailUrl = null;
        state.editorExistingThumbnailPath = null;
        state.aiAnalyzing = false;
        state.aiUndoSnapshot = null;
        state.editorTags = preservedTags;
        setAiStatus('');
        showEditorPreview('');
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
