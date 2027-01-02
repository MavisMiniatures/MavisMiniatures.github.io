import {
  canContribute,
  isAdmin,
  isModerator,
  sortFeedbackItems,
  validateFeedbackCommentInput,
  validateFeedbackSubmission,
} from '../filters.js';
import { renderRichText, t, tp } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { createUsernameNode, renderUsernameWithSymbol } from '../username-symbols.js';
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
const expandedFeedbackIds = new Set();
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

  const sortedItems = sortFeedbackItems(state.feedbackItems);

  if (sortedItems.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'upload-hint';
    empty.textContent = t('feedback.adminEmpty');
    els.feedbackAdminList.appendChild(empty);
    return;
  }

  const stateCounts = new Map();
  for (const item of sortedItems) {
    const key = item.status === 'reviewed' ? 'reviewed' : 'open';
    stateCounts.set(key, (stateCounts.get(key) || 0) + 1);
  }

  const mod = isModerator(state.profile);
  const superAdmin = isAdmin(state.profile);
  let lastGroupKey = null;

  for (const item of sortedItems) {
    const groupKey = item.status === 'reviewed' ? 'reviewed' : 'open';
    if (groupKey !== lastGroupKey) {
      lastGroupKey = groupKey;
      const headingLi = document.createElement('li');
      headingLi.className = 'feedback-group-heading';

      const headingLabel = document.createElement('span');
      headingLabel.textContent =
        groupKey === 'reviewed' ? t('feedback.statusReviewed') : t('feedback.statusOpen');
      headingLi.appendChild(headingLabel);

      const countSpan = document.createElement('span');
      countSpan.className = 'feedback-group-count';
      countSpan.textContent = String(stateCounts.get(groupKey) || 0);
      headingLi.appendChild(countSpan);

      els.feedbackAdminList.appendChild(headingLi);
    }

    const isExpanded = expandedFeedbackIds.has(item.id);
    const comments = Array.isArray(item.comments) ? item.comments : [];
    const bodyId = `feedback-body-${item.id}`;

    const li = document.createElement('li');
    li.className = [
      'feedback-card',
      item.status === 'reviewed' ? 'reviewed' : '',
      isExpanded ? 'expanded' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const header = document.createElement('div');
    header.className = 'feedback-card-header';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'feedback-toggle-btn';
    toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    toggleBtn.setAttribute('aria-controls', bodyId);

    const chevron = document.createElement('span');
    chevron.className = 'feedback-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '▸';
    toggleBtn.appendChild(chevron);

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

    if (comments.length > 0) {
      const commentCountPill = document.createElement('span');
      commentCountPill.className = 'feedback-comment-count';
      commentCountPill.textContent = tp('feedback.commentCount', comments.length);
      titleRow.appendChild(commentCountPill);
    }

    toggleBtn.appendChild(titleRow);
    header.appendChild(toggleBtn);

    if (mod) {
      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const statusBtn = document.createElement('button');
      statusBtn.type = 'button';
      statusBtn.className = 'btn btn-secondary btn-sm';
      const nextStatus = item.status === 'reviewed' ? 'open' : 'reviewed';
      statusBtn.textContent =
        item.status === 'reviewed' ? t('feedback.reopen') : t('feedback.markReviewed');
      statusBtn.addEventListener('click', async () => {
        statusBtn.disabled = true;
        try {
          const updated = await store.updateFeedbackStatus(item.id, nextStatus);
          state.feedbackItems = state.feedbackItems.map((entry) =>
            entry.id === updated.id ? { ...updated, comments: entry.comments || [] } : entry
          );
          renderFeedbackList();
          showToast(
            updated.status === 'reviewed'
              ? t('feedback.markedReviewedToast')
              : t('feedback.reopenedToast')
          );
        } catch (err) {
          showToast(err?.message || t('feedback.updateFailed'), true);
          statusBtn.disabled = false;
        }
      });

      actions.appendChild(statusBtn);
      header.appendChild(actions);
    }

    li.appendChild(header);

    const bodyEl = document.createElement('div');
    bodyEl.id = bodyId;
    bodyEl.className = isExpanded ? 'feedback-card-body' : 'feedback-card-body hidden';

    toggleBtn.addEventListener('click', () => {
      const nextExpanded = !expandedFeedbackIds.has(item.id);
      if (nextExpanded) {
        expandedFeedbackIds.add(item.id);
      } else {
        expandedFeedbackIds.delete(item.id);
      }
      li.classList.toggle('expanded', nextExpanded);
      toggleBtn.setAttribute('aria-expanded', nextExpanded ? 'true' : 'false');
      bodyEl.classList.toggle('hidden', !nextExpanded);
    });

    const meta = document.createElement('div');
    meta.className = 'feedback-meta';
    renderRichText(meta, 'feedback.submittedBy', {
      name: createUsernameNode(item.author_name, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
    const formattedDate = formatSubmissionDate(item.created_at);
    if (formattedDate) {
      meta.appendChild(document.createTextNode(` • ${formattedDate}`));
    }
    bodyEl.appendChild(meta);

    if (item.description) {
      const descEl = document.createElement('p');
      descEl.className = 'feedback-desc';
      descEl.textContent = item.description;
      bodyEl.appendChild(descEl);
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

      bodyEl.appendChild(attachWrap);
    }

    if (item.page_url && /^https?:\/\//i.test(item.page_url)) {
      const pageLine = document.createElement('p');
      pageLine.className = 'feedback-meta';
      pageLine.textContent = t('feedback.pageLabel', { url: item.page_url });
      bodyEl.appendChild(pageLine);
    }

    const commentsBox = document.createElement('div');
    commentsBox.className = 'feedback-comments-box';

    const commentsTitle = document.createElement('div');
    commentsTitle.className = 'feedback-comments-title';
    commentsTitle.textContent =
      comments.length > 0
        ? `${t('feedback.commentsHeading')} (${comments.length})`
        : t('feedback.commentsHeading');
    commentsBox.appendChild(commentsTitle);

    if (comments.length === 0) {
      const emptyComments = document.createElement('p');
      emptyComments.className = 'upload-hint feedback-comments-empty';
      emptyComments.textContent = t('feedback.noComments');
      commentsBox.appendChild(emptyComments);
    } else {
      for (const c of comments) {
        const cRow = document.createElement('div');
        cRow.className = 'feedback-comment-row';

        const cHeader = document.createElement('div');
        cHeader.className = 'feedback-comment-header';

        const cAuthor = document.createElement('strong');
        renderUsernameWithSymbol(cAuthor, c.author_name, {
          contributorsByName: state.contributorsByName,
          currentProfile: state.profile,
          miniatures: state.miniatures,
        });
        cHeader.appendChild(cAuthor);

        const cDateText = formatSubmissionDate(c.created_at);
        if (cDateText) {
          const cDate = document.createElement('span');
          cDate.className = 'feedback-meta';
          cDate.textContent = cDateText;
          cHeader.appendChild(cDate);
        }

        if ((state.user?.id && c.author_id === state.user.id) || superAdmin) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn-link feedback-comment-delete';
          delBtn.textContent = t('common.delete');
          delBtn.addEventListener('click', async () => {
            delBtn.disabled = true;
            try {
              await store.deleteFeedbackComment(c.id);
              state.feedbackItems = state.feedbackItems.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      comments: (entry.comments || []).filter((cc) => cc.id !== c.id),
                    }
                  : entry
              );
              renderFeedbackList();
              showToast(t('feedback.commentDeletedToast'));
            } catch (err) {
              showToast(err?.message || t('feedback.commentDeleteFailed'), true);
              delBtn.disabled = false;
            }
          });
          cHeader.appendChild(delBtn);
        }

        const cBody = document.createElement('p');
        cBody.className = 'feedback-comment-body';
        cBody.textContent = c.body;

        cRow.appendChild(cHeader);
        cRow.appendChild(cBody);
        commentsBox.appendChild(cRow);
      }
    }

    if (mod) {
      const commentForm = document.createElement('form');
      commentForm.className = 'feedback-comment-form';

      const commentInput = document.createElement('textarea');
      commentInput.className = 'textarea feedback-comment-input';
      commentInput.rows = 2;
      commentInput.maxLength = 2000;
      commentInput.required = true;
      commentInput.placeholder = t('feedback.commentPlaceholder');
      commentInput.setAttribute('aria-label', t('feedback.commentPlaceholder'));

      const commentSubmitBtn = document.createElement('button');
      commentSubmitBtn.type = 'submit';
      commentSubmitBtn.className = 'btn btn-primary btn-sm';
      commentSubmitBtn.textContent = t('feedback.commentSubmitBtn');

      commentInput.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          commentForm.requestSubmit();
        }
      });

      commentForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const check = validateFeedbackCommentInput(commentInput.value);
        if (!check.valid) {
          showToast(check.error, true);
          return;
        }
        commentSubmitBtn.disabled = true;
        try {
          const created = await store.createFeedbackComment(item.id, check.value);
          state.feedbackItems = state.feedbackItems.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  comments: [...(entry.comments || []), created],
                }
              : entry
          );
          expandedFeedbackIds.add(item.id);
          renderFeedbackList();
          showToast(t('feedback.commentAddedToast'));
        } catch (err) {
          showToast(err?.message || t('feedback.commentFailed'), true);
          commentSubmitBtn.disabled = false;
        }
      });

      commentForm.appendChild(commentInput);
      commentForm.appendChild(commentSubmitBtn);
      commentsBox.appendChild(commentForm);
    }

    bodyEl.appendChild(commentsBox);
    li.appendChild(bodyEl);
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
