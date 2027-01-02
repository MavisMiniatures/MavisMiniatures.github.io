import {
  canContribute,
  canRequestBorrow,
  getMiniatureAvailability,
  groupBorrowBagByOwner,
} from '../filters.js';
import { renderRichText, t, tp } from '../i18n.js';
import { openConfirmDialog } from './confirm.js';
import { createUsernameNode } from '../username-symbols.js';
import {
  els,
  getFallbackSvgUrl,
  getMiniaturesMap,
  resolveImageUrl,
  showToast,
  state,
  store,
} from '../state.js';
import { captureError } from '../telemetry.js';

const BORROW_BAG_KEY = 'mavis_borrow_bag_v1';

let onRenderCb = () => {};
let onBagChangedCb = () => {};
let onLoansChangedCb = () => {};
let onSelectMiniCb = () => {};
let onCloseLoansCb = () => {};

function saveBorrowBag() {
  try {
    localStorage.setItem(BORROW_BAG_KEY, JSON.stringify(state.borrowBag));
  } catch {
    // Ignore storage quota/private mode errors
  }
}

export function loadBorrowBag() {
  try {
    const raw = localStorage.getItem(BORROW_BAG_KEY);
    if (!raw) {
      state.borrowBag = [];
      return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      state.borrowBag = [];
      return;
    }
    const merged = new Map();
    for (const entry of parsed) {
      const id = String(entry?.miniature_id ?? '').trim();
      if (!id) continue;
      const qty = Math.max(1, Number.parseInt(entry?.quantity, 10) || 1);
      merged.set(id, (merged.get(id) || 0) + qty);
    }
    state.borrowBag = Array.from(merged.entries()).map(([miniature_id, quantity]) => ({
      miniature_id,
      quantity,
    }));
  } catch {
    state.borrowBag = [];
  }
}

export function getBorrowBagQuantity(miniatureId) {
  const found = state.borrowBag.find((entry) => entry.miniature_id === miniatureId);
  return found ? found.quantity : 0;
}

export function reconcileBorrowBag({ notify = false } = {}) {
  if (!state.dataLoaded) {
    onBagChangedCb();
    return 0;
  }

  if (!canContribute(state.profile)) {
    onBagChangedCb();
    return 0;
  }

  const beforeJson = JSON.stringify(state.borrowBag);
  const grouped = groupBorrowBagByOwner(
    state.borrowBag,
    getMiniaturesMap(),
    state.availability,
    state.profile
  );
  state.borrowBag = grouped.validItems;
  const afterJson = JSON.stringify(state.borrowBag);
  if (beforeJson !== afterJson) {
    saveBorrowBag();
    if (notify && grouped.removedCount > 0) {
      showToast(tp('borrowBag.removedUnavailable', grouped.removedCount));
    }
  }
  onBagChangedCb();
  return grouped.removedCount;
}

export function addToBorrowBag(mini, qty = 1) {
  if (!mini || !canContribute(state.profile)) {
    showToast(t('borrowBag.approvedRequired'), true);
    return false;
  }

  const avail = getMiniatureAvailability(mini, state.availability);
  if (!canRequestBorrow(mini, state.profile, avail)) {
    showToast(t('borrowBag.notAvailable'), true);
    return false;
  }

  const existingIdx = state.borrowBag.findIndex((entry) => entry.miniature_id === mini.id);
  const nextQty = Math.min(
    avail.availableQty,
    Math.max(1, (existingIdx >= 0 ? state.borrowBag[existingIdx].quantity : 0) + qty)
  );
  if (existingIdx >= 0) {
    state.borrowBag[existingIdx] = { miniature_id: mini.id, quantity: nextQty };
  } else {
    state.borrowBag.push({ miniature_id: mini.id, quantity: nextQty });
  }

  saveBorrowBag();
  onBagChangedCb();
  return true;
}

