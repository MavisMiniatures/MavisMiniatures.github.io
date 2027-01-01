import { canContribute, isModerator, validateContestInput } from '../filters.js';
import { t, tp } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  copyShareUrl,
  els,
  getFallbackSvgUrl,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';
import { openConfirmDialog } from './confirm.js';

let contests = [];
let contestsTableMissing = false;
let contestsLoading = false;
let contestsFormOpen = false;
let onOpenProfileCb = () => {};
let onSelectMiniCb = () => {};
let onContestsChangedCb = () => {};

function getMyMiniatures() {
  const ownerKey = String(state.profile?.username ?? '')
    .trim()
    .toLowerCase();
  if (!ownerKey) return [];
  return state.miniatures
    .filter(
      (m) =>
        m &&
        m.is_active !== false &&
        String(m.owner ?? '')
          .trim()
          .toLowerCase() === ownerKey
    )
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));
}

export async function loadContests() {
  if (typeof store.listPaintingContests !== 'function') return;
  contestsLoading = true;
  els.contestsError?.classList.add('hidden');
  renderContestsModal();
  try {
    const res = await store.listPaintingContests();
    contests = Array.isArray(res?.contests) ? res.contests : [];
    contestsTableMissing = Boolean(res?.tableMissing);
  } catch (err) {
    if (els.contestsError) {
      els.contestsError.textContent = err?.message || t('contests.loadFailed');
      els.contestsError.classList.remove('hidden');
    }
  } finally {
    contestsLoading = false;
    renderContestsModal();
  }
}

