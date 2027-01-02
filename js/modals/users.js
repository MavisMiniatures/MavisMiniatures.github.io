import { CONFIG } from '../config.js';
import {
  getEmailConfirmationState,
  getRegisteredEmail,
  getUserRole,
  isAdmin,
  isModerator,
  sortProfilesForAdmin,
} from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { els, showToast, state, store, syncModalUrl } from '../state.js';
import { renderUsernameWithSymbol } from '../username-symbols.js';

const USERS_SEARCH_DEBOUNCE_MS = 200;

let lastLoadedProfiles = null;
let usersSearchQuery = '';
let usersPage = 1;
let usersTotalPages = 1;
let usersTotalCount = 0;
let usersSearchTimer = null;
let usersRequestSeq = 0;

function cancelUsersSearchTimer() {
  if (usersSearchTimer !== null) {
    clearTimeout(usersSearchTimer);
    usersSearchTimer = null;
  }
}

export function renderManageUsersButton() {
  els.manageUsersBtn.replaceChildren();
  const label = document.createElement('span');
  label.textContent = t('header.users');
  els.manageUsersBtn.appendChild(label);

  if (state.pendingCount > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(state.pendingCount);
    els.manageUsersBtn.appendChild(pill);
  }

  if (els.communityPendingBadge) {
    const showBadge = isModerator(state.profile) && state.pendingCount > 0;
    els.communityPendingBadge.textContent = showBadge ? String(state.pendingCount) : '';
    els.communityPendingBadge.classList.toggle('hidden', !showBadge);
  }
}

export async function refreshPendingCount() {
  if (!isModerator(state.profile)) {
    state.pendingCount = 0;
    return;
  }
  try {
    state.pendingCount = await store.countPendingProfiles();
    renderManageUsersButton();
  } catch {
    // Non-fatal if profile count cannot load yet
  }
}

function renderUsersSummary() {
  if (!els.usersSummary) return;
  if (usersTotalCount === 0) {
    els.usersSummary.textContent = '';
    return;
  }
  if (usersTotalPages > 1) {
    const start = (usersPage - 1) * CONFIG.USERS_PAGE_SIZE + 1;
    const end = Math.min(usersTotalCount, usersPage * CONFIG.USERS_PAGE_SIZE);
    els.usersSummary.textContent = t('users.summaryPaged', {
      start,
      end,
      total: usersTotalCount,
      page: usersPage,
      totalPages: usersTotalPages,
    });
  } else {
    els.usersSummary.textContent = t('users.summaryCount', { total: usersTotalCount });
  }
}

function renderUsersPagination() {
  if (!els.usersPagination) return;
  els.usersPagination.replaceChildren();
  if (usersTotalPages <= 1) {
    els.usersPagination.classList.add('hidden');
    return;
  }
  els.usersPagination.classList.remove('hidden');

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'pagination-btn';
  prevBtn.textContent = t('gallery.prevPage');
  prevBtn.setAttribute('aria-label', t('gallery.prevPageAria'));
  prevBtn.disabled = usersPage <= 1;
  prevBtn.addEventListener('click', () => {
    if (usersPage <= 1) return;
    usersPage -= 1;
    loadAndRenderUsers();
  });

  const info = document.createElement('span');
  info.className = 'modal-pagination-summary';
  info.textContent = `${usersPage} / ${usersTotalPages}`;

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'pagination-btn';
  nextBtn.textContent = t('gallery.nextPage');
  nextBtn.setAttribute('aria-label', t('gallery.nextPageAria'));
  nextBtn.disabled = usersPage >= usersTotalPages;
  nextBtn.addEventListener('click', () => {
    if (usersPage >= usersTotalPages) return;
    usersPage += 1;
    loadAndRenderUsers();
  });

  els.usersPagination.appendChild(prevBtn);
  els.usersPagination.appendChild(info);
  els.usersPagination.appendChild(nextBtn);
}