export function setBorrowBagQuantity(miniatureId, qty) {
  const mini = getMiniaturesMap().get(miniatureId);
  if (!mini) {
    removeFromBorrowBag(miniatureId);
    return;
  }
  const avail = getMiniatureAvailability(mini, state.availability);
  const nextQty = Number.parseInt(qty, 10) || 0;
  if (nextQty <= 0 || avail.availableQty <= 0) {
    removeFromBorrowBag(miniatureId);
    return;
  }

  const clamped = Math.min(avail.availableQty, nextQty);
  state.borrowBag = state.borrowBag.map((entry) =>
    entry.miniature_id === miniatureId ? { miniature_id: miniatureId, quantity: clamped } : entry
  );
  saveBorrowBag();
  onBagChangedCb();
}

export function removeFromBorrowBag(miniatureId) {
  state.borrowBag = state.borrowBag.filter((entry) => entry.miniature_id !== miniatureId);
  saveBorrowBag();
  onBagChangedCb();
}

export function clearBorrowBag() {
  state.borrowBag = [];
  saveBorrowBag();
  onBagChangedCb();
}

export function renderBorrowBagPanel() {
  const grouped = groupBorrowBagByOwner(
    state.borrowBag,
    getMiniaturesMap(),
    state.availability,
    state.profile
  );

  const hasItems = grouped.totalItems > 0;
  els.borrowBagEmpty.classList.toggle('hidden', hasItems);
  els.borrowBagForm.classList.toggle('hidden', !hasItems);
  els.borrowBagClearBtn.classList.toggle('hidden', !hasItems);
  els.borrowBagError.classList.add('hidden');
  els.borrowBagError.textContent = '';

  els.borrowBagGroups.replaceChildren();
  if (!hasItems) return;

  const ownerCount = grouped.groups.length;
  els.borrowBagSummaryHint.textContent = t('borrowBag.summaryHint', {
    items: tp('borrowBag.miniatureCount', grouped.totalItems),
    units: grouped.totalUnits,
    owners: tp('borrowBag.ownerCount', ownerCount),
  });
  els.borrowBagSubmitBtn.textContent =
    ownerCount === 1
      ? t('borrowBag.sendSingleRequest')
      : t('borrowBag.sendGroupedRequests', { count: ownerCount });

  for (const group of grouped.groups) {
    const groupCard = document.createElement('section');
    groupCard.className = 'bag-group';

    const header = document.createElement('div');
    header.className = 'bag-group-header';
    const ownerTitle = document.createElement('h3');
    ownerTitle.className = 'bag-group-title';
    renderRichText(ownerTitle, 'borrowBag.ownerHeader', {
      owner: createUsernameNode(group.owner, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
    const countLabel = document.createElement('span');
    countLabel.className = 'user-sub';
    countLabel.textContent = tp('borrowBag.itemCount', group.items.length);
    header.appendChild(ownerTitle);
    header.appendChild(countLabel);
    groupCard.appendChild(header);

    for (const entry of group.items) {
      const mini = entry.miniature;
      const row = document.createElement('div');
      row.className = 'bag-item-row';

      const thumb = document.createElement('img');
      thumb.className = 'bag-item-thumb';
      thumb.alt = mini.name;
      thumb.src = resolveImageUrl(mini.image_url);
      thumb.addEventListener('error', () => {
        const fallback = getFallbackSvgUrl();
        if (thumb.src !== fallback) thumb.src = fallback;
      });
      row.appendChild(thumb);

      const meta = document.createElement('div');
      meta.className = 'bag-item-meta';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'loan-mini-link';
      titleBtn.textContent = mini.name;
      titleBtn.addEventListener('click', () => {
        onCloseLoansCb({ syncUrl: false });
        onSelectMiniCb(mini);
      });
      meta.appendChild(titleBtn);

      const availHint = document.createElement('span');
      availHint.className = 'user-sub';
      availHint.textContent = t('borrowBag.availableCount', { count: entry.availableQty });
      meta.appendChild(availHint);
      row.appendChild(meta);

      const controls = document.createElement('div');
      controls.className = 'bag-item-controls';

      const stepper = document.createElement('div');
      stepper.className = 'bag-qty-stepper';

      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'btn btn-secondary btn-sm bag-stepper-btn';
      decBtn.setAttribute('aria-label', t('borrowBag.decreaseQtyAria', { name: mini.name }));
      decBtn.textContent = '−';
      decBtn.disabled = entry.quantity <= 1;
      decBtn.addEventListener('click', () => {
        setBorrowBagQuantity(mini.id, entry.quantity - 1);
        renderBorrowBagPanel();
        onRenderCb();
      });

      const qtySpan = document.createElement('span');
      qtySpan.className = 'bag-qty-value';
      qtySpan.textContent = String(entry.quantity);

      const incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'btn btn-secondary btn-sm bag-stepper-btn';
      incBtn.setAttribute('aria-label', t('borrowBag.increaseQtyAria', { name: mini.name }));
      incBtn.textContent = '+';
      incBtn.disabled = entry.quantity >= entry.availableQty;
      incBtn.addEventListener('click', () => {
        setBorrowBagQuantity(mini.id, entry.quantity + 1);
        renderBorrowBagPanel();
        onRenderCb();
      });

      stepper.appendChild(decBtn);
      stepper.appendChild(qtySpan);
      stepper.appendChild(incBtn);
      controls.appendChild(stepper);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-danger btn-sm';
      removeBtn.setAttribute('aria-label', t('borrowBag.removeItemAria', { name: mini.name }));
      removeBtn.textContent = t('common.remove');
      removeBtn.addEventListener('click', () => {
        removeFromBorrowBag(mini.id);
        renderBorrowBagPanel();
        onRenderCb();
      });
      controls.appendChild(removeBtn);

      row.appendChild(controls);
      groupCard.appendChild(row);
    }

    els.borrowBagGroups.appendChild(groupCard);
  }
}

export function wireBorrowBagEvents({
  onRender = () => {},
  onBagChanged = () => {},
  onLoansChanged = () => {},
  onSelectMini = () => {},
  onCloseLoans = () => {},
} = {}) {
  onRenderCb = onRender;
  onBagChangedCb = onBagChanged;
  onLoansChangedCb = onLoansChanged;
  onSelectMiniCb = onSelectMini;
  onCloseLoansCb = onCloseLoans;

  els.borrowBagClearBtn.addEventListener('click', async () => {
    if (state.borrowBag.length > 1) {
      const confirmed = await openConfirmDialog({
        title: t('borrowBag.clearConfirmTitle'),
        message: t('borrowBag.clearConfirmMessage', { count: state.borrowBag.length }),
        confirmLabel: t('borrowBag.clearBag'),
        cancelLabel: t('borrowBag.keepItems'),
        danger: true,
      });
      if (!confirmed) return;
    }
    clearBorrowBag();
    renderBorrowBagPanel();
    onRenderCb();
    showToast(t('borrowBag.clearedToast'));
  });

  els.borrowBagForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.borrowBagError.classList.add('hidden');
    reconcileBorrowBag({ notify: false });

    const grouped = groupBorrowBagByOwner(
      state.borrowBag,
      getMiniaturesMap(),
      state.availability,
      state.profile
    );
    if (grouped.totalItems === 0) {
      renderBorrowBagPanel();
      els.borrowBagError.textContent = t('borrowBag.noRemainingError');
      els.borrowBagError.classList.remove('hidden');
      return;
    }

    const neededBy = els.borrowBagDate.value || null;
    const note = els.borrowBagNote.value.trim();

    els.borrowBagSubmitBtn.disabled = true;
    els.borrowBagSubmitBtn.textContent = t('borrowBag.sending');
    try {
      await store.requestLoanBatch({
        items: grouped.validItems,
        needed_by: neededBy,
        note,
      });
      clearBorrowBag();
      els.borrowBagForm.reset();
      onCloseLoansCb();
      await onLoansChangedCb();
      const ownerCount = grouped.groups.length;
      showToast(
        ownerCount === 1
          ? t('borrowBag.sentSingleOwnerToast', {
              items: tp('borrowBag.miniatureCount', grouped.totalItems),
              owner: grouped.groups[0].owner,
            })
          : t('borrowBag.sentMultiOwnerToast', {
              count: grouped.totalItems,
              owners: tp('borrowBag.ownerCount', ownerCount),
            })
      );
    } catch (err) {
      captureError(err, { area: 'lending', op: 'requestLoanBatch' });
      els.borrowBagError.textContent = err?.message || t('borrowBag.submitFailed');
      els.borrowBagError.classList.remove('hidden');
    } finally {
      els.borrowBagSubmitBtn.disabled = false;
      renderBorrowBagPanel();
    }
  });
}
