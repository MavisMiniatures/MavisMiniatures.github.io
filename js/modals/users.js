import { CONFIG } from '../config.js';
import {
  buildInviteUrl,
  getEmailConfirmationState,
  getInviteCodeStatus,
  getRegisteredEmail,
  getUserRole,
  isAdmin,
  isModerator,
  sortProfilesForAdmin,
  validateInviteCodeCreateInput,
} from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { copyTextToClipboard, els, showToast, state, store, syncModalUrl } from '../state.js';
import { renderUsernameWithSymbol } from '../username-symbols.js';
import { openConfirmDialog } from './confirm.js';

const USERS_SEARCH_DEBOUNCE_MS = 200;

let onOpenProfileCb = () => {};
let activeUsersTab = 'contributors';
let lastLoadedProfiles = null;
let lastLoadedInvites = null;
let inviteCodesTableMissing = false;
let usersSearchQuery = '';
let usersPage = 1;
let usersTotalPages = 1;
let usersTotalCount = 0;
let usersSearchTimer = null;
let usersRequestSeq = 0;
let invitesRequestSeq = 0;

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

    if (profile.upload_count !== null && profile.upload_count !== undefined) {
      const uploadPill = document.createElement('span');
      uploadPill.className = 'status-pill uploads';
      uploadPill.textContent =
        profile.upload_count === 1
          ? t('users.uploadsCountSingular')
          : t('users.uploadsCountPlural', { count: profile.upload_count });
      nameLine.appendChild(uploadPill);
    }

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

    if (profile.username) {
      const viewProfileBtn = document.createElement('button');
      viewProfileBtn.type = 'button';
      viewProfileBtn.className = 'btn btn-secondary btn-sm';
      viewProfileBtn.textContent = t('users.viewProfileBtn');
      viewProfileBtn.addEventListener('click', () => onOpenProfileCb(profile.username));
      actions.appendChild(viewProfileBtn);
    }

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
      const missingUploadForApproval =
        !profile.approved &&
        profile.upload_count !== null &&
        profile.upload_count !== undefined &&
        profile.upload_count < 1;
      if (missingUploadForApproval) {
        btn.disabled = true;
        btn.title = t('users.approveRequiresUploadHint');
      }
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

function setUsersTab(tab) {
  const superAdmin = isAdmin(state.profile);
  activeUsersTab = superAdmin && tab === 'invites' ? 'invites' : 'contributors';
  const isInvites = superAdmin && activeUsersTab === 'invites';
  els.usersTabs?.classList.toggle('hidden', !superAdmin);
  els.tabUsersContributors?.classList.toggle('active', !isInvites);
  els.tabUsersContributors?.setAttribute('aria-selected', String(!isInvites));
  els.tabUsersInvites?.classList.toggle('active', isInvites);
  els.tabUsersInvites?.setAttribute('aria-selected', String(isInvites));
  els.usersContributorsPanel?.classList.toggle('hidden', isInvites);
  els.usersInvitesPanel?.classList.toggle('hidden', !isInvites);
}

