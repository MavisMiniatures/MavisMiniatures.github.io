import { SYSTEMS } from '../config.js';
import {
  canContribute,
  filterGameListings,
  isModerator,
  validateGameListingInput,
} from '../filters.js';
import { renderRichText, t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  copyShareUrl,
  populateSelectOptions,
  els,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { openConfirmDialog } from './confirm.js';
import { createUsernameNode } from '../username-symbols.js';

let lfgListings = [];
let lfgTableMissing = false;
let lfgLoading = false;
let lfgFormOpen = false;
let onOpenProfileCb = () => {};
let onChangedCb = () => {};

function populateLfgSelects() {
  if (els.lfgFilterSystem) {
    populateSelectOptions(els.lfgFilterSystem, SYSTEMS, t('filters.allSystems'));
  }
  if (els.lfgSystemInput) {
    populateSelectOptions(els.lfgSystemInput, SYSTEMS, t('editor.selectSystem'));
  }
}

export async function loadGameListings() {
  if (typeof store.listGameListings !== 'function') return;
  lfgLoading = true;
  els.lfgError?.classList.add('hidden');
  renderLfgModal();
  try {
    const res = await store.listGameListings();
    lfgListings = Array.isArray(res?.listings) ? res.listings : [];
    lfgTableMissing = Boolean(res?.tableMissing);
  } catch (err) {
    if (els.lfgError) {
      els.lfgError.textContent = err?.message || t('lfg.loadFailed');
      els.lfgError.classList.remove('hidden');
    }
  } finally {
    lfgLoading = false;
    renderLfgModal();
  }
}

export function renderLfgModal() {
  if (!els.lfgModal || !els.lfgList) return;
  els.lfgSetupNotice?.classList.toggle('hidden', !lfgTableMissing);

  const contributor = canContribute(state.profile);
  const mod = isModerator(state.profile);
  const currentUserId = state.user?.id || null;

  if (els.lfgPostToggleBtn) {
    els.lfgPostToggleBtn.classList.toggle('hidden', !contributor);
    els.lfgPostToggleBtn.textContent = lfgFormOpen ? t('lfg.hideFormBtn') : t('lfg.postGameBtn');
  }
  els.lfgCreateForm?.classList.toggle('hidden', !(contributor && lfgFormOpen));

  els.lfgList.replaceChildren();
  if (lfgLoading && lfgListings.length === 0) {
    const loading = document.createElement('p');
    loading.className = 'upload-hint';
    loading.textContent = t('lfg.loading');
    els.lfgList.appendChild(loading);
    return;
  }

  const filtered = filterGameListings(lfgListings, {
    system: els.lfgFilterSystem?.value || '',
    mode: els.lfgFilterMode?.value || '',
    openOnly: Boolean(els.lfgFilterOpenOnly?.checked),
    beginnerOnly: Boolean(els.lfgFilterBeginner?.checked),
  });

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('lfg.empty');
    els.lfgList.appendChild(empty);
    return;
  }

  for (const listing of filtered) {
    const card = document.createElement('article');
    card.className = 'lfg-card';

    const header = document.createElement('div');
    header.className = 'lfg-card-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'lfg-card-title';
    title.textContent = listing.title;
    titleWrap.appendChild(title);

    const pills = document.createElement('div');
    pills.className = 'profile-pills-row';

    const statusPill = document.createElement('span');
    statusPill.className =
      listing.status === 'open'
        ? 'status-pill approved'
        : listing.status === 'full'
          ? 'status-pill pending'
          : 'status-pill unconfirmed';
    statusPill.textContent =
      listing.status === 'open'
        ? t('lfg.statusOpen')
        : listing.status === 'full'
          ? t('lfg.statusFull')
          : t('lfg.statusArchived');
    pills.appendChild(statusPill);

    const sysPill = document.createElement('span');
    sysPill.className = 'exchange-pill';
    sysPill.textContent = listing.game_system;
    pills.appendChild(sysPill);

    const fmtPill = document.createElement('span');
    fmtPill.className = 'status-pill unconfirmed';
    fmtPill.textContent =
      listing.play_format === 'campaign' ? t('lfg.formatCampaign') : t('lfg.formatOneShot');
    pills.appendChild(fmtPill);

    const modePill = document.createElement('span');
    modePill.className = 'status-pill unconfirmed';
    modePill.textContent =
      listing.mode === 'online'
        ? t('lfg.modeOnline')
        : listing.mode === 'hybrid'
          ? t('lfg.modeHybrid')
          : t('lfg.modeInPerson');
    pills.appendChild(modePill);

    if (listing.beginner_friendly) {
      const bfPill = document.createElement('span');
      bfPill.className = 'status-pill approved';
      bfPill.textContent = t('lfg.beginnerFriendly');
      pills.appendChild(bfPill);
    }

    titleWrap.appendChild(pills);
    header.appendChild(titleWrap);

    const isHost = Boolean(currentUserId && listing.host_id === currentUserId);
    const signups = Array.isArray(listing.signups) ? listing.signups : [];
    const confirmedCount = signups.filter((s) => s.status === 'confirmed').length;
    const mySignup = currentUserId ? signups.find((s) => s.user_id === currentUserId) : null;

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    if (contributor && !isHost && listing.status === 'open') {
      if (mySignup) {
        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button';
        leaveBtn.className = 'btn btn-secondary btn-sm';
        leaveBtn.textContent = t('lfg.withdrawBtn');
        leaveBtn.addEventListener('click', async () => {
          leaveBtn.disabled = true;
          try {
            await store.leaveGameListing(listing.id);
            showToast(t('lfg.leftToast', { title: listing.title }));
            await loadGameListings();
          } catch (err) {
            showToast(err?.message || t('lfg.saveFailed'), true);
            leaveBtn.disabled = false;
          }
        });
        actions.appendChild(leaveBtn);
      } else {
        const joinBtn = document.createElement('button');
        joinBtn.type = 'button';
        joinBtn.className = 'btn btn-primary btn-sm';
        joinBtn.textContent = t('lfg.joinBtn');
        joinBtn.addEventListener('click', async () => {
          const note = window.prompt(t('lfg.notePrompt'), '');
          if (note === null) return;
          joinBtn.disabled = true;
          try {
            await store.joinGameListing(listing.id, note);
            showToast(t('lfg.joinedToast', { title: listing.title }));
            await loadGameListings();
          } catch (err) {
            showToast(err?.message || t('lfg.saveFailed'), true);
            joinBtn.disabled = false;
          }
        });
        actions.appendChild(joinBtn);
      }
    }

    if (isHost || mod) {
      const nextStatus = listing.status === 'open' ? 'full' : 'open';
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-secondary btn-sm';
      toggleBtn.textContent = listing.status === 'open' ? t('lfg.markFull') : t('lfg.reopen');
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try {
          await store.updateGameListingStatus(listing.id, nextStatus);
          showToast(t('lfg.updatedToast'));
          await loadGameListings();
        } catch (err) {
          showToast(err?.message || t('lfg.saveFailed'), true);
          toggleBtn.disabled = false;
        }
      });
      actions.appendChild(toggleBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = t('common.delete');
      delBtn.addEventListener('click', async () => {
        const confirmed = await openConfirmDialog({
          title: t('lfg.deleteConfirmTitle'),
          message: t('lfg.deleteConfirmMessage', { title: listing.title }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('lfg.deleteKeepLabel'),
          danger: true,
        });
        if (!confirmed) return;
        delBtn.disabled = true;
        try {
          await store.deleteGameListing(listing.id);
          onChangedCb();
          showToast(t('lfg.deletedToast', { title: listing.title }));
          await loadGameListings();
        } catch (err) {
          showToast(err?.message || t('lfg.saveFailed'), true);
          delBtn.disabled = false;
        }
      });
      actions.appendChild(delBtn);
    }

    header.appendChild(actions);
    card.appendChild(header);

    const metaLine = document.createElement('div');
    metaLine.className = 'user-sub';
    const hostBtn = document.createElement('button');
    hostBtn.type = 'button';
    hostBtn.className = 'owner-link-btn';
    renderRichText(hostBtn, 'lfg.hostedBy', {
      host: createUsernameNode(listing.host_name, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
    hostBtn.addEventListener('click', () => {
      closeLfgModal({ syncUrl: false });
      onOpenProfileCb(listing.host_name);
    });
    metaLine.appendChild(hostBtn);

    const metaRest = [
      listing.schedule_text,
      listing.location_text,
      t('lfg.seatsSummary', {
        interested: signups.length,
        confirmed: confirmedCount,
        seats: listing.open_seats,
      }),
    ]
      .filter(Boolean)
      .join(' • ');
    const span = document.createElement('span');
    span.textContent = ` • ${metaRest}`;
    metaLine.appendChild(span);
    card.appendChild(metaLine);

    if (listing.description) {
      const desc = document.createElement('p');
      desc.className = 'lfg-card-desc';
      desc.textContent = listing.description;
      card.appendChild(desc);
    }

    if ((isHost || mod) && signups.length > 0) {
      const box = document.createElement('div');
      box.className = 'lfg-signups-box';
      const heading = document.createElement('strong');
      heading.className = 'user-sub';
      heading.textContent = t('lfg.signupsHeading', { count: signups.length });
      box.appendChild(heading);

      for (const s of signups) {
        const sRow = document.createElement('div');
        sRow.className = 'lfg-signup-row';

        const left = document.createElement('span');
        const statusLabel =
          s.status === 'confirmed'
            ? t('lfg.signupConfirmed')
            : s.status === 'declined'
              ? t('lfg.signupDeclined')
              : t('lfg.signupInterested');
        left.appendChild(
          createUsernameNode(s.player_name, {
            contributorsByName: state.contributorsByName,
            currentProfile: state.profile,
            miniatures: state.miniatures,
          })
        );
        left.appendChild(
          document.createTextNode(s.note ? ` (${statusLabel}) — ${s.note}` : ` (${statusLabel})`)
        );
        sRow.appendChild(left);

        if (isHost) {
          const sActions = document.createElement('div');
          sActions.className = 'item-actions';
          if (s.status !== 'confirmed') {
            const cBtn = document.createElement('button');
            cBtn.type = 'button';
            cBtn.className = 'btn btn-primary btn-sm';
            cBtn.textContent = t('lfg.confirmPlayer');
            cBtn.addEventListener('click', async () => {
              cBtn.disabled = true;
              try {
                await store.updateGameSignupStatus(s.id, 'confirmed');
                await loadGameListings();
              } catch (err) {
                showToast(err?.message || t('lfg.saveFailed'), true);
                cBtn.disabled = false;
              }
            });
            sActions.appendChild(cBtn);
          }
          if (s.status !== 'declined') {
            const dBtn = document.createElement('button');
            dBtn.type = 'button';
            dBtn.className = 'btn btn-secondary btn-sm';
            dBtn.textContent = t('lfg.declinePlayer');
            dBtn.addEventListener('click', async () => {
              dBtn.disabled = true;
              try {
                await store.updateGameSignupStatus(s.id, 'declined');
                await loadGameListings();
              } catch (err) {
                showToast(err?.message || t('lfg.saveFailed'), true);
                dBtn.disabled = false;
              }
            });
            sActions.appendChild(dBtn);
          }
          sRow.appendChild(sActions);
        }
        box.appendChild(sRow);
      }
      card.appendChild(box);
    }

    els.lfgList.appendChild(card);
  }
}

export function refreshLfgModalLanguage() {
  populateLfgSelects();
  if (!els.lfgModal || els.lfgModal.classList.contains('hidden')) return;
  renderLfgModal();
}

export async function openLfgModal({ historyMode = 'push' } = {}) {
  if (!els.lfgModal) return;
  populateLfgSelects();
  lfgFormOpen = false;
  els.lfgFormError?.classList.add('hidden');
  els.lfgModal.classList.remove('hidden');
  activateModal(els.lfgModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'lfg' }, historyMode);
  }
  await loadGameListings();
}

export function closeLfgModal({ syncUrl = true } = {}) {
  if (els.lfgModal && !els.lfgModal.classList.contains('hidden')) {
    els.lfgModal.classList.add('hidden');
    deactivateModal(els.lfgModal);
  }
  if (syncUrl && (!els.profilePage || els.profilePage.classList.contains('hidden'))) {
    syncModalUrl(null, 'replace');
  }
}

export function wireLfgEvents({ onOpenProfile = () => {}, onChanged = () => {} } = {}) {
  onOpenProfileCb = onOpenProfile;
  onChangedCb = onChanged;
  populateLfgSelects();

  els.lfgOpenBtn?.addEventListener('click', () => openLfgModal());
  els.lfgCloseBtn?.addEventListener('click', () => closeLfgModal());
  els.lfgRefreshBtn?.addEventListener('click', loadGameListings);
  els.lfgShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'lfg' }, t('lfg.shareLabel'));
  });
  els.lfgModal?.addEventListener('click', (e) => {
    if (e.target === els.lfgModal) closeLfgModal();
  });
  els.lfgPostToggleBtn?.addEventListener('click', () => {
    lfgFormOpen = !lfgFormOpen;
    renderLfgModal();
  });

  for (const el of [
    els.lfgFilterSystem,
    els.lfgFilterMode,
    els.lfgFilterOpenOnly,
    els.lfgFilterBeginner,
  ]) {
    el?.addEventListener('change', renderLfgModal);
  }

  els.lfgCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.lfgFormError?.classList.add('hidden');
    const draft = {
      title: els.lfgTitleInput?.value || '',
      game_system: els.lfgSystemInput?.value || '',
      play_format: els.lfgFormatSelect?.value || 'one_shot',
      mode: els.lfgModeSelect?.value || 'in_person',
      schedule_text: els.lfgScheduleInput?.value || '',
      location_text: els.lfgLocationInput?.value || '',
      open_seats: els.lfgSeatsInput?.value || 4,
      beginner_friendly: Boolean(els.lfgBeginnerCheck?.checked),
      description: els.lfgDescInput?.value || '',
    };
    const check = validateGameListingInput(draft);
    if (!check.valid) {
      if (els.lfgFormError) {
        els.lfgFormError.textContent = check.error;
        els.lfgFormError.classList.remove('hidden');
      }
      return;
    }

    if (els.lfgCreateSubmitBtn) els.lfgCreateSubmitBtn.disabled = true;
    try {
      const created = await store.createGameListing(check.value);
      els.lfgCreateForm.reset();
      if (els.lfgSeatsInput) els.lfgSeatsInput.value = '4';
      if (els.lfgBeginnerCheck) els.lfgBeginnerCheck.checked = true;
      lfgFormOpen = false;
      onChangedCb();
      showToast(t('lfg.createdToast', { title: created.title }));
      await loadGameListings();
    } catch (err) {
      if (els.lfgFormError) {
        els.lfgFormError.textContent = err?.message || t('lfg.saveFailed');
        els.lfgFormError.classList.remove('hidden');
      }
    } finally {
      if (els.lfgCreateSubmitBtn) els.lfgCreateSubmitBtn.disabled = false;
    }
  });
}