function renderUsersList(profiles) {
  els.usersList.replaceChildren();
  if (profiles.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = usersSearchQuery.trim() ? t('users.emptySearch') : t('users.empty');
    els.usersList.appendChild(empty);
    return;
  }

  const currentUserId = state.user?.id;

  for (const profile of profiles) {
    const row = document.createElement('div');
    row.className = 'user-row';

    const meta = document.createElement('div');
    meta.className = 'user-meta';

    const nameLine = document.createElement('div');
    nameLine.className = 'user-name-line';

    const nameEl = document.createElement('span');
    renderUsernameWithSymbol(nameEl, profile.username, {
      contributorsByName: state.contributorsByName,
      currentProfile: state.profile,
      explicitProfile: profile,
      miniatures: state.miniatures,
    });
    nameLine.appendChild(nameEl);

    const role = getUserRole(profile);
    if (role === 'admin') {
      const adminPill = document.createElement('span');
      adminPill.className = 'status-pill admin';
      adminPill.textContent = t('users.roleSuperAdmin');
      nameLine.appendChild(adminPill);
    } else if (role === 'community_admin') {
      const modPill = document.createElement('span');
      modPill.className = 'status-pill moderator';
      modPill.textContent = t('users.roleModerator');
      nameLine.appendChild(modPill);
    }

    if (profile.is_blocked) {
      const blockedPill = document.createElement('span');
      blockedPill.className = 'status-pill blocked';
      blockedPill.textContent = t('users.statusBlocked');
      nameLine.appendChild(blockedPill);
    }

    const statusPill = document.createElement('span');
    statusPill.className = profile.approved ? 'status-pill approved' : 'status-pill pending';
    statusPill.textContent = profile.approved
      ? t('users.statusApproved')
      : t('users.statusPending');
    nameLine.appendChild(statusPill);

    const emailState = getEmailConfirmationState(profile, CONFIG.USERNAME_EMAIL_DOMAIN);
    const emailPill = document.createElement('span');
    if (emailState.confirmedEmail) {
      emailPill.className = 'status-pill approved';
      emailPill.textContent = t('users.emailConfirmed');
    } else if (emailState.pendingEmail) {
      emailPill.className = 'status-pill email-pending';
      emailPill.textContent = t('users.emailPending');
    } else {
      emailPill.className = 'status-pill unconfirmed';
      emailPill.textContent = t('users.emailNone');
    }
    nameLine.appendChild(emailPill);

    meta.appendChild(nameLine);

    const sub = document.createElement('span');
    sub.className = 'user-sub';
    sub.textContent =
      emailState.confirmedEmail ||
      emailState.pendingEmail ||
      getRegisteredEmail(profile, CONFIG.USERNAME_EMAIL_DOMAIN) ||
      profile.email ||
      profile.id;
    meta.appendChild(sub);

    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    const currentIsSuperAdmin = isAdmin(state.profile);
    const targetIsSuperAdmin = role === 'admin';
    if (profile.id === currentUserId) {
      const selfTag = document.createElement('span');
      selfTag.className = 'user-sub';
      selfTag.textContent = t('users.you');
      actions.appendChild(selfTag);
    } else if (targetIsSuperAdmin && !currentIsSuperAdmin) {
      const protectedTag = document.createElement('span');
      protectedTag.className = 'user-sub';
      protectedTag.textContent = t('users.roleSuperAdmin');
      actions.appendChild(protectedTag);
    } else {
      if (currentIsSuperAdmin) {
        const roleSelect = document.createElement('select');
        roleSelect.className = 'select role-select';
        roleSelect.setAttribute(
          'aria-label',
          t('users.roleSelectAria', { username: profile.username })
        );
        for (const [val, labelKey] of [
          ['contributor', 'users.roleContributor'],
          ['community_admin', 'users.roleModerator'],
          ['admin', 'users.roleSuperAdmin'],
        ]) {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = t(labelKey);
          roleSelect.appendChild(opt);
        }
        roleSelect.value = role;
        roleSelect.addEventListener('change', async () => {
          roleSelect.disabled = true;
          try {
            await store.moderateUser(profile.id, { role: roleSelect.value });
            showToast(t('users.roleUpdatedToast', { username: profile.username }));
            await loadAndRenderUsers();
          } catch (err) {
            showToast(err?.message || t('users.updateFailed'), true);
            roleSelect.value = role;
            roleSelect.disabled = false;
          }
        });
        actions.appendChild(roleSelect);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = profile.approved ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
      btn.textContent = profile.approved ? t('users.revoke') : t('users.approve');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await store.moderateUser(profile.id, { approved: !profile.approved });
          showToast(
            profile.approved
              ? t('users.revokedToast', { username: profile.username })
              : t('users.approvedToast', { username: profile.username })
          );
          await loadAndRenderUsers();
        } catch (err) {
          showToast(err?.message || t('users.updateFailed'), true);
          btn.disabled = false;
        }
      });
      actions.appendChild(btn);

      const blockBtn = document.createElement('button');
      blockBtn.type = 'button';
      blockBtn.className = profile.is_blocked
        ? 'btn btn-secondary btn-sm'
        : 'btn btn-danger btn-sm';
      blockBtn.textContent = profile.is_blocked ? t('users.unblockBtn') : t('users.blockBtn');
      blockBtn.addEventListener('click', async () => {
        let reason = null;
        if (!profile.is_blocked) {
          reason = window.prompt(t('users.blockReasonPrompt', { username: profile.username }), '');
          if (reason === null) return;
        }
        blockBtn.disabled = true;
        try {
          await store.moderateUser(profile.id, {
            is_blocked: !profile.is_blocked,
            blocked_reason: reason,
          });
          showToast(
            profile.is_blocked
              ? t('users.unblockedToast', { username: profile.username })
              : t('users.blockedToast', { username: profile.username })
          );
          await loadAndRenderUsers();
        } catch (err) {
          showToast(err?.message || t('users.updateFailed'), true);
          blockBtn.disabled = false;
        }
      });
      actions.appendChild(blockBtn);
    }
    row.appendChild(actions);

    els.usersList.appendChild(row);
  }
}

