import { getPreviewProfileBadges } from '../badges.js';
import { normalizeAdditionalImages, normalizeTags } from '../filters.js';
import { t } from '../i18n.js';

export function sanitizeMiniatureRecord(raw) {
  const isPublic = raw.is_public !== false;
  return {
    id: raw.id,
    name: String(raw.name ?? '').trim(),
    owner: String(raw.owner ?? '').trim(),
    creature_type: String(raw.creature_type ?? '').trim(),
    size: String(raw.size ?? '').trim(),
    system: String(raw.system ?? '').trim(),
    subtitle: String(raw.subtitle ?? '').trim(),
    quantity: Math.max(1, Number.parseInt(raw.quantity, 10) || 1),
    is_public: isPublic,
    lendable: isPublic ? raw.lendable !== false : false,
    tags: normalizeTags(raw.tags),
    notes: String(raw.notes ?? '').trim(),
    image_url: String(raw.image_url ?? '').trim(),
    image_path: raw.image_path || null,
    thumbnail_url: String(raw.thumbnail_url ?? '').trim(),
    thumbnail_path: raw.thumbnail_path || null,
    additional_images: normalizeAdditionalImages(raw.additional_images),
    owner_id: raw.owner_id || null,
    location_override: String(raw.location_override ?? '').trim(),
    model_info_url: String(raw.model_info_url ?? '').trim(),
    is_active: raw.is_active !== false,
    deactivated_at: raw.deactivated_at || null,
    deactivated_reason: String(raw.deactivated_reason ?? '').trim(),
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
    role: ['contributor', 'community_admin', 'admin'].includes(raw.role)
      ? raw.role
      : raw.is_admin
        ? 'admin'
        : 'contributor',
    is_blocked: Boolean(raw.is_blocked),
    blocked_at: raw.blocked_at || null,
    blocked_reason: String(raw.blocked_reason ?? '').trim(),
    location_place_id: String(raw.location_place_id ?? '').trim(),
    location_country: String(raw.location_country ?? '').trim(),
    location_region: String(raw.location_region ?? '').trim(),
    location_city: String(raw.location_city ?? '').trim(),
    local_game_store: String(raw.local_game_store ?? '').trim(),
    pickup_hubs: String(raw.pickup_hubs ?? '').trim(),
    exchange_preferences: Array.isArray(raw.exchange_preferences)
      ? raw.exchange_preferences.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    exchange_notes: String(raw.exchange_notes ?? '').trim(),
    bio: String(raw.bio ?? '').trim(),
    favorite_systems: Array.isArray(raw.favorite_systems)
      ? raw.favorite_systems.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    specialties: Array.isArray(raw.specialties)
      ? raw.specialties.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    badges: Array.from(
      new Set([
        ...(Array.isArray(raw.badges)
          ? raw.badges.map((v) => String(v ?? '').trim()).filter(Boolean)
          : []),
        ...getPreviewProfileBadges(raw.id),
      ])
    ),
    avatar_url: String(raw.avatar_url ?? '').trim(),
    avatar_path: raw.avatar_path || null,
    avatar_miniature_id: raw.avatar_miniature_id || null,
    avatar_frame: String(raw.avatar_frame ?? 'none').trim() || 'none',
    profile_backdrop:
      String(raw.profile_backdrop ?? 'parchment_classic').trim() || 'parchment_classic',
    profile_theme: String(raw.profile_theme ?? 'crimson').trim() || 'crimson',
    profile_title: String(raw.profile_title ?? '').trim(),
    featured_miniature_ids: Array.isArray(raw.featured_miniature_ids)
      ? Array.from(
          new Set(raw.featured_miniature_ids.map((v) => String(v ?? '').trim()).filter(Boolean))
        ).slice(0, 3)
      : [],
    featured_badge: String(raw.featured_badge ?? '').trim(),
    show_decorations_on_cards: raw.show_decorations_on_cards !== false,
    show_username_symbol: raw.show_username_symbol !== false,
    username_symbol: String(raw.username_symbol ?? '').trim(),
    miniatures_total_count: Math.max(0, Number.parseInt(raw.miniatures_total_count, 10) || 0),
    terrain_total_count: Math.max(0, Number.parseInt(raw.terrain_total_count, 10) || 0),
    all_miniatures_painted: Boolean(raw.all_miniatures_painted),
    menagerie_types_count: Math.max(0, Number.parseInt(raw.menagerie_types_count, 10) || 0),
    libraries_count: Math.max(0, Number.parseInt(raw.libraries_count, 10) || 0),
    forum_activity_count: Math.max(0, Number.parseInt(raw.forum_activity_count, 10) || 0),
    completed_loans_count: Math.max(0, Number.parseInt(raw.completed_loans_count, 10) || 0),
    lfg_games_count: Math.max(0, Number.parseInt(raw.lfg_games_count, 10) || 0),
    lfg_signups_count: Math.max(0, Number.parseInt(raw.lfg_signups_count, 10) || 0),
    upload_count:
      raw.upload_count !== undefined && raw.upload_count !== null
        ? Math.max(0, Number.parseInt(raw.upload_count, 10) || 0)
        : null,
    created_at: raw.created_at || new Date().toISOString(),
    error: raw.error ? String(raw.error) : null,
  };
}

