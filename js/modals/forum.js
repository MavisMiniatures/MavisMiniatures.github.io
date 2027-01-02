import { FORUM_CATEGORIES } from '../config.js';
import {
  canContribute,
  filterForumPosts,
  isBlocked,
  isModerator,
  validateForumCommentInput,
  validateForumPostInput,
} from '../filters.js';
import { t, tp } from '../i18n.js';
import {
  copyShareUrl,
  els,
  ensureMiniaturesByIdsLoaded,
  ensureOwnerMiniaturesLoaded,
  findMiniatureById,
  getMiniaturesMap,
  populateSelectOptions,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { openConfirmDialog } from './confirm.js';
import { renderRichText } from '../i18n.js';
import { createUsernameNode, renderUsernameWithSymbol } from '../username-symbols.js';

let forumPosts = [];
let forumTableMissing = false;
let forumLoading = false;
let forumFormOpen = false;
const expandedPostIds = new Set();
let onOpenProfileCb = () => {};
let onSelectMiniCb = () => {};

function populateForumSelects() {
  if (els.forumFilterCategory) {
    populateSelectOptions(
      els.forumFilterCategory,
      FORUM_CATEGORIES,
      t('forum.allCategories'),
      (c) => t(`forum.categories.${c}`)
    );
  }
  if (els.forumCategoryInput) {
    const prev = els.forumCategoryInput.value || 'painting';
    els.forumCategoryInput.replaceChildren();
    for (const c of FORUM_CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = t(`forum.categories.${c}`);
      els.forumCategoryInput.appendChild(opt);
    }
    els.forumCategoryInput.value = FORUM_CATEGORIES.includes(prev) ? prev : 'painting';
  }
  if (els.forumMiniSelect) {
    const prev = els.forumMiniSelect.value || '';
    els.forumMiniSelect.replaceChildren();
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = t('forum.linkedMiniNone');
    els.forumMiniSelect.appendChild(noneOpt);
    const sorted = Array.from(getMiniaturesMap().values()).sort((a, b) =>
      String(a.name ?? '').localeCompare(String(b.name ?? ''))
    );
    for (const m of sorted) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `${m.name} (${m.owner})`;
      els.forumMiniSelect.appendChild(opt);
    }
    els.forumMiniSelect.value = prev;
  }
}

export async function loadForumPosts() {
  if (typeof store.listForumPosts !== 'function') return;
  forumLoading = true;
  els.forumError?.classList.add('hidden');
  renderForumPage();
  try {
    const res = await store.listForumPosts();
    forumPosts = Array.isArray(res?.posts) ? res.posts : [];
    forumTableMissing = Boolean(res?.tableMissing);
    if (state.serverSearchActive) {
      const linkedIds = forumPosts.map((p) => p.miniature_id).filter(Boolean);
      const tasks = [ensureMiniaturesByIdsLoaded(linkedIds)];
      if (state.profile?.username) {
        tasks.push(ensureOwnerMiniaturesLoaded(state.profile.username));
      }
      await Promise.all(tasks);
      populateForumSelects();
    }
  } catch (err) {
    if (els.forumError) {
      els.forumError.textContent = err?.message || t('forum.loadFailed');
      els.forumError.classList.remove('hidden');
    }
  } finally {
    forumLoading = false;
    renderForumPage();
  }
}

