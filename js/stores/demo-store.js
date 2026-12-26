import { AI_FORBIDDEN_TAGS, CONFIG, CREATURE_TYPES, SIZES } from '../config.js';
import { SEED_LOANS, SEED_MINIATURES, SEED_ROADMAP_ITEMS } from '../seed-data.js';
import {
  buildBorrowedQuantityMap,
  canEditMiniature,
  getEmailConfirmationState,
  getMiniatureAvailability,
  getPasswordResetEligibilityMessage,
  isAdmin,
  isRealEmail,
  normalizeTags,
  parseAuthCallbackParams,
  sanitizeAiNameHint,
  sanitizeAiSuggestion,
  usernameToEmail,
  validateContactEmail,
  validateUsername,
} from '../filters.js';
import { blobToDataUrl, compressImage } from '../image-utils.js';
import {
  formatDisplayUsername,
  sanitizeLoanRecord,
  sanitizeMiniatureRecord,
  sanitizeProfileRecord,
  sanitizeRoadmapItem,
} from './shared.js';

const DEMO_MINIATURES_KEY = 'mavis_demo_miniatures_v1';
const DEMO_USER_KEY = 'mavis_demo_user_v1';
const DEMO_PROFILES_KEY = 'mavis_demo_profiles_v1';
const DEMO_ROADMAP_KEY = 'mavis_demo_roadmap_v1';
const DEMO_LOANS_KEY = 'mavis_demo_loans_v1';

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
    created_at: '2024-01-10T10:00:00.000Z',
  },
];