export function renderContestsModal() {
  if (!els.contestsModal || !els.contestsList) return;
  els.contestsSetupNotice?.classList.toggle('hidden', !contestsTableMissing);

  const contributor = canContribute(state.profile);
  const mod = isModerator(state.profile);
  const currentUserId = state.user?.id || null;

  if (els.contestsNewToggleBtn) {
    els.contestsNewToggleBtn.classList.toggle('hidden', !mod);
    els.contestsNewToggleBtn.textContent = contestsFormOpen
      ? t('contests.hideFormBtn')
      : t('contests.newContestBtn');
  }
  els.contestsCreateForm?.classList.toggle('hidden', !(mod && contestsFormOpen));

  els.contestsList.replaceChildren();
  if (contestsLoading && contests.length === 0) {
    const loading = document.createElement('p');
    loading.className = 'upload-hint';
    loading.textContent = t('contests.loading');
    els.contestsList.appendChild(loading);
    return;
  }

  if (contests.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('contests.empty');
    els.contestsList.appendChild(empty);
    return;
  }

  const myMinis = contributor ? getMyMiniatures() : [];

  for (const contest of contests) {
    const card = document.createElement('article');
    card.className = 'contest-card';

    const header = document.createElement('div');
    header.className = 'lfg-card-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'lfg-card-title';
    title.textContent = contest.title;
    titleWrap.appendChild(title);

    const pills = document.createElement('div');
    pills.className = 'profile-pills-row';

    const statusPill = document.createElement('span');
    statusPill.className =
      contest.status === 'open'
        ? 'status-pill approved'
        : contest.status === 'voting'
          ? 'status-pill pending'
          : 'status-pill unconfirmed';
    statusPill.textContent =
      contest.status === 'open'
        ? t('contests.statusOpen')
        : contest.status === 'voting'
          ? t('contests.statusVoting')
          : t('contests.statusCompleted');
    pills.appendChild(statusPill);

    const themePill = document.createElement('span');
    themePill.className = 'exchange-pill';
    themePill.textContent = contest.theme;
    pills.appendChild(themePill);

    titleWrap.appendChild(pills);
    header.appendChild(titleWrap);

    if (mod) {
      const actions = document.createElement('div');
      actions.className = 'item-actions';

      if (contest.status === 'open') {
        const votePhaseBtn = document.createElement('button');
        votePhaseBtn.type = 'button';
        votePhaseBtn.className = 'btn btn-secondary btn-sm';
        votePhaseBtn.textContent = t('contests.openVotingBtn');
        votePhaseBtn.addEventListener('click', async () => {
          votePhaseBtn.disabled = true;
          try {
            await store.updateContestStatus(contest.id, 'voting');
            showToast(t('contests.votingOpenedToast', { title: contest.title }));
            await loadContests();
            await onContestsChangedCb();
          } catch (err) {
            showToast(err?.message || t('contests.saveFailed'), true);
            votePhaseBtn.disabled = false;
          }
        });
        actions.appendChild(votePhaseBtn);
      }

      if (contest.status !== 'completed') {
        const finalizeBtn = document.createElement('button');
        finalizeBtn.type = 'button';
        finalizeBtn.className = 'btn btn-primary btn-sm';
        finalizeBtn.textContent = t('contests.finalizeBtn');
        finalizeBtn.addEventListener('click', async () => {
          const confirmed = await openConfirmDialog({
            title: t('contests.finalizeConfirmTitle'),
            message: t('contests.finalizeConfirmMessage', { title: contest.title }),
            confirmLabel: t('contests.finalizeBtn'),
            cancelLabel: t('contests.finalizeKeepLabel'),
          });
          if (!confirmed) return;
          finalizeBtn.disabled = true;
          try {
            const updated = await store.finalizePaintingContest(contest.id);
            showToast(
              updated?.winner_name
                ? t('contests.finalizedToast', { name: updated.winner_name })
                : t('contests.finalizedNoWinnerToast')
            );
            await loadContests();
            await onContestsChangedCb();
          } catch (err) {
            showToast(err?.message || t('contests.saveFailed'), true);
            finalizeBtn.disabled = false;
          }
        });
        actions.appendChild(finalizeBtn);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = t('common.delete');
      delBtn.addEventListener('click', async () => {
        const confirmed = await openConfirmDialog({
          title: t('contests.deleteConfirmTitle'),
          message: t('contests.deleteConfirmMessage', { title: contest.title }),
          confirmLabel: t('common.delete'),
          cancelLabel: t('contests.deleteKeepLabel'),
          danger: true,
        });
        if (!confirmed) return;
        delBtn.disabled = true;
        try {
          await store.deletePaintingContest(contest.id);
          showToast(t('contests.deletedToast', { title: contest.title }));
          await loadContests();
        } catch (err) {
          showToast(err?.message || t('contests.saveFailed'), true);
          delBtn.disabled = false;
        }
      });
      actions.appendChild(delBtn);

      header.appendChild(actions);
    }

    card.appendChild(header);

    if (contest.description) {
      const desc = document.createElement('p');
      desc.className = 'lfg-card-desc';
      desc.textContent = contest.description;
      card.appendChild(desc);
    }

    if (contest.status === 'completed' && contest.winner_name) {
      const winnerBox = document.createElement('div');
      winnerBox.className = 'contest-winner-banner';
      const winnerText = document.createElement('strong');
      winnerText.textContent = t('contests.winnerBanner', { name: contest.winner_name });
      winnerBox.appendChild(winnerText);
      card.appendChild(winnerBox);
    }

    const entries = Array.isArray(contest.entries) ? contest.entries : [];
    const myEntry = currentUserId ? entries.find((e) => e.user_id === currentUserId) : null;

    if (contest.status === 'open' && contributor && !myEntry) {
      const submitBox = document.createElement('div');
      submitBox.className = 'contest-submit-box';
      if (myMinis.length === 0) {
        const hint = document.createElement('p');
        hint.className = 'upload-hint';
        hint.textContent = t('contests.needMinisHint');
        submitBox.appendChild(hint);
      } else {
        const form = document.createElement('form');
        form.className = 'contest-submit-form';

        const select = document.createElement('select');
        select.className = 'select';
        select.setAttribute('aria-label', t('contests.submitMiniLabel'));
        for (const m of myMinis) {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = m.name;
          select.appendChild(opt);
        }

        const noteInput = document.createElement('input');
        noteInput.type = 'text';
        noteInput.className = 'input';
        noteInput.maxLength = 300;
        noteInput.placeholder = t('contests.submitNotePlaceholder');

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'btn btn-primary btn-sm';
        submitBtn.textContent = t('contests.submitEntryBtn');

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const mini = myMinis.find((m) => m.id === select.value);
          if (!mini) return;
          submitBtn.disabled = true;
          try {
            await store.submitContestEntry(contest.id, mini, noteInput.value);
            showToast(t('contests.entrySubmittedToast', { name: mini.name }));
            await loadContests();
            await onContestsChangedCb();
          } catch (err) {
            showToast(err?.message || t('contests.saveFailed'), true);
            submitBtn.disabled = false;
          }
        });

        form.appendChild(select);
        form.appendChild(noteInput);
        form.appendChild(submitBtn);
        submitBox.appendChild(form);
      }
      card.appendChild(submitBox);
    }

    if (entries.length === 0) {
      const noEntries = document.createElement('p');
      noEntries.className = 'upload-hint';
      noEntries.textContent = t('contests.noEntries');
      card.appendChild(noEntries);
    } else {
      const grid = document.createElement('div');
      grid.className = 'contest-entries-grid';

      const sortedEntries = [...entries].sort(
        (a, b) => (b.votes?.length || 0) - (a.votes?.length || 0)
      );

      for (const entry of sortedEntries) {
        const isWinner = Boolean(contest.winner_entry_id && contest.winner_entry_id === entry.id);
        const entryCard = document.createElement('div');
        entryCard.className = isWinner ? 'contest-entry-card is-winner' : 'contest-entry-card';

        const img = document.createElement('img');
        img.className = 'contest-entry-img';
        img.loading = 'lazy';
        img.alt = entry.miniature_name;
        img.src = resolveImageUrl(entry.image_url);
        img.addEventListener('error', () => {
          const fallback = getFallbackSvgUrl();
          if (img.src !== fallback) img.src = fallback;
        });
        img.addEventListener('click', () => {
          const foundMini = state.miniatures.find((m) => m.id === entry.miniature_id);
          if (foundMini) {
            closeContestsModal({ syncUrl: false });
            onSelectMiniCb(foundMini);
          }
        });
        entryCard.appendChild(img);

        const body = document.createElement('div');
        body.className = 'contest-entry-body';

        const nameEl = document.createElement('strong');
        nameEl.textContent = isWinner ? `🏆 ${entry.miniature_name}` : entry.miniature_name;
        body.appendChild(nameEl);

        const authorBtn = document.createElement('button');
        authorBtn.type = 'button';
        authorBtn.className = 'owner-link-btn contest-entry-author';
        authorBtn.textContent = t('contests.byAuthor', { author: entry.author_name });
        authorBtn.addEventListener('click', () => {
          closeContestsModal({ syncUrl: false });
          onOpenProfileCb(entry.author_name);
        });
        body.appendChild(authorBtn);

        if (entry.note) {
          const noteEl = document.createElement('p');
          noteEl.className = 'user-sub';
          noteEl.style.margin = '2px 0';
          noteEl.textContent = entry.note;
          body.appendChild(noteEl);
        }

        const footer = document.createElement('div');
        footer.className = 'contest-entry-footer';

        const voteCount = Array.isArray(entry.votes) ? entry.votes.length : 0;
        const countEl = document.createElement('span');
        countEl.className = 'user-sub';
        countEl.textContent = tp('contests.votesCount', voteCount);
        footer.appendChild(countEl);

        const isMine = Boolean(currentUserId && entry.user_id === currentUserId);
        const iVoted = Boolean(currentUserId && entry.votes?.includes(currentUserId));

        if (contest.status === 'voting' && contributor) {
          if (isMine) {
            const mineTag = document.createElement('span');
            mineTag.className = 'status-pill unconfirmed';
            mineTag.textContent = t('contests.yourEntry');
            footer.appendChild(mineTag);
          } else {
            const voteBtn = document.createElement('button');
            voteBtn.type = 'button';
            voteBtn.className = iVoted ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
            voteBtn.textContent = iVoted ? t('contests.unvoteBtn') : t('contests.voteBtn');
            voteBtn.addEventListener('click', async () => {
              voteBtn.disabled = true;
              try {
                if (iVoted) {
                  await store.unvoteContestEntry(contest.id, entry.id);
                } else {
                  await store.voteContestEntry(contest.id, entry.id);
                }
                showToast(t('contests.voteUpdatedToast'));
                await loadContests();
                await onContestsChangedCb();
              } catch (err) {
                showToast(err?.message || t('contests.saveFailed'), true);
                voteBtn.disabled = false;
              }
            });
            footer.appendChild(voteBtn);
          }
        } else if ((isMine && contest.status === 'open') || mod) {
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'btn btn-danger btn-sm';
          removeBtn.textContent = t('common.remove');
          removeBtn.addEventListener('click', async () => {
            removeBtn.disabled = true;
            try {
              await store.deleteContestEntry(entry.id);
              showToast(t('contests.entryDeletedToast'));
              await loadContests();
              await onContestsChangedCb();
            } catch (err) {
              showToast(err?.message || t('contests.saveFailed'), true);
              removeBtn.disabled = false;
            }
          });
          footer.appendChild(removeBtn);
        }

        body.appendChild(footer);
        entryCard.appendChild(body);
        grid.appendChild(entryCard);
      }

      card.appendChild(grid);
    }

    els.contestsList.appendChild(card);
  }
}