export function renderForumPage() {
  if (!els.forumPage || !els.forumList) return;
  els.forumSetupNotice?.classList.toggle('hidden', !forumTableMissing);

  const contributor = canContribute(state.profile);
  const mod = isModerator(state.profile);
  const currentUserId = state.user?.id || null;

  if (els.forumNewToggleBtn) {
    els.forumNewToggleBtn.classList.toggle('hidden', !contributor);
    els.forumNewToggleBtn.textContent = forumFormOpen
      ? t('forum.hideFormBtn')
      : t('forum.newPostBtn');
  }
  els.forumPendingNotice?.classList.toggle(
    'hidden',
    !(state.user && !contributor && !isBlocked(state.profile))
  );
  els.forumCreateForm?.classList.toggle('hidden', !(contributor && forumFormOpen));

  els.forumList.replaceChildren();
  if (forumLoading && forumPosts.length === 0) {
    const loading = document.createElement('p');
    loading.className = 'upload-hint';
    loading.textContent = t('forum.loading');
    els.forumList.appendChild(loading);
    return;
  }

  const enriched = forumPosts.map((p) => {
    const linkedMini = p.miniature_id ? findMiniatureById(p.miniature_id) : null;
    return { ...p, miniature_name: linkedMini?.name || '', _linkedMini: linkedMini };
  });

  const filtered = filterForumPosts(enriched, {
    category: els.forumFilterCategory?.value || '',
    query: els.forumSearchInput?.value || '',
  });

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('forum.empty');
    els.forumList.appendChild(empty);
    return;
  }

  for (const post of filtered) {
    const card = document.createElement('article');
    card.className = post.is_pinned ? 'forum-card is-pinned' : 'forum-card';

    const header = document.createElement('div');
    header.className = 'lfg-card-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'lfg-card-title';
    title.textContent = post.title;
    titleWrap.appendChild(title);

    const pills = document.createElement('div');
    pills.className = 'profile-pills-row';

    if (post.is_pinned) {
      const pinPill = document.createElement('span');
      pinPill.className = 'status-pill approved';
      pinPill.textContent = t('forum.pinnedPill');
      pills.appendChild(pinPill);
    }

    const catPill = document.createElement('span');
    catPill.className = 'exchange-pill';
    catPill.textContent = t(`forum.categories.${post.category}`);
    pills.appendChild(catPill);

    if (post.is_locked) {
      const lockPill = document.createElement('span');
      lockPill.className = 'status-pill pending';
      lockPill.textContent = t('forum.lockedPill');
      pills.appendChild(lockPill);
    }

    titleWrap.appendChild(pills);
    header.appendChild(titleWrap);

    const isAuthor = Boolean(currentUserId && post.author_id === currentUserId);
    const actions = document.createElement('div');
    actions.className = 'item-actions';

    if (mod) {
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'btn btn-secondary btn-sm';
      pinBtn.textContent = post.is_pinned ? t('forum.unpinBtn') : t('forum.pinBtn');
      pinBtn.addEventListener('click', async () => {
        pinBtn.disabled = true;
        try {
          await store.updateForumPostFlags(post.id, { is_pinned: !post.is_pinned });
          showToast(t('forum.updatedToast'));
          await loadForumPosts();
        } catch (err) {
          showToast(err?.message || t('forum.saveFailed'), true);
          pinBtn.disabled = false;
        }
      });
      actions.appendChild(pinBtn);

      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'btn btn-secondary btn-sm';
      lockBtn.textContent = post.is_locked ? t('forum.unlockBtn') : t('forum.lockBtn');
      lockBtn.addEventListener('click', async () => {
        lockBtn.disabled = true;
        try {
          await store.updateForumPostFlags(post.id, { is_locked: !post.is_locked });
          showToast(t('forum.updatedToast'));
          await loadForumPosts();
        } catch (err) {
          showToast(err?.message || t('forum.saveFailed'), true);
          lockBtn.disabled = false;
        }
      });
      actions.appendChild(lockBtn);
    }

    if (isAuthor || mod) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = t('common.delete');
      delBtn.addEventListener('click', async () => {
        const confirmed = await openConfirmDialog({
          title: t('forum.deletePostConfirmTitle'),
          message: t('forum.deletePostConfirmMessage', { title: post.title }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('forum.deletePostKeepLabel'),
          danger: true,
        });
        if (!confirmed) return;
        delBtn.disabled = true;
        try {
          await store.deleteForumPost(post.id);
          expandedPostIds.delete(post.id);
          showToast(t('forum.deletedToast'));
          await loadForumPosts();
        } catch (err) {
          showToast(err?.message || t('forum.saveFailed'), true);
          delBtn.disabled = false;
        }
      });
      actions.appendChild(delBtn);
    }

    header.appendChild(actions);
    card.appendChild(header);

    const meta = document.createElement('div');
    meta.className = 'user-sub';
    const authorBtn = document.createElement('button');
    authorBtn.type = 'button';
    authorBtn.className = 'owner-link-btn';
    renderRichText(authorBtn, 'forum.postedBy', {
      author: createUsernameNode(post.author_name, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
    authorBtn.addEventListener('click', () => {
      closeForumPage({ syncUrl: false });
      onOpenProfileCb(post.author_name);
    });
    meta.appendChild(authorBtn);
    const datePart = String(post.created_at ?? '').slice(0, 10);
    if (datePart) {
      const dateSpan = document.createElement('span');
      dateSpan.textContent = ` • ${datePart}`;
      meta.appendChild(dateSpan);
    }
    card.appendChild(meta);

    const body = document.createElement('p');
    body.className = 'forum-card-body';
    body.textContent = post.body;
    card.appendChild(body);

    if (post._linkedMini) {
      const miniBtn = document.createElement('button');
      miniBtn.type = 'button';
      miniBtn.className = 'btn btn-secondary btn-sm forum-mini-link';
      miniBtn.textContent = t('forum.viewMiniBtn', { name: post._linkedMini.name });
      miniBtn.addEventListener('click', () => {
        closeForumPage({ syncUrl: false });
        onSelectMiniCb(post._linkedMini);
      });
      card.appendChild(miniBtn);
    }

    const comments = Array.isArray(post.comments) ? post.comments : [];
    const isExpanded = expandedPostIds.has(post.id);

    const toggleRow = document.createElement('div');
    toggleRow.className = 'forum-toggle-row';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn-link';
    toggleBtn.textContent = `${tp('forum.repliesCount', comments.length)} — ${
      isExpanded ? t('forum.hideReplies') : t('forum.showReplies')
    }`;
    toggleBtn.addEventListener('click', () => {
      if (expandedPostIds.has(post.id)) {
        expandedPostIds.delete(post.id);
      } else {
        expandedPostIds.add(post.id);
      }
      renderForumPage();
    });
    toggleRow.appendChild(toggleBtn);
    card.appendChild(toggleRow);

    if (isExpanded) {
      const thread = document.createElement('div');
      thread.className = 'forum-comments-box';

      for (const c of comments) {
        const cRow = document.createElement('div');
        cRow.className = 'forum-comment-row';

        const cHeader = document.createElement('div');
        cHeader.className = 'forum-comment-header';

        const cAuthor = document.createElement('button');
        cAuthor.type = 'button';
        cAuthor.className = 'owner-link-btn';
        renderUsernameWithSymbol(cAuthor, c.author_name, {
          contributorsByName: state.contributorsByName,
          currentProfile: state.profile,
          miniatures: state.miniatures,
        });
        cAuthor.addEventListener('click', () => {
          closeForumPage({ syncUrl: false });
          onOpenProfileCb(c.author_name);
        });
        cHeader.appendChild(cAuthor);

        const cDate = document.createElement('span');
        cDate.className = 'user-sub';
        cDate.textContent = String(c.created_at ?? '').slice(0, 10);
        cHeader.appendChild(cDate);

        if ((currentUserId && c.author_id === currentUserId) || mod) {
          const delCommentBtn = document.createElement('button');
          delCommentBtn.type = 'button';
          delCommentBtn.className = 'btn-link';
          delCommentBtn.textContent = t('common.delete');
          delCommentBtn.addEventListener('click', async () => {
            delCommentBtn.disabled = true;
            try {
              await store.deleteForumComment(c.id);
              await loadForumPosts();
            } catch (err) {
              showToast(err?.message || t('forum.saveFailed'), true);
              delCommentBtn.disabled = false;
            }
          });
          cHeader.appendChild(delCommentBtn);
        }

        const cBody = document.createElement('p');
        cBody.className = 'forum-comment-body';
        cBody.textContent = c.body;

        cRow.appendChild(cHeader);
        cRow.appendChild(cBody);
        thread.appendChild(cRow);
      }

      if (post.is_locked) {
        const lockedMsg = document.createElement('p');
        lockedMsg.className = 'upload-hint';
        lockedMsg.textContent = t('forum.lockedNotice');
        thread.appendChild(lockedMsg);
      } else if (contributor) {
        const replyForm = document.createElement('form');
        replyForm.className = 'forum-reply-form';

        const replyInput = document.createElement('input');
        replyInput.type = 'text';
        replyInput.className = 'input';
        replyInput.maxLength = 2000;
        replyInput.placeholder = t('forum.replyPlaceholder');
        replyInput.required = true;

        const replyBtn = document.createElement('button');
        replyBtn.type = 'submit';
        replyBtn.className = 'btn btn-primary btn-sm';
        replyBtn.textContent = t('forum.replyBtn');

        replyForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const check = validateForumCommentInput(replyInput.value);
          if (!check.valid) {
            showToast(check.error, true);
            return;
          }
          replyBtn.disabled = true;
          try {
            await store.createForumComment(post.id, check.value);
            showToast(t('forum.replyAddedToast'));
            await loadForumPosts();
          } catch (err) {
            showToast(err?.message || t('forum.saveFailed'), true);
            replyBtn.disabled = false;
          }
        });

        replyForm.appendChild(replyInput);
        replyForm.appendChild(replyBtn);
        thread.appendChild(replyForm);
      }

      card.appendChild(thread);
    }

    els.forumList.appendChild(card);
  }
}

