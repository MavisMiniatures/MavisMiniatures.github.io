import { canContribute, countUnreadMessages, validateDirectMessageInput } from '../filters.js';
import { t } from '../i18n.js';
import { activateModal, deactivateModal } from '../modal-a11y.js';
import { copyShareUrl, els, showToast, state, store, syncModalUrl } from '../state.js';
import { renderUsernameWithSymbol } from '../username-symbols.js';

let conversations = [];
let dmTableMissing = false;
let dmLoading = false;
let activeConversationId = '';
let unreadCount = 0;

function getOtherParticipant(conv, myUserId) {
  const list = Array.isArray(conv?.participants) ? conv.participants : [];
  return list.find((p) => p.user_id !== myUserId) || list[0] || null;
}

export function renderMessagesButton() {
  if (!els.messagesOpenBtn) return;
  const label = t('header.messages');
  els.messagesOpenBtn.replaceChildren();
  const textSpan = document.createElement('span');
  textSpan.textContent = label;
  els.messagesOpenBtn.appendChild(textSpan);

  if (unreadCount > 0) {
    const pill = document.createElement('span');
    pill.className = 'count-pill';
    pill.textContent = String(unreadCount);
    els.messagesOpenBtn.appendChild(pill);
    els.messagesOpenBtn.setAttribute(
      'aria-label',
      `${label} (${t('messages.unreadAria', { count: unreadCount })})`
    );
  } else {
    els.messagesOpenBtn.setAttribute('aria-label', label);
  }
}

function populateRecipientPicker() {
  if (!els.messagesRecipientSelect) return;
  const myId = state.user?.id || '';
  const prev = els.messagesRecipientSelect.value || '';
  els.messagesRecipientSelect.replaceChildren();

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = t('messages.selectRecipientPlaceholder');
  els.messagesRecipientSelect.appendChild(placeholder);

  const others =
    state.contributorsByName instanceof Map
      ? Array.from(state.contributorsByName.values())
          .filter((p) => p && p.id && p.id !== myId)
          .sort((a, b) => String(a.username ?? '').localeCompare(String(b.username ?? '')))
      : [];

  for (const contrib of others) {
    const opt = document.createElement('option');
    opt.value = contrib.id;
    opt.textContent = contrib.username;
    els.messagesRecipientSelect.appendChild(opt);
  }
  els.messagesRecipientSelect.value = prev;
}

export async function refreshUnreadMessageCount() {
  if (!canContribute(state.profile) || typeof store.listDmConversations !== 'function') {
    unreadCount = 0;
    renderMessagesButton();
    return;
  }
  try {
    const res = await store.listDmConversations();
    conversations = Array.isArray(res?.conversations) ? res.conversations : [];
    dmTableMissing = Boolean(res?.tableMissing);
    unreadCount = countUnreadMessages(conversations, state.user?.id);
    renderMessagesButton();
  } catch {
    // Non-fatal background check
  }
}

export async function loadMessages() {
  if (!canContribute(state.profile) || typeof store.listDmConversations !== 'function') return;
  dmLoading = true;
  els.messagesError?.classList.add('hidden');
  renderMessagesModal();
  try {
    const res = await store.listDmConversations();
    conversations = Array.isArray(res?.conversations) ? res.conversations : [];
    dmTableMissing = Boolean(res?.tableMissing);
    unreadCount = countUnreadMessages(conversations, state.user?.id);
    if (!activeConversationId && conversations.length > 0) {
      activeConversationId = conversations[0].id;
    } else if (activeConversationId && !conversations.some((c) => c.id === activeConversationId)) {
      activeConversationId = conversations[0]?.id || '';
    }
    renderMessagesButton();
  } catch (err) {
    if (els.messagesError) {
      els.messagesError.textContent = err?.message || t('messages.loadFailed');
      els.messagesError.classList.remove('hidden');
    }
  } finally {
    dmLoading = false;
    renderMessagesModal();
  }
}

async function selectConversation(conversationId) {
  activeConversationId = conversationId;
  renderMessagesModal();
  if (typeof store.markDmConversationRead === 'function') {
    try {
      await store.markDmConversationRead(conversationId);
      const myId = state.user?.id;
      const nowIso = new Date().toISOString();
      conversations = conversations.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              participants: c.participants.map((p) =>
                p.user_id === myId ? { ...p, last_read_at: nowIso } : p
              ),
            }
          : c
      );
      unreadCount = countUnreadMessages(conversations, myId);
      renderMessagesButton();
      renderMessagesModal();
    } catch {
      // Non-fatal
    }
  }
}