function renderInviteCodesList(codes) {
  if (!els.inviteCodesList) return;
  els.inviteCodesSetupNotice?.classList.toggle('hidden', !inviteCodesTableMissing);
  els.inviteCodesList.replaceChildren();

  if (!Array.isArray(codes) || codes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('users.inviteEmpty');
    els.inviteCodesList.appendChild(empty);
    return;
  }

  for (const invite of codes) {
    const status = getInviteCodeStatus(invite);
    const row = document.createElement('div');
    row.className = 'user-row';

    const meta = document.createElement('div');
    meta.className = 'user-meta';

    const nameLine = document.createElement('div');
    nameLine.className = 'user-name-line';

    const codeEl = document.createElement('code');
    codeEl.className = 'invite-code-pill';
    codeEl.textContent = invite.code;
    nameLine.appendChild(codeEl);

    if (invite.label) {
      const labelEl = document.createElement('strong');
      labelEl.textContent = invite.label;
      nameLine.appendChild(labelEl);
    }

    const statusPill = document.createElement('span');
    if (status === 'active') {
      statusPill.className = 'status-pill approved';
      statusPill.textContent = t('users.inviteStatusActive');
    } else if (status === 'expired') {
      statusPill.className = 'status-pill expired';
      statusPill.textContent = t('users.inviteStatusExpired');
    } else if (status === 'exhausted') {
      statusPill.className = 'status-pill exhausted';
      statusPill.textContent = t('users.inviteStatusExhausted');
    } else {
      statusPill.className = 'status-pill blocked';
      statusPill.textContent = t('users.inviteStatusRevoked');
    }
    nameLine.appendChild(statusPill);
    meta.appendChild(nameLine);

    const sub = document.createElement('span');
    sub.className = 'user-sub';
    const usesText =
      invite.max_uses !== null
        ? t('users.inviteUsesLimited', { used: invite.uses_count, max: invite.max_uses })
        : t('users.inviteUsesUnlimited', { used: invite.uses_count });
    const expiryText = invite.expires_at
      ? t('users.inviteExpiresOn', { date: new Date(invite.expires_at).toLocaleDateString() })
      : t('users.inviteNoExpiry');
    const parts = [usesText, expiryText];
    if (invite.created_by_name) {
      parts.push(t('users.inviteCreatedBy', { name: invite.created_by_name }));
    }
    sub.textContent = parts.join(' • ');
    meta.appendChild(sub);
    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-secondary btn-sm';
    copyBtn.textContent = t('users.inviteCopyLinkBtn');
    copyBtn.addEventListener('click', () => {
      const url = buildInviteUrl(window.location.origin, window.location.pathname, invite.code);
      copyTextToClipboard(url, t('users.inviteLinkCopiedToast', { code: invite.code }));
    });
    actions.appendChild(copyBtn);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = invite.is_active ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
    toggleBtn.textContent = invite.is_active
      ? t('users.inviteRevokeBtn')
      : t('users.inviteReactivateBtn');
    toggleBtn.addEventListener('click', async () => {
      toggleBtn.disabled = true;
      try {
        await store.setInviteCodeActive(invite.id, !invite.is_active);
        showToast(
          invite.is_active
            ? t('users.inviteRevokedToast', { code: invite.code })
            : t('users.inviteReactivatedToast', { code: invite.code })
        );
        await loadAndRenderInviteCodes();
      } catch (err) {
        showToast(err?.message || t('users.updateFailed'), true);
        toggleBtn.disabled = false;
      }
    });
    actions.appendChild(toggleBtn);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger btn-sm';
    deleteBtn.textContent = t('users.inviteDeleteBtn');
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await openConfirmDialog({
        title: t('users.inviteDeleteConfirmTitle'),
        message: t('users.inviteDeleteConfirmMessage', { code: invite.code }),
        confirmLabel: t('users.inviteDeleteBtn'),
        danger: true,
      });
      if (!confirmed) return;
      deleteBtn.disabled = true;
      try {
        await store.deleteInviteCode(invite.id);
        showToast(t('users.inviteDeletedToast', { code: invite.code }));
        await loadAndRenderInviteCodes();
      } catch (err) {
        showToast(err?.message || t('users.updateFailed'), true);
        deleteBtn.disabled = false;
      }
    });
    actions.appendChild(deleteBtn);

    row.appendChild(actions);
    els.inviteCodesList.appendChild(row);
  }
}

export async function loadAndRenderInviteCodes() {
  if (
    !isAdmin(state.profile) ||
    !els.inviteCodesList ||
    typeof store.listInviteCodes !== 'function'
  )
    return;
  const seq = ++invitesRequestSeq;
  els.inviteCreateError?.classList.add('hidden');
  els.inviteCodesList.replaceChildren();
  const loading = document.createElement('p');
  loading.className = 'upload-hint';
  loading.textContent = t('users.inviteLoading');
  els.inviteCodesList.appendChild(loading);

  try {
    const res = await store.listInviteCodes();
    if (seq !== invitesRequestSeq) return;
    inviteCodesTableMissing = Boolean(res?.tableMissing);
    lastLoadedInvites = Array.isArray(res?.codes) ? res.codes : [];
    renderInviteCodesList(lastLoadedInvites);
  } catch (err) {
    if (seq !== invitesRequestSeq) return;
    els.inviteCodesList.replaceChildren();
    if (els.inviteCreateError) {
      els.inviteCreateError.textContent = err?.message || t('users.inviteLoadFailed');
      els.inviteCreateError.classList.remove('hidden');
    }
  }
}