export function sanitizePublicContributorRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id || null,
    username: String(raw.username ?? '').trim() || t('common.adventurer'),
    role: ['contributor', 'community_admin', 'admin'].includes(raw.role)
      ? raw.role
      : raw.is_admin
        ? 'admin'
        : 'contributor',
    is_admin: Boolean(raw.is_admin || raw.role === 'admin'),
    show_username_symbol: raw.show_username_symbol !== false,
    username_symbol: String(raw.username_symbol ?? '').trim(),
    location_place_id: String(raw.location_place_id ?? '').trim(),
    location_country: String(raw.location_country ?? '').trim(),
    location_region: String(raw.location_region ?? '').trim(),
    location_city: String(raw.location_city ?? '').trim(),
    local_game_store: String(raw.local_game_store ?? '').trim(),
    pickup_hubs: String(raw.pickup_hubs ?? '').trim(),
    exchange_preferences: Array.isArray(raw.exchange_preferences)
      ? raw.exchange_preferences.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    exchange_notes: String(raw.exchange_notes ?? '').trim(),
    bio: String(raw.bio ?? '').trim(),
    favorite_systems: Array.isArray(raw.favorite_systems)
      ? raw.favorite_systems.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    specialties: Array.isArray(raw.specialties)
      ? raw.specialties.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [],
    badges: Array.from(
      new Set([
        ...(Array.isArray(raw.badges)
          ? raw.badges.map((v) => String(v ?? '').trim()).filter(Boolean)
          : []),
        ...getPreviewProfileBadges(raw.id),
      ])
    ),
    avatar_url: String(raw.avatar_url ?? '').trim(),
    avatar_miniature_id: raw.avatar_miniature_id || null,
    avatar_frame: String(raw.avatar_frame ?? 'none').trim() || 'none',
    profile_backdrop:
      String(raw.profile_backdrop ?? 'parchment_classic').trim() || 'parchment_classic',
    profile_theme: String(raw.profile_theme ?? 'crimson').trim() || 'crimson',
    profile_title: String(raw.profile_title ?? '').trim(),
    featured_miniature_ids: Array.isArray(raw.featured_miniature_ids)
      ? Array.from(
          new Set(raw.featured_miniature_ids.map((v) => String(v ?? '').trim()).filter(Boolean))
        ).slice(0, 3)
      : [],
    featured_badge: String(raw.featured_badge ?? '').trim(),
    show_decorations_on_cards: raw.show_decorations_on_cards !== false,
    miniatures_total_count: Math.max(0, Number.parseInt(raw.miniatures_total_count, 10) || 0),
    terrain_total_count: Math.max(0, Number.parseInt(raw.terrain_total_count, 10) || 0),
    all_miniatures_painted: Boolean(raw.all_miniatures_painted),
    menagerie_types_count: Math.max(0, Number.parseInt(raw.menagerie_types_count, 10) || 0),
    public_libraries: Array.isArray(raw.public_libraries)
      ? raw.public_libraries
          .filter((lib) => lib && lib.id && String(lib.name ?? '').trim())
          .map((lib) => {
            const miniatureIds = Array.isArray(lib.miniature_ids ?? lib.miniatureIds)
              ? Array.from(
                  new Set(
                    (lib.miniature_ids ?? lib.miniatureIds)
                      .map((id) => String(id ?? '').trim())
                      .filter(Boolean)
                  )
                )
              : [];
            return {
              id: String(lib.id),
              name: String(lib.name).trim(),
              description: String(lib.description ?? '').trim(),
              miniatureIds,
              miniatureCount: Math.max(
                0,
                Number.parseInt(lib.miniature_count ?? lib.miniatureCount, 10) || 0
              ),
            };
          })
      : [],
    libraries_count: Math.max(0, Number.parseInt(raw.libraries_count, 10) || 0),
    forum_activity_count: Math.max(0, Number.parseInt(raw.forum_activity_count, 10) || 0),
    completed_loans_count: Math.max(0, Number.parseInt(raw.completed_loans_count, 10) || 0),
    lfg_games_count: Math.max(0, Number.parseInt(raw.lfg_games_count, 10) || 0),
    lfg_signups_count: Math.max(0, Number.parseInt(raw.lfg_signups_count, 10) || 0),
    created_at: raw.created_at || null,
  };
}

