import { canContribute, isModerator, validateFeedbackSubmission } from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { openCustomImageLightbox } from './detail.js';
import {
  copyShareUrl,
  els,
  isSafeImageUrl,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';

const VALID_TABS = ['faq', 'disclaimer', 'feedback'];
const MAX_FEEDBACK_IMAGE_BYTES = 10 * 1024 * 1024;
let feedbackPreviewObjectUrl = null;

function revokeFeedbackPreviewUrl() {
  if (feedbackPreviewObjectUrl) {
    URL.revokeObjectURL(feedbackPreviewObjectUrl);
    feedbackPreviewObjectUrl = null;
  }
}

function clearFeedbackImage() {
  revokeFeedbackPreviewUrl();
  state.feedbackFile = null;
  if (els.feedbackFileInput) {
    els.feedbackFileInput.value = '';
  }
  if (els.feedbackImagePreview) {
    els.feedbackImagePreview.removeAttribute('src');
    els.feedbackImagePreview.classList.add('hidden');
  }
  els.feedbackUploadPrompt?.classList.remove('hidden');
  els.feedbackImageActions?.classList.add('hidden');
  if (els.feedbackImageName) {
    els.feedbackImageName.textContent = '';
  }
}

function handleFeedbackImageFile(file) {
  if (!file) return;
  els.feedbackError.classList.add('hidden');
  if (!String(file.type ?? '').startsWith('image/')) {
    els.feedbackError.textContent = t('feedback.imageInvalidType');
    els.feedbackError.classList.remove('hidden');
    return;
  }
  if (file.size > MAX_FEEDBACK_IMAGE_BYTES) {
    els.feedbackError.textContent = t('feedback.imageTooLarge');
    els.feedbackError.classList.remove('hidden');
    return;
  }

  revokeFeedbackPreviewUrl();
  state.feedbackFile = file;
  feedbackPreviewObjectUrl = URL.createObjectURL(file);
  if (els.feedbackImagePreview) {
    els.feedbackImagePreview.src = feedbackPreviewObjectUrl;
    els.feedbackImagePreview.classList.remove('hidden');
  }
  els.feedbackUploadPrompt?.classList.add('hidden');
  els.feedbackImageActions?.classList.remove('hidden');
  if (els.feedbackImageName) {
    els.feedbackImageName.textContent = file.name || 'screenshot.png';
  }
}

function normalizeFaqTab(tab) {
  const clean = String(tab ?? '')
    .trim()
    .toLowerCase();
  return VALID_TABS.includes(clean) ? clean : 'faq';
}

function updateFeedbackPlaceholder() {
  if (!els.feedbackDescInput || !els.feedbackCategory) return;
  const isBug = els.feedbackCategory.value === 'bug';
  els.feedbackDescInput.placeholder = isBug
    ? t('feedback.descPlaceholderBug')
    : t('feedback.descPlaceholderFeature');
  if (els.feedbackTitleInput) {
    els.feedbackTitleInput.placeholder = isBug
      ? t('feedback.titlePlaceholderBug')
      : t('feedback.titlePlaceholderFeature');
  }
  els.feedbackImageGroup?.classList.toggle('hidden', !isBug);
}

function formatSubmissionDate(iso) {
  const parsed = Date.parse(iso || '');
  if (!Number.isFinite(parsed)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toLocaleString();
  }
}

export function renderFeedbackList() {
  if (!els.feedbackAdminList) return;
  els.feedbackAdminList.replaceChildren();

  if (state.feedbackItems.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'upload-hint';
    empty.textContent = t('feedback.adminEmpty');
    els.feedbackAdminList.appendChild(empty);
    return;
  }

  for (const item of state.feedbackItems) {
    const li = document.createElement('li');
    li.className = item.status === 'reviewed' ? 'feedback-card reviewed' : 'feedback-card';

    const header = document.createElement('div');
    header.className = 'feedback-card-header';

    const titleRow = document.createElement('div');
    titleRow.className = 'feedback-title-row';

    const typePill = document.createElement('span');
    typePill.className =
      item.category === 'bug' ? 'feedback-type-pill bug' : 'feedback-type-pill feature';
    typePill.textContent =
      item.category === 'bug' ? t('feedback.typeBug') : t('feedback.typeFeature');
    titleRow.appendChild(typePill);

    const statusPill = document.createElement('span');
    statusPill.className = item.status === 'reviewed' ? 'status-pill approved' : 'status-pill';
    statusPill.textContent =
      item.status === 'reviewed' ? t('feedback.statusReviewed') : t('feedback.statusOpen');
    titleRow.appendChild(statusPill);

    const titleEl = document.createElement('strong');
    titleEl.textContent = item.title;
    titleRow.appendChild(titleEl);

    header.appendChild(titleRow);

    if (isModerator(state.profile)) {
      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      const nextStatus = item.status === 'reviewed' ? 'open' : 'reviewed';
      toggleBtn.textContent =
        item.status === 'reviewed' ? t('feedback.reopen') : t('feedback.markReviewed');
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try {
          const updated = await store.updateFeedbackStatus(item.id, nextStatus);
          state.feedbackItems = state.feedbackItems.map((entry) =>
            entry.id === updated.id ? updated : entry
          );
          renderFeedbackList();
          showToast(
            updated.status === 'reviewed'
              ? t('feedback.markedReviewedToast')
              : t('feedback.reopenedToast')
          );
        } catch (err) {
          showToast(err?.message || t('feedback.updateFailed'), true);
          toggleBtn.disabled = false;
        }
      });

      actions.appendChild(toggleBtn);
      header.appendChild(actions);
    }

    li.appendChild(header);

    const meta = document.createElement('div');
    meta.className = 'feedback-meta';
    const metaParts = [t('feedback.submittedBy', { name: item.author_name })];
    const formattedDate = formatSubmissionDate(item.created_at);
    if (formattedDate) metaParts.push(formattedDate);
    meta.textContent = metaParts.join(' • ');
    li.appendChild(meta);

    if (item.description) {
      const descEl = document.createElement('p');
      descEl.className = 'feedback-desc';
      descEl.textContent = item.description;
      li.appendChild(descEl);
    }

    if (item.image_url && isSafeImageUrl(item.image_url)) {
      const attachWrap = document.createElement('div');
      attachWrap.className = 'feedback-attachment';

      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'feedback-attachment-btn';
      thumbBtn.setAttribute('aria-label', t('feedback.imageAttachmentAlt', { title: item.title }));
      thumbBtn.addEventListener('click', () => openCustomImageLightbox(item.image_url, item.title));

      const img = document.createElement('img');
      img.className = 'feedback-attachment-img';
      img.src = item.image_url;
      img.alt = t('feedback.imageAttachmentAlt', { title: item.title });
      img.loading = 'lazy';
      thumbBtn.appendChild(img);
      attachWrap.appendChild(thumbBtn);

      if (/^https?:\/\//i.test(item.image_url)) {
        const openLink = document.createElement('a');
        openLink.className = 'feedback-attachment-link';
        openLink.href = item.image_url;
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        openLink.textContent = t('feedback.imageOpenLink');
        attachWrap.appendChild(openLink);
      }

      li.appendChild(attachWrap);
    }

    if (item.page_url && /^https?:\/\//i.test(item.page_url)) {
      const pageLine = document.createElement('p');
      pageLine.className = 'feedback-meta';
      pageLine.textContent = t('feedback.pageLabel', { url: item.page_url });
      li.appendChild(pageLine);
    }

    els.feedbackAdminList.appendChild(li);
  }
}

