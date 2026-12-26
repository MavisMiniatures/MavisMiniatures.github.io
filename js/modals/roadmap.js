import { canContribute, isAdmin, sortRoadmapItems } from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { openConfirmDialog } from './confirm.js';
import { copyShareUrl, els, showToast, state, store, syncModalUrl } from '../state.js';

export function renderRoadmapItems() {
  const admin = isAdmin(state.profile);
  const contributor = canContribute(state.profile);
  els.roadmapAdminWrap.classList.toggle('hidden', !contributor);
  els.roadmapSetupNotice.classList.toggle('hidden', !(admin && state.roadmapTableMissing));

  const sorted = sortRoadmapItems(state.roadmapItems);
  els.roadmapList.replaceChildren();

  if (sorted.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'upload-hint';
    empty.textContent = t('roadmap.empty');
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
      donePill.textContent = t('roadmap.done');
      titleRow.appendChild(donePill);
    }

    header.appendChild(titleRow);

    if (admin) {
      const actions = document.createElement('div');
      actions.className = 'roadmap-item-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      toggleBtn.textContent = item.done ? t('roadmap.reopen') : t('roadmap.markDone');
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
              ? t('roadmap.markedDoneToast', { title: updated.title })
              : t('roadmap.reopenedToast', { title: updated.title })
          );
        } catch (err) {
          showToast(err?.message || t('roadmap.updateFailed'), true);
          toggleBtn.disabled = false;
        }
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = t('common.edit');
      editBtn.addEventListener('click', () => openRoadmapForm(item));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger btn-sm';
      deleteBtn.textContent = t('common.delete');
      deleteBtn.addEventListener('click', async () => {
        const confirmed = await openConfirmDialog({
          title: t('roadmap.deleteConfirmTitle'),
          message: t('roadmap.deleteConfirmMessage', { title: item.title }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('common.cancel'),
          danger: true,
        });
        if (!confirmed) return;
        deleteBtn.disabled = true;
        try {
          await store.deleteRoadmapItem(item.id);
          state.roadmapItems = state.roadmapItems.filter((entry) => entry.id !== item.id);
          renderRoadmapItems();
          showToast(t('roadmap.removedToast', { title: item.title }));
        } catch (err) {
          showToast(err?.message || t('roadmap.deleteFailed'), true);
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

export function openRoadmapForm(item = null) {
  if (item && !isAdmin(state.profile)) {
    showToast(t('roadmap.adminsOnlyEdit'), true);
    return;
  }
  if (!canContribute(state.profile)) {
    showToast(t('roadmap.approvedOnlyAdd'), true);
    return;
  }

  els.roadmapError.classList.add('hidden');
  els.roadmapError.textContent = '';

  if (item) {
    els.roadmapItemId.value = item.id;
    els.roadmapTitleInput.value = item.title;
    els.roadmapDescInput.value = item.description || '';
    els.roadmapSaveBtn.textContent = t('roadmap.updateItem');
  } else {
    els.roadmapForm.reset();
    els.roadmapItemId.value = '';
    els.roadmapSaveBtn.textContent = t('roadmap.addItem');
  }

  els.roadmapForm.classList.remove('hidden');
  els.roadmapAddToggleBtn.classList.add('hidden');
  els.roadmapTitleInput.focus();
}

export function closeRoadmapForm() {
  els.roadmapForm.reset();
  els.roadmapItemId.value = '';
  els.roadmapForm.classList.add('hidden');
  els.roadmapAddToggleBtn.classList.remove('hidden');
}

export async function loadAndRenderRoadmap() {
  els.roadmapError.classList.add('hidden');
  els.roadmapList.replaceChildren();
  const loading = document.createElement('li');
  loading.className = 'upload-hint';
  loading.textContent = t('roadmap.loading');
  els.roadmapList.appendChild(loading);

  try {
    const { items, tableMissing } = await store.listRoadmapItems();
    state.roadmapItems = items;
    state.roadmapTableMissing = Boolean(tableMissing);
    renderRoadmapItems();
  } catch (err) {
    els.roadmapList.replaceChildren();
    els.roadmapError.textContent = err?.message || t('roadmap.loadFailed');
    els.roadmapError.classList.remove('hidden');
  }
}

export function openRoadmapModal({ historyMode = 'push' } = {}) {
  closeRoadmapForm();
  els.roadmapModal.classList.remove('hidden');
  activateModal(els.roadmapModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'roadmap' }, historyMode);
  }
  loadAndRenderRoadmap();
}

export function closeRoadmapModal({ syncUrl = true } = {}) {
  closeRoadmapForm();
  if (!els.roadmapModal.classList.contains('hidden')) {
    els.roadmapModal.classList.add('hidden');
    deactivateModal(els.roadmapModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireRoadmapEvents() {
  els.roadmapOpenBtn.addEventListener('click', () => openRoadmapModal());
  els.roadmapShareBtn.addEventListener('click', () => {
    copyShareUrl({ type: 'roadmap' }, t('roadmap.shareLabel'));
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
      els.roadmapError.textContent = t('roadmap.titleRequired');
      els.roadmapError.classList.remove('hidden');
      return;
    }

    const editId = els.roadmapItemId.value || null;
    const existing = editId ? state.roadmapItems.find((entry) => entry.id === editId) : null;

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
        showToast(t('roadmap.updatedToast', { title: saved.title }));
      } else {
        state.roadmapItems.push(saved);
        showToast(t('roadmap.addedToast', { title: saved.title }));
      }

      closeRoadmapForm();
      renderRoadmapItems();
    } catch (err) {
      els.roadmapError.textContent = err?.message || t('roadmap.saveFailed');
      els.roadmapError.classList.remove('hidden');
    } finally {
      els.roadmapSaveBtn.disabled = false;
    }
  });
}