export function createDemoStore() {
  let authCallback = null;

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
        throw new Error(
          'Browser localStorage quota exceeded. Try smaller images, an external URL, or Reset Demo Data.',
          { cause: err }
        );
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

  function loadRoadmapItems() {
    try {
      const raw = localStorage.getItem(DEMO_ROADMAP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(sanitizeRoadmapItem);
        }
      }
    } catch {
      // Fall back to defaults
    }
    const seeded = SEED_ROADMAP_ITEMS.map(sanitizeRoadmapItem);
    saveRoadmapItems(seeded);
    return seeded;
  }

  function saveRoadmapItems(list) {
    localStorage.setItem(DEMO_ROADMAP_KEY, JSON.stringify(list));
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
        throw new Error('Please enter both a username and password.');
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
        throw new Error('Password must be at least 6 characters.');
      }

      const profiles = loadProfiles();
      const duplicateUser = profiles.find(
        (p) => p.username.toLowerCase() === userCheck.value.toLowerCase()
      );
      if (duplicateUser) {
        throw new Error('That username is already taken. Please sign in instead.');
      }
      const duplicateEmail = profiles.find((p) => p.email.toLowerCase() === emailCheck.value);
      if (duplicateEmail) {
        throw new Error('An account with that email address already exists.');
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
        throw new Error('Please enter your username or confirmed email address.');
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

    async listProfiles() {
      const current = getProfile();
      if (!current?.is_admin) {
        throw new Error('Only admins can view all contributors.');
      }
      return loadProfiles();
    },

    async setUserApproval(profileId, approved) {
      const current = getProfile();
      if (!current?.is_admin) {
        throw new Error('Only admins can approve or revoke contributors.');
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === profileId);
      if (idx === -1) {
        throw new Error('Contributor profile not found.');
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
        throw new Error('You must be signed in to add or edit miniatures.');
      }
      if (!profile?.approved) {
        throw new Error('Your account is pending admin approval.');
      }

      const list = loadMiniatures();
      let imageUrl = String(data.image_url ?? '').trim();

      if (imageFile) {
        const compressed = await compressImage(imageFile, {
          maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
          quality: CONFIG.IMAGE_QUALITY,
        });
        imageUrl = await blobToDataUrl(compressed.blob);
      }

      if (!imageUrl) {
        throw new Error('Please upload an image or provide an image URL.');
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
          throw new Error('Miniature not found.');
        }
        if (!canEditMiniature(list[idx], profile)) {
          throw new Error('You can only edit or delete miniatures you own.');
        }
        const updated = sanitizeMiniatureRecord({
          ...list[idx],
          ...data,
          owner: effectiveOwner,
          tags,
          quantity,
          image_url: imageUrl,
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
        throw new Error('You must be signed in to delete miniatures.');
      }
      if (!profile?.approved) {
        throw new Error('Your account is pending admin approval.');
      }
      const list = loadMiniatures();
      const target = list.find((item) => item.id === mini.id);
      if (!target) {
        throw new Error('Miniature not found.');
      }
      if (!canEditMiniature(target, profile)) {
        throw new Error('You can only edit or delete miniatures you own.');
      }
      const next = list.filter((item) => item.id !== mini.id);
      saveMiniatures(next);
    },

    async listRoadmapItems() {
      return { items: loadRoadmapItems(), tableMissing: false };
    },

    async saveRoadmapItem(item) {
      const profile = getProfile();
      if (!profile?.approved) {
        throw new Error('Only approved contributors can add roadmap requests.');
      }
      if (item.id && !profile.is_admin) {
        throw new Error('Only admins can edit roadmap items.');
      }
      const title = String(item.title ?? '').trim();
      if (!title) {
        throw new Error('Title is required.');
      }
      const list = loadRoadmapItems();
      const now = new Date().toISOString();

      if (item.id) {
        const idx = list.findIndex((entry) => entry.id === item.id);
        if (idx === -1) {
          throw new Error('Roadmap item not found.');
        }
        const updated = sanitizeRoadmapItem({
          ...list[idx],
          title,
          description: String(item.description ?? '').trim(),
          done: item.done !== undefined ? Boolean(item.done) : list[idx].done,
          updated_at: now,
        });
        list[idx] = updated;
        saveRoadmapItems(list);
        return updated;
      }

      const maxOrder = list.reduce((max, entry) => Math.max(max, Number(entry.sort_order) || 0), 0);
      const created = sanitizeRoadmapItem({
        id: `demo-roadmap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        description: String(item.description ?? '').trim(),
        done: false,
        sort_order: maxOrder + 1,
        created_at: now,
        updated_at: now,
      });
      list.push(created);
      saveRoadmapItems(list);
      return created;
    },

    async deleteRoadmapItem(id) {
      const profile = getProfile();
      if (!profile?.is_admin) {
        throw new Error('Only admins can delete roadmap items.');
      }
      const list = loadRoadmapItems();
      saveRoadmapItems(list.filter((entry) => entry.id !== id));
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
        const mini = minisById.get(loan.miniature_id);
        return Boolean(
          (mini && canEditMiniature(mini, profile)) ||
          (loan.borrower_id && loan.borrower_id === user.id)
        );
      });
      return { loans: visibleLoans, tableMissing: false };
    },

    async requestLoan({ miniature_id, quantity, note, needed_by }) {
      const user = getUser();
      const profile = getProfile();
      if (!user || !profile?.approved) {
        throw new Error('Only approved contributors can request to borrow miniatures.');
      }

      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === miniature_id);
      if (!mini) throw new Error('Miniature not found.');
      if (mini.lendable === false) {
        throw new Error('This miniature is marked as Display Only.');
      }

      const loans = loadLoans();
      const avail = getMiniatureAvailability(mini, loans);
      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      if (qty > avail.availableQty) {
        throw new Error(`Only ${avail.availableQty} available to borrow.`);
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
        throw new Error('Only approved contributors can request to borrow miniatures.');
      }

      const rawItems = Array.isArray(items) ? items : [];
      if (rawItems.length === 0) {
        throw new Error('Your borrow bag is empty.');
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
        if (!mini) throw new Error('Miniature not found.');
        if (mini.lendable === false) {
          throw new Error(`"${mini.name}" is marked as Display Only.`);
        }
        const avail = getMiniatureAvailability(mini, loans);
        if (qty > avail.availableQty) {
          throw new Error(`Only ${avail.availableQty} of "${mini.name}" available to borrow.`);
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
        throw new Error('Your account is pending admin approval.');
      }
      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === miniature_id);
      if (!mini) throw new Error('Miniature not found.');
      if (!canEditMiniature(mini, profile)) {
        throw new Error('Only the miniature owner or an admin can log hand-offs.');
      }

      const borrower = String(borrower_name ?? '').trim();
      if (!borrower) throw new Error('Please enter who is borrowing this miniature.');

      const loans = loadLoans();
      const avail = getMiniatureAvailability(mini, loans);
      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      if (qty > avail.availableQty) {
        throw new Error(`Only ${avail.availableQty} available to lend.`);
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
        throw new Error('You must be signed in to update loans.');
      }

      const loans = loadLoans();
      const idx = loans.findIndex((l) => l.id === loanId);
      if (idx === -1) throw new Error('Loan record not found.');

      const loan = loans[idx];
      const minis = loadMiniatures();
      const mini = minis.find((m) => m.id === loan.miniature_id);
      const canManage = mini ? canEditMiniature(mini, profile) : isAdmin(profile);

      if (status === 'cancelled') {
        if (loan.borrower_id !== user.id && !canManage) {
          throw new Error('Only the requester can cancel this request.');
        }
      } else if (!canManage) {
        throw new Error('Only the miniature owner or an admin can update this loan.');
      }

      if (status === 'active' && mini) {
        const avail = getMiniatureAvailability(mini, loans);
        if (loan.quantity > avail.availableQty) {
          throw new Error(
            `Cannot approve ${loan.quantity}; only ${avail.availableQty} available right now.`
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
        throw new Error('You must be signed in to change your username.');
      }
      const check = validateUsername(newUsername);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error('Profile not found.');
      }

      const oldUsername = profiles[idx].username;
      const duplicate = profiles.some(
        (p) => p.id !== user.id && p.username.trim().toLowerCase() === check.value.toLowerCase()
      );
      if (duplicate) {
        throw new Error('That username is already taken.');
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
        throw new Error('You must be signed in to update your email address.');
      }

      const check = validateContactEmail(newEmail, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error('Profile not found.');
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
        throw new Error('You must be signed in to update notification preferences.');
      }

      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error('Profile not found.');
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
        throw new Error('You must be signed in to change your password.');
      }
      if (String(newPassword ?? '').length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      return { ok: true };
    },

    async analyzeMiniatureImage({ file, imageUrl, nameHint } = {}) {
      if (!file && !String(imageUrl ?? '').trim()) {
        throw new Error('Choose or upload a photo file first to use AI Auto-Fill.');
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
            notes: 'Demo AI proposal — connect Supabase + GEMINI_API_KEY for live image analysis.',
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

    resetDemoData() {
      const seeded = SEED_MINIATURES.map(sanitizeMiniatureRecord);
      saveMiniatures(seeded);
      const defaultProfiles = DEFAULT_DEMO_PROFILES.map(sanitizeProfileRecord);
      saveProfiles(defaultProfiles);
      saveRoadmapItems(SEED_ROADMAP_ITEMS.map(sanitizeRoadmapItem));
      saveLoans(SEED_LOANS.map(sanitizeLoanRecord));
      localStorage.removeItem(DEMO_USER_KEY);
      notifyAuth();
      return seeded;
    },
  };
}
