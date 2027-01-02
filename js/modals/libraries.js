import {
  buildSharedLibraryUrl,
  parseSharedLibraryParams,
  validateLibraryInput,
} from '../filters.js';
import { t, tp } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  clearSharedLibraryUrl,
  copyTextToClipboard,
  els,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { openConfirmDialog } from './confirm.js';

let onRenderCb = () => {};
let onFilterLibraryCb = () => {};
let onDetailRefreshCb = () => {};
let onLibrariesVisibilityChangedCb = () => {};
let editingLibraryId = null;
let detailPopoverOpen = false;
let collectionsLoadSeq = 0;

export function isFavourite(miniId) {
  return Boolean(miniId && state.favouriteIds instanceof Set && state.favouriteIds.has(miniId));
}

export function getLibrariesForMiniature(miniId) {
  if (!miniId || !Array.isArray(state.libraries)) return [];
  return state.libraries.filter(
    (lib) => Array.isArray(lib?.miniatureIds) && lib.miniatureIds.includes(miniId)
  );
}

export function closeDetailLibrariesPopover() {
  detailPopoverOpen = false;
  if (els.detailLibrariesPopover) {
    els.detailLibrariesPopover.classList.add('hidden');
  }
  if (els.detailLibrariesBtn) {
    els.detailLibrariesBtn.setAttribute('aria-expanded', 'false');
  }
}

export async function loadCollections() {
  if (typeof store.loadCollections !== 'function') return;
  const seq = ++collectionsLoadSeq;
  try {
    const result = await store.loadCollections();
    if (seq !== collectionsLoadSeq) return;
    state.favouriteIds = new Set(Array.isArray(result?.favouriteIds) ? result.favouriteIds : []);
    state.libraries = Array.isArray(result?.libraries) ? result.libraries : [];
    state.collectionsSource = result?.source === 'supabase' ? 'supabase' : 'local';

    if (
      state.filters.libraryId &&
      !state.libraries.some((lib) => lib.id === state.filters.libraryId)
    ) {
      state.filters.libraryId = '';
    }

    onRenderCb();
    if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
      renderDetailCollections(state.selectedMiniature);
    }
    if (els.librariesModal && !els.librariesModal.classList.contains('hidden')) {
      renderLibrariesModal();
    }
  } catch {
    // Non-fatal; collections fall back cleanly when unavailable
  }
}

export async function handleToggleFavourite(mini) {
  if (!mini?.id || typeof store.toggleFavourite !== 'function') return;
  const prevFav = isFavourite(mini.id);
  const nextFav = !prevFav;

  if (nextFav) {
    state.favouriteIds.add(mini.id);
  } else {
    state.favouriteIds.delete(mini.id);
  }
  onRenderCb();
  if (state.selectedMiniature?.id === mini.id && !els.detailModal.classList.contains('hidden')) {
    renderDetailCollections(mini);
  }

  try {
    await store.toggleFavourite(mini.id, nextFav);
    showToast(
      nextFav
        ? t('libraries.addedFavToast', { name: mini.name })
        : t('libraries.removedFavToast', { name: mini.name })
    );
  } catch (err) {
    if (prevFav) {
      state.favouriteIds.add(mini.id);
    } else {
      state.favouriteIds.delete(mini.id);
    }
    onRenderCb();
    if (state.selectedMiniature?.id === mini.id && !els.detailModal.classList.contains('hidden')) {
      renderDetailCollections(mini);
    }
    showToast(err?.message || t('libraries.favFailed'), true);
  }
}

async function handleToggleLibraryItem(lib, mini, included) {
  if (!lib?.id || !mini?.id || typeof store.setLibraryMiniature !== 'function') return;
  const prevIds = [...lib.miniatureIds];
  const nextSet = new Set(prevIds);
  if (included) {
    nextSet.add(mini.id);
  } else {
    nextSet.delete(mini.id);
  }
  lib.miniatureIds = Array.from(nextSet);

  renderDetailCollections(mini);
  onRenderCb();
  if (els.librariesModal && !els.librariesModal.classList.contains('hidden')) {
    renderLibrariesModal();
  }

  try {
    await store.setLibraryMiniature(lib.id, mini.id, included);
    showToast(
      included
        ? t('libraries.addedToLibToast', { mini: mini.name, lib: lib.name })
        : t('libraries.removedFromLibToast', { mini: mini.name, lib: lib.name })
    );
  } catch (err) {
    lib.miniatureIds = prevIds;
    renderDetailCollections(mini);
    onRenderCb();
    showToast(err?.message || t('libraries.saveFailed'), true);
  }
}