export function renderMessagesModal() {
  if (!els.messagesModal || !els.messagesConvList || !els.messagesThread) return;
  els.messagesSetupNotice?.classList.toggle('hidden', !dmTableMissing);
  populateRecipientPicker();

  const myId = state.user?.id || '';
  els.messagesConvList.replaceChildren();

  if (dmLoading && conversations.length === 0) {
    const loading = document.createElement('p');
    loading.className = 'upload-hint';
    loading.textContent = t('lfg.loading');
    els.messagesConvList.appendChild(loading);
  } else if (conversations.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('messages.emptyInbox');
    els.messagesConvList.appendChild(empty);
  } else {
    for (const conv of conversations) {
      const other = getOtherParticipant(conv, myId);
      const convUnread = countUnreadMessages([conv], myId);
      const lastMsg = conv.messages?.[conv.messages.length - 1] || null;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = conv.id === activeConversationId ? 'dm-conv-item active' : 'dm-conv-item';

      const top = document.createElement('div');
      top.className = 'dm-conv-top';
      const name = document.createElement('strong');
      renderUsernameWithSymbol(name, other?.username || t('common.adventurer'), {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      });
      top.appendChild(name);
      if (convUnread > 0) {
        const badge = document.createElement('span');
        badge.className = 'count-pill';
        badge.textContent = String(convUnread);
        top.appendChild(badge);
      }
      btn.appendChild(top);

      if (lastMsg) {
        const preview = document.createElement('span');
        preview.className = 'dm-conv-preview';
        preview.textContent = lastMsg.body;
        btn.appendChild(preview);
      }

      btn.addEventListener('click', () => selectConversation(conv.id));
      els.messagesConvList.appendChild(btn);
    }
  }

  const activeConv = conversations.find((c) => c.id === activeConversationId) || null;
  els.messagesThread.replaceChildren();
  els.messagesComposer?.classList.toggle('hidden', !activeConv);

  if (!activeConv) {
    const hint = document.createElement('p');
    hint.className = 'upload-hint';
    hint.textContent = t('messages.selectConversationHint');
    els.messagesThread.appendChild(hint);
    return;
  }

  const other = getOtherParticipant(activeConv, myId);
  if (els.messagesThreadTitle) {
    renderUsernameWithSymbol(els.messagesThreadTitle, other?.username || t('common.adventurer'), {
      contributorsByName: state.contributorsByName,
      currentProfile: state.profile,
      miniatures: state.miniatures,
    });
  }

  const msgs = Array.isArray(activeConv.messages) ? activeConv.messages : [];
  if (msgs.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'upload-hint';
    empty.textContent = t('messages.noMessagesYet');
    els.messagesThread.appendChild(empty);
  } else {
    for (const msg of msgs) {
      const bubble = document.createElement('div');
      const isMine = msg.sender_id === myId;
      bubble.className = isMine ? 'dm-bubble is-mine' : 'dm-bubble';

      const meta = document.createElement('div');
      meta.className = 'dm-bubble-meta';
      const sender = document.createElement('strong');
      renderUsernameWithSymbol(sender, msg.sender_name, {
        contributorsByName: state.contributorsByName,
        currentProfile: state.profile,
        miniatures: state.miniatures,
      });
      meta.appendChild(sender);
      const time = document.createElement('span');
      time.textContent = String(msg.created_at ?? '')
        .slice(0, 16)
        .replace('T', ' ');
      meta.appendChild(time);
      bubble.appendChild(meta);

      const text = document.createElement('p');
      text.className = 'dm-bubble-text';
      text.textContent = msg.body;
      bubble.appendChild(text);

      els.messagesThread.appendChild(bubble);
    }
    els.messagesThread.scrollTop = els.messagesThread.scrollHeight;
  }
}

export function refreshMessagesModalLanguage() {
  renderMessagesButton();
  if (!els.messagesModal || els.messagesModal.classList.contains('hidden')) return;
  renderMessagesModal();
}

export async function openMessagesModal({ historyMode = 'push' } = {}) {
  if (!els.messagesModal || !canContribute(state.profile)) return;
  els.messagesError?.classList.add('hidden');
  els.messagesModal.classList.remove('hidden');
  activateModal(els.messagesModal);
  if (historyMode !== 'none') {
    syncModalUrl({ type: 'messages' }, historyMode);
  }
  await loadMessages();
  if (activeConversationId) {
    await selectConversation(activeConversationId);
  }
}

export async function openMessagesWithUser(otherUserId) {
  if (!otherUserId || !canContribute(state.profile)) return;
  try {
    const convId = await store.openDmConversation(otherUserId);
    activeConversationId = convId;
    await openMessagesModal();
  } catch (err) {
    showToast(err?.message || t('messages.sendFailed'), true);
  }
}

export function closeMessagesModal({ syncUrl = true } = {}) {
  if (els.messagesModal && !els.messagesModal.classList.contains('hidden')) {
    els.messagesModal.classList.add('hidden');
    deactivateModal(els.messagesModal);
  }
  if (syncUrl && (!els.profilePage || els.profilePage.classList.contains('hidden'))) {
    syncModalUrl(null, 'replace');
  }
}

export function wireMessagesEvents() {
  els.messagesOpenBtn?.addEventListener('click', () => openMessagesModal());
  els.messagesCloseBtn?.addEventListener('click', () => closeMessagesModal());
  els.messagesRefreshBtn?.addEventListener('click', loadMessages);
  els.messagesShareBtn?.addEventListener('click', () => {
    copyShareUrl({ type: 'messages' }, t('messages.shareLabel'));
  });
  els.messagesModal?.addEventListener('click', (e) => {
    if (e.target === els.messagesModal) closeMessagesModal();
  });

  els.messagesStartBtn?.addEventListener('click', async () => {
    const otherId = els.messagesRecipientSelect?.value || '';
    if (!otherId) return;
    els.messagesStartBtn.disabled = true;
    try {
      const convId = await store.openDmConversation(otherId);
      activeConversationId = convId;
      await loadMessages();
      await selectConversation(convId);
    } catch (err) {
      showToast(err?.message || t('messages.sendFailed'), true);
    } finally {
      els.messagesStartBtn.disabled = false;
    }
  });

  els.messagesComposer?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeConversationId || !els.messagesInput) return;
    const check = validateDirectMessageInput(els.messagesInput.value);
    if (!check.valid) {
      showToast(check.error, true);
      return;
    }
    if (els.messagesSendBtn) els.messagesSendBtn.disabled = true;
    try {
      await store.sendDmMessage(activeConversationId, check.value);
      els.messagesInput.value = '';
      await loadMessages();
    } catch (err) {
      showToast(err?.message || t('messages.sendFailed'), true);
    } finally {
      if (els.messagesSendBtn) els.messagesSendBtn.disabled = false;
    }
  });
}
