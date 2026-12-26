import { CONFIG } from '../config.js';
import {
  canContribute,
  displayNameFromUser,
  getEmailConfirmationState,
  isAdmin,
  validateContactEmail,
  validatePasswordChange,
  validateUsername,
} from '../filters.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { cleanAuthCallbackUrl, els, showToast, state, store, syncModalUrl } from '../state.js';
import { refreshLoans } from './loans.js';

function showLoginNotice(message, resendEmail = '') {
  state.pendingConfirmEmail = resendEmail || '';
  els.loginNoticeText.textContent = message;
  els.loginNoticeActions.classList.toggle('hidden', !state.pendingConfirmEmail);
  els.loginNotice.classList.remove('hidden');
}

function hideLoginNotice() {
  state.pendingConfirmEmail = '';
  els.loginNoticeText.textContent = '';
  els.loginNoticeActions.classList.add('hidden');
  els.loginNotice.classList.add('hidden');
}

function setAuthMode(mode, { keepNotice = false } = {}) {
  state.authMode = mode === 'signup' ? 'signup' : mode === 'forgot' ? 'forgot' : 'signin';
  const isSignUp = state.authMode === 'signup';
  const isForgot = state.authMode === 'forgot';
  const isSignIn = state.authMode === 'signin';

  els.loginModalTitle.textContent = isForgot ? 'Reset Password' : 'Contributor Access';
  els.loginTabs.classList.toggle('hidden', isForgot);
  els.tabSignInBtn.classList.toggle('active', isSignIn);
  els.tabSignInBtn.setAttribute('aria-selected', String(isSignIn));
  els.tabSignUpBtn.classList.toggle('active', isSignUp);
  els.tabSignUpBtn.setAttribute('aria-selected', String(isSignUp));

  els.loginUsernameLabel.textContent = isSignUp ? 'Username' : 'Username or Email';
  els.loginUsername.placeholder = isSignUp ? 'e.g. alex' : 'e.g. mavis or you@example.com';

  els.loginEmailWrap.classList.toggle('hidden', !isSignUp);
  els.loginEmail.required = isSignUp;

  els.loginPasswordWrap.classList.toggle('hidden', isForgot);
  els.loginPassword.required = !isForgot;
  els.loginPassword.autocomplete = isSignUp ? 'new-password' : 'current-password';
  els.forgotPasswordBtn.classList.toggle('hidden', !isSignIn);

  els.loginPasswordConfirmWrap.classList.toggle('hidden', !isSignUp);
  els.loginPasswordConfirm.required = isSignUp;

  els.signUpNote.classList.toggle('hidden', !isSignUp);
  els.forgotNote.classList.toggle('hidden', !isForgot);
  els.loginDemoHint.classList.toggle('hidden', !isSignIn || store.mode !== 'demo');

  els.forgotBackBtn.classList.toggle('hidden', !isForgot);
  els.loginCancelBtn.classList.toggle('hidden', isForgot);
  els.loginSubmitBtn.textContent = isForgot
    ? 'Send Reset Link'
    : isSignUp
      ? 'Create Account'
      : 'Sign In';

  els.loginError.classList.add('hidden');
  els.loginError.textContent = '';
  if (!keepNotice) {
    hideLoginNotice();
  }
}

export function openLoginModal() {
  els.loginForm.reset();
  setAuthMode('signin');
  els.loginModal.classList.remove('hidden');
  activateModal(els.loginModal, { initialFocusEl: els.loginUsername });
}

export function closeLoginModal() {
  hideLoginNotice();
  if (!els.loginModal.classList.contains('hidden')) {
    els.loginModal.classList.add('hidden');
    deactivateModal(els.loginModal);
  }
  if (!state.user && state.pendingModalRoute) {
    state.pendingModalRoute = null;
    syncModalUrl(null, 'replace');
  }
}