export function renderDetailCollections(mini) {
  if (!mini) return;
  if (els.detailFavBtn) {
    const fav = isFavourite(mini.id);
    els.detailFavBtn.classList.toggle('active', fav);
    els.detailFavBtn.setAttribute('aria-pressed', String(fav));
    els.detailFavBtn.textContent = fav ? t('detail.favourited') : t('detail.addFavourite');
  }

  if (els.detailLibrariesList) {
    els.detailLibrariesList.replaceChildren();
    const assigned = getLibrariesForMiniature(mini.id);
    for (const lib of assigned) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'filter-chip library-chip';
      pill.textContent = lib.name;
      pill.addEventListener('click', () => {
        closeDetailLibrariesPopover();
        onFilterLibraryCb(lib.id);
      });
      els.detailLibrariesList.appendChild(pill);
    }
  }

  if (els.detailLibrariesBtn) {
    els.detailLibrariesBtn.textContent = t('detail.manageLibrariesBtn');
    els.detailLibrariesBtn.setAttribute('aria-expanded', String(detailPopoverOpen));
  }

  if (els.detailLibrariesPopover) {
    els.detailLibrariesPopover.classList.toggle('hidden', !detailPopoverOpen);
    els.detailLibrariesPopover.replaceChildren();

    const header = document.createElement('div');
    header.className = 'library-popover-header';
    const title = document.createElement('strong');
    title.textContent = t('detail.manageLibrariesPopoverTitle');
    header.appendChild(title);
    els.detailLibrariesPopover.appendChild(header);

    if (state.libraries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'upload-hint';
      empty.textContent = t('detail.noLibrariesYet');
      els.detailLibrariesPopover.appendChild(empty);
    } else {
      for (const lib of state.libraries) {
        const row = document.createElement('label');
        row.className = 'library-check-row';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Array.isArray(lib.miniatureIds) && lib.miniatureIds.includes(mini.id);
        cb.addEventListener('change', () => {
          handleToggleLibraryItem(lib, mini, cb.checked);
        });
        const label = document.createElement('span');
        label.textContent = lib.name;
        const count = document.createElement('span');
        count.className = 'chip-count';
        count.textContent = `(${Array.isArray(lib.miniatureIds) ? lib.miniatureIds.length : 0})`;
        row.appendChild(cb);
        row.appendChild(label);
        row.appendChild(count);
        els.detailLibrariesPopover.appendChild(row);
      }
    }

    const manageBtn = document.createElement('button');
    manageBtn.type = 'button';
    manageBtn.className = 'btn btn-secondary btn-sm btn-full';
    manageBtn.textContent = t('detail.openLibrariesModal');
    manageBtn.addEventListener('click', () => {
      closeDetailLibrariesPopover();
      openLibrariesModal();
    });
    els.detailLibrariesPopover.appendChild(manageBtn);
  }
}

export function toggleDetailLibrariesPopover(mini) {
  if (!mini) return;
  detailPopoverOpen = !detailPopoverOpen;
  renderDetailCollections(mini);
}

export async function handleShareLibrary(lib) {
  if (!lib) return;
  const origin = window.location.origin;
  const pathname = window.location.pathname;
  let useLive = false;

  if (
    state.collectionsSource === 'supabase' &&
    lib.id &&
    lib.id !== 'snapshot' &&
    typeof store.setLibraryPublic === 'function'
  ) {
    if (lib.is_public) {
      useLive = true;
    } else {
      try {
        const res = await store.setLibraryPublic(lib.id, true);
        if (res?.supported) {
          lib.is_public = true;
          useLive = true;
          if (els.librariesModal && !els.librariesModal.classList.contains('hidden')) {
            renderLibrariesModal();
          }
          onRenderCb();
          onLibrariesVisibilityChangedCb();
        }
      } catch (err) {
        showToast(err?.message || t('libraries.saveFailed'), true);
        return;
      }
    }
  }

  const url = buildSharedLibraryUrl(origin, pathname, lib, { live: useLive });
  const msg = useLive
    ? t('libraries.sharedLiveCopiedToast', { name: lib.name })
    : t('libraries.sharedSnapshotCopiedToast', { name: lib.name });
  await copyTextToClipboard(url, msg);
}

