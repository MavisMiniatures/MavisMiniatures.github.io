import { normalizeTags } from '../filters.js';
import { t } from '../i18n.js';

export function sanitizeMiniatureRecord(raw) {
  return {
    id: raw.id,
    name: String(raw.name ?? '').trim(),
    owner: String(raw.owner ?? '').trim(),
    creature_type: String(raw.creature_type ?? '').trim(),
    size: String(raw.size ?? '').trim(),
    system: String(raw.system ?? '').trim(),
    subtitle: String(raw.subtitle ?? '').trim(),
    quantity: Math.max(1, Number.parseInt(raw.quantity, 10) || 1),
    lendable: raw.lendable !== false,
    tags: normalizeTags(raw.tags),
    notes: String(raw.notes ?? '').trim(),
    image_url: String(raw.image_url ?? '').trim(),
    image_path: raw.image_path || null,
    created_by: raw.created_by || null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
  };
}

export function sanitizeProfileRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    username: String(raw.username ?? '').trim() || t('common.adventurer'),
    email: String(raw.email ?? '').trim(),
    email_confirmed_at: raw.email_confirmed_at || null,
    pending_email: String(raw.pending_email ?? '').trim() || null,
    notify_borrow_requests: raw.notify_borrow_requests !== false,
    notify_admin_approvals: raw.notify_admin_approvals !== false,
    approved: Boolean(raw.approved),
    is_admin: Boolean(raw.is_admin),
    created_at: raw.created_at || new Date().toISOString(),
    error: raw.error ? String(raw.error) : null,
  };
}

export function sanitizeFeedbackRecord(raw) {
  return {
    id: raw.id,
    user_id: raw.user_id || null,
    author_name: String(raw.author_name ?? '').trim() || t('common.adventurer'),
    category:
      String(raw.category ?? 'feature')
        .trim()
        .toLowerCase() === 'bug'
        ? 'bug'
        : 'feature',
    title: String(raw.title ?? '').trim(),
    description: String(raw.description ?? '').trim(),
    page_url: raw.page_url ? String(raw.page_url).trim() : null,
    user_agent: raw.user_agent ? String(raw.user_agent).trim() : null,
    status:
      String(raw.status ?? 'open')
        .trim()
        .toLowerCase() === 'reviewed'
        ? 'reviewed'
        : 'open',
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
  };
}

export function isMissingFeedbackTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('feedback_submissions') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function sanitizeLoanRecord(raw) {
  return {
    id: raw.id,
    miniature_id: raw.miniature_id,
    borrower_id: raw.borrower_id || null,
    borrower_name: String(raw.borrower_name ?? '').trim() || t('common.adventurer'),
    quantity: Math.max(1, Number.parseInt(raw.quantity, 10) || 1),
    status: String(raw.status ?? 'pending')
      .trim()
      .toLowerCase(),
    note: String(raw.note ?? '').trim(),
    needed_by: raw.needed_by || null,
    request_group_id: raw.request_group_id || null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
    returned_at: raw.returned_at || null,
  };
}

export function isMissingLoansTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('loans') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingAvailabilityTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('miniature_availability') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingLoanBatchRpcError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    (msg.includes('request_loan_batch') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingAccountRpcError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('update_own_username') ||
      msg.includes('is_username_available') ||
      msg.includes('resolve_password_reset_email') ||
      msg.includes('update_own_notification_preferences')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function getAuthRedirectUrl(authAction) {
  if (typeof window !== 'undefined' && window.location) {
    const base = `${window.location.origin}${window.location.pathname}`;
    return authAction ? `${base}?auth=${encodeURIComponent(authAction)}` : base;
  }
  return 'https://mavisminiatures.github.io/';
}

export function formatDisplayUsername(input) {
  const clean = String(input ?? '').trim();
  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  if (!base) return t('common.adventurer');
  return base.charAt(0).toUpperCase() + base.slice(1);
}
