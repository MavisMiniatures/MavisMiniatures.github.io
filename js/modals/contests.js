import {
  createBadgeElement,
  getAwardedContestBadgeIds,
  getBadgeDisplay,
  getContestBadgeOptions,
} from '../badges.js';
import {
  CONTEST_PHASE_DEFAULTS,
  canContribute,
  getActivePaintingContest,
  getContestBannerState,
  getEffectiveContestPhase,
  isModerator,
  validateContestInput,
} from '../filters.js';
import { getLocale, renderRichText, t, tp } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import {
  copyShareUrl,
  els,
  ensureMiniaturesByIdsLoaded,
  ensureOwnerMiniaturesLoaded,
  findMiniatureById,
  getFallbackSvgUrl,
  getMiniaturesMap,
  rememberMiniatures,
  resolveImageUrl,
  showToast,
  state,
  store,
  syncContestBadgeOverrides,
  syncModalUrl,
} from '../state.js';
import { openConfirmDialog } from './confirm.js';
import { createUsernameNode } from '../username-symbols.js';

const DISMISSED_BANNERS_STORAGE_KEY = 'mavis_dismissed_contest_banners_v1';
const fallbackDismissedKeys = new Set();

let contests = [];
let contestsTableMissing = false;
let contestsLoading = false;
let contestsFormOpen = false;
let selectedBadgeId = '';
let bannerPreviewStage = 'submissions';
let activeBannerState = null;
let focusedContestId = '';
let onOpenProfileCb = () => {};
let onSelectMiniCb = () => {};
let onContestsChangedCb = () => {};

function getDismissedContestBannerKeys() {
  try {
    const raw = window.sessionStorage.getItem(DISMISSED_BANNERS_STORAGE_KEY);
    if (!raw) return new Set(fallbackDismissedKeys);
    const parsed = JSON.parse(raw);
    const keys = new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    for (const k of fallbackDismissedKeys) keys.add(k);
    return keys;
  } catch {
    return new Set(fallbackDismissedKeys);
  }
}

function dismissContestBannerKey(key) {
  if (!key) return;
  const keys = getDismissedContestBannerKeys();
  keys.add(String(key));
  fallbackDismissedKeys.add(String(key));
  try {
    window.sessionStorage.setItem(DISMISSED_BANNERS_STORAGE_KEY, JSON.stringify([...keys]));
  } catch {
    // Session storage unavailable; in-memory fallback remains active for this page load
  }
}

function formatContestDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(getLocale() === 'de' ? 'de-DE' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return isoString.slice(0, 10);
  }
}

function buildContestBannerCopy({ title, phase, endsAt, winnerName = '' }) {
  const formattedDate = formatContestDate(endsAt);
  const badgeText =
    phase === 'submissions'
      ? t('contests.bannerBadgeSubmissions')
      : phase === 'voting'
        ? t('contests.bannerBadgeVoting')
        : t('contests.bannerBadgeWinner');

  let bodyText;
  if (phase === 'submissions') {
    bodyText = formattedDate
      ? t('contests.bannerTextSubmissionsUntil', { title, date: formattedDate })
      : t('contests.bannerTextSubmissions', { title });
  } else if (phase === 'voting') {
    bodyText = formattedDate
      ? t('contests.bannerTextVotingUntil', { title, date: formattedDate })
      : t('contests.bannerTextVoting', { title });
  } else if (winnerName) {
    bodyText = formattedDate
      ? t('contests.bannerTextWinnerUntil', {
          title,
          winner: winnerName,
          date: formattedDate,
        })
      : t('contests.bannerTextWinner', {
          title,
          winner: winnerName,
        });
  } else {
    bodyText = t('contests.bannerTextCompleted', { title });
  }

  const ctaText =
    phase === 'submissions'
      ? t('contests.bannerCtaSubmissions')
      : phase === 'voting'
        ? t('contests.bannerCtaVoting')
        : t('contests.bannerCtaWinner');

  return { badgeText, bodyText, ctaText };
}

