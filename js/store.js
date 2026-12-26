import {
  AI_FORBIDDEN_TAGS,
  CONFIG,
  CREATURE_TYPES,
  SIZES,
  isSupabaseConfigured,
} from './config.js?v=20261226-1';
import {
  SEED_LOANS,
  SEED_MINIATURES,
  SEED_ROADMAP_ITEMS,
} from './seed-data.js?v=20261129-8';
import {
  buildBorrowedQuantityMap,
  canEditMiniature,
  displayNameFromUser,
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
} from './filters.js?v=20261226-3';
import {
  blobToDataUrl,
  compressImage,
  slugifyFilename,
} from './image-utils.js?v=20261129-8';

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
    contact_email: 'mavis@example.com',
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
    contact_email: null,
    email_confirmed_at: null,
    pending_email: null,
    notify_borrow_requests: true,
    notify_admin_approvals: true,
    approved: false,
    is_admin: false,
    created_at: '2024-01-10T10:00:00.000Z',
  },
];

function sanitizeMiniatureRecord(raw) {
  return {
    id: raw.id,
    name: String(raw.name ?? '').trim(),
    owner: String(raw.owner ?? '').trim(),
    creature_type: String(raw.creature_type ?? '').trim(),
    size: String(raw.size ?? '').trim(),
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

function sanitizeProfileRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    username: String(raw.username ?? '').trim() || 'Adventurer',
    email: String(raw.email ?? '').trim(),
    contact_email: String(raw.contact_email ?? '').trim() || null,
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

function sanitizeRoadmapItem(raw) {
  return {
    id: raw.id,
    title: String(raw.title ?? '').trim(),
    description: String(raw.description ?? '').trim(),
    done: Boolean(raw.done),
    sort_order: Number.isFinite(Number(raw.sort_order))
      ? Number(raw.sort_order)
      : 0,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
  };
}

function isMissingRoadmapTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('roadmap_items') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function sanitizeLoanRecord(raw) {
  return {
    id: raw.id,
    miniature_id: raw.miniature_id,
    borrower_id: raw.borrower_id || null,
    borrower_name: String(raw.borrower_name ?? '').trim() || 'Adventurer',
    quantity: Math.max(1, Number.parseInt(raw.quantity, 10) || 1),
    status: String(raw.status ?? 'pending').trim().toLowerCase(),
    note: String(raw.note ?? '').trim(),
    needed_by: raw.needed_by || null,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
    returned_at: raw.returned_at || null,
  };
}

function isMissingLoansTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('loans') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function isMissingAvailabilityTableError(error) {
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

function isMissingLendableColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === 'PGRST204') && msg.includes('lendable')
  );
}

function isMissingAccountRpcError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('update_own_username') ||
      msg.includes('update_own_contact_email') ||
      msg.includes('is_username_available') ||
      msg.includes('resolve_password_reset_email') ||
      msg.includes('update_own_notification_preferences')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function getAuthRedirectUrl(authAction) {
  if (typeof window !== 'undefined' && window.location) {
    const base = `${window.location.origin}${window.location.pathname}`;
    return authAction
      ? `${base}?auth=${encodeURIComponent(authAction)}`
      : base;
  }
  return 'https://mavisminiatures.github.io/';
}

