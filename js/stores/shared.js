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
    thumbnail_url: String(raw.thumbnail_url ?? '').trim(),
    thumbnail_path: raw.thumbnail_path || null,
    owner_id: raw.owner_id || null,
    location_override: String(raw.location_override ?? '').trim(),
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
    location_country: String(raw.location_country ?? '').trim(),
    location_region: String(raw.location_region ?? '').trim(),
    location_city: String(raw.location_city ?? '').trim(),
    pickup_hubs: String(raw.pickup_hubs ?? '').trim(),
    exchange_preferences: Array.isArray(raw.exchange_preferences)
      ? raw.exchange_preferences.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    bio: String(raw.bio ?? '').trim(),
    favorite_systems: Array.isArray(raw.favorite_systems)
      ? raw.favorite_systems.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    specialties: Array.isArray(raw.specialties)
      ? raw.specialties.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    badges: Array.isArray(raw.badges)
      ? Array.from(new Set(raw.badges.map((v) => String(v ?? '').trim()).filter(Boolean)))
      : [],
    created_at: raw.created_at || new Date().toISOString(),
    error: raw.error ? String(raw.error) : null,
  };
}

export function sanitizePublicContributorRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id || null,
    username: String(raw.username ?? '').trim() || t('common.adventurer'),
    location_country: String(raw.location_country ?? '').trim(),
    location_region: String(raw.location_region ?? '').trim(),
    location_city: String(raw.location_city ?? '').trim(),
    pickup_hubs: String(raw.pickup_hubs ?? '').trim(),
    exchange_preferences: Array.isArray(raw.exchange_preferences)
      ? raw.exchange_preferences.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    bio: String(raw.bio ?? '').trim(),
    favorite_systems: Array.isArray(raw.favorite_systems)
      ? raw.favorite_systems.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    specialties: Array.isArray(raw.specialties)
      ? raw.specialties.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    badges: Array.isArray(raw.badges)
      ? Array.from(new Set(raw.badges.map((v) => String(v ?? '').trim()).filter(Boolean)))
      : [],
    created_at: raw.created_at || null,
  };
}

export function isMissingProfileDetailsSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('get_public_contributor_profiles') ||
      msg.includes('update_own_profile_details') ||
      msg.includes('location_country') ||
      msg.includes('specialties'))
  );
}

export function isMissingLocationOverrideColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && msg.includes('location_override');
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

export function isMissingThumbnailColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === 'PGRST204') &&
    (msg.includes('thumbnail_url') || msg.includes('thumbnail_path'))
  );
}

export function sanitizeLibraryRecord(raw) {
  const rawIds = Array.isArray(raw?.miniatureIds)
    ? raw.miniatureIds
    : Array.isArray(raw?.miniature_ids)
      ? raw.miniature_ids
      : [];
  const seen = new Set();
  const miniatureIds = [];
  for (const id of rawIds) {
    const clean = String(id ?? '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      miniatureIds.push(clean);
    }
  }
  const now = new Date().toISOString();
  return {
    id: String(raw?.id ?? ''),
    name: String(raw?.name ?? '').trim(),
    description: String(raw?.description ?? '').trim(),
    miniatureIds,
    is_public: Boolean(raw?.is_public),
    owner_name: String(raw?.owner_name ?? '').trim(),
    created_at: raw?.created_at || now,
    updated_at: raw?.updated_at || now,
  };
}

export function isMissingSharedLibrarySchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('is_public') || msg.includes('get_shared_library'))
  );
}