function clearAccountErrors() {
  els.accountUsernameError.classList.add('hidden');
  els.accountUsernameError.textContent = '';
  els.accountEmailError.classList.add('hidden');
  els.accountEmailError.textContent = '';
  els.accountNotificationsError.classList.add('hidden');
  els.accountNotificationsError.textContent = '';
  els.accountPasswordError.classList.add('hidden');
  els.accountPasswordError.textContent = '';
}

export function renderAccountModal() {
  const profile = state.profile;
  const displayName = profile?.username || displayNameFromUser(state.user) || 'Adventurer';
  const roleLabel = isAdmin(profile)
    ? 'Admin'
    : canContribute(profile)
      ? 'Approved Contributor'
      : 'Pending Approval';
  els.accountSubtitle.textContent = `${displayName} • ${roleLabel}`;
  els.accountUsernameInput.value = profile?.username || displayName;

  const emailState = getEmailConfirmationState(profile, CONFIG.USERNAME_EMAIL_DOMAIN);
  els.accountEmailStatus.classList.remove('registered', 'pending', 'unconfirmed');

  if (emailState.status === 'confirmed') {
    els.accountEmailStatus.textContent = 'Confirmed';
    els.accountEmailStatus.classList.add('registered');
    els.accountEmailInput.value = emailState.confirmedEmail;
    els.accountEmailHint.textContent =
      'Password recovery and email notifications are active for this address.';
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = 'Change Email';
  } else if (emailState.status === 'pending') {
    els.accountEmailStatus.textContent = 'Pending Confirmation';
    els.accountEmailStatus.classList.add('pending');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent = emailState.confirmedEmail
      ? `Current confirmed email (${emailState.confirmedEmail}) remains active until you confirm the new address.`
      : 'Check your inbox and click the confirmation link to activate password recovery and notifications.';
    els.accountEmailPendingText.textContent = `Awaiting confirmation for ${emailState.pendingEmail}.`;
    els.accountEmailPendingBox.classList.remove('hidden');
    els.accountEmailSubmitBtn.textContent = 'Update Pending Email';
  } else {
    els.accountEmailStatus.textContent = 'Not Confirmed';
    els.accountEmailStatus.classList.add('unconfirmed');
    els.accountEmailInput.value = emailState.draftEmail;
    els.accountEmailHint.textContent =
      'Confirm a real email address to unlock password reset and email notifications.';
    els.accountEmailPendingBox.classList.add('hidden');
    els.accountEmailPendingText.textContent = '';
    els.accountEmailSubmitBtn.textContent = 'Send Confirmation Link';
  }

  const admin = isAdmin(profile);
  els.notifyBorrowRequests.checked = profile?.notify_borrow_requests !== false;
  els.notifyAdminApprovals.checked = profile?.notify_admin_approvals !== false;
  els.notifyAdminApprovalsWrap.classList.toggle('hidden', !admin);
  els.notifyBorrowRequests.disabled = !emailState.canReceiveNotifications;
  els.notifyAdminApprovals.disabled = !admin || !emailState.canReceiveNotifications;
  els.accountNotificationsSubmitBtn.disabled = !emailState.canReceiveNotifications;
  els.accountNotificationsHint.classList.toggle('hidden', emailState.canReceiveNotifications);
}

export function openAccountModal({ historyMode = 'push' } = {}) {
  if (!state.user) return;
  clearAccountErrors();
  els.accountPasswordForm.reset();
  renderAccountModal();
  els.accountModal.classList.remove('hidden');
  activateModal(els.accountModal, { initialFocusEl: els.accountUsernameInput });
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'account' }, historyMode);
  }
}