function formatDisplayUsername(input) {
  const clean = String(input ?? '').trim();
  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  if (!base) return 'Adventurer';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function createDemoStore() {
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
          'Browser localStorage quota exceeded. Try smaller images, an external URL, or Reset Demo Data.'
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
          p.username.toLowerCase() === cleanName.toLowerCase() ||
          (p.contact_email &&
            p.contact_email.toLowerCase() === cleanName.toLowerCase())
      );

      if (!profile) {
        const isDefaultAdmin = cleanName.toLowerCase() === 'mavis';
        profile = sanitizeProfileRecord({
          id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          username: formatDisplayUsername(cleanName),
          email,
          contact_email: null,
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
      const duplicateEmail = profiles.find(
        (p) =>
          p.email.toLowerCase() === emailCheck.value ||
          (p.contact_email && p.contact_email.toLowerCase() === emailCheck.value)
      );
      if (duplicateEmail) {
        throw new Error('An account with that email address already exists.');
      }

      const profile = sanitizeProfileRecord({
        id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        username: userCheck.value,
        email: emailCheck.value,
        contact_email: emailCheck.value,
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
      const clean = String(identifier ?? '').trim().toLowerCase();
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
      const emailState = getEmailConfirmationState(
        profile,
        CONFIG.USERNAME_EMAIL_DOMAIN
      );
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

      const maxOrder = list.reduce(
        (max, entry) => Math.max(max, Number(entry.sort_order) || 0),
        0
      );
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
        (p) =>
          p.id !== user.id &&
          p.username.trim().toLowerCase() === check.value.toLowerCase()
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

      if (oldUsername.trim().toLowerCase() !== check.value.toLowerCase() || oldUsername !== check.value) {
        const oldLower = oldUsername.trim().toLowerCase();
        const now = new Date().toISOString();

        const minis = loadMiniatures();
        let minisChanged = false;
        const nextMinis = minis.map((m) => {
          if (String(m.owner ?? '').trim().toLowerCase() === oldLower) {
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
            String(l.borrower_name ?? '').trim().toLowerCase() === oldLower;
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
        contact_email: check.value,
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

    async updateNotificationPreferences({
      notify_borrow_requests,
      notify_admin_approvals,
    }) {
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
            notes:
              'Demo AI proposal — connect Supabase + GEMINI_API_KEY for live image analysis.',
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

function createSupabaseStore() {
  let clientPromise = null;
  let currentUser = null;
  let currentProfile = null;
  let authCallback = null;
  let authSyncSeq = 0;

  async function getClient() {
    if (!clientPromise) {
      clientPromise = import(
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
      ).then(({ createClient }) =>
        createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
      );
    }
    return clientPromise;
  }

  async function fetchProfileForUser(supabase, user) {
    if (!user) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      console.error('[Mavis] Profile fetch error:', error);
      return sanitizeProfileRecord({
        id: user.id,
        username: displayNameFromUser(user),
        email: user.email || '',
        approved: false,
        is_admin: false,
        created_at: user.created_at,
        error: error.message || 'Could not load profile from Supabase.',
      });
    }

    if (!data) {
      console.warn('[Mavis] Profile row missing or blocked by RLS for user:', user.id);
      return sanitizeProfileRecord({
        id: user.id,
        username: displayNameFromUser(user),
        email: user.email || '',
        approved: false,
        is_admin: false,
        created_at: user.created_at,
        error: 'Profile row not readable (check RLS policies or grants on public.profiles).',
      });
    }

    return sanitizeProfileRecord(data);
  }

  function emitAuth(event = 'AUTH_SYNC', initialCallback = null) {
    if (typeof authCallback === 'function') {
      authCallback({
        user: currentUser,
        profile: currentProfile,
        event,
        initialCallback,
      });
    }
  }

  async function syncUserAndProfile(
    supabase,
    user,
    event = 'AUTH_SYNC',
    initialCallback = null
  ) {
    const seq = ++authSyncSeq;
    currentUser = user ?? null;
    const profile = await fetchProfileForUser(supabase, currentUser);
    if (seq !== authSyncSeq) return currentProfile;
    currentProfile = profile;
    emitAuth(event, initialCallback);
    return currentProfile;
  }

  return {
    mode: 'supabase',

    async initAuth(cb) {
      authCallback = cb;
      const initialCallback =
        typeof window !== 'undefined' && window.location
          ? parseAuthCallbackParams(window.location.search, window.location.hash)
          : null;
      const supabase = await getClient();

      supabase.auth.onAuthStateChange((event, session) => {
        const nextUser = session?.user ?? null;
        const seq = ++authSyncSeq;
        setTimeout(async () => {
          if (seq !== authSyncSeq) return;
          currentUser = nextUser;
          const profile = await fetchProfileForUser(supabase, nextUser);
          if (seq !== authSyncSeq) return;
          currentProfile = profile;
          emitAuth(event);
        }, 0);
      });

      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      await syncUserAndProfile(
        supabase,
        data?.session?.user ?? null,
        'INITIAL_SESSION',
        initialCallback
      );
    },

    getUser() {
      return currentUser;
    },

    getProfile() {
      return currentProfile;
    },

    async refreshProfile() {
      const supabase = await getClient();
      const { data } = await supabase.auth.getUser();
      return syncUserAndProfile(supabase, data?.user ?? currentUser);
    },

    async signIn(username, password) {
      const supabase = await getClient();
      const cleanName = String(username ?? '').trim();
      if (!cleanName || !password) {
        throw new Error('Please enter both a username and password.');
      }

      let email = '';
      if (cleanName.includes('@')) {
        email = cleanName.toLowerCase();
      } else {
        try {
          const { data: resolvedEmail } = await supabase.rpc(
            'resolve_login_email',
            { login_identifier: cleanName }
          );
          if (typeof resolvedEmail === 'string' && resolvedEmail.includes('@')) {
            email = resolvedEmail.trim().toLowerCase();
          }
        } catch {
          // Fall back to derived username email if RPC is not deployed yet
        }
        if (!email) {
          email = usernameToEmail(cleanName, CONFIG.USERNAME_EMAIL_DOMAIN);
        }
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        const msg = String(error.message ?? '').toLowerCase();
        if (
          msg.includes('email not confirmed') &&
          isRealEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN)
        ) {
          error.isEmailNotConfirmed = true;
          error.unconfirmedEmail = email;
        }
        throw error;
      }
      const profile = await syncUserAndProfile(supabase, data.user, 'SIGNED_IN');
      return { user: currentUser, profile };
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
      if (String(password ?? '').length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      const supabase = await getClient();

      try {
        const { data: available, error: availErr } = await supabase.rpc(
          'is_username_available',
          { candidate_username: userCheck.value }
        );
        if (!availErr && available === false) {
          throw new Error(
            'That username is already taken. Please choose another or sign in.'
          );
        }
      } catch (err) {
        if (err && String(err.message ?? '').includes('already taken')) {
          throw err;
        }
      }

      const { data, error } = await supabase.auth.signUp({
        email: emailCheck.value,
        password: String(password),
        options: {
          data: { display_name: userCheck.value },
          emailRedirectTo: getAuthRedirectUrl('email-confirmed'),
        },
      });
      if (error) throw error;

      if (
        data?.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        throw new Error(
          'An account with that email address already exists. Please sign in or reset your password.'
        );
      }

      const needsEmailConfirmation = !data.session;
      const profile = await syncUserAndProfile(
        supabase,
        data.session?.user ?? null,
        data.session ? 'SIGNED_IN' : 'SIGNED_UP'
      );

      return {
        user: currentUser,
        profile,
        needsEmailConfirmation,
        email: emailCheck.value,
      };
    },

    async resendSignupConfirmation(email) {
      const check = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const supabase = await getClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: check.value,
        options: {
          emailRedirectTo: getAuthRedirectUrl('email-confirmed'),
        },
      });
      if (error) throw error;
      return { ok: true, email: check.value };
    },

    async requestPasswordReset(identifier) {
      const cleanInput = String(identifier ?? '').trim();
      if (!cleanInput) {
        throw new Error('Please enter your username or confirmed email address.');
      }

      const supabase = await getClient();
      const { data: eligibility, error: rpcError } = await supabase.rpc(
        'resolve_password_reset_email',
        { login_identifier: cleanInput }
      );
      if (rpcError) {
        if (isMissingAccountRpcError(rpcError)) {
          throw new Error(
            'Please run the latest Supabase migration first to enable password recovery.'
          );
        }
        throw rpcError;
      }

      if (!eligibility || !eligibility.eligible || !eligibility.email) {
        throw new Error(getPasswordResetEligibilityMessage(eligibility));
      }

      const { error } = await supabase.auth.resetPasswordForEmail(
        eligibility.email,
        { redirectTo: getAuthRedirectUrl('recovery') }
      );
      if (error) throw error;
      return { ok: true };
    },

    async signOut() {
      const supabase = await getClient();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      authSyncSeq++;
      currentUser = null;
      currentProfile = null;
      emitAuth();
    },

    async listProfiles() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map(sanitizeProfileRecord);
    },

    async setUserApproval(profileId, approved) {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('profiles')
        .update({ approved: Boolean(approved) })
        .eq('id', profileId)
        .select()
        .single();
      if (error) throw error;
      const updated = sanitizeProfileRecord(data);
      if (currentUser && updated.id === currentUser.id) {
        currentProfile = updated;
        emitAuth();
      }
      return updated;
    },

    async listMiniatures() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('miniatures')
        .select('*')
        .order('name', { ascending: true });
      if (error) throw error;
      return (data || []).map(sanitizeMiniatureRecord);
    },

    async saveMiniature(data, imageFile) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to add or edit miniatures.');
      }

      let imageUrl = String(data.image_url ?? '').trim();
      let imagePath = data.image_path || null;
      const oldImagePath = data.image_path || null;

      if (imageFile) {
        const compressed = await compressImage(imageFile, {
          maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
          quality: CONFIG.IMAGE_QUALITY,
        });
        const slug = slugifyFilename(data.name);
        const newPath = `${user.id}/${Date.now()}-${slug}.${compressed.extension}`;

        const { error: uploadError } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .upload(newPath, compressed.blob, {
            contentType: compressed.contentType,
            upsert: false,
          });
        if (uploadError) throw uploadError;

        const { data: pubData } = supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .getPublicUrl(newPath);

        imageUrl = pubData.publicUrl;
        imagePath = newPath;
      }

      if (!imageUrl) {
        throw new Error('Please upload an image or provide an image URL.');
      }

      const effectiveOwner = isAdmin(currentProfile)
        ? String(data.owner ?? '').trim()
        : currentProfile?.username || String(data.owner ?? '').trim();

      const payload = {
        name: String(data.name ?? '').trim(),
        owner: effectiveOwner,
        creature_type: String(data.creature_type ?? '').trim() || null,
        size: String(data.size ?? '').trim() || null,
        subtitle: String(data.subtitle ?? '').trim() || null,
        quantity: Math.max(1, Number.parseInt(data.quantity, 10) || 1),
        lendable: data.lendable !== false,
        tags: normalizeTags(data.tags),
        notes: String(data.notes ?? '').trim() || null,
        image_url: imageUrl,
        image_path: imagePath,
      };

      let saved;
      if (data.id) {
        let res = await supabase
          .from('miniatures')
          .update(payload)
          .eq('id', data.id)
          .select()
          .single();
        if (res.error && isMissingLendableColumnError(res.error)) {
          const { lendable: _omit, ...fallbackPayload } = payload;
          res = await supabase
            .from('miniatures')
            .update(fallbackPayload)
            .eq('id', data.id)
            .select()
            .single();
        }
        if (res.error) throw res.error;
        saved = sanitizeMiniatureRecord(res.data);

        if (imageFile && oldImagePath && oldImagePath !== imagePath) {
          await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([oldImagePath]);
        }
      } else {
        let res = await supabase
          .from('miniatures')
          .insert({
            ...payload,
            created_by: user.id,
          })
          .select()
          .single();
        if (res.error && isMissingLendableColumnError(res.error)) {
          const { lendable: _omit, ...fallbackPayload } = payload;
          res = await supabase
            .from('miniatures')
            .insert({
              ...fallbackPayload,
              created_by: user.id,
            })
            .select()
            .single();
        }
        if (res.error) throw res.error;
        saved = sanitizeMiniatureRecord(res.data);
      }

      return saved;
    },

    async deleteMiniature(mini) {
      const supabase = await getClient();
      const { error } = await supabase
        .from('miniatures')
        .delete()
        .eq('id', mini.id);
      if (error) throw error;

      if (mini.image_path) {
        await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([mini.image_path]);
      }
    },

    async listRoadmapItems() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('roadmap_items')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) {
        if (isMissingRoadmapTableError(error)) {
          return {
            items: SEED_ROADMAP_ITEMS.map(sanitizeRoadmapItem),
            tableMissing: true,
          };
        }
        throw error;
      }

      return {
        items: (data || []).map(sanitizeRoadmapItem),
        tableMissing: false,
      };
    },

    async saveRoadmapItem(item) {
      const supabase = await getClient();
      const title = String(item.title ?? '').trim();
      if (!title) {
        throw new Error('Title is required.');
      }
      const payload = {
        title,
        description: String(item.description ?? '').trim(),
        done: Boolean(item.done),
      };

      if (item.id) {
        const { data, error } = await supabase
          .from('roadmap_items')
          .update(payload)
          .eq('id', item.id)
          .select()
          .single();
        if (error) {
          if (isMissingRoadmapTableError(error)) {
            throw new Error(
              'Please run the updated supabase/schema.sql in Supabase SQL Editor first to create the roadmap_items table.'
            );
          }
          throw error;
        }
        return sanitizeRoadmapItem(data);
      }

      const sortOrder = Number.isFinite(Number(item.sort_order))
        ? Number(item.sort_order)
        : Math.floor(Date.now() / 1000);

      const { data, error } = await supabase
        .from('roadmap_items')
        .insert({ ...payload, done: false, sort_order: sortOrder })
        .select()
        .single();
      if (error) {
        if (isMissingRoadmapTableError(error)) {
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to create the roadmap_items table.'
          );
        }
        throw error;
      }
      return sanitizeRoadmapItem(data);
    },

    async deleteRoadmapItem(id) {
      const supabase = await getClient();
      const { error } = await supabase
        .from('roadmap_items')
        .delete()
        .eq('id', id);
      if (error) {
        if (isMissingRoadmapTableError(error)) {
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to create the roadmap_items table.'
          );
        }
        throw error;
      }
    },

    async listAvailability() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('miniature_availability')
        .select('miniature_id, borrowed_quantity');

      if (error) {
        if (isMissingAvailabilityTableError(error)) {
          return { availability: null, tableMissing: true };
        }
        throw error;
      }
      return {
        availability: buildBorrowedQuantityMap(data || []),
        tableMissing: false,
      };
    },

    async listLoans() {
      if (!currentUser) {
        return { loans: [], tableMissing: false };
      }

      const supabase = await getClient();
      const { data, error } = await supabase
        .from('loans')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingLoansTableError(error)) {
          return { loans: [], tableMissing: true };
        }
        throw error;
      }
      return {
        loans: (data || []).map(sanitizeLoanRecord),
        tableMissing: false,
      };
    },

    async requestLoan({ miniature_id, quantity, note, needed_by }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved) {
        throw new Error('Only approved contributors can request to borrow miniatures.');
      }

      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      const { data, error } = await supabase
        .from('loans')
        .insert({
          miniature_id,
          borrower_id: user.id,
          borrower_name: currentProfile.username || displayNameFromUser(user),
          quantity: qty,
          status: 'pending',
          note: String(note ?? '').trim() || null,
          needed_by: needed_by || null,
        })
        .select()
        .single();

      if (error) {
        if (isMissingLoansTableError(error)) {
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to enable borrowing.'
          );
        }
        throw error;
      }
      return sanitizeLoanRecord(data);
    },

    async logHandOff({ miniature_id, borrower_name, quantity, note, needed_by }) {
      const supabase = await getClient();
      const borrower = String(borrower_name ?? '').trim();
      if (!borrower) {
        throw new Error('Please enter who is borrowing this miniature.');
      }

      const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
      const { data, error } = await supabase
        .from('loans')
        .insert({
          miniature_id,
          borrower_id: null,
          borrower_name: borrower,
          quantity: qty,
          status: 'active',
          note: String(note ?? '').trim() || null,
          needed_by: needed_by || null,
        })
        .select()
        .single();

      if (error) {
        if (isMissingLoansTableError(error)) {
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to enable borrowing.'
          );
        }
        throw error;
      }
      return sanitizeLoanRecord(data);
    },

    async updateLoanStatus(loanId, status) {
      const supabase = await getClient();
      const patch = {
        status,
      };
      if (status === 'returned') {
        patch.returned_at = new Date().toISOString();
      }

      const { data, error } = await supabase
        .from('loans')
        .update(patch)
        .eq('id', loanId)
        .select()
        .single();

      if (error) {
        if (isMissingLoansTableError(error)) {
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to enable borrowing.'
          );
        }
        throw error;
      }
      return sanitizeLoanRecord(data);
    },

    async updateUsername(newUsername) {
      const check = validateUsername(newUsername);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to change your username.');
      }

      const { data, error } = await supabase.rpc('update_own_username', {
        new_username: check.value,
      });
      if (error) {
        if (isMissingAccountRpcError(error)) {
          throw new Error(
            'Please run the latest Supabase migration first to enable username updates.'
          );
        }
        throw error;
      }

      try {
        await supabase.auth.updateUser({
          data: { display_name: check.value },
        });
      } catch {
        // Non-fatal metadata sync
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },

    async updateContactEmail(newEmail) {
      const check = validateContactEmail(newEmail, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to update your email address.');
      }

      const { data, error } = await supabase.auth.updateUser(
        { email: check.value },
        { emailRedirectTo: getAuthRedirectUrl('email-confirmed') }
      );
      if (error) throw error;

      const refreshedUser = data?.user ?? user;
      let profile = await fetchProfileForUser(supabase, refreshedUser);
      const isAlreadyConfirmedNew =
        profile &&
        profile.email?.toLowerCase() === check.value &&
        Boolean(profile.email_confirmed_at);

      if (profile && !isAlreadyConfirmedNew && !profile.pending_email) {
        profile = sanitizeProfileRecord({
          ...profile,
          pending_email: check.value,
        });
      }

      currentUser = refreshedUser;
      currentProfile = profile;
      emitAuth('USER_UPDATED');
      return {
        profile: currentProfile,
        pendingEmail: isAlreadyConfirmedNew ? null : check.value,
        needsConfirmation: !isAlreadyConfirmedNew,
      };
    },

    async resendEmailChangeConfirmation(email) {
      const check = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const supabase = await getClient();
      const { error } = await supabase.auth.updateUser(
        { email: check.value },
        { emailRedirectTo: getAuthRedirectUrl('email-confirmed') }
      );
      if (error) throw error;
      return { ok: true, email: check.value };
    },

    async updateNotificationPreferences({
      notify_borrow_requests,
      notify_admin_approvals,
    }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to update notification preferences.');
      }

      const { data, error } = await supabase.rpc(
        'update_own_notification_preferences',
        {
          p_notify_borrow_requests: Boolean(notify_borrow_requests),
          p_notify_admin_approvals:
            typeof notify_admin_approvals === 'boolean'
              ? notify_admin_approvals
              : null,
        }
      );
      if (error) {
        if (isMissingAccountRpcError(error)) {
          throw new Error(
            'Please run the latest Supabase migration first to enable notification preferences.'
          );
        }
        throw error;
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth('USER_UPDATED');
      return currentProfile;
    },

    async updatePassword(newPassword) {
      if (String(newPassword ?? '').length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to change your password.');
      }

      const { error } = await supabase.auth.updateUser({
        password: String(newPassword),
      });
      if (error) throw error;
      return { ok: true };
    },

    async analyzeMiniatureImage({ file, imageUrl, nameHint } = {}) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to use AI Auto-Fill.');
      }

      const cleanNameHint = sanitizeAiNameHint(nameHint);
      let body;
      const trimmedUrl = String(imageUrl ?? '').trim();
      const allowedStoragePrefix = `${CONFIG.SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/${CONFIG.STORAGE_BUCKET}/`;

      if (file) {
        const compressed = await compressImage(file, {
          maxDimension: CONFIG.AI_IMAGE_MAX_DIMENSION,
          quality: CONFIG.AI_IMAGE_QUALITY,
        });
        const dataUrl = await blobToDataUrl(compressed.blob);
        const commaIdx = dataUrl.indexOf(',');
        const imageBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        body = {
          image_base64: imageBase64,
          mime_type: compressed.contentType,
        };
      } else if (trimmedUrl.startsWith('data:image/')) {
        const match = trimmedUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
        if (!match) {
          throw new Error('Unsupported inline image format for AI Auto-Fill.');
        }
        body = {
          image_base64: match[2],
          mime_type: match[1].toLowerCase(),
        };
      } else if (trimmedUrl.startsWith(allowedStoragePrefix)) {
        body = { image_url: trimmedUrl };
      } else {
        throw new Error(
          'Choose or upload a photo file first to use AI Auto-Fill.'
        );
      }

      if (cleanNameHint) {
        body.name_hint = cleanNameHint;
      }

      const { data, error } = await supabase.functions.invoke(
        CONFIG.AI_FUNCTION_NAME,
        { body }
      );

      if (error) {
        let message = '';
        if (error.context && typeof error.context.json === 'function') {
          try {
            const payload = await error.context.json();
            message = String(payload?.error ?? '').trim();
          } catch {
            // Fall through to generic error message
          }
        }
        throw new Error(
          message ||
            error.message ||
            'AI Auto-Fill failed. Please try again.'
        );
      }

      if (data?.error) {
        throw new Error(String(data.error));
      }

      return {
        suggestion: sanitizeAiSuggestion(
          data?.suggestion,
          CREATURE_TYPES,
          SIZES,
          AI_FORBIDDEN_TAGS
        ),
        model: String(data?.model ?? ''),
        existingTagCount: Number(data?.existing_tag_count ?? 0),
        usedNameHint: Boolean(data?.used_name_hint ?? cleanNameHint),
        demo: false,
      };
    },
  };
}

export function createStore() {
  if (isSupabaseConfigured()) {
    return createSupabaseStore();
  }
  return createDemoStore();
}