export function isMissingCollectionsTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    ((msg.includes('user_favourites') ||
      msg.includes('user_libraries') ||
      msg.includes('user_library_items')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

/**
 * LocalStorage-backed adapter for favourites and custom libraries.
 * Used in Demo Mode, for signed-out visitors, and as fallback before migrations deploy.
 * @param {string} [storageKey='mavis_collections_v1']
 */
export function createLocalCollectionsAdapter(storageKey = 'mavis_collections_v1') {
  function readState() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return { favouriteIds: [], libraries: [] };
      const parsed = JSON.parse(raw);
      const favs = Array.isArray(parsed?.favouriteIds)
        ? [...new Set(parsed.favouriteIds.map((id) => String(id ?? '').trim()).filter(Boolean))]
        : [];
      const libs = Array.isArray(parsed?.libraries)
        ? parsed.libraries.map(sanitizeLibraryRecord).filter((l) => l.id && l.name)
        : [];
      return { favouriteIds: favs, libraries: libs };
    } catch {
      return { favouriteIds: [], libraries: [] };
    }
  }

  function writeState(next) {
    localStorage.setItem(storageKey, JSON.stringify(next));
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return `lib-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  return {
    async loadCollections() {
      const data = readState();
      return {
        favouriteIds: data.favouriteIds,
        libraries: data.libraries,
        source: 'local',
      };
    },

    async toggleFavourite(miniatureId, nextValue) {
      const id = String(miniatureId ?? '').trim();
      const data = readState();
      const set = new Set(data.favouriteIds);
      const shouldFav = typeof nextValue === 'boolean' ? nextValue : !set.has(id);
      if (id) {
        if (shouldFav) {
          set.add(id);
        } else {
          set.delete(id);
        }
      }
      data.favouriteIds = Array.from(set);
      writeState(data);
      return shouldFav;
    },

    async createLibrary({ name, description = '' }) {
      const data = readState();
      const now = new Date().toISOString();
      const created = sanitizeLibraryRecord({
        id: generateId(),
        name,
        description,
        miniatureIds: [],
        created_at: now,
        updated_at: now,
      });
      data.libraries.unshift(created);
      writeState(data);
      return created;
    },

    async updateLibrary(libraryId, { name, description = '' }) {
      const data = readState();
      const idx = data.libraries.findIndex((l) => l.id === libraryId);
      if (idx === -1) {
        throw new Error(t('store.libraryNotFound'));
      }
      const updated = sanitizeLibraryRecord({
        ...data.libraries[idx],
        name,
        description,
        updated_at: new Date().toISOString(),
      });
      data.libraries[idx] = updated;
      writeState(data);
      return updated;
    },

    async deleteLibrary(libraryId) {
      const data = readState();
      data.libraries = data.libraries.filter((l) => l.id !== libraryId);
      writeState(data);
    },

    async setLibraryMiniature(libraryId, miniatureId, included) {
      const data = readState();
      const idx = data.libraries.findIndex((l) => l.id === libraryId);
      if (idx === -1) {
        throw new Error(t('store.libraryNotFound'));
      }
      const miniId = String(miniatureId ?? '').trim();
      const set = new Set(data.libraries[idx].miniatureIds);
      if (miniId) {
        if (included) {
          set.add(miniId);
        } else {
          set.delete(miniId);
        }
      }
      const updated = sanitizeLibraryRecord({
        ...data.libraries[idx],
        miniatureIds: Array.from(set),
        updated_at: new Date().toISOString(),
      });
      data.libraries[idx] = updated;
      writeState(data);
      return updated;
    },

    async setLibraryPublic(libraryId, isPublic) {
      const data = readState();
      const idx = data.libraries.findIndex((l) => l.id === libraryId);
      if (idx === -1) {
        throw new Error(t('store.libraryNotFound'));
      }
      const updated = sanitizeLibraryRecord({
        ...data.libraries[idx],
        is_public: Boolean(isPublic),
        updated_at: new Date().toISOString(),
      });
      data.libraries[idx] = updated;
      writeState(data);
      return updated;
    },

    async getSharedLibrary(libraryId) {
      const data = readState();
      const found = data.libraries.find((l) => l.id === libraryId && l.is_public);
      return found || null;
    },
  };
}

export function formatDisplayUsername(input) {
  const clean = String(input ?? '').trim();
  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  if (!base) return t('common.adventurer');
  return base.charAt(0).toUpperCase() + base.slice(1);
}