function parsePreviewDurationDays(rawValue, fallbackDays, minDays, maxDays) {
  const parsed = Number.parseInt(String(rawValue ?? '').trim(), 10);
  if (!Number.isFinite(parsed) || parsed < minDays) return fallbackDays;
  return Math.min(parsed, maxDays);
}

function renderContestBannerPreview() {
  if (!els.contestsBannerPreviewBar) return;
  const title = els.contestsTitleInput?.value.trim() || t('contests.bannerPreviewDefaultTitle');
  const subDays = parsePreviewDurationDays(
    els.contestsSubmissionDaysInput?.value,
    CONTEST_PHASE_DEFAULTS.submissionDays,
    1,
    180
  );
  const voteDays = parsePreviewDurationDays(
    els.contestsVotingDaysInput?.value,
    CONTEST_PHASE_DEFAULTS.votingDays,
    1,
    90
  );
  const winDays = parsePreviewDurationDays(
    els.contestsWinnerDaysInput?.value,
    CONTEST_PHASE_DEFAULTS.winnerDays,
    1,
    90
  );
  const dayMs = 86400000;
  const nowMs = Date.now();
  const endsAtMs =
    bannerPreviewStage === 'submissions'
      ? nowMs + subDays * dayMs
      : bannerPreviewStage === 'voting'
        ? nowMs + (subDays + voteDays) * dayMs
        : nowMs + (subDays + voteDays + winDays) * dayMs;

  const { badgeText, bodyText, ctaText } = buildContestBannerCopy({
    title,
    phase: bannerPreviewStage,
    endsAt: new Date(endsAtMs).toISOString(),
    winnerName: state.profile?.username || t('common.adventurer'),
  });

  els.contestsBannerPreviewBar.setAttribute('data-stage', bannerPreviewStage);
  if (els.contestsBannerPreviewBadge) {
    els.contestsBannerPreviewBadge.textContent = badgeText;
  }
  if (els.contestsBannerPreviewText) {
    els.contestsBannerPreviewText.textContent = bodyText;
  }
  if (els.contestsBannerPreviewCta) {
    els.contestsBannerPreviewCta.textContent = ctaText;
  }
  if (els.contestsBannerPreviewStages) {
    for (const btn of els.contestsBannerPreviewStages.querySelectorAll('[data-preview-stage]')) {
      const isActive = btn.dataset.previewStage === bannerPreviewStage;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }
}

export function renderContestBanner() {
  if (!els.contestBanner) return;
  const banner = getContestBannerState(contests, getDismissedContestBannerKeys());
  activeBannerState = banner;
  if (!banner) {
    els.contestBanner.classList.add('hidden');
    return;
  }

  const { contest, phase, endsAt } = banner;
  const { badgeText, bodyText, ctaText } = buildContestBannerCopy({
    title: contest.title,
    phase,
    endsAt,
    winnerName: contest.winner_name || '',
  });
  els.contestBanner.setAttribute('data-stage', phase);

  if (els.contestBannerBadge) {
    els.contestBannerBadge.textContent = badgeText;
  }

  if (els.contestBannerText) {
    els.contestBannerText.textContent = bodyText;
  }

  if (els.contestBannerLink) {
    els.contestBannerLink.href = `?modal=contests&contest=${encodeURIComponent(contest.id)}`;
    els.contestBannerLink.textContent = ctaText;
  }

  els.contestBanner.classList.remove('hidden');
}

export async function loadContestsBanner() {
  if (typeof store.listPaintingContests !== 'function') return;
  try {
    const res = await store.listPaintingContests();
    contests = Array.isArray(res?.contests) ? res.contests : [];
    state.contests = contests;
    contestsTableMissing = Boolean(res?.tableMissing);
    syncContestBadgeOverrides();
  } catch {
    // Non-fatal on startup; banner stays hidden
  }
  renderContestBanner();
}

function getMyMiniatures() {
  const ownerKey = String(state.profile?.username ?? '')
    .trim()
    .toLowerCase();
  if (!ownerKey) return [];
  return Array.from(getMiniaturesMap().values())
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

function scrollToFocusedContest() {
  if (!focusedContestId || !els.contestsList) return;
  const target = [...els.contestsList.querySelectorAll('[data-contest-id]')].find(
    (el) => el.dataset.contestId === focusedContestId
  );
  if (!target) return;
  target.classList.add('is-highlighted');
  target.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  window.setTimeout(() => target.classList.remove('is-highlighted'), 2200);
  focusedContestId = '';
}

function buildContestStagesBar(contest, phase) {
  const wrap = document.createElement('div');
  wrap.className = 'contest-stages-bar';
  const order = { submissions: 0, voting: 1, winner: 2, archived: 3 };
  const currentIdx = order[phase] ?? 0;

  const steps = [
    {
      idx: 0,
      label: t('contests.stage1Label'),
      endDate: formatContestDate(contest.submissions_end_at),
    },
    {
      idx: 1,
      label: t('contests.stage2Label'),
      endDate: formatContestDate(contest.voting_end_at),
    },
    {
      idx: 2,
      label: t('contests.stage3Label'),
      endDate: formatContestDate(contest.winner_display_until),
    },
  ];

  for (const step of steps) {
    const el = document.createElement('div');
    el.className = [
      'contest-stage-step',
      step.idx < currentIdx ? 'is-done' : '',
      step.idx === currentIdx ? 'is-active' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const labelEl = document.createElement('span');
    labelEl.className = 'contest-stage-label';
    labelEl.textContent = step.label;
    el.appendChild(labelEl);

    if (step.endDate) {
      const dateEl = document.createElement('span');
      dateEl.className = 'contest-stage-date';
      dateEl.textContent = t('contests.stageUntil', { date: step.endDate });
      el.appendChild(dateEl);
    }

    wrap.appendChild(el);
  }

  return wrap;
}

export async function loadContests() {
  if (typeof store.listPaintingContests !== 'function') return;
  contestsLoading = true;
  els.contestsError?.classList.add('hidden');
  renderContestsModal();
  try {
    const res = await store.listPaintingContests();
    contests = Array.isArray(res?.contests) ? res.contests : [];
    state.contests = contests;
    contestsTableMissing = Boolean(res?.tableMissing);
    syncContestBadgeOverrides();
    if (state.serverSearchActive) {
      const entryMiniIds = [];
      for (const c of contests) {
        for (const entry of c.entries || []) {
          if (entry?.miniature_id) entryMiniIds.push(entry.miniature_id);
        }
      }
      const tasks = [ensureMiniaturesByIdsLoaded(entryMiniIds)];
      if (state.profile?.username) {
        tasks.push(ensureOwnerMiniaturesLoaded(state.profile.username));
      }
      await Promise.all(tasks);
    }
  } catch (err) {
    if (els.contestsError) {
      els.contestsError.textContent = err?.message || t('contests.loadFailed');
      els.contestsError.classList.remove('hidden');
    }
  } finally {
    contestsLoading = false;
    renderContestBanner();
    renderContestsModal();
    scrollToFocusedContest();
  }
}

function renderContestBadgePicker() {
  if (!els.contestsBadgePicker || !els.contestsBadgePreview) return;
  const options = getContestBadgeOptions(contests, state.contributorsByName);
  const currentOption = options.find((opt) => opt.id === selectedBadgeId && !opt.awarded);
  if (!currentOption) {
    const firstAvailable = options.find((opt) => !opt.awarded);
    selectedBadgeId = firstAvailable ? firstAvailable.id : '';
  }

  els.contestsBadgePicker.replaceChildren();
  for (const opt of options) {
    const btn = document.createElement('button');
    const isSelected = Boolean(selectedBadgeId && opt.id === selectedBadgeId && !opt.awarded);
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.className = [
      'contest-badge-option',
      isSelected ? 'is-selected' : '',
      opt.awarded ? 'is-awarded' : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (opt.awarded) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
    } else {
      btn.addEventListener('click', () => {
        selectedBadgeId = opt.id;
        renderContestBadgePicker();
      });
    }

    const slot = document.createElement('span');
    slot.className = 'contest-badge-render-slot';
    slot.appendChild(
      createBadgeElement(opt.id, document, opt.awarded ? null : { useDefaults: true })
    );
    btn.appendChild(slot);

    if (opt.awarded) {
      const statusEl = document.createElement('span');
      statusEl.className = 'contest-badge-status';
      statusEl.textContent = t('contests.badgeAlreadyAwardedTag');
      btn.appendChild(statusEl);
    }

    els.contestsBadgePicker.appendChild(btn);
  }

  const chosen = options.find((opt) => opt.id === selectedBadgeId && !opt.awarded);
  const customLabel = els.contestsBadgeLabelInput?.value.trim() || '';
  const customTooltip = els.contestsBadgeTooltipInput?.value.trim() || '';

  if (chosen) {
    const defaultDisplay = getBadgeDisplay(chosen.id, { useDefaults: true });
    if (els.contestsBadgeLabelInput) {
      els.contestsBadgeLabelInput.placeholder = t('contests.badgeTextPlaceholder', {
        label: defaultDisplay.label,
      });
    }
    if (els.contestsBadgeTooltipInput) {
      els.contestsBadgeTooltipInput.placeholder =
        defaultDisplay.desc || t('contests.badgeTooltipPlaceholder');
    }
  } else {
    if (els.contestsBadgeLabelInput) {
      els.contestsBadgeLabelInput.placeholder = t('contests.badgeTextDefaultPlaceholder');
    }
    if (els.contestsBadgeTooltipInput) {
      els.contestsBadgeTooltipInput.placeholder = t('contests.badgeTooltipPlaceholder');
    }
  }

  els.contestsBadgePreview.replaceChildren();
  els.contestsBadgePreview.classList.remove('hidden');
  if (chosen) {
    const defaultDisplay = getBadgeDisplay(chosen.id, { useDefaults: true });
    const labelEl = document.createElement('span');
    labelEl.className = 'contest-badge-preview-label';
    labelEl.textContent = t('contests.badgePreviewLabel');
    els.contestsBadgePreview.appendChild(labelEl);

    const slot = document.createElement('span');
    slot.className = 'contest-badge-render-slot';
    slot.appendChild(
      createBadgeElement(chosen.id, document, {
        label: customLabel,
        desc: customTooltip,
        useDefaults: true,
      })
    );
    els.contestsBadgePreview.appendChild(slot);

    const effectiveTooltip = customTooltip || defaultDisplay.desc;
    if (effectiveTooltip) {
      const descEl = document.createElement('span');
      descEl.className = 'user-sub';
      descEl.textContent = t('contests.badgeTooltipPreviewLabel', { tooltip: effectiveTooltip });
      els.contestsBadgePreview.appendChild(descEl);
    }
  } else {
    const emptyEl = document.createElement('span');
    emptyEl.className = 'upload-hint';
    emptyEl.textContent = t('contests.allBadgesAwarded');
    els.contestsBadgePreview.appendChild(emptyEl);
  }

  if (els.contestsCreateSubmitBtn) {
    els.contestsCreateSubmitBtn.disabled = !selectedBadgeId;
  }
}

export function renderContestsModal() {
  if (!els.contestsModal || !els.contestsList) return;
  els.contestsSetupNotice?.classList.toggle('hidden', !contestsTableMissing);

  const contributor = canContribute(state.profile);
  const mod = isModerator(state.profile);
  const currentUserId = state.user?.id || null;
  const activeContest = getActivePaintingContest(contests);

  if (mod && activeContest) {
    contestsFormOpen = false;
  }

  if (els.contestsActiveNotice) {
    const showActiveNotice = Boolean(mod && activeContest);
    els.contestsActiveNotice.classList.toggle('hidden', !showActiveNotice);
    els.contestsActiveNotice.textContent = showActiveNotice
      ? t('contests.activeContestNotice', { title: activeContest.title })
      : '';
  }

  if (els.contestsNewToggleBtn) {
    els.contestsNewToggleBtn.classList.toggle('hidden', !mod);
    els.contestsNewToggleBtn.disabled = Boolean(activeContest);
    els.contestsNewToggleBtn.title = activeContest
      ? t('contests.activeContestNotice', { title: activeContest.title })
      : '';
    els.contestsNewToggleBtn.textContent = contestsFormOpen
      ? t('contests.hideFormBtn')
      : t('contests.newContestBtn');
  }
  const showCreateForm = Boolean(mod && contestsFormOpen && !activeContest);
  els.contestsCreateForm?.classList.toggle('hidden', !showCreateForm);
  if (showCreateForm) {
    renderContestBadgePicker();
    renderContestBannerPreview();
  }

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
    const phase = getEffectiveContestPhase(contest);
    const card = document.createElement('article');
    card.className = 'contest-card';
    card.dataset.contestId = contest.id;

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
      phase === 'submissions'
        ? 'status-pill approved'
        : phase === 'voting'
          ? 'status-pill pending'
          : 'status-pill unconfirmed';
    statusPill.textContent =
      phase === 'submissions'
        ? t('contests.statusOpen')
        : phase === 'voting'
          ? t('contests.statusVoting')
          : phase === 'winner'
            ? t('contests.statusWinner')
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

      if (phase === 'submissions') {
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

      if (phase === 'submissions' || phase === 'voting') {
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
          await onContestsChangedCb();
        } catch (err) {
          showToast(err?.message || t('contests.saveFailed'), true);
          delBtn.disabled = false;
        }
      });
      actions.appendChild(delBtn);

      header.appendChild(actions);
    }

    card.appendChild(header);
    card.appendChild(buildContestStagesBar(contest, phase));

    const prizeRow = document.createElement('div');
    prizeRow.className = 'contest-prize-row';
    const prizeLabel = document.createElement('span');
    prizeLabel.className = 'contest-prize-label';
    prizeLabel.textContent = t('contests.prizeBadgeLabel');
    prizeRow.appendChild(prizeLabel);
    prizeRow.appendChild(
      createBadgeElement(contest.badge_id || 'contest_1', document, {
        label: contest.badge_label,
        desc: contest.badge_tooltip,
        useDefaults: true,
      })
    );
    card.appendChild(prizeRow);

    if (contest.description) {
      const desc = document.createElement('p');
      desc.className = 'lfg-card-desc';
      desc.textContent = contest.description;
      card.appendChild(desc);
    }

    if ((phase === 'winner' || phase === 'archived') && contest.winner_name) {
      const winnerBox = document.createElement('div');
      winnerBox.className = 'contest-winner-banner';
      const winnerText = document.createElement('strong');
      renderRichText(winnerText, 'contests.winnerBanner', {
        name: createUsernameNode(contest.winner_name, {
          contributorsByName: state.contributorsByName,
          currentProfile: state.profile,
          miniatures: state.miniatures,
        }),
      });
      winnerBox.appendChild(winnerText);
      card.appendChild(winnerBox);
    }

    const entries = Array.isArray(contest.entries) ? contest.entries : [];
    const myEntry = currentUserId ? entries.find((e) => e.user_id === currentUserId) : null;

    if (phase === 'submissions' && contributor && !myEntry) {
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
        img.addEventListener('click', async () => {
          let foundMini = findMiniatureById(entry.miniature_id);
          if (!foundMini && entry.miniature_id && typeof store.getMiniatureById === 'function') {
            try {
              foundMini = await store.getMiniatureById(entry.miniature_id);
              if (foundMini) rememberMiniatures([foundMini]);
            } catch {
              foundMini = null;
            }
          }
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
        renderRichText(authorBtn, 'contests.byAuthor', {
          author: createUsernameNode(entry.author_name, {
            contributorsByName: state.contributorsByName,
            currentProfile: state.profile,
            miniatures: state.miniatures,
          }),
        });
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

        if (phase === 'voting' && contributor) {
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
        } else if ((isMine && phase === 'submissions') || mod) {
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
  renderContestBanner();
  if (!els.contestsModal || els.contestsModal.classList.contains('hidden')) return;
  renderContestsModal();
}

export async function openContestsModal({ historyMode = 'push', contestId = '' } = {}) {
  if (!els.contestsModal) return;
  contestsFormOpen = false;
  focusedContestId = String(contestId || '');
  els.contestsFormError?.classList.add('hidden');
  els.contestsModal.classList.remove('hidden');
  activateModal(els.contestsModal);
  if (historyMode !== 'none') {
    const route = focusedContestId
      ? { type: 'contests', contestId: focusedContestId }
      : { type: 'contests' };
    syncModalUrl(route, historyMode);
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
  els.contestBannerLink?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openContestsModal({ contestId: activeBannerState?.contest?.id || '' });
  });
  els.contestBannerCloseBtn?.addEventListener('click', () => {
    if (activeBannerState?.dismissKey) {
      dismissContestBannerKey(activeBannerState.dismissKey);
    }
    renderContestBanner();
  });
  els.contestsCloseBtn?.addEventListener('click', () => closeContestsModal());
  els.contestsRefreshBtn?.addEventListener('click', loadContests);
  els.contestsShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'contests' }, t('contests.shareLabel'));
  });
  els.contestsModal?.addEventListener('click', (e) => {
    if (e.target === els.contestsModal) closeContestsModal();
  });
  els.contestsNewToggleBtn?.addEventListener('click', () => {
    if (getActivePaintingContest(contests)) return;
    contestsFormOpen = !contestsFormOpen;
    if (contestsFormOpen) {
      bannerPreviewStage = 'submissions';
    }
    renderContestsModal();
  });

  els.contestsBadgeLabelInput?.addEventListener('input', () => renderContestBadgePicker());
  els.contestsBadgeTooltipInput?.addEventListener('input', () => renderContestBadgePicker());
  els.contestsTitleInput?.addEventListener('input', () => renderContestBannerPreview());
  els.contestsSubmissionDaysInput?.addEventListener('input', () => renderContestBannerPreview());
  els.contestsVotingDaysInput?.addEventListener('input', () => renderContestBannerPreview());
  els.contestsWinnerDaysInput?.addEventListener('input', () => renderContestBannerPreview());
  els.contestsBannerPreviewStages?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preview-stage]');
    if (!btn) return;
    const nextStage = btn.dataset.previewStage;
    if (nextStage === 'submissions' || nextStage === 'voting' || nextStage === 'winner') {
      bannerPreviewStage = nextStage;
      renderContestBannerPreview();
    }
  });

  els.contestsCreateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.contestsFormError?.classList.add('hidden');
    if (getActivePaintingContest(contests)) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = t('contests.activeContestExistsError');
        els.contestsFormError.classList.remove('hidden');
      }
      renderContestsModal();
      return;
    }
    const awarded = getAwardedContestBadgeIds(contests, state.contributorsByName);
    if (!selectedBadgeId || awarded.has(selectedBadgeId)) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = selectedBadgeId
          ? t('contests.badgeAlreadyAwardedError')
          : t('contests.allBadgesAwarded');
        els.contestsFormError.classList.remove('hidden');
      }
      renderContestBadgePicker();
      return;
    }

    const payload = {
      title: els.contestsTitleInput?.value || '',
      theme: els.contestsThemeInput?.value || '',
      badge_id: selectedBadgeId,
      badge_label: els.contestsBadgeLabelInput?.value || '',
      badge_tooltip: els.contestsBadgeTooltipInput?.value || '',
      submission_days: els.contestsSubmissionDaysInput?.value,
      voting_days: els.contestsVotingDaysInput?.value,
      winner_days: els.contestsWinnerDaysInput?.value,
      description: els.contestsDescInput?.value || '',
    };
    const check = validateContestInput(payload);
    if (!check.valid) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = check.error;
        els.contestsFormError.classList.remove('hidden');
      }
      return;
    }

    if (els.contestsCreateSubmitBtn) els.contestsCreateSubmitBtn.disabled = true;
    try {
      const created = await store.createPaintingContest(payload);
      els.contestsCreateForm.reset();
      selectedBadgeId = '';
      bannerPreviewStage = 'submissions';
      contestsFormOpen = false;
      showToast(t('contests.createdToast', { title: created.title }));
      await loadContests();
      await onContestsChangedCb();
    } catch (err) {
      if (els.contestsFormError) {
        els.contestsFormError.textContent = err?.message || t('contests.saveFailed');
        els.contestsFormError.classList.remove('hidden');
      }
    } finally {
      if (els.contestsCreateSubmitBtn) els.contestsCreateSubmitBtn.disabled = !selectedBadgeId;
    }
  });
}