export function refreshUsersModalLanguage() {
  if (els.usersModal.classList.contains('hidden')) return;
  renderUsersSummary();
  renderUsersPagination();
  if (Array.isArray(lastLoadedProfiles)) {
    renderUsersList(lastLoadedProfiles);
  }
  if (Array.isArray(lastLoadedInvites)) {
    renderInviteCodesList(lastLoadedInvites);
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

export async function openUsersModal({ historyMode = 'push', tab = 'contributors' } = {}) {
  if (!isModerator(state.profile)) return;
  cancelUsersSearchTimer();
  usersSearchQuery = '';
  usersPage = 1;
  if (els.usersSearchInput) {
    els.usersSearchInput.value = '';
  }
  els.inviteCreateError?.classList.add('hidden');
  setUsersTab(tab);
  els.usersModal.classList.remove('hidden');
  activateModal(els.usersModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'users' }, historyMode);
  }
  if (activeUsersTab === 'invites') {
    await loadAndRenderInviteCodes();
  } else {
    await loadAndRenderUsers();
  }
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

export function wireUsersEvents({ onOpenProfile = () => {} } = {}) {
  onOpenProfileCb = onOpenProfile;
  els.manageUsersBtn.addEventListener('click', () => openUsersModal());
  els.usersRefreshBtn.addEventListener('click', () => {
    if (activeUsersTab === 'invites') {
      loadAndRenderInviteCodes();
    } else {
      loadAndRenderUsers();
    }
  });
  els.usersCloseBtn.addEventListener('click', () => closeUsersModal());
  els.usersModal.addEventListener('click', (e) => {
    if (e.target === els.usersModal) closeUsersModal();
  });

  els.tabUsersContributors?.addEventListener('click', () => {
    setUsersTab('contributors');
    loadAndRenderUsers();
  });
  els.tabUsersInvites?.addEventListener('click', () => {
    if (!isAdmin(state.profile)) return;
    setUsersTab('invites');
    loadAndRenderInviteCodes();
  });

  els.inviteCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.inviteCreateError?.classList.add('hidden');
    const input = {
      code: els.inviteCodeInput?.value || '',
      label: els.inviteLabelInput?.value || '',
      maxUses: els.inviteMaxUsesInput?.value || '',
      expiresInDays: els.inviteExpiresDaysInput?.value || '',
    };
    const check = validateInviteCodeCreateInput(input);
    if (!check.valid) {
      if (els.inviteCreateError) {
        els.inviteCreateError.textContent = check.error;
        els.inviteCreateError.classList.remove('hidden');
      }
      return;
    }

    if (els.inviteCreateSubmitBtn) {
      els.inviteCreateSubmitBtn.disabled = true;
      els.inviteCreateSubmitBtn.textContent = t('users.inviteCreatingBtn');
    }
    try {
      const created = await store.createInviteCode(input);
      els.inviteCreateForm.reset();
      showToast(t('users.inviteCreatedToast', { code: created.code }));
      await loadAndRenderInviteCodes();
    } catch (err) {
      if (els.inviteCreateError) {
        els.inviteCreateError.textContent = err?.message || t('users.inviteCreateFailed');
        els.inviteCreateError.classList.remove('hidden');
      }
    } finally {
      if (els.inviteCreateSubmitBtn) {
        els.inviteCreateSubmitBtn.disabled = false;
        els.inviteCreateSubmitBtn.textContent = t('users.inviteCreateBtn');
      }
    }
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