export function refreshForumPageLanguage() {
  populateForumSelects();
  if (!els.forumPage || els.forumPage.classList.contains('hidden')) return;
  renderForumPage();
}

export async function openForumPage({ historyMode = 'push' } = {}) {
  if (!els.forumPage) return;
  populateForumSelects();
  forumFormOpen = false;
  els.forumFormError?.classList.add('hidden');
  // The forum is a full page: hide the compendium and any open profile page.
  els.compendiumView?.classList.add('hidden');
  els.profilePage?.classList.add('hidden');
  els.decorationsPreviewPage?.classList.add('hidden');
  els.forumPage.classList.remove('hidden');
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'forum' }, historyMode);
  }
  window.scrollTo?.({ top: 0, behavior: 'instant' });
  await loadForumPosts();
}

export function isForumPageOpen() {
  return Boolean(els.forumPage && !els.forumPage.classList.contains('hidden'));
}

export function closeForumPage({ syncUrl = true } = {}) {
  const wasOpen = isForumPageOpen();
  if (wasOpen) {
    els.forumPage.classList.add('hidden');
    els.compendiumView?.classList.remove('hidden');
  }
  if (syncUrl && wasOpen) {
    syncModalUrl(null, 'replace');
  }
}

export function wireForumEvents({ onOpenProfile = () => {}, onSelectMini = () => {} } = {}) {
  onOpenProfileCb = onOpenProfile;
  onSelectMiniCb = onSelectMini;
  populateForumSelects();

  els.forumOpenBtn?.addEventListener('click', () => openForumPage());
  els.forumCloseBtn?.addEventListener('click', () => closeForumPage());
  els.forumRefreshBtn?.addEventListener('click', loadForumPosts);
  els.forumShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'forum' }, t('forum.shareLabel'));
  });
  els.forumNewToggleBtn?.addEventListener('click', () => {
    populateForumSelects();
    forumFormOpen = !forumFormOpen;
    renderForumPage();
  });

  els.forumFilterCategory?.addEventListener('change', renderForumPage);
  els.forumSearchInput?.addEventListener('input', renderForumPage);

  els.forumCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.forumFormError?.classList.add('hidden');
    const check = validateForumPostInput({
      category: els.forumCategoryInput?.value || 'painting',
      title: els.forumTitleInput?.value || '',
      body: els.forumBodyInput?.value || '',
      miniature_id: els.forumMiniSelect?.value || '',
    });
    if (!check.valid) {
      if (els.forumFormError) {
        els.forumFormError.textContent = check.error;
        els.forumFormError.classList.remove('hidden');
      }
      return;
    }

    if (els.forumCreateSubmitBtn) els.forumCreateSubmitBtn.disabled = true;
    try {
      const created = await store.createForumPost(check.value);
      els.forumCreateForm.reset();
      forumFormOpen = false;
      showToast(t('forum.createdToast', { title: created.title }));
      await loadForumPosts();
    } catch (err) {
      if (els.forumFormError) {
        els.forumFormError.textContent = err?.message || t('forum.saveFailed');
        els.forumFormError.classList.remove('hidden');
      }
    } finally {
      if (els.forumCreateSubmitBtn) els.forumCreateSubmitBtn.disabled = false;
    }
  });
}