export function renderSharedLibraryBanner() {
  if (!els.sharedLibraryBanner) return;
  const shared = state.sharedLibrary;
  els.sharedLibraryBanner.classList.toggle('hidden', !shared);
  if (!shared) return;

  if (els.sharedLibraryTitle) {
    els.sharedLibraryTitle.textContent = t('libraries.sharedBannerTitle', { name: shared.name });
  }

  if (els.sharedLibraryMeta) {
    const rawIds = Array.isArray(shared.miniatureIds) ? shared.miniatureIds : [];
    const miniIdSet = state.serverSearchActive ? null : new Set(state.miniatures.map((m) => m.id));
    const count = miniIdSet
      ? rawIds.filter((id) => (miniIdSet.size > 0 ? miniIdSet.has(id) : true)).length
      : rawIds.length;
    const parts = [];
    if (shared.owner_name) {
      parts.push(t('libraries.sharedBannerBy', { owner: shared.owner_name }));
    }
    parts.push(tp('libraries.miniCount', count));
    parts.push(
      shared.isLive ? t('libraries.sharedBannerLiveHint') : t('libraries.sharedBannerSnapshotHint')
    );
    els.sharedLibraryMeta.textContent = parts.join(' • ');
  }

  if (els.sharedLibraryDesc) {
    const desc = String(shared.description ?? '').trim();
    els.sharedLibraryDesc.textContent = desc;
    els.sharedLibraryDesc.classList.toggle('hidden', !desc);
  }
}

export function clearSharedLibrary({ render = true } = {}) {
  state.sharedLibrary = null;
  clearSharedLibraryUrl();
  renderSharedLibraryBanner();
  if (render) {
    onRenderCb();
  }
}

export function openPublicLibraryInGallery(library, ownerName = '') {
  if (!library) return;
  const miniatureIds = Array.isArray(library.miniatureIds ?? library.miniature_ids)
    ? [...(library.miniatureIds ?? library.miniature_ids)]
    : [];
  const isLive = Boolean(library.id && library.id !== 'snapshot');
  state.sharedLibrary = {
    id: library.id || 'snapshot',
    name: String(library.name ?? '').trim() || 'Shared Library',
    description: String(library.description ?? '').trim(),
    owner_name: String(ownerName || library.owner_name || '').trim(),
    miniatureIds,
    isLive,
  };
  state.filters.libraryId = '';
  state.currentPage = 1;
  if (isLive && typeof window !== 'undefined' && window.history) {
    const params = new URLSearchParams(window.location.search);
    params.delete('profile');
    params.delete('mini');
    params.delete('modal');
    params.delete('tab');
    params.set('sharedLib', String(library.id));
    const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }
  renderSharedLibraryBanner();
  onRenderCb();
}

export async function applySharedLibraryFromUrl(
  search = window.location.search,
  { render = true } = {}
) {
  const parsed = parseSharedLibraryParams(search);
  if (!parsed) {
    state.sharedLibrary = null;
    renderSharedLibraryBanner();
    return false;
  }

  if (parsed.type === 'snapshot') {
    state.sharedLibrary = {
      id: 'snapshot',
      name: parsed.name,
      description: parsed.description,
      owner_name: '',
      miniatureIds: parsed.miniatureIds,
      isLive: false,
    };
    state.filters.libraryId = '';
    state.currentPage = 1;
    renderSharedLibraryBanner();
    if (render) onRenderCb();
    return true;
  }

  if (typeof store.getSharedLibrary !== 'function') {
    state.sharedLibrary = null;
    renderSharedLibraryBanner();
    return false;
  }

  try {
    const found = await store.getSharedLibrary(parsed.id);
    if (!found) {
      state.sharedLibrary = null;
      clearSharedLibraryUrl();
      renderSharedLibraryBanner();
      showToast(t('libraries.sharedNotFoundToast'), true);
      return false;
    }
    state.sharedLibrary = {
      ...found,
      isLive: true,
    };
    state.filters.libraryId = '';
    state.currentPage = 1;
    renderSharedLibraryBanner();
    if (render) onRenderCb();
    return true;
  } catch {
    state.sharedLibrary = null;
    clearSharedLibraryUrl();
    renderSharedLibraryBanner();
    showToast(t('libraries.sharedNotFoundToast'), true);
    return false;
  }
}

