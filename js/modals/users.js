import { CONFIG } from '../config.js';
import {
  getEmailConfirmationState,
  getRegisteredEmail,
  isAdmin,
  sortProfilesForAdmin,
} from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { els, showToast, state, store, syncModalUrl } from '../state.js';

let lastLoadedProfiles = null;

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
}

export async function refreshPendingCount() {
  if (!isAdmin(state.profile)) {
    state.pendingCount = 0;
    return;
  }
  try {
    const profiles = await store.listProfiles();
    state.pendingCount = profiles.filter((p) => !p.approved).length;
    renderManageUsersButton();
  } catch {
    // Non-fatal if profile list cannot load yet
  }
}

function renderUsersList(profiles) {
  els.usersList.replaceChildren();
  if (profiles.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('users.empty');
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
    nameEl.textContent = profile.username;
    nameLine.appendChild(nameEl);

    if (profile.is_admin) {
      const adminPill = document.createElement('span');
      adminPill.className = 'status-pill admin';
      adminPill.textContent = t('users.roleAdmin');
      nameLine.appendChild(adminPill);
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
    if (profile.id === currentUserId) {
      const selfTag = document.createElement('span');
      selfTag.className = 'user-sub';
      selfTag.textContent = t('users.you');
      actions.appendChild(selfTag);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = profile.approved ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm';
      btn.textContent = profile.approved ? t('users.revoke') : t('users.approve');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await store.setUserApproval(profile.id, !profile.approved);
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
    }
    row.appendChild(actions);

    els.usersList.appendChild(row);
  }
}

export function refreshUsersModalLanguage() {
  if (els.usersModal.classList.contains('hidden')) return;
  if (Array.isArray(lastLoadedProfiles)) {
    renderUsersList(lastLoadedProfiles);
  }
}

export async function loadAndRenderUsers() {
  els.usersError.classList.add('hidden');
  els.usersList.replaceChildren();

  const loading = document.createElement('p');
  loading.className = 'upload-hint';
  loading.textContent = t('users.loading');
  els.usersList.appendChild(loading);

  try {
    const rawProfiles = await store.listProfiles();
    const profiles = sortProfilesForAdmin(rawProfiles);
    lastLoadedProfiles = profiles;
    state.pendingCount = profiles.filter((p) => !p.approved).length;
    renderManageUsersButton();
    renderUsersList(profiles);
  } catch (err) {
    els.usersList.replaceChildren();
    els.usersError.textContent = err?.message || t('users.loadFailed');
    els.usersError.classList.remove('hidden');
  }
}

export async function openUsersModal({ historyMode = 'push' } = {}) {
  if (!isAdmin(state.profile)) return;
  els.usersModal.classList.remove('hidden');
  activateModal(els.usersModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'users' }, historyMode);
  }
  await loadAndRenderUsers();
}

export function closeUsersModal({ syncUrl = true } = {}) {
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
}