export function refreshContestsModalLanguage() {
  if (!els.contestsModal || els.contestsModal.classList.contains('hidden')) return;
  renderContestsModal();
}

export async function openContestsModal({ historyMode = 'push' } = {}) {
  if (!els.contestsModal) return;
  contestsFormOpen = false;
  els.contestsFormError?.classList.add('hidden');
  els.contestsModal.classList.remove('hidden');
  activateModal(els.contestsModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'contests' }, historyMode);
  }
  await loadContests();
}

export function closeContestsModal({ syncUrl = true } = {}) {
  if (els.contestsModal && !els.contestsModal.classList.contains('hidden')) {
    els.contestsModal.classList.add('hidden');
    deactivateModal(els.contestsModal);
  }
  if (syncUrl && (!els.profilePage || els.profilePage.classList.contains('hidden'))) {
    syncModalUrl(null, 'replace');
  }
}

export function wireContestsEvents({
  onOpenProfile = () => {},
  onSelectMini = () => {},
  onContestsChanged = () => {},
} = {}) {
  onOpenProfileCb = onOpenProfile;
  onSelectMiniCb = onSelectMini;
  onContestsChangedCb = onContestsChanged;

  els.contestsOpenBtn?.addEventListener('click', () => openContestsModal());
  els.contestsCloseBtn?.addEventListener('click', () => closeContestsModal());
  els.contestsRefreshBtn?.addEventListener('click', loadContests);
  els.contestsShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'contests' }, t('contests.shareLabel'));
  });
  els.contestsModal?.addEventListener('click', (e) => {
    if (e.target === els.contestsModal) closeContestsModal();
  });
  els.contestsNewToggleBtn?.addEventListener('click', () => {
    contestsFormOpen = !contestsFormOpen;
    renderContestsModal();
  });

  els.contestsCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.contestsFormError?.classList.add('hidden');
    const check = validateContestInput({
      title: els.contestsTitleInput?.value || '',
      theme: els.contestsThemeInput?.value || '',
      description: els.contestsDescInput?.value || '',
    });
    if (!check.valid) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = check.error;
        els.contestsFormError.classList.remove('hidden');
      }
      return;
    }

    if (els.contestsCreateSubmitBtn) els.contestsCreateSubmitBtn.disabled = true;
    try {
      const created = await store.createPaintingContest(check.value);
      els.contestsCreateForm.reset();
      contestsFormOpen = false;
      showToast(t('contests.createdToast', { title: created.title }));
      await loadContests();
    } catch (err) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = err?.message || t('contests.saveFailed');
        els.contestsFormError.classList.remove('hidden');
      }
    } finally {
      if (els.contestsCreateSubmitBtn) els.contestsCreateSubmitBtn.disabled = false;
    }
  });
}