export async function loadFeedbackSubmissions() {
  if (!isModerator(state.profile)) return;
  els.feedbackAdminList.replaceChildren();
  const loading = document.createElement('li');
  loading.className = 'upload-hint';
  loading.textContent = t('feedback.adminLoading');
  els.feedbackAdminList.appendChild(loading);

  try {
    const { items, tableMissing } = await store.listFeedback();
    state.feedbackItems = items;
    state.feedbackTableMissing = Boolean(tableMissing);
    els.feedbackSetupNotice.classList.toggle('hidden', !state.feedbackTableMissing);
    renderFeedbackList();
  } catch (err) {
    els.feedbackAdminList.replaceChildren();
    const errLi = document.createElement('li');
    errLi.className = 'form-error';
    errLi.textContent = err?.message || t('feedback.adminLoadFailed');
    els.feedbackAdminList.appendChild(errLi);
  }
}

export function renderFaqModal() {
  const tab = normalizeFaqTab(state.faqTab);
  state.faqTab = tab;

  const isGuide = tab === 'faq';
  const isDisclaimer = tab === 'disclaimer';
  const isFeedback = tab === 'feedback';

  els.tabFaqGuide.classList.toggle('active', isGuide);
  els.tabFaqGuide.setAttribute('aria-selected', isGuide ? 'true' : 'false');
  els.tabFaqDisclaimer.classList.toggle('active', isDisclaimer);
  els.tabFaqDisclaimer.setAttribute('aria-selected', isDisclaimer ? 'true' : 'false');
  els.tabFaqFeedback.classList.toggle('active', isFeedback);
  els.tabFaqFeedback.setAttribute('aria-selected', isFeedback ? 'true' : 'false');

  els.faqPanelGuide.classList.toggle('hidden', !isGuide);
  els.faqPanelDisclaimer.classList.toggle('hidden', !isDisclaimer);
  els.faqPanelFeedback.classList.toggle('hidden', !isFeedback);

  const contributor = canContribute(state.profile);
  const admin = isModerator(state.profile);

  els.feedbackAuthGate.classList.toggle('hidden', contributor);
  els.feedbackForm.classList.toggle('hidden', !contributor);
  els.feedbackSignInBtn.classList.toggle('hidden', Boolean(state.user));
  els.feedbackAuthGateText.textContent = state.user
    ? t('feedback.pendingApprovalGate')
    : t('feedback.signInGate');

  els.feedbackSetupNotice.classList.toggle('hidden', !(admin && state.feedbackTableMissing));
  els.feedbackAdminSection.classList.toggle('hidden', !admin);

  updateFeedbackPlaceholder();

  if (admin && isFeedback) {
    renderFeedbackList();
  }
}

