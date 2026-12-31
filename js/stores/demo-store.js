import { AI_FORBIDDEN_TAGS, CONFIG, CREATURE_TYPES, SIZES } from '../config.js';
import { SEED_LOANS, SEED_MINIATURES } from '../seed-data.js';
import {
  buildBorrowedQuantityMap,
  canEditMiniature,
  filterProfilesByQuery,
  getEmailConfirmationState,
  getMiniatureAvailability,
  getPasswordResetEligibilityMessage,
  isAdmin,
  isRealEmail,
  normalizeTags,
  paginateItems,
  parseAuthCallbackParams,
  sanitizeAiNameHint,
  sanitizeAiSuggestion,
  sortProfilesForAdmin,
  usernameToEmail,
  validateContactEmail,
  validateFeedbackSubmission,
  validateProfileDetailsInput,
  validateUsername,
} from '../filters.js';
import { t } from '../i18n.js';
import { blobToDataUrl, compressImage, createGalleryThumbnail } from '../image-utils.js';
import {
  createLocalCollectionsAdapter,
  formatDisplayUsername,
  sanitizeFeedbackRecord,
  sanitizeLoanRecord,
  sanitizeMiniatureRecord,
  sanitizeProfileRecord,
  sanitizePublicContributorRecord,
} from './shared.js';

const DEMO_MINIATURES_KEY = 'mavis_demo_miniatures_v1';
const DEMO_USER_KEY = 'mavis_demo_user_v1';
const DEMO_PROFILES_KEY = 'mavis_demo_profiles_v1';
const DEMO_FEEDBACK_KEY = 'mavis_demo_feedback_v1';
const DEMO_LOANS_KEY = 'mavis_demo_loans_v1';
const DEMO_COLLECTIONS_KEY = 'mavis_demo_collections_v1';

const DEFAULT_DEMO_PROFILES = [
  {
    id: 'demo-mavis',
    username: 'Mavis',
    email: 'mavis@example.com',
    email_confirmed_at: '2024-01-01T10:00:00.000Z',
    pending_email: null,
    notify_borrow_requests: true,
    notify_admin_approvals: true,
    approved: true,
    is_admin: true,
    location_country: 'Switzerland',
    location_region: 'Zurich',
    location_city: 'Zurich',
    pickup_hubs: 'Local game store meetup',
    exchange_preferences: ['local_pickup'],
    bio: 'Collector, painter, and forever DM sharing tabletop miniatures with friends.',
    favorite_systems: ['Dungeons and Dragons'],
    specialties: ['painter', 'dm'],
    badges: ['founder'],
    created_at: '2024-01-01T10:00:00.000Z',
  },
  {
    id: 'demo-alex',
    username: 'Alex',
    email: `alex@${CONFIG.USERNAME_EMAIL_DOMAIN}`,
    email_confirmed_at: null,
    pending_email: null,
    notify_borrow_requests: true,
    notify_admin_approvals: true,
    approved: false,
    is_admin: false,
    badges: ['founder'],
    created_at: '2024-01-10T10:00:00.000Z',
  },
];