export function refreshUsersModalLanguage() {
  if (els.usersModal.classList.contains('hidden')) return;
  renderUsersSummary();
  renderUsersPagination();
  if (Array.isArray(lastLoadedProfiles)) {
    renderUsersList(lastLoadedProfiles);
  }
}

export async function loadAndRenderUsers() {
  const seq = ++usersRequestSeq;
  els.usersError.classList.add('hidden');
  els.usersList.replaceChildren();

  const loading = document.createElement('p');
  loading.className = 'upload-hint';
  loading.textContent = t('users.loading');
  els.usersList.appendChild(loading);

  try {
    const [result, pendingCount] = await Promise.all([
      store.listProfiles({
        query: usersSearchQuery,
        page: usersPage,
        pageSize: CONFIG.USERS_PAGE_SIZE,
      }),
      store.countPendingProfiles(),
    ]);
    if (seq !== usersRequestSeq) return;

    const totalPages = Math.max(1, result.totalPages || 1);
    if (usersPage > totalPages) {
      usersPage = totalPages;
      await loadAndRenderUsers();
      return;
    }

    const profiles = sortProfilesForAdmin(result.profiles || []);
    lastLoadedProfiles = profiles;
    usersTotalCount = result.totalCount ?? profiles.length;
    usersTotalPages = totalPages;
    state.pendingCount = pendingCount;
    renderManageUsersButton();
    renderUsersSummary();
    renderUsersList(profiles);
    renderUsersPagination();
  } catch (err) {
    if (seq !== usersRequestSeq) return;
    els.usersList.replaceChildren();
    els.usersPagination?.classList.add('hidden');
    els.usersError.textContent = err?.message || t('users.loadFailed');
    els.usersError.classList.remove('hidden');
  }
}

export async function openUsersModal({ historyMode = 'push' } = {}) {
  if (!isModerator(state.profile)) return;
  cancelUsersSearchTimer();
  usersSearchQuery = '';
  usersPage = 1;
  if (els.usersSearchInput) {
    els.usersSearchInput.value = '';
  }
  els.usersModal.classList.remove('hidden');
  activateModal(els.usersModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'users' }, historyMode);
  }
  await loadAndRenderUsers();
}

export function closeUsersModal({ syncUrl = true } = {}) {
  cancelUsersSearchTimer();
  if (!els.usersModal.classList.contains('hidden')) {
    els.usersModal.classList.add('hidden');
    deactivateModal(els.usersModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireUsersEvents() {
  els.manageUsersBtn.addEventListener('click', () => openUsersModal());
  els.usersRefreshBtn.addEventListener('click', loadAndRenderUsers);
  els.usersCloseBtn.addEventListener('click', () => closeUsersModal());
  els.usersModal.addEventListener('click', (e) => {
    if (e.target === els.usersModal) closeUsersModal();
  });

  if (els.usersSearchInput) {
    els.usersSearchInput.addEventListener('input', (e) => {
      usersSearchQuery = e.target.value;
      usersPage = 1;
      cancelUsersSearchTimer();
      usersSearchTimer = setTimeout(() => {
        usersSearchTimer = null;
        loadAndRenderUsers();
      }, USERS_SEARCH_DEBOUNCE_MS);
    });

    els.usersSearchInput.addEventListener('search', (e) => {
      usersSearchQuery = e.target.value;
      usersPage = 1;
      cancelUsersSearchTimer();
      loadAndRenderUsers();
    });
  }
}