export function renderLibrariesModal() {
  if (!els.librariesModal || !els.librariesList) return;
  if (els.librariesSyncNote) {
    els.librariesSyncNote.classList.toggle('hidden', state.collectionsSource === 'supabase');
  }

  els.librariesList.replaceChildren();
  if (state.libraries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('libraries.empty');
    els.librariesList.appendChild(empty);
    return;
  }

  const miniIdSet = state.serverSearchActive ? null : new Set(state.miniatures.map((m) => m.id));

  for (const lib of state.libraries) {
    const card = document.createElement('div');
    card.className = 'library-card';

    if (editingLibraryId === lib.id) {
      const form = document.createElement('form');
      form.className = 'form-stack library-inline-form';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'input';
      nameInput.maxLength = 80;
      nameInput.required = true;
      nameInput.value = lib.name;
      nameInput.placeholder = t('libraries.namePlaceholder');

      const descInput = document.createElement('input');
      descInput.type = 'text';
      descInput.className = 'input';
      descInput.maxLength = 300;
      descInput.value = lib.description || '';
      descInput.placeholder = t('libraries.descPlaceholder');

      const errEl = document.createElement('div');
      errEl.className = 'form-error hidden';

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary btn-sm';
      cancelBtn.textContent = t('common.cancel');
      cancelBtn.addEventListener('click', () => {
        editingLibraryId = null;
        renderLibrariesModal();
      });

      const saveBtn = document.createElement('button');
      saveBtn.type = 'submit';
      saveBtn.className = 'btn btn-primary btn-sm';
      saveBtn.textContent = t('libraries.saveBtn');

      actions.appendChild(cancelBtn);
      actions.appendChild(saveBtn);
      form.appendChild(nameInput);
      form.appendChild(descInput);
      form.appendChild(errEl);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.classList.add('hidden');
        const check = validateLibraryInput({
          name: nameInput.value,
          description: descInput.value,
        });
        if (!check.valid) {
          errEl.textContent = check.error;
          errEl.classList.remove('hidden');
          return;
        }
        saveBtn.disabled = true;
        try {
          const updated = await store.updateLibrary(lib.id, {
            name: check.name,
            description: check.description,
          });
          lib.name = updated.name;
          lib.description = updated.description;
          lib.updated_at = updated.updated_at;
          editingLibraryId = null;
          renderLibrariesModal();
          onRenderCb();
          if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
            onDetailRefreshCb(state.selectedMiniature);
          }
          showToast(t('libraries.updatedToast', { name: lib.name }));
        } catch (err) {
          errEl.textContent = err?.message || t('libraries.saveFailed');
          errEl.classList.remove('hidden');
          saveBtn.disabled = false;
        }
      });

      card.appendChild(form);
      els.librariesList.appendChild(card);
      nameInput.focus();
      continue;
    }

    const row = document.createElement('div');
    row.className = 'user-row';

    const meta = document.createElement('div');
    meta.className = 'user-meta';

    const titleLine = document.createElement('div');
    titleLine.className = 'user-name-line';
    const title = document.createElement('span');
    title.textContent = lib.name;
    titleLine.appendChild(title);

    const existingCount = (Array.isArray(lib.miniatureIds) ? lib.miniatureIds : []).filter((id) =>
      miniIdSet.size > 0 ? miniIdSet.has(id) : true
    ).length;
    const countPill = document.createElement('span');
    countPill.className = 'status-pill unconfirmed';
    countPill.textContent = tp('libraries.miniCount', existingCount);
    titleLine.appendChild(countPill);

    if (lib.is_public && state.collectionsSource === 'supabase') {
      const sharedPill = document.createElement('span');
      sharedPill.className = 'status-pill approved';
      sharedPill.textContent = t('libraries.sharedBadge');
      titleLine.appendChild(sharedPill);
    }

    meta.appendChild(titleLine);

    if (lib.description) {
      const desc = document.createElement('span');
      desc.className = 'user-sub';
      desc.textContent = lib.description;
      meta.appendChild(desc);
    }

    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const filterBtn = document.createElement('button');
    filterBtn.type = 'button';
    filterBtn.className = 'btn btn-primary btn-sm';
    filterBtn.textContent = t('libraries.filterBtn');
    filterBtn.addEventListener('click', () => {
      closeLibrariesModal({ syncUrl: false });
      onFilterLibraryCb(lib.id);
    });

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn btn-secondary btn-sm';
    shareBtn.textContent = t('libraries.shareBtn');
    shareBtn.addEventListener('click', () => handleShareLibrary(lib));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm';
    editBtn.textContent = t('common.edit');
    editBtn.addEventListener('click', () => {
      editingLibraryId = lib.id;
      renderLibrariesModal();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger btn-sm';
    deleteBtn.textContent = t('common.delete');
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await openConfirmDialog({
        title: t('libraries.deleteConfirmTitle'),
        message: t('libraries.deleteConfirmMessage', { name: lib.name }),
        confirmLabel: t('common.delete'),
        cancelLabel: t('libraries.deleteKeepLabel'),
        danger: true,
      });
      if (!confirmed) return;

      deleteBtn.disabled = true;
      try {
        await store.deleteLibrary(lib.id);
        state.libraries = state.libraries.filter((entry) => entry.id !== lib.id);
        if (state.filters.libraryId === lib.id) {
          state.filters.libraryId = '';
        }
        renderLibrariesModal();
        onRenderCb();
        if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
          onDetailRefreshCb(state.selectedMiniature);
        }
        showToast(t('libraries.deletedToast', { name: lib.name }));
      } catch (err) {
        showToast(err?.message || t('libraries.saveFailed'), true);
        deleteBtn.disabled = false;
      }
    });

    actions.appendChild(filterBtn);
    actions.appendChild(shareBtn);
    if (lib.is_public && state.collectionsSource === 'supabase') {
      const privateBtn = document.createElement('button');
      privateBtn.type = 'button';
      privateBtn.className = 'btn btn-secondary btn-sm';
      privateBtn.textContent = t('libraries.makePrivateBtn');
      privateBtn.addEventListener('click', async () => {
        privateBtn.disabled = true;
        try {
          const res = await store.setLibraryPublic(lib.id, false);
          if (res?.supported) {
            lib.is_public = false;
            renderLibrariesModal();
            onRenderCb();
            onLibrariesVisibilityChangedCb();
            showToast(t('libraries.madePrivateToast', { name: lib.name }));
          } else {
            privateBtn.disabled = false;
          }
        } catch (err) {
          showToast(err?.message || t('libraries.saveFailed'), true);
          privateBtn.disabled = false;
        }
      });
      actions.appendChild(privateBtn);
    }
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    row.appendChild(actions);

    card.appendChild(row);
    els.librariesList.appendChild(card);
  }
}