export function refreshFaqModalLanguage() {
  updateFeedbackPlaceholder();
  if (!els.faqModal.classList.contains('hidden')) {
    renderFaqModal();
  }
}

export function openFaqModal({ tab = 'faq', historyMode = 'push' } = {}) {
  state.faqTab = normalizeFaqTab(tab);
  els.feedbackError.classList.add('hidden');
  els.feedbackError.textContent = '';
  els.feedbackSuccess.classList.add('hidden');
  els.faqModal.classList.remove('hidden');
  activateModal(els.faqModal);
  renderFaqModal();

  if (historyMode !== 'none') {
    syncModalUrl({ type: 'faq', tab: state.faqTab }, historyMode);
  }

  if (state.faqTab === 'feedback' && isModerator(state.profile)) {
    loadFeedbackSubmissions();
  }
}

export function closeFaqModal({ syncUrl = true } = {}) {
  if (!els.faqModal.classList.contains('hidden')) {
    els.faqModal.classList.add('hidden');
    deactivateModal(els.faqModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

function switchFaqTab(tab) {
  state.faqTab = normalizeFaqTab(tab);
  els.feedbackError.classList.add('hidden');
  els.feedbackSuccess.classList.add('hidden');
  renderFaqModal();
  syncModalUrl({ type: 'faq', tab: state.faqTab }, 'replace');
  if (state.faqTab === 'feedback' && isModerator(state.profile)) {
    loadFeedbackSubmissions();
  }
}

export function wireFaqEvents({ onRequireLogin } = {}) {
  els.faqOpenBtn.addEventListener('click', () => openFaqModal({ tab: 'faq' }));
  els.faqMenuBtn?.addEventListener('click', () => openFaqModal({ tab: 'faq' }));
  els.disclaimerMenuBtn?.addEventListener('click', () => openFaqModal({ tab: 'disclaimer' }));
  els.feedbackOpenBtn.addEventListener('click', () => openFaqModal({ tab: 'feedback' }));
  els.faqShareBtn.addEventListener('click', () => {
    copyShareUrl({ type: 'faq', tab: state.faqTab }, t('faq.shareLabel'));
  });
  els.faqCloseBtn.addEventListener('click', () => closeFaqModal());
  els.faqModal.addEventListener('click', (e) => {
    if (e.target === els.faqModal) closeFaqModal();
  });

  els.tabFaqGuide.addEventListener('click', () => switchFaqTab('faq'));
  els.tabFaqDisclaimer.addEventListener('click', () => switchFaqTab('disclaimer'));
  els.tabFaqFeedback.addEventListener('click', () => switchFaqTab('feedback'));

  els.feedbackCategory.addEventListener('change', updateFeedbackPlaceholder);
  els.feedbackRefreshBtn.addEventListener('click', () => loadFeedbackSubmissions());

  els.feedbackDropzone?.addEventListener('click', () => {
    els.feedbackFileInput?.click();
  });
  els.feedbackDropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.feedbackFileInput?.click();
    }
  });
  els.feedbackFileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFeedbackImageFile(file);
  });
  els.feedbackDropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.feedbackDropzone.classList.add('drag-over');
  });
  els.feedbackDropzone?.addEventListener('dragleave', () => {
    els.feedbackDropzone.classList.remove('drag-over');
  });
  els.feedbackDropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    els.feedbackDropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFeedbackImageFile(file);
  });
  els.feedbackRemoveImageBtn?.addEventListener('click', () => {
    clearFeedbackImage();
  });
  document.addEventListener('paste', (e) => {
    if (
      els.faqModal.classList.contains('hidden') ||
      state.faqTab !== 'feedback' ||
      els.feedbackCategory?.value !== 'bug' ||
      els.feedbackForm.classList.contains('hidden')
    ) {
      return;
    }
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleFeedbackImageFile(file);
          break;
        }
      }
    }
  });

  els.feedbackSignInBtn.addEventListener('click', () => {
    closeFaqModal({ syncUrl: false });
    if (typeof onRequireLogin === 'function') {
      onRequireLogin();
    }
  });

  els.feedbackForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.feedbackError.classList.add('hidden');
    els.feedbackSuccess.classList.add('hidden');

    const category = els.feedbackCategory.value;
    const check = validateFeedbackSubmission({
      category,
      title: els.feedbackTitleInput.value,
      description: els.feedbackDescInput.value,
    });

    if (!check.valid) {
      els.feedbackError.textContent = check.error;
      els.feedbackError.classList.remove('hidden');
      return;
    }

    els.feedbackSubmitBtn.disabled = true;
    els.feedbackSubmitBtn.textContent = t('feedback.submitting');

    try {
      const saved = await store.submitFeedback({
        category: check.category,
        title: check.title,
        description: check.description,
        pageUrl: typeof window !== 'undefined' ? window.location.href : '',
        userAgent:
          check.category === 'bug' && typeof navigator !== 'undefined' ? navigator.userAgent : '',
        imageFile: check.category === 'bug' ? state.feedbackFile : null,
      });

      els.feedbackForm.reset();
      clearFeedbackImage();
      els.feedbackCategory.value = check.category;
      updateFeedbackPlaceholder();
      els.feedbackSuccess.textContent = t('feedback.submittedNotice');
      els.feedbackSuccess.classList.remove('hidden');
      showToast(t('feedback.submittedToast'));

      if (isModerator(state.profile)) {
        state.feedbackItems = [saved, ...state.feedbackItems];
        renderFeedbackList();
      }
    } catch (err) {
      els.feedbackError.textContent = err?.message || t('feedback.submitFailed');
      els.feedbackError.classList.remove('hidden');
    } finally {
      els.feedbackSubmitBtn.disabled = false;
      els.feedbackSubmitBtn.textContent = t('feedback.submitBtn');
    }
  });
}
