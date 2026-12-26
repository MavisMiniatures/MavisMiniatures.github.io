import { buildBorrowedQuantityMap, canContribute, categorizeLoansForUser } from '../filters.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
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

export function renderLoansButton() {
  els.loansOpenBtn.replaceChildren();
  const label = document.createElement('span');
  label.textContent = 'Loans';
  els.loansOpenBtn.appendChild(label);

  if (!canContribute(state.profile)) return;
  const { incoming } = categorizeLoansForUser(state.loans, getMiniaturesMap(), state.profile);
  if (incoming.length > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(incoming.length);
    els.loansOpenBtn.appendChild(pill);
  }
}

export async function refreshLoans() {
  try {
    const [loanResult, availResult] = await Promise.all([
      store.listLoans(),
      store.listAvailability(),
    ]);
    state.loans = loanResult.loans;
    state.loansTableMissing = Boolean(loanResult.tableMissing);
    state.availability =
      availResult.availability instanceof Map
        ? availResult.availability
        : buildBorrowedQuantityMap(loanResult.loans);
    renderLoansButton();
    onRenderCb();
    if (state.selectedMiniature && !els.detailModal.classList.contains('hidden')) {
      onDetailRefreshCb(state.selectedMiniature);
    }
    if (!els.loansModal.classList.contains('hidden')) {
      renderLoansModal();
    }
  } catch {
    // Non-fatal if loans fail to load
  }
}

export function renderLoansModal() {
  els.loansSetupNotice.classList.toggle('hidden', !state.loansTableMissing);
  els.loansError.classList.add('hidden');

  const minisById = getMiniaturesMap();
  const categorized = categorizeLoansForUser(state.loans, minisById, state.profile);

  els.tabLoansIncoming.textContent = `Incoming (${categorized.incoming.length})`;
  els.tabLoansLent.textContent = `Lent Out (${categorized.lentOut.length})`;
  els.tabLoansMine.textContent = `My Borrows (${categorized.myBorrows.length})`;

  els.tabLoansIncoming.classList.toggle('active', state.loansTab === 'incoming');
  els.tabLoansIncoming.setAttribute('aria-selected', String(state.loansTab === 'incoming'));
  els.tabLoansLent.classList.toggle('active', state.loansTab === 'lent');
  els.tabLoansLent.setAttribute('aria-selected', String(state.loansTab === 'lent'));
  els.tabLoansMine.classList.toggle('active', state.loansTab === 'mine');
  els.tabLoansMine.setAttribute('aria-selected', String(state.loansTab === 'mine'));

  let activeList = categorized.incoming;
  let emptyText = 'No incoming borrow requests.';
  if (state.loansTab === 'lent') {
    activeList = categorized.lentOut;
    emptyText = 'None of your miniatures are currently lent out.';
  } else if (state.loansTab === 'mine') {
    activeList = categorized.myBorrows;
    emptyText = 'You have no pending requests or active borrows.';
  }

  els.loansList.replaceChildren();
  if (activeList.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = emptyText;
    els.loansList.appendChild(empty);
    return;
  }

  for (const loan of activeList) {
    const mini = minisById.get(loan.miniature_id);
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
      fallbackTitle.textContent = `Miniature ×${loan.quantity}`;
      nameLine.appendChild(fallbackTitle);
    }

    const statusPill = document.createElement('span');
    statusPill.className =
      loan.status === 'active' ? 'status-pill approved' : 'status-pill pending';
    statusPill.textContent = loan.status === 'active' ? 'Borrowed' : 'Pending';
    nameLine.appendChild(statusPill);
    meta.appendChild(nameLine);

    const details = [];
    if (state.loansTab === 'mine') {
      details.push(`Owner: ${mini?.owner || 'Unknown'}`);
    } else {
      details.push(`Borrower: ${loan.borrower_name}`);
    }
    if (loan.needed_by) details.push(`Needed by: ${loan.needed_by}`);
    if (loan.note) details.push(loan.note);

    const sub = document.createElement('span');
    sub.className = 'user-sub';
    sub.textContent = details.join(' • ');
    meta.appendChild(sub);

    row.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'roadmap-item-actions';

    if (state.loansTab === 'incoming') {
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-primary btn-sm';
      approveBtn.textContent = 'Approve';
      approveBtn.addEventListener('click', async () => {
        approveBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'active');
          showToast(`Approved request from ${loan.borrower_name}!`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not approve request.', true);
          approveBtn.disabled = false;
        }
      });

      const declineBtn = document.createElement('button');
      declineBtn.type = 'button';
      declineBtn.className = 'btn btn-danger btn-sm';
      declineBtn.textContent = 'Decline';
      declineBtn.addEventListener('click', async () => {
        declineBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'declined');
          showToast(`Declined request from ${loan.borrower_name}.`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not decline request.', true);
          declineBtn.disabled = false;
        }
      });

      actions.appendChild(approveBtn);
      actions.appendChild(declineBtn);
    } else if (state.loansTab === 'lent') {
      const returnBtn = document.createElement('button');
      returnBtn.type = 'button';
      returnBtn.className = 'btn btn-primary btn-sm';
      returnBtn.textContent = 'Mark Returned';
      returnBtn.addEventListener('click', async () => {
        returnBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'returned');
          showToast(`Marked returned from ${loan.borrower_name}.`);
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not mark returned.', true);
          returnBtn.disabled = false;
        }
      });
      actions.appendChild(returnBtn);
    } else if (state.loansTab === 'mine' && loan.status === 'pending') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary btn-sm';
      cancelBtn.textContent = 'Cancel Request';
      cancelBtn.addEventListener('click', async () => {
        cancelBtn.disabled = true;
        try {
          await store.updateLoanStatus(loan.id, 'cancelled');
          showToast('Borrow request cancelled.');
          await refreshLoans();
        } catch (err) {
          showToast(err?.message || 'Could not cancel request.', true);
          cancelBtn.disabled = false;
        }
      });
      actions.appendChild(cancelBtn);
    }

    row.appendChild(actions);
    els.loansList.appendChild(row);
  }
}

export async function openLoansModal({ tab = null, historyMode = 'push' } = {}) {
  if (!canContribute(state.profile)) return;
  const { incoming } = categorizeLoansForUser(state.loans, getMiniaturesMap(), state.profile);
  if (tab && ['incoming', 'lent', 'mine'].includes(tab)) {
    state.loansTab = tab;
  } else {
    state.loansTab = incoming.length > 0 ? 'incoming' : state.loansTab || 'incoming';
  }
  els.loansModal.classList.remove('hidden');
  renderLoansModal();
  activateModal(els.loansModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'loans', tab: state.loansTab }, historyMode);
  }
  await refreshLoans();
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
    copyShareUrl({ type: 'loans', tab: state.loansTab }, 'Loans');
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
}
