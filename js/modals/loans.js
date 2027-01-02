import { CONFIG } from '../config.js';
import {
  buildBorrowedQuantityMap,
  buildLoansStateFingerprint,
  canContribute,
  categorizeLoansForUser,
  summarizeBorrowBag,
} from '../filters.js';
import { renderRichText, t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { refreshServerFacets } from '../gallery.js';
import { createUsernameNode } from '../username-symbols.js';
import { reconcileBorrowBag, renderBorrowBagPanel } from './borrow-bag.js';
import {
  copyShareUrl,
  els,
  getMiniaturesMap,
  showToast,
  state,
  store,
  syncModalUrl,
} from '../state.js';

let onRenderCb = () => {};
let onDetailRefreshCb = () => {};
let onSelectMiniCb = () => {};
let inFlightRefreshPromise = null;
let historyLoans = [];
let historyPage = 1;
let historyTotalPages = 1;
let historyTotalCount = 0;
let historyLoading = false;
let historyLoaded = false;
let historyRequestSeq = 0;

export function renderLoansButton() {
  els.loansOpenBtn.replaceChildren();
  const label = document.createElement('span');
  label.textContent = t('header.loans');
  els.loansOpenBtn.appendChild(label);

  if (!canContribute(state.profile)) return;
  const { incoming } = categorizeLoansForUser(state.loans, getMiniaturesMap(), state.profile);
  const { itemCount: bagCount } = summarizeBorrowBag(state.borrowBag);
  const totalBadge = incoming.length + bagCount;
  if (totalBadge > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(totalBadge);
    els.loansOpenBtn.appendChild(pill);
  }
}

export async function refreshLoans({ silent = false, forceRender = true } = {}) {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  state.lastLiveRefreshAt = Date.now();
  const prevFingerprint = buildLoansStateFingerprint(state.loans, state.availability);

  inFlightRefreshPromise = (async () => {
    try {
      const [loanResult, availResult] = await Promise.all([
        store.listLoans(),
        store.listAvailability(),
      ]);
      const nextLoans = loanResult.loans;
      const nextAvail =
        availResult.availability instanceof Map
          ? availResult.availability
          : buildBorrowedQuantityMap(nextLoans);
      const nextFingerprint = buildLoansStateFingerprint(nextLoans, nextAvail);

      state.loans = nextLoans;
      state.loansTableMissing = Boolean(loanResult.tableMissing);
      state.availability = nextAvail;
      historyLoaded = false;

      const changed = prevFingerprint !== nextFingerprint;
      if (!forceRender && !changed) {
        return;
      }

      reconcileBorrowBag({ notify: silent && changed });
      if (changed && state.serverSearchActive) {
        await refreshServerFacets();
      }
      renderLoansButton();
      onRenderCb();
      if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
        onDetailRefreshCb(state.selectedMiniature);
      }
      if (!els.loansModal.classList.contains('hidden')) {
        renderLoansModal();
        if (state.loansTab === 'history') {
          loadLoanHistory(historyPage);
        }
      }
    } catch {
      // Non-fatal if loans fail to load
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

async function loadLoanHistory(page = historyPage) {
  if (!canContribute(state.profile)) return;
  const seq = ++historyRequestSeq;
  historyPage = Math.max(1, page);
  historyLoading = true;
  if (!els.loansModal.classList.contains('hidden') && state.loansTab === 'history') {
    renderLoansModal();
  }

  try {
    const result = await store.listLoanHistory({
      page: historyPage,
      pageSize: CONFIG.LOAN_HISTORY_PAGE_SIZE,
    });
    if (seq !== historyRequestSeq) return;

    const totalPages = Math.max(1, result.totalPages || 1);
    if (historyPage > totalPages) {
      historyPage = totalPages;
      await loadLoanHistory(totalPages);
      return;
    }

    historyLoans = result.loans || [];
    historyTotalCount = result.totalCount ?? historyLoans.length;
    historyTotalPages = totalPages;
    historyLoaded = true;
    state.loansTableMissing = state.loansTableMissing || Boolean(result.tableMissing);
    historyLoading = false;
    if (!els.loansModal.classList.contains('hidden')) {
      renderLoansModal();
    }
  } catch (err) {
    if (seq !== historyRequestSeq) return;
    historyLoading = false;
    if (!els.loansModal.classList.contains('hidden') && state.loansTab === 'history') {
      els.loansError.textContent = err?.message || t('loans.historyLoadFailed');
      els.loansError.classList.remove('hidden');
      renderLoansModal();
    }
  }
}

function renderLoansHistoryPagination() {
  if (!els.loansHistoryPagination) return;
  els.loansHistoryPagination.replaceChildren();
  if (state.loansTab !== 'history' || historyTotalPages <= 1) {
    els.loansHistoryPagination.classList.add('hidden');
    return;
  }
  els.loansHistoryPagination.classList.remove('hidden');

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'pagination-btn';
  prevBtn.textContent = t('gallery.prevPage');
  prevBtn.setAttribute('aria-label', t('gallery.prevPageAria'));
  prevBtn.disabled = historyPage <= 1 || historyLoading;
  prevBtn.addEventListener('click', () => {
    if (historyPage <= 1) return;
    loadLoanHistory(historyPage - 1);
  });

  const info = document.createElement('span');
  info.className = 'modal-pagination-summary';
  info.textContent = t('loans.historySummaryPaged', {
    page: historyPage,
    totalPages: historyTotalPages,
    total: historyTotalCount,
  });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'pagination-btn';
  nextBtn.textContent = t('gallery.nextPage');
  nextBtn.setAttribute('aria-label', t('gallery.nextPageAria'));
  nextBtn.disabled = historyPage >= historyTotalPages || historyLoading;
  nextBtn.addEventListener('click', () => {
    if (historyPage >= historyTotalPages) return;
    loadLoanHistory(historyPage + 1);
  });

  els.loansHistoryPagination.appendChild(prevBtn);
  els.loansHistoryPagination.appendChild(info);
  els.loansHistoryPagination.appendChild(nextBtn);
}

function buildLoanRow(loan, mini, tab) {
  const row = document.createElement('div');
  row.className = 'user-row';

  const meta = document.createElement('div');
  meta.className = 'user-meta';

  const nameLine = document.createElement('div');
  nameLine.className = 'user-name-line';

  if (mini) {
    const miniBtn = document.createElement('button');
    miniBtn.type = 'button';
    miniBtn.className = 'loan-mini-link';
    miniBtn.textContent = loan.quantity > 1 ? `${mini.name} ×${loan.quantity}` : mini.name;
    miniBtn.addEventListener('click', () => {
      closeLoansModal({ syncUrl: false });
      onSelectMiniCb(mini);
    });
    nameLine.appendChild(miniBtn);
  } else {
    const fallbackTitle = document.createElement('span');
    fallbackTitle.textContent = t('loans.fallbackTitle', { qty: loan.quantity });
    nameLine.appendChild(fallbackTitle);
  }

  const statusPill = document.createElement('span');
  if (tab === 'history') {
    if (loan.status === 'returned') {
      statusPill.className = 'status-pill approved';
      statusPill.textContent = t('loans.statusReturned');
    } else if (loan.status === 'declined') {
      statusPill.className = 'status-pill pending';
      statusPill.textContent = t('loans.statusDeclined');
    } else {
      statusPill.className = 'status-pill unconfirmed';
      statusPill.textContent = t('loans.statusCancelled');
    }
  } else {
    statusPill.className =
      loan.status === 'active' ? 'status-pill approved' : 'status-pill pending';
    statusPill.textContent =
      loan.status === 'active' ? t('loans.statusBorrowed') : t('loans.statusPending');
  }
  nameLine.appendChild(statusPill);
  meta.appendChild(nameLine);

  const profileId = state.profile?.id || null;
  const profileName = String(state.profile?.username ?? '')
    .trim()
    .toLowerCase();
  const isBorrower = Boolean(
    (loan.borrower_id && profileId && loan.borrower_id === profileId) ||
    (!loan.borrower_id &&
      profileName &&
      String(loan.borrower_name ?? '')
        .trim()
        .toLowerCase() === profileName)
  );

  const sub = document.createElement('span');
  sub.className = 'user-sub';
  if (tab === 'mine' || (tab === 'history' && isBorrower)) {
    renderRichText(sub, 'loans.ownerDetail', {
      owner: createUsernameNode(mini?.owner || t('common.unknown'), {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
  } else {
    renderRichText(sub, 'loans.borrowerDetail', {
      name: createUsernameNode(loan.borrower_name, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      }),
    });
  }
  const extraDetails = [];
  if (tab === 'history') {
    const rawDate = String(loan.returned_at || loan.updated_at || loan.created_at || '');
    if (rawDate) {
      extraDetails.push(t('loans.historyDateDetail', { date: rawDate.slice(0, 10) }));
    }
  } else if (loan.needed_by) {
    extraDetails.push(t('loans.neededByDetail', { date: loan.needed_by }));
  }
  if (loan.note) extraDetails.push(loan.note);
  if (extraDetails.length > 0) {
    sub.appendChild(document.createTextNode(` • ${extraDetails.join(' • ')}`));
  }
  meta.appendChild(sub);

  row.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'item-actions';

  if (tab === 'incoming') {
    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className = 'btn btn-primary btn-sm';
    approveBtn.textContent = t('loans.approve');
    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      try {
        await store.updateLoanStatus(loan.id, 'active');
        showToast(t('loans.approvedToast', { name: loan.borrower_name }));
        await refreshLoans();
      } catch (err) {
        showToast(err?.message || t('loans.approveFailed'), true);
        approveBtn.disabled = false;
      }
    });

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'btn btn-danger btn-sm';
    declineBtn.textContent = t('loans.decline');
    declineBtn.addEventListener('click', async () => {
      declineBtn.disabled = true;
      try {
        await store.updateLoanStatus(loan.id, 'declined');
        showToast(t('loans.declinedToast', { name: loan.borrower_name }));
        await refreshLoans();
      } catch (err) {
        showToast(err?.message || t('loans.declineFailed'), true);
        declineBtn.disabled = false;
      }
    });

    actions.appendChild(approveBtn);
    actions.appendChild(declineBtn);
  } else if (tab === 'lent') {
    const returnBtn = document.createElement('button');
    returnBtn.type = 'button';
    returnBtn.className = 'btn btn-primary btn-sm';
    returnBtn.textContent = t('loans.markReturned');
    returnBtn.addEventListener('click', async () => {
      returnBtn.disabled = true;
      try {
        await store.updateLoanStatus(loan.id, 'returned');
        showToast(t('loans.returnedToast', { name: loan.borrower_name }));
        await refreshLoans();
      } catch (err) {
        showToast(err?.message || t('loans.returnFailed'), true);
        returnBtn.disabled = false;
      }
    });
    actions.appendChild(returnBtn);
  } else if (tab === 'mine' && loan.status === 'pending') {
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary btn-sm';
    cancelBtn.textContent = t('loans.cancelRequest');
    cancelBtn.addEventListener('click', async () => {
      cancelBtn.disabled = true;
      try {
        await store.updateLoanStatus(loan.id, 'cancelled');
        showToast(t('loans.cancelledToast'));
        await refreshLoans();
      } catch (err) {
        showToast(err?.message || t('loans.cancelFailed'), true);
        cancelBtn.disabled = false;
      }
    });
    actions.appendChild(cancelBtn);
  }

  row.appendChild(actions);
  return row;
}

export function renderLoansModal() {
  els.loansSetupNotice.classList.toggle('hidden', !state.loansTableMissing);
  els.loansError.classList.add('hidden');

  const minisById = getMiniaturesMap();
  const categorized = categorizeLoansForUser(state.loans, minisById, state.profile);
  const { itemCount: bagCount } = summarizeBorrowBag(state.borrowBag);

  els.tabLoansIncoming.textContent = t('loans.tabIncomingCount', {
    count: categorized.incoming.length,
  });
  els.tabLoansLent.textContent = t('loans.tabLentCount', { count: categorized.lentOut.length });
  els.tabLoansMine.textContent = t('loans.tabMineCount', { count: categorized.myBorrows.length });
  if (els.tabLoansHistory) {
    els.tabLoansHistory.textContent = historyLoaded
      ? t('loans.tabHistoryCount', { count: historyTotalCount })
      : t('loans.tabHistory');
  }
  els.tabLoansBag.textContent = t('loans.tabBagCount', { count: bagCount });

  els.tabLoansIncoming.classList.toggle('active', state.loansTab === 'incoming');
  els.tabLoansIncoming.setAttribute('aria-selected', String(state.loansTab === 'incoming'));
  els.tabLoansLent.classList.toggle('active', state.loansTab === 'lent');
  els.tabLoansLent.setAttribute('aria-selected', String(state.loansTab === 'lent'));
  els.tabLoansMine.classList.toggle('active', state.loansTab === 'mine');
  els.tabLoansMine.setAttribute('aria-selected', String(state.loansTab === 'mine'));
  if (els.tabLoansHistory) {
    els.tabLoansHistory.classList.toggle('active', state.loansTab === 'history');
    els.tabLoansHistory.setAttribute('aria-selected', String(state.loansTab === 'history'));
  }
  els.tabLoansBag.classList.toggle('active', state.loansTab === 'bag');
  els.tabLoansBag.setAttribute('aria-selected', String(state.loansTab === 'bag'));

  const isBagTab = state.loansTab === 'bag';
  const isHistoryTab = state.loansTab === 'history';
  els.loansList.classList.toggle('hidden', isBagTab);
  els.loansBagPanel.classList.toggle('hidden', !isBagTab);

  if (isBagTab) {
    els.loansHistoryPagination?.classList.add('hidden');
    renderBorrowBagPanel();
    return;
  }

  if (isHistoryTab) {
    els.loansList.replaceChildren();
    if (historyLoading && historyLoans.length === 0) {
      const loading = document.createElement('p');
      loading.className = 'upload-hint';
      loading.textContent = t('loans.loadingHistory');
      els.loansList.appendChild(loading);
      els.loansHistoryPagination?.classList.add('hidden');
      return;
    }
    if (historyLoans.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'upload-hint';
      empty.textContent = t('loans.emptyHistory');
      els.loansList.appendChild(empty);
      els.loansHistoryPagination?.classList.add('hidden');
      return;
    }
    for (const loan of historyLoans) {
      els.loansList.appendChild(buildLoanRow(loan, minisById.get(loan.miniature_id), 'history'));
    }
    renderLoansHistoryPagination();
    return;
  }

  els.loansHistoryPagination?.classList.add('hidden');

  let activeList = categorized.incoming;
  let emptyText = t('loans.emptyIncoming');
  if (state.loansTab === 'lent') {
    activeList = categorized.lentOut;
    emptyText = t('loans.emptyLent');
  } else if (state.loansTab === 'mine') {
    activeList = categorized.myBorrows;
    emptyText = t('loans.emptyMine');
  }

  els.loansList.replaceChildren();
  if (activeList.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = emptyText;
    els.loansList.appendChild(empty);
    return;
  }

  if (state.loansTab === 'incoming') {
    const groupsById = new Map();
    const renderQueue = [];
    for (const loan of activeList) {
      if (loan.request_group_id) {
        if (!groupsById.has(loan.request_group_id)) {
          const groupEntries = [];
          groupsById.set(loan.request_group_id, groupEntries);
          renderQueue.push({ type: 'group', groupId: loan.request_group_id, loans: groupEntries });
        }
        groupsById.get(loan.request_group_id).push(loan);
      } else {
        renderQueue.push({ type: 'single', loan });
      }
    }

    for (const entry of renderQueue) {
      if (entry.type === 'single' || entry.loans.length < 2) {
        const singleLoans = entry.type === 'single' ? [entry.loan] : entry.loans;
        for (const loan of singleLoans) {
          els.loansList.appendChild(
            buildLoanRow(loan, minisById.get(loan.miniature_id), 'incoming')
          );
        }
        continue;
      }

      const first = entry.loans[0];
      const groupCard = document.createElement('div');
      groupCard.className = 'loan-group-card';

      const header = document.createElement('div');
      header.className = 'loan-group-header';

      const meta = document.createElement('div');
      meta.className = 'user-meta';
      const title = document.createElement('span');
      title.className = 'loan-group-title';
      renderRichText(
        title,
        'loans.groupTitle',
        {
          borrower: createUsernameNode(first.borrower_name, {
            contributorsByName: state.contributorsByName,
            currentProfile: state.profile,
            miniatures: state.miniatures,
          }),
        },
        { count: entry.loans.length }
      );
      meta.appendChild(title);

      const extraParts = [];
      if (first.needed_by) extraParts.push(t('loans.neededByDetail', { date: first.needed_by }));
      if (first.note) extraParts.push(first.note);
      if (extraParts.length > 0) {
        const sub = document.createElement('span');
        sub.className = 'user-sub';
        sub.textContent = extraParts.join(' • ');
        meta.appendChild(sub);
      }
      header.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const approveAllBtn = document.createElement('button');
      approveAllBtn.type = 'button';
      approveAllBtn.className = 'btn btn-primary btn-sm';
      approveAllBtn.textContent = t('loans.approveAll');
      approveAllBtn.addEventListener('click', async () => {
        approveAllBtn.disabled = true;
        declineAllBtn.disabled = true;
        try {
          for (const loan of entry.loans) {
            await store.updateLoanStatus(loan.id, 'active');
          }
          showToast(
            t('loans.approvedAllToast', {
              count: entry.loans.length,
              name: first.borrower_name,
            })
          );
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || t('loans.approveAllFailed'), true);
          await refreshLoans();
        }
      });

      const declineAllBtn = document.createElement('button');
      declineAllBtn.type = 'button';
      declineAllBtn.className = 'btn btn-danger btn-sm';
      declineAllBtn.textContent = t('loans.declineAll');
      declineAllBtn.addEventListener('click', async () => {
        approveAllBtn.disabled = true;
        declineAllBtn.disabled = true;
        try {
          for (const loan of entry.loans) {
            await store.updateLoanStatus(loan.id, 'declined');
          }
          showToast(
            t('loans.declinedAllToast', {
              count: entry.loans.length,
              name: first.borrower_name,
            })
          );
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || t('loans.declineAllFailed'), true);
          await refreshLoans();
        }
      });

      actions.appendChild(approveAllBtn);
      actions.appendChild(declineAllBtn);
      header.appendChild(actions);
      groupCard.appendChild(header);

      const rowsWrap = document.createElement('div');
      rowsWrap.className = 'loan-group-rows';
      for (const loan of entry.loans) {
        rowsWrap.appendChild(buildLoanRow(loan, minisById.get(loan.miniature_id), 'incoming'));
      }
      groupCard.appendChild(rowsWrap);
      els.loansList.appendChild(groupCard);
    }
    return;
  }

  for (const loan of activeList) {
    els.loansList.appendChild(buildLoanRow(loan, minisById.get(loan.miniature_id), state.loansTab));
  }
}

export async function openLoansModal({ tab = null, historyMode = 'push' } = {}) {
  if (!canContribute(state.profile)) return;
  reconcileBorrowBag({ notify: tab === 'bag' });
  const { incoming } = categorizeLoansForUser(state.loans, getMiniaturesMap(), state.profile);
  const { itemCount: bagCount } = summarizeBorrowBag(state.borrowBag);
  if (tab && ['incoming', 'lent', 'mine', 'history', 'bag'].includes(tab)) {
    state.loansTab = tab;
  } else {
    state.loansTab =
      incoming.length > 0 ? 'incoming' : bagCount > 0 ? 'bag' : state.loansTab || 'incoming';
  }
  els.loansModal.classList.remove('hidden');
  renderLoansModal();
  activateModal(els.loansModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'loans', tab: state.loansTab }, historyMode);
  }
  await refreshLoans();
  if (state.loansTab === 'history' && !historyLoaded) {
    await loadLoanHistory(1);
  }
}

export function closeLoansModal({ syncUrl = true } = {}) {
  if (!els.loansModal.classList.contains('hidden')) {
    els.loansModal.classList.add('hidden');
    deactivateModal(els.loansModal);
  }
  if (syncUrl) {
    syncModalUrl(null, 'replace');
  }
}

export function wireLoansEvents({
  onRender = () => {},
  onDetailRefresh = () => {},
  onSelectMini = () => {},
} = {}) {
  onRenderCb = onRender;
  onDetailRefreshCb = onDetailRefresh;
  onSelectMiniCb = onSelectMini;

  els.loansOpenBtn.addEventListener('click', () => openLoansModal());
  els.loansShareBtn.addEventListener('click', () => {
    copyShareUrl({ type: 'loans', tab: state.loansTab }, t('loans.shareLabel'));
  });
  els.loansRefreshBtn.addEventListener('click', refreshLoans);
  els.loansCloseBtn.addEventListener('click', () => closeLoansModal());
  els.loansModal.addEventListener('click', (e) => {
    if (e.target === els.loansModal) closeLoansModal();
  });

  els.tabLoansIncoming.addEventListener('click', () => {
    state.loansTab = 'incoming';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
  els.tabLoansLent.addEventListener('click', () => {
    state.loansTab = 'lent';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
  els.tabLoansMine.addEventListener('click', () => {
    state.loansTab = 'mine';
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
  if (els.tabLoansHistory) {
    els.tabLoansHistory.addEventListener('click', () => {
      state.loansTab = 'history';
      renderLoansModal();
      syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
      loadLoanHistory(historyLoaded ? historyPage : 1);
    });
  }
  els.tabLoansBag.addEventListener('click', () => {
    state.loansTab = 'bag';
    reconcileBorrowBag({ notify: true });
    renderLoansModal();
    syncModalUrl({ type: 'loans', tab: state.loansTab }, 'replace');
  });
}
