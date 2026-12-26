const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** @type {Array<{ el: HTMLElement, triggerEl: HTMLElement|null }>} */
const openStack = [];
let trapWired = false;

function isElementVisible(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hidden || el.closest('.hidden')) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementVisible);
}

function focusElement(target, fallbackContainer) {
  const el = target && isElementVisible(target) ? target : null;
  if (el) {
    el.focus({ preventScroll: false });
    return;
  }
  const focusables = getFocusableElements(fallbackContainer);
  if (focusables.length > 0) {
    focusables[0].focus({ preventScroll: false });
    return;
  }
  if (fallbackContainer instanceof HTMLElement) {
    if (!fallbackContainer.hasAttribute('tabindex')) {
      fallbackContainer.setAttribute('tabindex', '-1');
    }
    fallbackContainer.focus({ preventScroll: false });
  }
}

export function activateModal(modalEl, { initialFocusEl = null } = {}) {
  if (!(modalEl instanceof HTMLElement)) return;

  const existingIdx = openStack.findIndex((entry) => entry.el === modalEl);
  let triggerEl = null;

  if (existingIdx >= 0) {
    triggerEl = openStack[existingIdx].triggerEl;
    openStack.splice(existingIdx, 1);
  } else {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !modalEl.contains(active)) {
      triggerEl = active;
    }
  }

  openStack.push({ el: modalEl, triggerEl });
  document.body.classList.add('modal-open');

  if (existingIdx === -1) {
    focusElement(initialFocusEl, modalEl);
  } else if (initialFocusEl && isElementVisible(initialFocusEl)) {
    initialFocusEl.focus({ preventScroll: false });
  }
}

export function deactivateModal(modalEl, { restoreFocus = true } = {}) {
  if (!(modalEl instanceof HTMLElement)) return;

  const idx = openStack.findIndex((entry) => entry.el === modalEl);
  if (idx === -1) return;

  const [removed] = openStack.splice(idx, 1);

  if (openStack.length === 0) {
    document.body.classList.remove('modal-open');
  }

  if (!restoreFocus) return;

  const topEntry = openStack.length > 0 ? openStack[openStack.length - 1] : null;
  const trigger = removed?.triggerEl;
  const canRestoreTrigger =
    trigger instanceof HTMLElement &&
    trigger.isConnected &&
    isElementVisible(trigger) &&
    (!topEntry || topEntry.el.contains(trigger));

  if (canRestoreTrigger) {
    trigger.focus({ preventScroll: false });
  } else if (topEntry) {
    focusElement(null, topEntry.el);
  }
}

export function wireModalFocusTrap() {
  if (trapWired) return;
  trapWired = true;

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || openStack.length === 0) return;

    const topModal = openStack[openStack.length - 1].el;
    if (!topModal || !topModal.isConnected || topModal.classList.contains('hidden')) {
      return;
    }

    const focusables = getFocusableElements(topModal);
    if (focusables.length === 0) {
      e.preventDefault();
      focusElement(null, topModal);
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    const insideModal = topModal.contains(active);

    if (e.shiftKey) {
      if (!insideModal || active === first || active === topModal) {
        e.preventDefault();
        last.focus();
      }
    } else if (!insideModal || active === last) {
      e.preventDefault();
      first.focus();
    }
  });
}
