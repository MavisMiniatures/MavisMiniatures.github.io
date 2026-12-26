import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { els } from '../state.js';

let pendingResolve = null;

export function isConfirmDialogOpen() {
  return Boolean(els.confirmModal && !els.confirmModal.classList.contains('hidden'));
}

export function closeConfirmDialog(result = false) {
  if (!els.confirmModal) return;
  const resolve = pendingResolve;
  pendingResolve = null;

  if (!els.confirmModal.classList.contains('hidden')) {
    els.confirmModal.classList.add('hidden');
    deactivateModal(els.confirmModal);
  }

  if (typeof resolve === 'function') {
    resolve(Boolean(result));
  }
}

export function openConfirmDialog({
  title = t('confirm.defaultTitle'),
  message = '',
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  danger = true,
} = {}) {
  if (!els.confirmModal) {
    return Promise.resolve(false);
  }

  if (pendingResolve) {
    const prev = pendingResolve;
    pendingResolve = null;
    prev(false);
  }

  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.confirmCancelBtn.textContent = cancelLabel;
  els.confirmOkBtn.textContent = confirmLabel;
  els.confirmOkBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
  els.confirmModal.classList.remove('hidden');

  activateModal(els.confirmModal, { initialFocusEl: els.confirmCancelBtn });

  return new Promise((resolve) => {
    pendingResolve = resolve;
  });
}

export function wireConfirmEvents() {
  if (!els.confirmModal) return;
  els.confirmCloseBtn.addEventListener('click', () => closeConfirmDialog(false));
  els.confirmCancelBtn.addEventListener('click', () => closeConfirmDialog(false));
  els.confirmOkBtn.addEventListener('click', () => closeConfirmDialog(true));
  els.confirmModal.addEventListener('click', (e) => {
    if (e.target === els.confirmModal) {
      closeConfirmDialog(false);
    }
  });
}