export function sanitizeWinningMiniatureRecord(raw) {
  if (!raw || !raw.miniature_id) return null;
  return {
    miniature_id: String(raw.miniature_id),
    contest_id: String(raw.contest_id ?? ''),
    contest_title: String(raw.contest_title ?? '').trim() || 'Painting Contest',
    contest_theme: String(raw.contest_theme ?? '').trim(),
    badge_id: String(raw.badge_id ?? 'contest_1').trim() || 'contest_1',
    badge_label: String(raw.badge_label ?? '').trim(),
    badge_tooltip: String(raw.badge_tooltip ?? '').trim(),
    winner_name: String(raw.winner_name ?? '').trim(),
    completed_at: raw.completed_at || null,
  };
}

export function isMissingDecorationsSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('update_own_profile_decorations') || msg.includes('avatar_frame'))
  );
}

export function isMissingUsernameSymbolSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('update_own_username_symbol') ||
      msg.includes('show_username_symbol') ||
      msg.includes('username_symbol'))
  );
}

export function isMissingAvatarSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('update_own_avatar') || msg.includes('avatar_url') || msg.includes('avatar_path'))
  );
}

export function isMissingModerationSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === '42883' || code === 'PGRST202' || code === 'PGRST204') &&
    (msg.includes('moderate_user_account') ||
      msg.includes('set_miniature_active') ||
      msg.includes('is_blocked') ||
      msg.includes('is_active'))
  );
}

export function sanitizeGameSignupRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    listing_id: String(raw?.listing_id ?? ''),
    user_id: raw?.user_id || null,
    player_name: String(raw?.player_name ?? '').trim() || t('common.adventurer'),
    note: String(raw?.note ?? '').trim(),
    status: ['interested', 'confirmed', 'declined'].includes(raw?.status)
      ? raw.status
      : 'interested',
    created_at: raw?.created_at || new Date().toISOString(),
  };
}

export function sanitizeGameListingRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    host_id: raw?.host_id || null,
    host_name: String(raw?.host_name ?? '').trim() || t('common.adventurer'),
    title: String(raw?.title ?? '').trim(),
    game_system: String(raw?.game_system ?? '').trim(),
    play_format: raw?.play_format === 'campaign' ? 'campaign' : 'one_shot',
    mode: ['in_person', 'online', 'hybrid'].includes(raw?.mode) ? raw.mode : 'in_person',
    schedule_text: String(raw?.schedule_text ?? '').trim(),
    location_text: String(raw?.location_text ?? '').trim(),
    open_seats: Math.max(1, Number.parseInt(raw?.open_seats, 10) || 4),
    beginner_friendly: raw?.beginner_friendly !== false,
    description: String(raw?.description ?? '').trim(),
    status: ['open', 'full', 'archived'].includes(raw?.status) ? raw.status : 'open',
    signups: Array.isArray(raw?.signups) ? raw.signups.map(sanitizeGameSignupRecord) : [],
    created_at: raw?.created_at || new Date().toISOString(),
    updated_at: raw?.updated_at || new Date().toISOString(),
  };
}

export function isMissingLfgTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    ((msg.includes('game_listings') || msg.includes('game_signups')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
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

export function isMissingModelInfoUrlColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && msg.includes('model_info_url');
}

export function isMissingAdditionalImagesColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && msg.includes('additional_images');
}

export function sanitizeFeedbackCommentRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    feedback_id: String(raw?.feedback_id ?? ''),
    author_id: raw?.author_id || null,
    author_name: String(raw?.author_name ?? '').trim() || t('common.adventurer'),
    body: String(raw?.body ?? '').trim(),
    created_at: raw?.created_at || new Date().toISOString(),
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
    image_url: raw.image_url ? String(raw.image_url).trim() : null,
    image_path: raw.image_path ? String(raw.image_path).trim() : null,
    status:
      String(raw.status ?? 'open')
        .trim()
        .toLowerCase() === 'reviewed'
        ? 'reviewed'
        : 'open',
    comments: Array.isArray(raw?.comments) ? raw.comments.map(sanitizeFeedbackCommentRecord) : [],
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

export function isMissingFeedbackCommentsTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('feedback_comments') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingFeedbackImageColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (code === '42703' || code === 'PGRST204') &&
    (msg.includes('image_url') || msg.includes('image_path'))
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

export function sanitizeContestEntryRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    contest_id: String(raw?.contest_id ?? ''),
    user_id: String(raw?.user_id ?? ''),
    author_name: String(raw?.author_name ?? '').trim() || t('common.adventurer'),
    miniature_id: String(raw?.miniature_id ?? ''),
    miniature_name: String(raw?.miniature_name ?? '').trim() || t('common.miniature'),
    image_url: String(raw?.image_url ?? '').trim(),
    note: String(raw?.note ?? '').trim(),
    votes: Array.isArray(raw?.votes) ? raw.votes : [],
    created_at: raw?.created_at || new Date().toISOString(),
  };
}

export function sanitizeContestRecord(raw) {
  const status = ['open', 'voting', 'completed'].includes(raw?.status) ? raw.status : 'open';
  return {
    id: String(raw?.id ?? ''),
    title: String(raw?.title ?? '').trim(),
    theme: String(raw?.theme ?? '').trim(),
    description: String(raw?.description ?? '').trim(),
    status,
    badge_id: String(raw?.badge_id ?? 'contest_1').trim() || 'contest_1',
    badge_label: String(raw?.badge_label ?? '').trim(),
    badge_tooltip: String(raw?.badge_tooltip ?? '').trim(),
    created_by: raw?.created_by || null,
    created_by_name: String(raw?.created_by_name ?? '').trim() || t('common.adventurer'),
    winner_entry_id: raw?.winner_entry_id || null,
    winner_user_id: raw?.winner_user_id || null,
    winner_name: String(raw?.winner_name ?? '').trim(),
    submissions_end_at: raw?.submissions_end_at || null,
    voting_end_at: raw?.voting_end_at || null,
    winner_display_until: raw?.winner_display_until || null,
    entries: Array.isArray(raw?.entries) ? raw.entries.map(sanitizeContestEntryRecord) : [],
    created_at: raw?.created_at || new Date().toISOString(),
    updated_at: raw?.updated_at || new Date().toISOString(),
  };
}

export function isMissingContestsSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('painting_contest') || msg.includes('finalize_painting_contest')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function sanitizeForumCommentRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    post_id: String(raw?.post_id ?? ''),
    author_id: String(raw?.author_id ?? ''),
    author_name: String(raw?.author_name ?? '').trim() || t('common.adventurer'),
    body: String(raw?.body ?? '').trim(),
    created_at: raw?.created_at || new Date().toISOString(),
  };
}

export function sanitizeForumPostRecord(raw) {
  const category = ['painting', '3d_printing', 'basing_terrain', 'general_qa'].includes(
    raw?.category
  )
    ? raw.category
    : 'painting';
  return {
    id: String(raw?.id ?? ''),
    author_id: String(raw?.author_id ?? ''),
    author_name: String(raw?.author_name ?? '').trim() || t('common.adventurer'),
    category,
    title: String(raw?.title ?? '').trim(),
    body: String(raw?.body ?? '').trim(),
    miniature_id: raw?.miniature_id || null,
    is_pinned: Boolean(raw?.is_pinned),
    is_locked: Boolean(raw?.is_locked),
    comments: Array.isArray(raw?.comments) ? raw.comments.map(sanitizeForumCommentRecord) : [],
    created_at: raw?.created_at || new Date().toISOString(),
    updated_at: raw?.updated_at || new Date().toISOString(),
  };
}

export function isMissingForumSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    ((msg.includes('forum_posts') || msg.includes('forum_comments')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function sanitizeDmMessageRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    conversation_id: String(raw?.conversation_id ?? ''),
    sender_id: String(raw?.sender_id ?? ''),
    sender_name: String(raw?.sender_name ?? '').trim() || t('common.adventurer'),
    body: String(raw?.body ?? '').trim(),
    created_at: raw?.created_at || new Date().toISOString(),
  };
}

export function sanitizeDmConversationRecord(raw) {
  return {
    id: String(raw?.id ?? ''),
    pair_key: String(raw?.pair_key ?? ''),
    participants: Array.isArray(raw?.participants)
      ? raw.participants.map((p) => ({
          conversation_id: String(p?.conversation_id ?? raw?.id ?? ''),
          user_id: String(p?.user_id ?? ''),
          username: String(p?.username ?? '').trim() || t('common.adventurer'),
          last_read_at: p?.last_read_at || '1970-01-01T00:00:00.000Z',
        }))
      : [],
    messages: Array.isArray(raw?.messages) ? raw.messages.map(sanitizeDmMessageRecord) : [],
    created_at: raw?.created_at || new Date().toISOString(),
    updated_at: raw?.updated_at || new Date().toISOString(),
  };
}