export function refreshLibrariesModalLanguage() {
  renderSharedLibraryBanner();
  if (!els.librariesModal || els.librariesModal.classList.contains('hidden')) return;
  renderLibrariesModal();
}

export function openLibrariesModal({ historyMode = 'push' } = {}) {
  if (!els.librariesModal) return;
  editingLibraryId = null;
  els.libraryFormError?.classList.add('hidden');
  els.librariesModal.classList.remove('hidden');
  renderLibrariesModal();
  activateModal(els.librariesModal, { initialFocusEl: els.libraryNameInput });
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'libraries' }, historyMode);
  }
}

export function closeLibrariesModal({ syncUrl = true } = {}) {
  editingLibraryId = null;
  if (els.librariesModal && !els.librariesModal.classList.contains('hidden')) {
    els.librariesModal.classList.add('hidden');
    deactivateModal(els.librariesModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireLibrariesEvents({
  onRender = () => {},
  onFilterLibrary = () => {},
  onDetailRefresh = () => {},
  onLibrariesVisibilityChanged = () => {},
} = {}) {
  onRenderCb = onRender;
  onFilterLibraryCb = onFilterLibrary;
  onDetailRefreshCb = onDetailRefresh;
  onLibrariesVisibilityChangedCb = onLibrariesVisibilityChanged;

  if (!els.librariesModal) return;

  els.librariesCloseBtn?.addEventListener('click', () => closeLibrariesModal());
  els.librariesModal.addEventListener('click', (e) => {
    if (e.target === els.librariesModal) closeLibrariesModal();
  });

  els.sharedLibraryCloseBtn?.addEventListener('click', () => clearSharedLibrary());
  els.sharedLibraryCopyBtn?.addEventListener('click', async () => {
    const shared = state.sharedLibrary;
    if (!shared) return;
    const url = buildSharedLibraryUrl(window.location.origin, window.location.pathname, shared, {
      live: Boolean(shared.isLive),
    });
    await copyTextToClipboard(
      url,
      shared.isLive
        ? t('libraries.sharedLiveCopiedToast', { name: shared.name })
        : t('libraries.sharedSnapshotCopiedToast', { name: shared.name })
    );
  });
  els.sharedLibrarySaveBtn?.addEventListener('click', async () => {
    const shared = state.sharedLibrary;
    if (!shared) return;
    if (els.sharedLibrarySaveBtn) els.sharedLibrarySaveBtn.disabled = true;
    try {
      const check = validateLibraryInput({
        name: shared.name,
        description: shared.description || '',
      });
      const created = await store.createLibrary({
        name: check.valid ? check.name : 'Shared Library',
        description: check.valid ? check.description : '',
      });
      const rawSharedIds = Array.isArray(shared.miniatureIds) ? shared.miniatureIds : [];
      const miniIdSet = state.serverSearchActive
        ? null
        : new Set(state.miniatures.map((m) => m.id));
      const validIds = miniIdSet ? rawSharedIds.filter((id) => miniIdSet.has(id)) : rawSharedIds;
      for (const miniId of validIds) {
        await store.setLibraryMiniature(created.id, miniId, true);
      }
      created.miniatureIds = validIds;
      state.libraries.unshift(created);
      state.sharedLibrary = null;
      clearSharedLibraryUrl();
      renderSharedLibraryBanner();
      state.filters.libraryId = created.id;
      state.currentPage = 1;
      onRenderCb();
      showToast(t('libraries.savedCopyToast', { name: created.name }));
    } catch (err) {
      showToast(err?.message || t('libraries.saveFailed'), true);
    } finally {
      if (els.sharedLibrarySaveBtn) els.sharedLibrarySaveBtn.disabled = false;
    }
  });

  els.libraryCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.libraryFormError?.classList.add('hidden');
    const check = validateLibraryInput({
      name: els.libraryNameInput?.value || '',
      description: els.libraryDescInput?.value || '',
    });
    if (!check.valid) {
      if (els.libraryFormError) {
        els.libraryFormError.textContent = check.error;
        els.libraryFormError.classList.remove('hidden');
      }
      return;
    }

    if (els.libraryCreateSubmitBtn) els.libraryCreateSubmitBtn.disabled = true;
    try {
      const created = await store.createLibrary({
        name: check.name,
        description: check.description,
      });
      state.libraries.unshift(created);
      els.libraryCreateForm.reset();
      renderLibrariesModal();
      onRenderCb();
      if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
        onDetailRefreshCb(state.selectedMiniature);
      }
      showToast(t('libraries.createdToast', { name: created.name }));
    } catch (err) {
      if (els.libraryFormError) {
        els.libraryFormError.textContent = err?.message || t('libraries.saveFailed');
        els.libraryFormError.classList.remove('hidden');
      }
    } finally {
      if (els.libraryCreateSubmitBtn) els.libraryCreateSubmitBtn.disabled = false;
    }
  });
}