export function closeAccountModal({ syncUrl = true } = {}) {
  if (!els.accountModal.classList.contains('hidden')) {
    els.accountModal.classList.add('hidden');
    deactivateModal(els.accountModal);
  }
  clearAccountErrors();
  els.accountPasswordForm.reset();
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function openRecoveryModal() {
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
  els.recoveryModal.classList.remove('hidden');
  activateModal(els.recoveryModal, { initialFocusEl: els.recoveryNewPassword });
}

export function closeRecoveryModal() {
  if (!els.recoveryModal.classList.contains('hidden')) {
    els.recoveryModal.classList.add('hidden');
    deactivateModal(els.recoveryModal);
  }
  els.recoveryForm.reset();
  els.recoveryError.classList.add('hidden');
  els.recoveryError.textContent = '';
}

export function wireAccountEvents({ onRender = () => {} } = {}) {
  els.checkApprovalBtn.addEventListener('click', async () => {
    els.checkApprovalBtn.disabled = true;
    try {
      const refreshed = await store.refreshProfile();
      if (canContribute(refreshed)) {
        showToast('Access approved! You can now add miniatures.');
      } else if (refreshed?.error) {
        showToast(refreshed.error, true);
      } else {
        showToast('Still pending admin approval.');
      }
    } catch (err) {
      showToast(err?.message || 'Could not check status.', true);
    } finally {
      els.checkApprovalBtn.disabled = false;
    }
  });

  // Auth & Sign-Up Modal
  els.loginOpenBtn.addEventListener('click', openLoginModal);
  els.loginCloseBtn.addEventListener('click', closeLoginModal);
  els.loginCancelBtn.addEventListener('click', closeLoginModal);
  els.loginModal.addEventListener('click', (e) => {
    if (e.target === els.loginModal) closeLoginModal();
  });
  els.tabSignInBtn.addEventListener('click', () => setAuthMode('signin'));
  els.tabSignUpBtn.addEventListener('click', () => setAuthMode('signup'));
  els.forgotPasswordBtn.addEventListener('click', () => {
    setAuthMode('forgot');
    els.loginUsername.focus();
  });
  els.forgotBackBtn.addEventListener('click', () => {
    setAuthMode('signin');
    els.loginUsername.focus();
  });

  els.loginResendBtn.addEventListener('click', async () => {
    if (!state.pendingConfirmEmail) return;
    els.loginResendBtn.disabled = true;
    els.loginResendBtn.textContent = 'Sending...';
    try {
      await store.resendSignupConfirmation(state.pendingConfirmEmail);
      showToast(`Confirmation email resent to ${state.pendingConfirmEmail}.`);
    } catch (err) {
      els.loginError.textContent = err?.message || 'Could not resend confirmation email.';
      els.loginError.classList.remove('hidden');
    } finally {
      els.loginResendBtn.disabled = false;
      els.loginResendBtn.textContent = 'Resend Confirmation Email';
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await store.signOut();
    showToast('Signed out.');
  });

  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.loginError.classList.add('hidden');
    hideLoginNotice();

    const mode = state.authMode;
    const isSignUp = mode === 'signup';
    const isForgot = mode === 'forgot';
    const username = els.loginUsername.value.trim();
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;

    if (isSignUp) {
      const userCheck = validateUsername(username);
      if (!userCheck.valid) {
        els.loginError.textContent = userCheck.error;
        els.loginError.classList.remove('hidden');
        return;
      }
      const emailCheck = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!emailCheck.valid) {
        els.loginError.textContent = emailCheck.error;
        els.loginError.classList.remove('hidden');
        return;
      }
      if (password.length < 6) {
        els.loginError.textContent = 'Password must be at least 6 characters.';
        els.loginError.classList.remove('hidden');
        return;
      }
      if (password !== els.loginPasswordConfirm.value) {
        els.loginError.textContent = 'Passwords do not match.';
        els.loginError.classList.remove('hidden');
        return;
      }
    }

    els.loginSubmitBtn.disabled = true;
    els.loginSubmitBtn.textContent = isForgot
      ? 'Sending...'
      : isSignUp
        ? 'Creating...'
        : 'Signing in...';

    try {
      if (isForgot) {
        await store.requestPasswordReset(username);
        showLoginNotice('Password reset link sent! Check your email inbox (and spam folder).');
        showToast('Password reset link sent!');
      } else if (isSignUp) {
        const res = await store.signUp(username, email, password);
        if (res.needsEmailConfirmation) {
          setAuthMode('signin', { keepNotice: true });
          showLoginNotice(
            `Account created! We sent a confirmation link to ${res.email}. Confirm your email, then sign in while an admin approves your account.`,
            res.email
          );
          showToast('Confirmation email sent!');
        } else {
          closeLoginModal();
          if (canContribute(res.profile)) {
            showToast('Admin account created and approved!');
          } else {
            showToast('Access requested! An admin can now approve your account.');
          }
        }
      } else {
        const res = await store.signIn(username, password);
        closeLoginModal();
        if (canContribute(res.profile)) {
          showToast('Welcome back!');
        } else {
          showToast('Signed in (pending admin approval).');
        }
      }
    } catch (err) {
      if (err?.isEmailNotConfirmed && err?.unconfirmedEmail) {
        els.loginError.textContent = 'Please confirm your email address before signing in.';
        els.loginError.classList.remove('hidden');
        showLoginNotice(`Confirmation pending for ${err.unconfirmedEmail}.`, err.unconfirmedEmail);
      } else {
        els.loginError.textContent = err?.message || 'Authentication failed.';
        els.loginError.classList.remove('hidden');
      }
    } finally {
      els.loginSubmitBtn.disabled = false;
      els.loginSubmitBtn.textContent =
        state.authMode === 'forgot'
          ? 'Send Reset Link'
          : state.authMode === 'signup'
            ? 'Create Account'
            : 'Sign In';
    }
  });

  // Account Settings modal
  els.accountOpenBtn.addEventListener('click', () => openAccountModal());
  els.accountCloseBtn.addEventListener('click', () => closeAccountModal());
  els.accountModal.addEventListener('click', (e) => {
    if (e.target === els.accountModal) closeAccountModal();
  });

  els.accountUsernameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountUsernameError.classList.add('hidden');
    const check = validateUsername(els.accountUsernameInput.value);
    if (!check.valid) {
      els.accountUsernameError.textContent = check.error;
      els.accountUsernameError.classList.remove('hidden');
      return;
    }

    const oldUsername = state.profile?.username || '';
    els.accountUsernameSubmitBtn.disabled = true;
    els.accountUsernameSubmitBtn.textContent = 'Saving...';
    try {
      await store.updateUsername(check.value);
      if (oldUsername) {
        const oldLower = oldUsername.trim().toLowerCase();
        state.filters.owners = state.filters.owners.map((owner) =>
          String(owner).trim().toLowerCase() === oldLower ? check.value : owner
        );
      }
      state.miniatures = await store.listMiniatures();
      await refreshLoans();
      onRender();
      renderAccountModal();
      showToast('Username updated!');
    } catch (err) {
      els.accountUsernameError.textContent = err?.message || 'Could not update username.';
      els.accountUsernameError.classList.remove('hidden');
    } finally {
      els.accountUsernameSubmitBtn.disabled = false;
      els.accountUsernameSubmitBtn.textContent = 'Save Username';
    }
  });

  els.accountEmailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountEmailError.classList.add('hidden');
    const check = validateContactEmail(els.accountEmailInput.value, CONFIG.USERNAME_EMAIL_DOMAIN);
    if (!check.valid) {
      els.accountEmailError.textContent = check.error;
      els.accountEmailError.classList.remove('hidden');
      return;
    }

    els.accountEmailSubmitBtn.disabled = true;
    els.accountEmailSubmitBtn.textContent = 'Sending...';
    try {
      const res = await store.updateContactEmail(check.value);
      renderAccountModal();
      showToast(
        res?.needsConfirmation
          ? `Confirmation link sent to ${check.value}! Check your inbox to verify.`
          : 'Email address confirmed!'
      );
    } catch (err) {
      els.accountEmailError.textContent = err?.message || 'Could not update email address.';
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailSubmitBtn.disabled = false;
      renderAccountModal();
    }
  });

  els.accountEmailResendBtn.addEventListener('click', async () => {
    const emailState = getEmailConfirmationState(state.profile, CONFIG.USERNAME_EMAIL_DOMAIN);
    if (!emailState.pendingEmail) return;
    els.accountEmailError.classList.add('hidden');
    els.accountEmailResendBtn.disabled = true;
    els.accountEmailResendBtn.textContent = 'Sending...';
    try {
      if (emailState.isEmailChange) {
        await store.resendEmailChangeConfirmation(emailState.pendingEmail);
      } else {
        await store.resendSignupConfirmation(emailState.pendingEmail);
      }
      showToast(`Confirmation email resent to ${emailState.pendingEmail}.`);
    } catch (err) {
      els.accountEmailError.textContent = err?.message || 'Could not resend confirmation email.';
      els.accountEmailError.classList.remove('hidden');
    } finally {
      els.accountEmailResendBtn.disabled = false;
      els.accountEmailResendBtn.textContent = 'Resend Confirmation';
    }
  });

  els.accountNotificationsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountNotificationsError.classList.add('hidden');
    els.accountNotificationsSubmitBtn.disabled = true;
    els.accountNotificationsSubmitBtn.textContent = 'Saving...';
    try {
      await store.updateNotificationPreferences({
        notify_borrow_requests: els.notifyBorrowRequests.checked,
        notify_admin_approvals: isAdmin(state.profile) ? els.notifyAdminApprovals.checked : null,
      });
      renderAccountModal();
      showToast('Notification preferences saved!');
    } catch (err) {
      els.accountNotificationsError.textContent =
        err?.message || 'Could not save notification preferences.';
      els.accountNotificationsError.classList.remove('hidden');
    } finally {
      els.accountNotificationsSubmitBtn.disabled = false;
      els.accountNotificationsSubmitBtn.textContent = 'Save Preferences';
    }
  });

  // Password Recovery modal
  els.recoveryCloseBtn.addEventListener('click', closeRecoveryModal);
  els.recoveryCancelBtn.addEventListener('click', closeRecoveryModal);
  els.recoveryModal.addEventListener('click', (e) => {
    if (e.target === els.recoveryModal) closeRecoveryModal();
  });
  els.recoveryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.recoveryError.classList.add('hidden');
    const check = validatePasswordChange(
      els.recoveryNewPassword.value,
      els.recoveryConfirmPassword.value
    );
    if (!check.valid) {
      els.recoveryError.textContent = check.error;
      els.recoveryError.classList.remove('hidden');
      return;
    }

    els.recoverySubmitBtn.disabled = true;
    els.recoverySubmitBtn.textContent = 'Saving...';
    try {
      await store.updatePassword(els.recoveryNewPassword.value);
      closeRecoveryModal();
      cleanAuthCallbackUrl();
      showToast('Password updated! You are now signed in.');
    } catch (err) {
      els.recoveryError.textContent = err?.message || 'Could not update password.';
      els.recoveryError.classList.remove('hidden');
    } finally {
      els.recoverySubmitBtn.disabled = false;
      els.recoverySubmitBtn.textContent = 'Save New Password';
    }
  });

  els.accountPasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.accountPasswordError.classList.add('hidden');
    const check = validatePasswordChange(
      els.accountNewPassword.value,
      els.accountConfirmPassword.value
    );
    if (!check.valid) {
      els.accountPasswordError.textContent = check.error;
      els.accountPasswordError.classList.remove('hidden');
      return;
    }

    els.accountPasswordSubmitBtn.disabled = true;
    els.accountPasswordSubmitBtn.textContent = 'Updating...';
    try {
      await store.updatePassword(els.accountNewPassword.value);
      els.accountPasswordForm.reset();
      showToast('Password updated!');
    } catch (err) {
      els.accountPasswordError.textContent = err?.message || 'Could not update password.';
      els.accountPasswordError.classList.remove('hidden');
    } finally {
      els.accountPasswordSubmitBtn.disabled = false;
      els.accountPasswordSubmitBtn.textContent = 'Update Password';
    }
  });
}