export function createDemoStore() {
  let authCallback = null;
  const collections = createLocalCollectionsAdapter(DEMO_COLLECTIONS_KEY);

  function loadMiniatures() {
    try {
      const raw = localStorage.getItem(DEMO_MINIATURES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(sanitizeMiniatureRecord);
        }
      }
    } catch {
      // Fall back to seed data if storage is corrupted
    }
    const seeded = SEED_MINIATURES.map(sanitizeMiniatureRecord);
    saveMiniatures(seeded);
    return seeded;
  }

  function saveMiniatures(list) {
    try {
      localStorage.setItem(DEMO_MINIATURES_KEY, JSON.stringify(list));
    } catch (err) {
      if (err && err.name === 'QuotaExceededError') {
        throw new Error(t('store.storageQuotaExceeded'), { cause: err });
      }
      throw err;
    }
  }

  function loadProfiles() {
    try {
      const raw = localStorage.getItem(DEMO_PROFILES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(sanitizeProfileRecord);
        }
      }
    } catch {
      // Fall back to defaults
    }
    const defaults = DEFAULT_DEMO_PROFILES.map(sanitizeProfileRecord);
    saveProfiles(defaults);
    return defaults;
  }

  function saveProfiles(list) {
    localStorage.setItem(DEMO_PROFILES_KEY, JSON.stringify(list));
  }

  function loadFeedbackItems() {
    try {
      const raw = localStorage.getItem(DEMO_FEEDBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(sanitizeFeedbackRecord);
        }
      }
    } catch {
      // Fall back to empty list
    }
    return [];
  }

  function saveFeedbackItems(list) {
    localStorage.setItem(DEMO_FEEDBACK_KEY, JSON.stringify(list));
  }

  function loadLoans() {
    try {
      const raw = localStorage.getItem(DEMO_LOANS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(sanitizeLoanRecord);
        }
      }
    } catch {
      // Fall back to defaults
    }
    const seeded = SEED_LOANS.map(sanitizeLoanRecord);
    saveLoans(seeded);
    return seeded;
  }

  function saveLoans(list) {
    localStorage.setItem(DEMO_LOANS_KEY, JSON.stringify(list));
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(DEMO_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getProfile() {
    const user = getUser();
    if (!user) return null;
    const profiles = loadProfiles();
    return profiles.find((p) => p.id === user.id) || null;
  }

  function notifyAuth(event = 'AUTH_SYNC', initialCallback = null) {
    if (typeof authCallback === 'function') {
      authCallback({
        user: getUser(),
        profile: getProfile(),
        event,
        initialCallback,
      });
    }
  }

  function buildDemoUser(profile) {
    return {
      id: profile.id,
      email: profile.email,
      user_metadata: { display_name: profile.username },
    };
  }

  return {
    mode: 'demo',

    async initAuth(cb) {
      authCallback = cb;
      loadProfiles();
      const initialCallback =
        typeof window !== 'undefined' && window.location
          ? parseAuthCallbackParams(window.location.search, window.location.hash)
          : null;
      notifyAuth('INITIAL_SESSION', initialCallback);
    },

    getUser,
    getProfile,

    async refreshProfile() {
      const profile = getProfile();
      notifyAuth();
      return profile;
    },

    async signIn(username, password) {
      const cleanName = String(username ?? '').trim();
      const cleanPass = String(password ?? '');
      if (!cleanName || !cleanPass) {
        throw new Error(t('store.credentialsRequired'));
      }

      const email = usernameToEmail(cleanName, CONFIG.USERNAME_EMAIL_DOMAIN);
      const profiles = loadProfiles();
      let profile = profiles.find(
        (p) =>
          p.email.toLowerCase() === email.toLowerCase() ||
          p.username.toLowerCase() === cleanName.toLowerCase()
      );

      if (!profile) {
        const isDefaultAdmin = cleanName.toLowerCase() === 'mavis';
        profile = sanitizeProfileRecord({
          id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          username: formatDisplayUsername(cleanName),
          email,
          approved: isDefaultAdmin,
          is_admin: isDefaultAdmin,
          created_at: new Date().toISOString(),
        });
        profiles.push(profile);
        saveProfiles(profiles);
      }

      const user = buildDemoUser(profile);
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
      notifyAuth();
      return { user, profile };
    },

    async signUp(username, email, password) {
      const userCheck = validateUsername(username);
      if (!userCheck.valid) {
        throw new Error(userCheck.error);
      }
      const emailCheck = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!emailCheck.valid) {
        throw new Error(emailCheck.error);
      }
      const cleanPass = String(password ?? '');
      if (cleanPass.length < 6) {
        throw new Error(t('validation.passwordMinLength'));
      }

      const profiles = loadProfiles();
      const duplicateUser = profiles.find(
        (p) => p.username.toLowerCase() === userCheck.value.toLowerCase()
      );
      if (duplicateUser) {
        throw new Error(t('store.usernameTakenSignIn'));
      }
      const duplicateEmail = profiles.find((p) => p.email.toLowerCase() === emailCheck.value);
      if (duplicateEmail) {
        throw new Error(t('store.emailAlreadyExists'));
      }

      const profile = sanitizeProfileRecord({
        id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        username: userCheck.value,
        email: emailCheck.value,
        email_confirmed_at: new Date().toISOString(),
        pending_email: null,
        notify_borrow_requests: true,
        notify_admin_approvals: true,
        approved: false,
        is_admin: false,
        created_at: new Date().toISOString(),
      });

      profiles.push(profile);
      saveProfiles(profiles);

      const user = buildDemoUser(profile);
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
      notifyAuth('SIGNED_IN');
      return {
        user,
        profile,
        needsEmailConfirmation: false,
        email: emailCheck.value,
      };
    },

    async resendSignupConfirmation(email) {
      const check = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }
      return { ok: true, email: check.value };
    },

    async requestPasswordReset(identifier) {
      const clean = String(identifier ?? '')
        .trim()
        .toLowerCase();
      if (!clean) {
        throw new Error(t('store.resetIdentifierRequired'));
      }
      const profiles = loadProfiles();
      const profile = profiles.find(
        (p) =>
          p.username.trim().toLowerCase() === clean ||
          (isRealEmail(p.email, CONFIG.USERNAME_EMAIL_DOMAIN) &&
            p.email.trim().toLowerCase() === clean)
      );
      if (!profile) {
        throw new Error(
          getPasswordResetEligibilityMessage({ eligible: false, reason: 'not_found' })
        );
      }
      const emailState = getEmailConfirmationState(profile, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!emailState.canResetPassword) {
        throw new Error(
          getPasswordResetEligibilityMessage({ eligible: false, reason: 'unconfirmed' })
        );
      }
      return { ok: true, email: emailState.confirmedEmail };
    },

    async signOut() {
      localStorage.removeItem(DEMO_USER_KEY);
      notifyAuth();
    },

    async countPendingProfiles() {
      const current = getProfile();
      if (!current?.is_admin) {
        return 0;
      }
      return loadProfiles().filter((p) => !p.approved).length;
    },

    async listProfiles({ query = '', page = 1, pageSize = CONFIG.USERS_PAGE_SIZE } = {}) {
      const current = getProfile();
      if (!current?.is_admin) {
        throw new Error(t('store.adminsOnlyViewContributors'));
      }
      const filtered = filterProfilesByQuery(loadProfiles(), query);
      const sorted = sortProfilesForAdmin(filtered);
      const paged = paginateItems(sorted, page, pageSize);
      return {
        profiles: paged.items,
        totalCount: paged.totalItems,
        page: paged.currentPage,
        pageSize: paged.pageSize,
        totalPages: paged.totalPages,
      };
    },

    async setUserApproval(profileId, approved) {
      const current = getProfile();
      if (!current?.is_admin) {
        throw new Error(t('store.adminsOnlyApproveContributors'));
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === profileId);
      if (idx === -1) {
        throw new Error(t('store.contributorNotFound'));
      }
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        approved: Boolean(approved),
      });
      saveProfiles(profiles);
      if (profiles[idx].id === current.id) {
        notifyAuth();
      }
      return profiles[idx];
    },

    async listMiniatures() {
      return loadMiniatures();
    },

    async saveMiniature(data, imageFile) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.signInRequiredEdit'));
      }
      if (!profile?.approved) {
        throw new Error(t('store.pendingApproval'));
      }

      const list = loadMiniatures();
      let imageUrl = String(data.image_url ?? '').trim();
      let thumbnailUrl = String(data.thumbnail_url ?? '').trim();

      if (imageFile) {
        const [compressed, thumb] = await Promise.all([
          compressImage(imageFile, {
            maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
            quality: CONFIG.IMAGE_QUALITY,
          }),
          createGalleryThumbnail(imageFile, {
            maxDimension: CONFIG.THUMBNAIL_MAX_DIMENSION,
            quality: CONFIG.THUMBNAIL_QUALITY,
          }),
        ]);
        [imageUrl, thumbnailUrl] = await Promise.all([
          blobToDataUrl(compressed.blob),
          blobToDataUrl(thumb.blob),
        ]);
      }

      if (!imageUrl) {
        throw new Error(t('store.imageRequired'));
      }

      const now = new Date().toISOString();
      const tags = normalizeTags(data.tags);
      const quantity = Math.max(1, Number.parseInt(data.quantity, 10) || 1);
      const effectiveOwner = isAdmin(profile)
        ? String(data.owner ?? '').trim() || profile.username
        : profile.username;

      if (data.id) {
        const idx = list.findIndex((item) => item.id === data.id);
        if (idx === -1) {
          throw new Error(t('store.miniatureNotFound'));
        }
        if (!canEditMiniature(list[idx], profile)) {
          throw new Error(t('store.editOwnOnly'));
        }
        const updated = sanitizeMiniatureRecord({
          ...list[idx],
          ...data,
          owner: effectiveOwner,
          tags,
          quantity,
          image_url: imageUrl,
          thumbnail_url: imageFile ? thumbnailUrl : thumbnailUrl || list[idx].thumbnail_url,
          thumbnail_path: null,
          updated_at: now,
        });
        list[idx] = updated;
        saveMiniatures(list);
        return updated;
      }

      const newId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const created = sanitizeMiniatureRecord({
        ...data,
        id: newId,
        owner: effectiveOwner,
        tags,
        quantity,
        image_url: imageUrl,
        image_path: null,
        thumbnail_url: thumbnailUrl,
        thumbnail_path: null,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      });

      list.push(created);
      saveMiniatures(list);
      return created;
    },

    async deleteMiniature(mini) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.signInRequiredDelete'));
      }
      if (!profile?.approved) {
        throw new Error(t('store.pendingApproval'));
      }
      const list = loadMiniatures();
      const target = list.find((item) => item.id === mini.id);
      if (!target) {
        throw new Error(t('store.miniatureNotFound'));
      }
      if (!canEditMiniature(target, profile)) {
        throw new Error(t('store.editOwnOnly'));
      }
      const next = list.filter((item) => item.id !== mini.id);
      saveMiniatures(next);
    },

    async listFeedback() {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile) {
        return { items: [], tableMissing: false };
      }
      const list = loadFeedbackItems().sort(
        (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
      );
      if (profile.is_admin) {
        return { items: list, tableMissing: false };
      }
      return { items: list.filter((entry) => entry.user_id === user.id), tableMissing: false };
    },

    async submitFeedback({ category, title, description, pageUrl = '', userAgent = '' }) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.feedbackSignInRequired'));
      }
      if (!profile?.approved) {
        throw new Error(t('store.feedbackApprovedOnly'));
      }
      const check = validateFeedbackSubmission({ category, title, description });
      if (!check.valid) {
        throw new Error(check.error);
      }

      const now = new Date().toISOString();
      const created = sanitizeFeedbackRecord({
        id: `demo-feedback-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user_id: user.id,
        author_name: profile.username,
        category: check.category,
        title: check.title,
        description: check.description,
        page_url:
          String(pageUrl ?? '')
            .trim()
            .slice(0, 500) || null,
        user_agent:
          String(userAgent ?? '')
            .trim()
            .slice(0, 300) || null,
        status: 'open',
        created_at: now,
        updated_at: now,
      });

      const list = loadFeedbackItems();
      list.unshift(created);
      saveFeedbackItems(list);
      return created;
    },

    async updateFeedbackStatus(id, status) {
      const profile = getProfile();
      if (!profile?.is_admin) {
        throw new Error(t('store.feedbackAdminsOnlyUpdate'));
      }
      const cleanStatus =
        String(status ?? '')
          .trim()
          .toLowerCase() === 'reviewed'
          ? 'reviewed'
          : 'open';
      const list = loadFeedbackItems();
      const idx = list.findIndex((entry) => entry.id === id);
      if (idx === -1) {
        throw new Error(t('store.feedbackNotFound'));
      }
      const updated = sanitizeFeedbackRecord({
        ...list[idx],
        status: cleanStatus,
        updated_at: new Date().toISOString(),
      });
      list[idx] = updated;
      saveFeedbackItems(list);
      return updated;
    },

    async listAvailability() {
      return {
        availability: buildBorrowedQuantityMap(loadLoans()),
        tableMissing: false,
      };
    },

    async listLoans() {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile?.approved) {
        return { loans: [], tableMissing: false };
      }

      const minisById = new Map(loadMiniatures().map((m) => [m.id, m]));
      const visibleLoans = loadLoans().filter((loan) => {
        if (loan.status !== 'pending' && loan.status !== 'active') return false;
        const mini = minisById.get(loan.miniature_id);
        return Boolean(
          (mini && canEditMiniature(mini, profile)) ||
          (loan.borrower_id && loan.borrower_id === user.id)
        );
      });
      return { loans: visibleLoans, tableMissing: false };
    },

    async listLoanHistory({ page = 1, pageSize = CONFIG.LOAN_HISTORY_PAGE_SIZE } = {}) {
      const user = getUser();
      const profile = getProfile();
      const safeSize = Math.max(1, Number.parseInt(pageSize, 10) || CONFIG.LOAN_HISTORY_PAGE_SIZE);
      if (!user || !profile?.approved) {
        return {
          loans: [],
          totalCount: 0,
          page: 1,
          pageSize: safeSize,
          totalPages: 1,
          tableMissing: false,
        };
      }

      const minisById = new Map(loadMiniatures().map((m) => [m.id, m]));
      const historyStatuses = new Set(['returned', 'declined', 'cancelled']);
      const visibleHistory = loadLoans()
        .filter((loan) => {
          if (!historyStatuses.has(loan.status)) return false;
          const mini = minisById.get(loan.miniature_id);
          return Boolean(
            (mini && canEditMiniature(mini, profile)) ||
            (loan.borrower_id && loan.borrower_id === user.id)
          );
        })
        .sort((a, b) => {
          const timeA = Date.parse(a.updated_at || a.returned_at || a.created_at || '') || 0;
          const timeB = Date.parse(b.updated_at || b.returned_at || b.created_at || '') || 0;
          return timeB - timeA;
        });

      const paged = paginateItems(visibleHistory, page, safeSize);
      return {
        loans: paged.items,
        totalCount: paged.totalItems,
        page: paged.currentPage,
        pageSize: paged.pageSize,
        totalPages: paged.totalPages,
        tableMissing: false,
      };
    },

    async requestLoan({ miniature_id, quantity, note, needed_by }) {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile?.approved) {
        throw new Error(t('store.loansApprovedOnly'));
      }

      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === miniature_id);
      if (!mini) throw new Error(t('store.miniatureNotFound'));
      if (mini.lendable === false) {
        throw new Error(t('store.loansDisplayOnly'));
      }

      const loans = loadLoans();
      const avail = getMiniatureAvailability(mini, loans);
      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      if (qty > avail.availableQty) {
        throw new Error(t('store.loansOnlyAvailable', { count: avail.availableQty }));
      }

      const now = new Date().toISOString();
      const created = sanitizeLoanRecord({
        id: `demo-loan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        miniature_id,
        borrower_id: user.id,
        borrower_name: profile.username,
        quantity: qty,
        status: 'pending',
        note: String(note ?? '').trim(),
        needed_by: needed_by || null,
        created_at: now,
        updated_at: now,
        returned_at: null,
      });
      loans.push(created);
      saveLoans(loans);
      return created;
    },

    async requestLoanBatch({ items, needed_by, note }) {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile?.approved) {
        throw new Error(t('store.loansApprovedOnly'));
      }

      const rawItems = Array.isArray(items) ? items : [];
      if (rawItems.length === 0) {
        throw new Error(t('store.loansBagEmpty'));
      }

      const minisById = new Map(loadMiniatures().map((m) => [m.id, m]));
      const loans = loadLoans();
      const merged = new Map();
      for (const entry of rawItems) {
        const id = String(entry?.miniature_id ?? '').trim();
        if (!id) continue;
        const qty = Math.max(1, Number.parseInt(entry?.quantity, 10) || 1);
        merged.set(id, (merged.get(id) || 0) + qty);
      }

      const ownerGroups = new Map();
      for (const [miniId, qty] of merged.entries()) {
        const mini = minisById.get(miniId);
        if (!mini) throw new Error(t('store.miniatureNotFound'));
        if (mini.lendable === false) {
          throw new Error(t('store.loansNamedDisplayOnly', { name: mini.name }));
        }
        const avail = getMiniatureAvailability(mini, loans);
        if (qty > avail.availableQty) {
          throw new Error(
            t('store.loansNamedOnlyAvailable', { count: avail.availableQty, name: mini.name })
          );
        }
        const ownerKey = String(mini.owner ?? '')
          .trim()
          .toLowerCase();
        if (!ownerGroups.has(ownerKey)) {
          ownerGroups.set(ownerKey, []);
        }
        ownerGroups.get(ownerKey).push({ mini, qty });
      }

      const now = new Date().toISOString();
      const created = [];
      for (const entries of ownerGroups.values()) {
        const groupId =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `demo-group-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        for (const { mini, qty } of entries) {
          const loan = sanitizeLoanRecord({
            id: `demo-loan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            miniature_id: mini.id,
            borrower_id: user.id,
            borrower_name: profile.username,
            quantity: qty,
            status: 'pending',
            note: String(note ?? '').trim(),
            needed_by: needed_by || null,
            request_group_id: groupId,
            created_at: now,
            updated_at: now,
            returned_at: null,
          });
          loans.push(loan);
          created.push(loan);
        }
      }

      saveLoans(loans);
      return created;
    },

    subscribeToLiveUpdates(onChange) {
      if (typeof window === 'undefined') return () => {};
      const handler = (event) => {
        if (event.key === DEMO_LOANS_KEY || event.key === DEMO_MINIATURES_KEY) {
          if (typeof onChange === 'function') onChange();
        }
      };
      window.addEventListener('storage', handler);
      return () => window.removeEventListener('storage', handler);
    },

    async logHandOff({ miniature_id, borrower_name, quantity, note, needed_by }) {
      const profile = getProfile();
      if (!profile?.approved) {
        throw new Error(t('store.pendingApproval'));
      }
      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === miniature_id);
      if (!mini) throw new Error(t('store.miniatureNotFound'));
      if (!canEditMiniature(mini, profile)) {
        throw new Error(t('store.loansOwnerOrAdminHandOff'));
      }

      const borrower = String(borrower_name ?? '').trim();
      if (!borrower) throw new Error(t('store.loansBorrowerRequired'));

      const loans = loadLoans();
      const avail = getMiniatureAvailability(mini, loans);
      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      if (qty > avail.availableQty) {
        throw new Error(t('store.loansOnlyAvailableToLend', { count: avail.availableQty }));
      }

      const now = new Date().toISOString();
      const created = sanitizeLoanRecord({
        id: `demo-loan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        miniature_id,
        borrower_id: null,
        borrower_name: borrower,
        quantity: qty,
        status: 'active',
        note: String(note ?? '').trim(),
        needed_by: needed_by || null,
        created_at: now,
        updated_at: now,
        returned_at: null,
      });
      loans.push(created);
      saveLoans(loans);
      return created;
    },

    async updateLoanStatus(loanId, status) {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile) {
        throw new Error(t('store.loansSignInUpdate'));
      }

      const loans = loadLoans();
      const idx = loans.findIndex((l) => l.id === loanId);
      if (idx === -1) throw new Error(t('store.loansNotFound'));

      const loan = loans[idx];
      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === loan.miniature_id);
      const canManage = mini ? canEditMiniature(mini, profile) : isAdmin(profile);

      if (status === 'cancelled') {
        if (loan.borrower_id !== user.id && !canManage) {
          throw new Error(t('store.loansRequesterOnlyCancel'));
        }
      } else if (!canManage) {
        throw new Error(t('store.loansOwnerOrAdminUpdate'));
      }

      if (status === 'active' && mini) {
        const avail = getMiniatureAvailability(mini, loans);
        if (loan.quantity > avail.availableQty) {
          throw new Error(
            t('store.loansCannotApproveQty', {
              requested: loan.quantity,
              available: avail.availableQty,
            })
          );
        }
      }

      const now = new Date().toISOString();
      const updated = sanitizeLoanRecord({
        ...loan,
        status,
        updated_at: now,
        returned_at: status === 'returned' ? now : loan.returned_at,
      });
      loans[idx] = updated;
      saveLoans(loans);
      return updated;
    },

    async updateUsername(newUsername) {
      const user = getUser();
      if (!user) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const check = validateUsername(newUsername);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }

      const oldUsername = profiles[idx].username;
      const duplicate = profiles.some(
        (p) => p.id !== user.id && p.username.trim().toLowerCase() === check.value.toLowerCase()
      );
      if (duplicate) {
        throw new Error(t('store.usernameTaken'));
      }

      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        username: check.value,
      });
      saveProfiles(profiles);

      const updatedUser = buildDemoUser(profiles[idx]);
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(updatedUser));

      if (
        oldUsername.trim().toLowerCase() !== check.value.toLowerCase() ||
        oldUsername !== check.value
      ) {
        const oldLower = oldUsername.trim().toLowerCase();
        const now = new Date().toISOString();

        const minis = loadMiniatures();
        let minisChanged = false;
        const nextMinis = minis.map((m) => {
          if (
            String(m.owner ?? '')
              .trim()
              .toLowerCase() === oldLower
          ) {
            minisChanged = true;
            return sanitizeMiniatureRecord({ ...m, owner: check.value, updated_at: now });
          }
          return m;
        });
        if (minisChanged) {
          saveMiniatures(nextMinis);
        }

        const loans = loadLoans();
        let loansChanged = false;
        const nextLoans = loans.map((l) => {
          const matchesId = l.borrower_id && l.borrower_id === user.id;
          const matchesName =
            !l.borrower_id &&
            String(l.borrower_name ?? '')
              .trim()
              .toLowerCase() === oldLower;
          if (matchesId || matchesName) {
            loansChanged = true;
            return sanitizeLoanRecord({
              ...l,
              borrower_name: check.value,
              updated_at: now,
            });
          }
          return l;
        });
        if (loansChanged) {
          saveLoans(nextLoans);
        }
      }

      notifyAuth();
      return profiles[idx];
    },

    async updateContactEmail(newEmail) {
      const user = getUser();
      if (!user) {
        throw new Error(t('store.accountSignInEmail'));
      }

      const check = validateContactEmail(newEmail, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }

      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        email: check.value,
        email_confirmed_at: new Date().toISOString(),
        pending_email: null,
      });
      saveProfiles(profiles);
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(buildDemoUser(profiles[idx])));
      notifyAuth('USER_UPDATED');
      return {
        profile: profiles[idx],
        pendingEmail: null,
        needsConfirmation: false,
      };
    },

    async resendEmailChangeConfirmation(email) {
      const check = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }
      return { ok: true, email: check.value };
    },

    async updateNotificationPreferences({ notify_borrow_requests, notify_admin_approvals }) {
      const user = getUser();
      if (!user) {
        throw new Error(t('store.accountSignInNotifications'));
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }

      const nextAdminApprovals =
        profiles[idx].is_admin && typeof notify_admin_approvals === 'boolean'
          ? notify_admin_approvals
          : profiles[idx].notify_admin_approvals;

      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        notify_borrow_requests: Boolean(notify_borrow_requests),
        notify_admin_approvals: nextAdminApprovals,
      });
      saveProfiles(profiles);
      notifyAuth('USER_UPDATED');
      return profiles[idx];
    },

    async updatePassword(newPassword) {
      const user = getUser();
      if (!user) {
        throw new Error(t('store.accountSignInPassword'));
      }
      if (String(newPassword ?? '').length < 6) {
        throw new Error(t('validation.passwordMinLength'));
      }
      return { ok: true };
    },

    async analyzeMiniatureImage({ file, imageUrl, nameHint } = {}) {
      if (!file && !String(imageUrl ?? '').trim()) {
        throw new Error(t('store.aiPhotoRequired'));
      }
      const cleanNameHint = sanitizeAiNameHint(nameHint);
      await new Promise((resolve) => setTimeout(resolve, 250));
      return {
        suggestion: sanitizeAiSuggestion(
          {
            name: cleanNameHint || 'Demo Miniature',
            creature_type: 'Humanoid',
            size: 'Medium',
            subtitle: 'Medium humanoid (demo)',
            quantity: 1,
            tags: ['hero', 'sword'],
            notes: t('store.aiDemoNotes'),
          },
          CREATURE_TYPES,
          SIZES,
          AI_FORBIDDEN_TAGS
        ),
        model: 'demo',
        existingTagCount: 0,
        usedNameHint: Boolean(cleanNameHint),
        demo: true,
      };
    },

    loadCollections: () => collections.loadCollections(),
    toggleFavourite: (miniatureId, nextValue) =>
      collections.toggleFavourite(miniatureId, nextValue),
    createLibrary: (payload) => collections.createLibrary(payload),
    updateLibrary: (libraryId, payload) => collections.updateLibrary(libraryId, payload),
    deleteLibrary: (libraryId) => collections.deleteLibrary(libraryId),
    setLibraryMiniature: (libraryId, miniatureId, included) =>
      collections.setLibraryMiniature(libraryId, miniatureId, included),
    setLibraryPublic: async (libraryId, isPublic) => ({
      library: await collections.setLibraryPublic(libraryId, isPublic),
      supported: false,
    }),
    getSharedLibrary: (libraryId) => collections.getSharedLibrary(libraryId),

    async listPublicContributorProfiles() {
      return loadProfiles()
        .filter((p) => p.approved)
        .map(sanitizePublicContributorRecord);
    },

    async updateProfileDetails(details) {
      const current = getProfile();
      if (!current) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const check = validateProfileDetailsInput(details);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === current.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        ...check.value,
      });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[idx];
    },

    resetDemoData() {
      const seeded = SEED_MINIATURES.map(sanitizeMiniatureRecord);
      saveMiniatures(seeded);
      const defaultProfiles = DEFAULT_DEMO_PROFILES.map(sanitizeProfileRecord);
      saveProfiles(defaultProfiles);
      localStorage.removeItem(DEMO_FEEDBACK_KEY);
      localStorage.removeItem(DEMO_COLLECTIONS_KEY);
      saveLoans(SEED_LOANS.map(sanitizeLoanRecord));
      localStorage.removeItem(DEMO_USER_KEY);
      notifyAuth();
      return seeded;
    },
  };
}