export function isMissingDmSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('dm_conversations') ||
      msg.includes('dm_participants') ||
      msg.includes('dm_messages') ||
      msg.includes('get_or_create_dm_conversation') ||
      msg.includes('mark_dm_conversation_read')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export function isMissingFollowsTableError(error) {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('user_follows') &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

/**
 * LocalStorage-backed adapter for followed contributor user IDs.
 * Used in Demo Mode, for signed-out visitors, and as fallback before migrations deploy.
 * @param {string} [storageKey='mavis_follows_v1']
 */
export function createLocalFollowsAdapter(storageKey = 'mavis_follows_v1') {
  function readState() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.followedUserIds)
          ? parsed.followedUserIds
          : [];
      return [...new Set(list.map((id) => String(id ?? '').trim()).filter(Boolean))];
    } catch {
      return [];
    }
  }

  function writeState(ids) {
    localStorage.setItem(storageKey, JSON.stringify({ followedUserIds: ids }));
  }

  return {
    async loadFollows() {
      return {
        followedUserIds: readState(),
        source: 'local',
      };
    },

    async toggleFollow(followedUserId, nextValue) {
      const id = String(followedUserId ?? '').trim();
      const set = new Set(readState());
      const shouldFollow = typeof nextValue === 'boolean' ? nextValue : !set.has(id);
      if (id) {
        if (shouldFollow) {
          set.add(id);
        } else {
          set.delete(id);
        }
      }
      writeState(Array.from(set));
      return shouldFollow;
    },
  };
}

/**
 * Sanitizes an invite code record from Supabase or Demo Mode storage.
 * @param {object|null|undefined} raw
 * @returns {object|null}
 */
export function sanitizeInviteCodeRecord(raw) {
  if (!raw || !raw.id) return null;
  const maxUsesRaw = raw.max_uses;
  const maxUsesParsed =
    maxUsesRaw === null || maxUsesRaw === undefined || maxUsesRaw === ''
      ? null
      : Number.parseInt(maxUsesRaw, 10);
  return {
    id: String(raw.id),
    code: String(raw.code ?? '')
      .trim()
      .toUpperCase(),
    label: String(raw.label ?? '').trim(),
    max_uses: Number.isFinite(maxUsesParsed) && maxUsesParsed > 0 ? maxUsesParsed : null,
    uses_count: Math.max(0, Number.parseInt(raw.uses_count, 10) || 0),
    expires_at: raw.expires_at || null,
    is_active: raw.is_active !== false,
    created_by: raw.created_by || null,
    created_by_name: String(raw.created_by_name ?? '').trim(),
    created_at: raw.created_at || new Date().toISOString(),
    revoked_at: raw.revoked_at || null,
  };
}

/**
 * Returns true when an error indicates the invite_codes table or RPCs are not deployed yet.
 * @param {any} error
 * @returns {boolean}
 */
export function isMissingInviteCodesSchemaError(error) {
  if (!error) return false;
  const code = String(error.code ?? '').toUpperCase();
  const msg = String(error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === 'PGRST202' ||
    ((msg.includes('invite_codes') ||
      msg.includes('redeem_invite_code') ||
      msg.includes('validate_invite_code')) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

/**
 * Normalizes a server-side stats JSON object returned by get_miniature_facets or search_miniatures.
 * @param {object|null|undefined} rawStats
 * @returns {object|null}
 */
export function isMissingVisibilityColumnError(error) {
  if (!error) return false;
  const code = String(error.code ?? '').toUpperCase();
  const msg = String(error.message ?? '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && msg.includes('is_public');
}

export function normalizeServerStatsPayload(rawStats) {
  if (!rawStats || typeof rawStats !== 'object') return null;
  const totalUnits = Number(rawStats.total_units ?? 0);
  const paintedCount = Number(rawStats.painted_count ?? 0);
  return {
    uniqueCount: Number(rawStats.unique_count ?? 0),
    totalUnits,
    paintedCount,
    paintedPercent: totalUnits > 0 ? Math.round((paintedCount / totalUnits) * 100) : 0,
    lendableCount: Number(rawStats.lendable_count ?? 0),
    displayOnlyCount: Number(rawStats.display_only_count ?? 0),
    availableCount: Number(rawStats.available_count ?? 0),
    borrowedCount: Number(rawStats.borrowed_count ?? 0),
    borrowedUnits: Number(rawStats.borrowed_units ?? 0),
  };
}
