import { AI_FORBIDDEN_TAGS, CONFIG, CREATURE_TYPES, SIZES } from '../config.js';
import {
  buildBorrowedQuantityMap,
  canContribute,
  displayNameFromUser,
  formatAiRateLimitMessage,
  generateRandomInviteCode,
  getActivePaintingContest,
  isAdmin,
  isModerator,
  isRealEmail,
  normalizeAdditionalImages,
  normalizeInviteCode,
  normalizeTags,
  parseAuthCallbackParams,
  sanitizeAiNameHint,
  sanitizeAiSuggestion,
  sanitizePostgrestSearchTerm,
  sortFeedbackItems,
  usernameToEmail,
  validateContactEmail,
  validateContestInput,
  validateDirectMessageInput,
  validateFeedbackCommentInput,
  validateFeedbackSubmission,
  validateForumCommentInput,
  validateForumPostInput,
  validateGameListingInput,
  validateInviteCodeCreateInput,
  validateInviteCodeFormat,
  validateModelInfoUrl,
  validateProfileDetailsInput,
  validateUsername,
} from '../filters.js';
import { t } from '../i18n.js';
import {
  blobToDataUrl,
  buildStorageAvatarPath,
  buildStorageFeedbackImagePath,
  buildStorageImagePaths,
  compressImage,
  createGalleryThumbnail,
  slugifyFilename,
} from '../image-utils.js';
import { captureError } from '../telemetry.js';
import {
  createLocalCollectionsAdapter,
  createLocalFollowsAdapter,
  getAuthRedirectUrl,
  isMissingAccountRpcError,
  isMissingAdditionalImagesColumnError,
  isMissingAvailabilityTableError,
  isMissingAvatarSchemaError,
  isMissingCollectionsTableError,
  isMissingContestsSchemaError,
  isMissingDecorationsSchemaError,
  isMissingDmSchemaError,
  isMissingFeedbackCommentsTableError,
  isMissingFeedbackImageColumnError,
  isMissingFeedbackTableError,
  isMissingFollowsTableError,
  isMissingForumSchemaError,
  isMissingInviteCodesSchemaError,
  isMissingLfgTableError,
  isMissingLoanBatchRpcError,
  isMissingLoansTableError,
  isMissingLocationOverrideColumnError,
  isMissingModelInfoUrlColumnError,
  isMissingModerationSchemaError,
  isMissingProfileDetailsSchemaError,
  isMissingSharedLibrarySchemaError,
  isMissingThumbnailColumnError,
  isMissingUsernameSymbolSchemaError,
  isMissingVisibilityColumnError,
  normalizeServerStatsPayload,
  sanitizeContestEntryRecord,
  sanitizeContestRecord,
  sanitizeDmConversationRecord,
  sanitizeDmMessageRecord,
  sanitizeFeedbackCommentRecord,
  sanitizeFeedbackRecord,
  sanitizeForumCommentRecord,
  sanitizeForumPostRecord,
  sanitizeGameListingRecord,
  sanitizeGameSignupRecord,
  sanitizeInviteCodeRecord,
  sanitizeLibraryRecord,
  sanitizeLoanRecord,
  sanitizeMiniatureRecord,
  sanitizeProfileRecord,
  sanitizePublicContributorRecord,
  sanitizeWinningMiniatureRecord,
} from './shared.js';

export function createSupabaseStore() {
  let clientPromise = null;
  let currentUser = null;
  let currentProfile = null;
  let authCallback = null;
  let authSyncSeq = 0;
  let collectionsUseLocal = false;
  const localCollections = createLocalCollectionsAdapter('mavis_local_collections_v1');
  let followsUseLocal = false;
  const localFollows = createLocalFollowsAdapter('mavis_local_follows_v1');

  async function getClient() {
    if (!clientPromise) {
      clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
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
      captureError(error, { area: 'auth', op: 'fetchProfile' });
      return sanitizeProfileRecord({
        id: user.id,
        username: displayNameFromUser(user),
        email: user.email || '',
        approved: false,
        is_admin: false,
        created_at: user.created_at,
        error: error.message || t('store.profileLoadFailed'),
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
        error: t('store.profileRlsError'),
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

  async function syncUserAndProfile(supabase, user, event = 'AUTH_SYNC', initialCallback = null) {
    const seq = ++authSyncSeq;
    const prevId = currentUser?.id || null;
    currentUser = user ?? null;
    if ((currentUser?.id || null) !== prevId) {
      collectionsUseLocal = false;
      followsUseLocal = false;
    }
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
        throw new Error(t('store.credentialsRequired'));
      }

      if (cleanName.includes('@')) {
        const email = cleanName.toLowerCase();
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
      }

      // Username sign-in goes through the server-side auth-helper Edge Function
      // so raw emails are never exposed via public RPCs (#10).
      const helperUrl = `${CONFIG.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/${CONFIG.AUTH_HELPER_FUNCTION_NAME}`;
      let helperRes = null;
      let helperUnavailable = false;
      try {
        helperRes = await fetch(helperUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            action: 'sign_in',
            identifier: cleanName,
            password,
          }),
        });
        if (helperRes.status === 404) {
          helperUnavailable = true;
        }
      } catch {
        helperUnavailable = true;
      }

      if (helperUnavailable) {
        const syntheticEmail = usernameToEmail(cleanName, CONFIG.USERNAME_EMAIL_DOMAIN);
        const { data, error } = await supabase.auth.signInWithPassword({
          email: syntheticEmail,
          password,
        });
        if (error) {
          throw new Error(t('auth.signInWithEmailFallback'));
        }
        const profile = await syncUserAndProfile(supabase, data.user, 'SIGNED_IN');
        return { user: currentUser, profile };
      }

      const payload = await helperRes.json().catch(() => ({}));
      if (!helperRes.ok) {
        if (payload?.code === 'EMAIL_NOT_CONFIRMED') {
          const confirmErr = new Error(t('auth.confirmEmailFirstError'));
          confirmErr.isEmailNotConfirmed = true;
          throw confirmErr;
        }
        throw new Error(t('auth.invalidCredentials'));
      }

      if (!payload?.access_token || !payload?.refresh_token) {
        throw new Error(t('auth.invalidCredentials'));
      }

      const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
        access_token: payload.access_token,
        refresh_token: payload.refresh_token,
      });
      if (sessionErr) throw sessionErr;
      const profile = await syncUserAndProfile(supabase, sessionData.user, 'SIGNED_IN');
      return { user: currentUser, profile };
    },

    async signUp(username, email, password, inviteCode = '') {
      const userCheck = validateUsername(username);
      if (!userCheck.valid) {
        throw new Error(userCheck.error);
      }
      const emailCheck = validateContactEmail(email, CONFIG.USERNAME_EMAIL_DOMAIN);
      if (!emailCheck.valid) {
        throw new Error(emailCheck.error);
      }
      if (String(password ?? '').length < 6) {
        throw new Error(t('validation.passwordMinLength'));
      }

      const inviteCheck = validateInviteCodeFormat(inviteCode, { required: false });
      if (!inviteCheck.valid) {
        throw new Error(inviteCheck.error);
      }
      const cleanInviteCode = inviteCheck.value;

      const supabase = await getClient();

      if (cleanInviteCode) {
        const { data: inviteValid, error: inviteErr } = await supabase.rpc('validate_invite_code', {
          p_code: cleanInviteCode,
        });
        if (!inviteErr && inviteValid === false) {
          throw new Error(t('auth.inviteCodeInvalid'));
        }
        if (inviteErr && !isMissingInviteCodesSchemaError(inviteErr)) {
          throw inviteErr;
        }
      }

      try {
        const { data: available, error: availErr } = await supabase.rpc('is_username_available', {
          candidate_username: userCheck.value,
        });
        if (!availErr && available === false) {
          const takenErr = new Error(t('store.usernameTakenChooseAnother'));
          takenErr.code = 'USERNAME_TAKEN';
          throw takenErr;
        }
      } catch (err) {
        if (err?.code === 'USERNAME_TAKEN') {
          throw err;
        }
      }

      const signUpMeta = { display_name: userCheck.value };
      if (cleanInviteCode) {
        signUpMeta.invite_code = cleanInviteCode;
      }

      const { data, error } = await supabase.auth.signUp({
        email: emailCheck.value,
        password: String(password),
        options: {
          data: signUpMeta,
          emailRedirectTo: getAuthRedirectUrl('email-confirmed'),
        },
      });
      if (error) throw error;

      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error(t('store.emailAlreadyExistsReset'));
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
        usedInviteCode: Boolean(cleanInviteCode),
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
        throw new Error(t('store.resetIdentifierRequired'));
      }

      const redirectTo = getAuthRedirectUrl('recovery');
      const helperUrl = `${CONFIG.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/${CONFIG.AUTH_HELPER_FUNCTION_NAME}`;
      let helperUnavailable = false;
      try {
        const res = await fetch(helperUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            action: 'password_reset',
            identifier: cleanInput,
            redirect_to: redirectTo,
          }),
        });
        if (res.status === 404) {
          helperUnavailable = true;
        }
      } catch {
        helperUnavailable = true;
      }

      if (helperUnavailable) {
        if (!cleanInput.includes('@')) {
          throw new Error(t('store.resetUseEmailFallback'));
        }
        const supabase = await getClient();
        try {
          await supabase.auth.resetPasswordForEmail(cleanInput.toLowerCase(), {
            redirectTo,
          });
        } catch {
          // Return generic success to avoid email enumeration
        }
      }

      // Always return generic success so callers cannot enumerate accounts (#10).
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

    async countPendingProfiles() {
      const supabase = await getClient();
      const { count, error } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('approved', false);
      if (error) throw error;
      return count || 0;
    },

    async listProfiles({ query = '', page = 1, pageSize = CONFIG.USERS_PAGE_SIZE } = {}) {
      const supabase = await getClient();
      const safeSize = Math.max(1, Number.parseInt(pageSize, 10) || CONFIG.USERS_PAGE_SIZE);
      const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
      const from = (safePage - 1) * safeSize;
      const to = from + safeSize - 1;

      let req = supabase
        .from('profiles')
        .select('*', { count: 'exact' })
        .order('approved', { ascending: true })
        .order('is_admin', { ascending: false })
        .order('created_at', { ascending: false });

      const cleanTerm = sanitizePostgrestSearchTerm(query);
      if (cleanTerm) {
        req = req.or(`username.ilike.%${cleanTerm}%,email.ilike.%${cleanTerm}%`);
      }

      const { data, count, error } = await req.range(from, to);
      if (error) throw error;
      const totalCount = count ?? (data ? data.length : 0);
      const profiles = (data || []).map(sanitizeProfileRecord);
      const ids = profiles.map((p) => p.id).filter(Boolean);
      if (ids.length > 0) {
        try {
          const { data: countRows, error: countErr } = await supabase.rpc(
            'get_profile_upload_counts',
            { p_user_ids: ids }
          );
          if (!countErr && Array.isArray(countRows)) {
            const countMap = new Map(
              countRows.map((row) => [String(row.user_id), Number(row.upload_count ?? 0)])
            );
            for (const p of profiles) {
              p.upload_count = countMap.has(String(p.id)) ? countMap.get(String(p.id)) : 0;
            }
          }
        } catch {
          // Non-fatal if RPC is not deployed yet
        }
      }
      return {
        profiles,
        totalCount,
        page: safePage,
        pageSize: safeSize,
        totalPages: Math.max(1, Math.ceil(totalCount / safeSize)),
      };
    },

    async getProfileByUsernameForModeration(username) {
      const clean = String(username ?? '').trim();
      if (!clean) return null;
      const supabase = await getClient();
      const escaped = clean.replace(/([%_\\])/g, '\\$1');
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', escaped)
        .limit(5);
      if (error || !Array.isArray(data)) return null;
      const match = data.find(
        (row) =>
          String(row?.username ?? '')
            .trim()
            .toLowerCase() === clean.toLowerCase()
      );
      return match ? sanitizeProfileRecord(match) : null;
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
      const CHUNK = 1000;
      const all = [];
      let offset = 0;
      while (true) {
        const { data, error } = await supabase
          .from('miniatures')
          .select('*')
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + CHUNK - 1);
        if (error) throw error;
        const rows = Array.isArray(data) ? data : [];
        all.push(...rows.map(sanitizeMiniatureRecord));
        if (rows.length < CHUNK) break;
        offset += CHUNK;
      }
      return all;
    },

    async getMiniatureById(id) {
      const cleanId = String(id ?? '').trim();
      if (!cleanId) return null;
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('miniatures')
        .select('*')
        .eq('id', cleanId)
        .maybeSingle();
      if (error) throw error;
      return data ? sanitizeMiniatureRecord(data) : null;
    },

    async searchMiniatures({
      query = '',
      owners = [],
      creatureType = '',
      size = '',
      system = '',
      location = '',
      availability = '',
      visibility = '',
      tags = [],
      tagMode = 'and',
      ids = null,
      sortBy = 'name-asc',
      page = 1,
      pageSize = CONFIG.PAGE_SIZE,
    } = {}) {
      const supabase = await getClient();
      const baseParams = {
        p_query: String(query ?? '').trim() || null,
        p_owners: Array.isArray(owners) && owners.length > 0 ? owners : null,
        p_creature_type: String(creatureType ?? '').trim() || null,
        p_size: String(size ?? '').trim() || null,
        p_system: String(system ?? '').trim() || null,
        p_location: String(location ?? '').trim() || null,
        p_availability: String(availability ?? '').trim() || null,
        p_tags: Array.isArray(tags) && tags.length > 0 ? tags : null,
        p_tag_mode: tagMode === 'or' ? 'or' : 'and',
        p_ids: Array.isArray(ids) ? ids : null,
        p_sort_by: String(sortBy ?? 'name-asc').trim() || 'name-asc',
        p_page: Math.max(1, Number.parseInt(page, 10) || 1),
        p_page_size: Math.min(500, Math.max(1, Number.parseInt(pageSize, 10) || CONFIG.PAGE_SIZE)),
      };
      let { data, error } = await supabase.rpc('search_miniatures_v2', {
        ...baseParams,
        p_visibility: String(visibility ?? '').trim() || null,
      });
      if (error) {
        const code = String(error.code ?? '').toUpperCase();
        const msg = String(error.message ?? '').toLowerCase();
        if (code === '42883' || code === 'PGRST202' || msg.includes('search_miniatures_v2')) {
          ({ data, error } = await supabase.rpc('search_miniatures', baseParams));
        }
      }
      if (error) {
        const code = String(error.code ?? '').toUpperCase();
        const msg = String(error.message ?? '').toLowerCase();
        if (code === '42883' || code === 'PGRST202' || msg.includes('search_miniatures')) {
          return { fallback: true };
        }
        throw error;
      }
      const payload = data && typeof data === 'object' ? data : {};
      return {
        items: (Array.isArray(payload.items) ? payload.items : []).map(sanitizeMiniatureRecord),
        totalCount: Number(payload.total_count ?? 0),
        page: Math.max(1, Number(payload.page ?? 1)),
        pageSize: Math.max(1, Number(payload.page_size ?? pageSize)),
        totalPages: Math.max(1, Number(payload.total_pages ?? 1)),
        stats: normalizeServerStatsPayload(payload.stats),
        source: 'postgres',
      };
    },

    async getMiniatureFacets() {
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('get_miniature_facets');
      if (error) {
        const code = String(error.code ?? '').toUpperCase();
        const msg = String(error.message ?? '').toLowerCase();
        if (code === '42883' || code === 'PGRST202' || msg.includes('get_miniature_facets')) {
          return null;
        }
        throw error;
      }
      if (!data || typeof data !== 'object') return null;
      return {
        totalCount: Number(data.total_count ?? 0),
        owners: Array.isArray(data.owners) ? data.owners : [],
        tags: Array.isArray(data.tags) ? data.tags : [],
        creatureTypes: Array.isArray(data.creature_types) ? data.creature_types : [],
        sizes: Array.isArray(data.sizes) ? data.sizes : [],
        systems: Array.isArray(data.systems) ? data.systems : [],
        locations: Array.isArray(data.locations) ? data.locations : [],
        stats: normalizeServerStatsPayload(data.stats) || {
          uniqueCount: 0,
          totalUnits: 0,
          paintedCount: 0,
          paintedPercent: 0,
          lendableCount: 0,
          displayOnlyCount: 0,
          availableCount: 0,
          borrowedCount: 0,
          borrowedUnits: 0,
        },
        source: 'postgres',
      };
    },

    async listWinningMiniatures() {
      const supabase = await getClient();
      try {
        const { data, error } = await supabase.rpc('get_winning_miniatures');
        if (error) {
          const code = String(error.code ?? '').toUpperCase();
          const msg = String(error.message ?? '').toLowerCase();
          if (
            code === '42883' ||
            code === 'PGRST202' ||
            code === '42P01' ||
            msg.includes('get_winning_miniatures')
          ) {
            return [];
          }
          throw error;
        }
        return (Array.isArray(data) ? data : [])
          .map(sanitizeWinningMiniatureRecord)
          .filter(Boolean);
      } catch {
        return [];
      }
    },

    async saveMiniature(data, imageFile) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.signInRequiredEdit'));
      }

      const modelInfoCheck = validateModelInfoUrl(data.model_info_url);
      if (!modelInfoCheck.valid) {
        throw new Error(modelInfoCheck.error);
      }

      let imageUrl = String(data.image_url ?? '').trim();
      let imagePath = data.image_path || null;
      let thumbnailUrl = String(data.thumbnail_url ?? '').trim() || null;
      let thumbnailPath = data.thumbnail_path || null;
      let additionalImages = normalizeAdditionalImages(
        data.additional_images,
        CONFIG.MAX_MINIATURE_IMAGES - 1
      );
      const oldImagePath = data.image_path || null;
      const oldThumbnailPath = data.thumbnail_path || null;
      const oldAdditionalPaths = normalizeAdditionalImages(
        data.previous_additional_images ?? data.additional_images,
        CONFIG.MAX_MINIATURE_IMAGES
      )
        .map((img) => img.path)
        .filter(Boolean);
      const uploadedPaths = [];
      let newThumbPath = null;
      const baseSlug = slugifyFilename(data.name);

      if (Array.isArray(data.image_items)) {
        const cappedItems = data.image_items
          .filter((item) => item && (item.file || String(item.url ?? '').trim()))
          .slice(0, CONFIG.MAX_MINIATURE_IMAGES);

        if (cappedItems.length === 0) {
          throw new Error(t('store.imageRequired'));
        }

        const uploadBatchTs = Date.now();
        const cleanupUploaded = async () => {
          if (uploadedPaths.length > 0) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
            } catch {
              // Best-effort cleanup
            }
          }
        };

        try {
          const resolvedItems = [];
          for (let i = 0; i < cappedItems.length; i++) {
            const item = cappedItems[i];
            const isPrimary = i === 0;
            if (item.file) {
              const itemSlug = isPrimary ? baseSlug : `${baseSlug}-${i + 1}`;
              if (isPrimary) {
                const [compressed, thumb] = await Promise.all([
                  compressImage(item.file, {
                    maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
                    quality: CONFIG.IMAGE_QUALITY,
                  }),
                  createGalleryThumbnail(item.file, {
                    maxDimension: CONFIG.THUMBNAIL_MAX_DIMENSION,
                    quality: CONFIG.THUMBNAIL_QUALITY,
                  }),
                ]);
                const paths = buildStorageImagePaths(
                  user.id,
                  itemSlug,
                  compressed.extension,
                  thumb.extension,
                  uploadBatchTs
                );
                const { error: uploadError } = await supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .upload(paths.imagePath, compressed.blob, {
                    contentType: compressed.contentType,
                    cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
                    upsert: false,
                  });
                if (uploadError) throw uploadError;
                uploadedPaths.push(paths.imagePath);

                const { error: thumbError } = await supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .upload(paths.thumbnailPath, thumb.blob, {
                    contentType: thumb.contentType,
                    cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
                    upsert: false,
                  });
                if (thumbError) throw thumbError;
                uploadedPaths.push(paths.thumbnailPath);
                newThumbPath = paths.thumbnailPath;

                const { data: pubData } = supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .getPublicUrl(paths.imagePath);
                const { data: thumbPubData } = supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .getPublicUrl(paths.thumbnailPath);

                resolvedItems.push({
                  url: pubData.publicUrl,
                  path: paths.imagePath,
                  thumbnail_url: thumbPubData.publicUrl,
                  thumbnail_path: paths.thumbnailPath,
                });
              } else {
                const compressed = await compressImage(item.file, {
                  maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
                  quality: CONFIG.IMAGE_QUALITY,
                });
                const paths = buildStorageImagePaths(
                  user.id,
                  itemSlug,
                  compressed.extension,
                  compressed.extension,
                  uploadBatchTs
                );
                const { error: uploadError } = await supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .upload(paths.imagePath, compressed.blob, {
                    contentType: compressed.contentType,
                    cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
                    upsert: false,
                  });
                if (uploadError) throw uploadError;
                uploadedPaths.push(paths.imagePath);

                const { data: pubData } = supabase.storage
                  .from(CONFIG.STORAGE_BUCKET)
                  .getPublicUrl(paths.imagePath);

                resolvedItems.push({
                  url: pubData.publicUrl,
                  path: paths.imagePath,
                  thumbnail_url: null,
                  thumbnail_path: null,
                });
              }
            } else {
              resolvedItems.push({
                url: String(item.url ?? '').trim(),
                path: item.path || null,
                thumbnail_url: isPrimary ? String(item.thumbnail_url ?? '').trim() || null : null,
                thumbnail_path: isPrimary ? item.thumbnail_path || null : null,
              });
            }
          }

          const primary = resolvedItems[0];
          imageUrl = primary.url;
          imagePath = primary.path;
          thumbnailUrl = primary.thumbnail_url;
          thumbnailPath = primary.thumbnail_path;
          additionalImages = resolvedItems.slice(1).map((img) => ({
            url: img.url,
            path: img.path || null,
          }));
        } catch (uploadErr) {
          await cleanupUploaded();
          throw uploadErr;
        }
      } else if (imageFile) {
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
        const paths = buildStorageImagePaths(
          user.id,
          baseSlug,
          compressed.extension,
          thumb.extension
        );

        const { error: uploadError } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .upload(paths.imagePath, compressed.blob, {
            contentType: compressed.contentType,
            cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
            upsert: false,
          });
        if (uploadError) throw uploadError;
        uploadedPaths.push(paths.imagePath);

        const { error: thumbError } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .upload(paths.thumbnailPath, thumb.blob, {
            contentType: thumb.contentType,
            cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
            upsert: false,
          });
        if (thumbError) {
          try {
            await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
          } catch {
            // Best-effort cleanup
          }
          throw thumbError;
        }
        uploadedPaths.push(paths.thumbnailPath);
        newThumbPath = paths.thumbnailPath;

        const { data: pubData } = supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .getPublicUrl(paths.imagePath);
        const { data: thumbPubData } = supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .getPublicUrl(paths.thumbnailPath);

        imageUrl = pubData.publicUrl;
        imagePath = paths.imagePath;
        thumbnailUrl = thumbPubData.publicUrl;
        thumbnailPath = paths.thumbnailPath;
      }

      if (!imageUrl) {
        throw new Error(t('store.imageRequired'));
      }

      const approved = canContribute(currentProfile);
      const isPublic = approved ? data.is_public !== false : false;
      const lendable = isPublic && data.lendable !== false;

      const effectiveOwner = isAdmin(currentProfile)
        ? String(data.owner ?? '').trim()
        : currentProfile?.username || String(data.owner ?? '').trim();

      const payload = {
        name: String(data.name ?? '').trim(),
        owner: effectiveOwner,
        creature_type: String(data.creature_type ?? '').trim() || null,
        size: String(data.size ?? '').trim() || null,
        system: String(data.system ?? '').trim() || null,
        subtitle: String(data.subtitle ?? '').trim() || null,
        quantity: Math.max(1, Number.parseInt(data.quantity, 10) || 1),
        is_public: isPublic,
        lendable,
        tags: normalizeTags(data.tags),
        notes: String(data.notes ?? '').trim() || null,
        location_override: String(data.location_override ?? '').trim() || null,
        model_info_url: modelInfoCheck.value || null,
        image_url: imageUrl,
        image_path: imagePath,
        thumbnail_url: thumbnailUrl || null,
        thumbnail_path: thumbnailPath || null,
        additional_images: additionalImages,
      };

      const persistRow = async (rowPayload) => {
        if (data.id) {
          const res = await supabase
            .from('miniatures')
            .update(rowPayload)
            .eq('id', data.id)
            .select()
            .single();
          if (res.error) throw res.error;
          return res.data;
        }
        const res = await supabase
          .from('miniatures')
          .insert({
            ...rowPayload,
            created_by: user.id,
          })
          .select()
          .single();
        if (res.error) throw res.error;
        return res.data;
      };

      let savedRow;
      try {
        savedRow = await persistRow(payload);
      } catch (err) {
        const missingThumb = isMissingThumbnailColumnError(err);
        const missingLocOverride = isMissingLocationOverrideColumnError(err);
        const missingModelInfoUrl = isMissingModelInfoUrlColumnError(err);
        const missingAdditionalImages = isMissingAdditionalImagesColumnError(err);
        const missingVisibility = isMissingVisibilityColumnError(err);
        if (
          String(err?.code ?? '') === '22023' &&
          String(err?.message ?? '')
            .toLowerCase()
            .includes('5 private images')
        ) {
          if (uploadedPaths.length > 0) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
            } catch {
              // Best-effort cleanup
            }
          }
          throw new Error(
            t('editor.unapprovedImageLimitError', { max: CONFIG.UNAPPROVED_MAX_IMAGES }),
            { cause: err }
          );
        }
        if (missingModelInfoUrl && payload.model_info_url) {
          if (uploadedPaths.length > 0) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
            } catch {
              // Best-effort cleanup
            }
          }
          throw new Error(t('store.modelInfoMigrationRequired'), { cause: err });
        }
        if (missingAdditionalImages && payload.additional_images.length > 0) {
          if (uploadedPaths.length > 0) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
            } catch {
              // Best-effort cleanup
            }
          }
          throw new Error(t('store.multipleImagesMigrationRequired'), { cause: err });
        }
        if (
          missingThumb ||
          missingLocOverride ||
          missingModelInfoUrl ||
          missingAdditionalImages ||
          missingVisibility
        ) {
          const fallbackPayload = { ...payload };
          if (missingThumb) {
            delete fallbackPayload.thumbnail_url;
            delete fallbackPayload.thumbnail_path;
          }
          if (missingLocOverride) {
            delete fallbackPayload.location_override;
          }
          if (missingModelInfoUrl) {
            delete fallbackPayload.model_info_url;
          }
          if (missingAdditionalImages) {
            delete fallbackPayload.additional_images;
          }
          if (missingVisibility) {
            delete fallbackPayload.is_public;
          }
          try {
            savedRow = await persistRow(fallbackPayload);
          } catch (retryErr) {
            if (uploadedPaths.length > 0) {
              try {
                await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
              } catch {
                // Best-effort cleanup
              }
            }
            throw retryErr;
          }
          if (missingThumb && newThumbPath) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([newThumbPath]);
            } catch {
              // Best-effort cleanup of unused thumbnail
            }
          }
        } else {
          if (uploadedPaths.length > 0) {
            try {
              await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(uploadedPaths);
            } catch {
              // Best-effort cleanup of orphaned uploads
            }
          }
          throw err;
        }
      }

      const saved = sanitizeMiniatureRecord(savedRow);

      if (data.id) {
        const nextPaths = new Set(
          [imagePath, thumbnailPath, ...additionalImages.map((img) => img.path)].filter(Boolean)
        );
        const stalePaths = [oldImagePath, oldThumbnailPath, ...oldAdditionalPaths].filter(
          (p) => p && !nextPaths.has(p)
        );
        if (stalePaths.length > 0) {
          try {
            await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([...new Set(stalePaths)]);
          } catch {
            // Non-fatal cleanup error
          }
        }
      }

      return saved;
    },

    async deleteMiniature(mini) {
      const supabase = await getClient();
      const { error } = await supabase.from('miniatures').delete().eq('id', mini.id);
      if (error) throw error;

      const paths = [
        mini.image_path,
        mini.thumbnail_path,
        ...normalizeAdditionalImages(mini.additional_images, CONFIG.MAX_MINIATURE_IMAGES).map(
          (img) => img.path
        ),
      ].filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([...new Set(paths)]);
      }
    },

    async listFeedback() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('feedback_submissions')
        .select('*')
        .order('status', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        if (isMissingFeedbackTableError(error)) {
          return { items: [], tableMissing: true };
        }
        throw error;
      }

      const commentsByFeedback = new Map();
      if (data && data.length > 0) {
        const { data: comments, error: commentsError } = await supabase
          .from('feedback_comments')
          .select('*')
          .in(
            'feedback_id',
            data.map((row) => row.id)
          )
          .order('created_at', { ascending: true });

        if (commentsError) {
          if (!isMissingFeedbackCommentsTableError(commentsError)) {
            throw commentsError;
          }
        } else {
          for (const comment of comments || []) {
            if (!commentsByFeedback.has(comment.feedback_id)) {
              commentsByFeedback.set(comment.feedback_id, []);
            }
            commentsByFeedback
              .get(comment.feedback_id)
              .push(sanitizeFeedbackCommentRecord(comment));
          }
        }
      }

      const items = (data || []).map((row) =>
        sanitizeFeedbackRecord({
          ...row,
          comments: commentsByFeedback.get(row.id) || [],
        })
      );

      return {
        items: sortFeedbackItems(items),
        tableMissing: false,
      };
    },

    async submitFeedback({
      category,
      title,
      description,
      pageUrl = '',
      userAgent = '',
      imageFile = null,
    }) {
      const check = validateFeedbackSubmission({ category, title, description });
      if (!check.valid) {
        throw new Error(check.error);
      }

      const supabase = await getClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user || currentUser;
      if (!user) {
        throw new Error(t('store.feedbackSignInRequired'));
      }

      const profile = currentProfile || (await fetchProfileForUser(supabase, user));
      if (!profile?.approved) {
        throw new Error(t('store.feedbackApprovedOnly'));
      }

      let uploadedPath = null;
      let imageUrl = null;
      if (check.category === 'bug' && imageFile) {
        const compressed = await compressImage(imageFile, {
          maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
          quality: CONFIG.IMAGE_QUALITY,
        });
        uploadedPath = buildStorageFeedbackImagePath(
          user.id,
          slugifyFilename(check.title),
          compressed.extension
        );
        const { error: uploadError } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .upload(uploadedPath, compressed.blob, {
            contentType: compressed.contentType,
            cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
            upsert: false,
          });
        if (uploadError) {
          throw uploadError;
        }
        const { data: urlData } = supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .getPublicUrl(uploadedPath);
        imageUrl = urlData?.publicUrl || null;
      }

      const payload = {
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
        ...(uploadedPath ? { image_url: imageUrl, image_path: uploadedPath } : {}),
        status: 'open',
      };

      const { data, error } = await supabase
        .from('feedback_submissions')
        .insert(payload)
        .select()
        .single();

      if (error) {
        if (uploadedPath) {
          try {
            await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([uploadedPath]);
          } catch {
            // Best-effort cleanup
          }
        }
        if (isMissingFeedbackTableError(error)) {
          throw new Error(t('store.feedbackMigrationRequired'));
        }
        if (isMissingFeedbackImageColumnError(error)) {
          throw new Error(t('store.feedbackImageMigrationRequired'));
        }
        throw error;
      }
      return sanitizeFeedbackRecord(data);
    },

    async updateFeedbackStatus(id, status) {
      const cleanStatus =
        String(status ?? '')
          .trim()
          .toLowerCase() === 'reviewed'
          ? 'reviewed'
          : 'open';
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('feedback_submissions')
        .update({ status: cleanStatus })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        if (isMissingFeedbackTableError(error)) {
          throw new Error(t('store.feedbackMigrationRequired'));
        }
        throw error;
      }
      return sanitizeFeedbackRecord(data);
    },

    async createFeedbackComment(feedbackId, body) {
      const check = validateFeedbackCommentInput(body);
      if (!check.valid) {
        throw new Error(check.error);
      }

      const supabase = await getClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user || currentUser;
      if (!user) {
        throw new Error(t('store.feedbackSignInRequired'));
      }

      const profile = currentProfile || (await fetchProfileForUser(supabase, user));
      if (!isModerator(profile)) {
        throw new Error(t('store.feedbackAdminsOnlyUpdate'));
      }

      const { data, error } = await supabase
        .from('feedback_comments')
        .insert({
          feedback_id: feedbackId,
          author_id: user.id,
          author_name: profile.username || displayNameFromUser(user),
          body: check.value,
        })
        .select()
        .single();

      if (error) {
        if (isMissingFeedbackCommentsTableError(error)) {
          throw new Error(t('store.feedbackCommentsMigrationRequired'));
        }
        throw error;
      }
      return sanitizeFeedbackCommentRecord(data);
    },

    async deleteFeedbackComment(commentId) {
      const supabase = await getClient();
      const { error } = await supabase.from('feedback_comments').delete().eq('id', commentId);

      if (error) {
        if (isMissingFeedbackCommentsTableError(error)) {
          throw new Error(t('store.feedbackCommentsMigrationRequired'));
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
        .in('status', ['pending', 'active'])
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

    async listLoanHistory({ page = 1, pageSize = CONFIG.LOAN_HISTORY_PAGE_SIZE } = {}) {
      const safeSize = Math.max(1, Number.parseInt(pageSize, 10) || CONFIG.LOAN_HISTORY_PAGE_SIZE);
      const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
      if (!currentUser) {
        return {
          loans: [],
          totalCount: 0,
          page: 1,
          pageSize: safeSize,
          totalPages: 1,
          tableMissing: false,
        };
      }

      const from = (safePage - 1) * safeSize;
      const to = from + safeSize - 1;
      const supabase = await getClient();
      const { data, count, error } = await supabase
        .from('loans')
        .select('*', { count: 'exact' })
        .in('status', ['returned', 'declined', 'cancelled'])
        .order('updated_at', { ascending: false })
        .range(from, to);

      if (error) {
        if (isMissingLoansTableError(error)) {
          return {
            loans: [],
            totalCount: 0,
            page: safePage,
            pageSize: safeSize,
            totalPages: 1,
            tableMissing: true,
          };
        }
        throw error;
      }

      const totalCount = count ?? (data ? data.length : 0);
      return {
        loans: (data || []).map(sanitizeLoanRecord),
        totalCount,
        page: safePage,
        pageSize: safeSize,
        totalPages: Math.max(1, Math.ceil(totalCount / safeSize)),
        tableMissing: false,
      };
    },

    async requestLoan({ miniature_id, quantity, note, needed_by }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved) {
        throw new Error(t('store.loansApprovedOnly'));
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
          throw new Error(t('store.loansMigrationRequired'));
        }
        throw error;
      }
      return sanitizeLoanRecord(data);
    },

    async requestLoanBatch({ items, needed_by, note }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved) {
        throw new Error(t('store.loansApprovedOnly'));
      }

      const normalizedItems = (Array.isArray(items) ? items : [])
        .map((entry) => ({
          miniature_id: String(entry?.miniature_id ?? '').trim(),
          quantity: Math.max(1, Number.parseInt(entry?.quantity, 10) || 1),
        }))
        .filter((entry) => entry.miniature_id);

      if (normalizedItems.length === 0) {
        throw new Error(t('store.loansBagEmpty'));
      }

      const cleanNote = String(note ?? '').trim() || null;
      const { data, error } = await supabase.rpc('request_loan_batch', {
        p_items: normalizedItems,
        p_needed_by: needed_by || null,
        p_note: cleanNote,
      });

      if (error) {
        if (isMissingLoanBatchRpcError(error)) {
          // Graceful fallback until the Borrow Bag migration is deployed
          const created = [];
          for (const entry of normalizedItems) {
            const loan = await this.requestLoan({
              miniature_id: entry.miniature_id,
              quantity: entry.quantity,
              note: cleanNote,
              needed_by: needed_by || null,
            });
            created.push(loan);
          }
          return created;
        }
        if (isMissingLoansTableError(error)) {
          throw new Error(t('store.loansMigrationRequired'));
        }
        throw error;
      }

      return (Array.isArray(data) ? data : []).map(sanitizeLoanRecord);
    },

    subscribeToLiveUpdates(onChange) {
      let active = true;
      let debounceTimer = null;
      let channel = null;
      let supabaseRef = null;

      const scheduleNotify = () => {
        if (!active || typeof onChange !== 'function') return;
        if (debounceTimer !== null) {
          clearTimeout(debounceTimer);
        }
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          if (active) {
            onChange();
          }
        }, 400);
      };

      getClient()
        .then((supabase) => {
          if (!active) return;
          supabaseRef = supabase;
          const ch = supabase
            .channel(`mavis-live-lending-${Date.now()}`)
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'miniature_availability' },
              scheduleNotify
            );

          if (currentUser) {
            ch.on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'loans' },
              scheduleNotify
            );
          }

          channel = ch.subscribe();
        })
        .catch(() => {
          // Realtime is an enhancement; focus refresh remains active as fallback
        });

      return () => {
        active = false;
        if (debounceTimer !== null) {
          clearTimeout(debounceTimer);
          debounceTimer = null;
        }
        if (channel && supabaseRef) {
          supabaseRef.removeChannel(channel);
        }
        channel = null;
      };
    },

    async logHandOff({ miniature_id, borrower_name, quantity, note, needed_by }) {
      const supabase = await getClient();
      const borrower = String(borrower_name ?? '').trim();
      if (!borrower) {
        throw new Error(t('store.loansBorrowerRequired'));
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
          throw new Error(t('store.loansMigrationRequired'));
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
          throw new Error(t('store.loansMigrationRequired'));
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
        throw new Error(t('store.accountSignInUsername'));
      }

      const { data, error } = await supabase.rpc('update_own_username', {
        new_username: check.value,
      });
      if (error) {
        if (isMissingAccountRpcError(error)) {
          throw new Error(t('store.accountMigrationUsername'));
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

    async updateUsernameSymbol({ show_username_symbol = true, username_symbol = '' } = {}) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.accountSignInUsername'));
      }

      const { data, error } = await supabase.rpc('update_own_username_symbol', {
        p_show_username_symbol: show_username_symbol !== false,
        p_username_symbol: String(username_symbol ?? '').trim() || null,
      });
      if (error) {
        if (isMissingUsernameSymbolSchemaError(error)) {
          throw new Error(t('store.accountMigrationUsernameSymbol'));
        }
        throw error;
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth('USER_UPDATED');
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
        throw new Error(t('store.accountSignInEmail'));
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

    async updateNotificationPreferences({ notify_borrow_requests, notify_admin_approvals }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.accountSignInNotifications'));
      }

      const { data, error } = await supabase.rpc('update_own_notification_preferences', {
        p_notify_borrow_requests: Boolean(notify_borrow_requests),
        p_notify_admin_approvals:
          typeof notify_admin_approvals === 'boolean' ? notify_admin_approvals : null,
      });
      if (error) {
        if (isMissingAccountRpcError(error)) {
          throw new Error(t('store.accountMigrationNotifications'));
        }
        throw error;
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth('USER_UPDATED');
      return currentProfile;
    },

    async updatePassword(newPassword) {
      if (String(newPassword ?? '').length < 6) {
        throw new Error(t('validation.passwordMinLength'));
      }

      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.accountSignInPassword'));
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
        throw new Error(t('store.aiSignInRequired'));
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
          throw new Error(t('store.aiUnsupportedFormat'));
        }
        body = {
          image_base64: match[2],
          mime_type: match[1].toLowerCase(),
        };
      } else if (trimmedUrl.startsWith(allowedStoragePrefix)) {
        body = { image_url: trimmedUrl };
      } else {
        throw new Error(t('store.aiPhotoRequired'));
      }

      if (cleanNameHint) {
        body.name_hint = cleanNameHint;
      }

      const { data, error } = await supabase.functions.invoke(CONFIG.AI_FUNCTION_NAME, { body });

      if (error) {
        let message = '';
        if (error.context && typeof error.context.json === 'function') {
          try {
            const payload = await error.context.json();
            if (payload?.code === 'AI_USER_RATE_LIMIT') {
              message = formatAiRateLimitMessage(payload.rate_limit);
            } else {
              message = String(payload?.error ?? '').trim();
            }
          } catch {
            // Fall through to generic error message
          }
        }
        throw new Error(message || error.message || t('store.aiFailed'));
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

    async loadCollections() {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.loadCollections();
      }
      const supabase = await getClient();
      try {
        const [favRes, libRes, itemRes] = await Promise.all([
          supabase.from('user_favourites').select('miniature_id').eq('user_id', currentUser.id),
          supabase
            .from('user_libraries')
            .select('*')
            .eq('user_id', currentUser.id)
            .order('created_at', { ascending: false }),
          supabase.from('user_library_items').select('library_id, miniature_id'),
        ]);
        if (favRes.error) throw favRes.error;
        if (libRes.error) throw libRes.error;
        if (itemRes.error) throw itemRes.error;

        const itemsByLib = new Map();
        for (const row of itemRes.data || []) {
          if (!itemsByLib.has(row.library_id)) {
            itemsByLib.set(row.library_id, []);
          }
          itemsByLib.get(row.library_id).push(row.miniature_id);
        }

        const libraries = (libRes.data || []).map((lib) =>
          sanitizeLibraryRecord({
            ...lib,
            miniatureIds: itemsByLib.get(lib.id) || [],
          })
        );
        return {
          favouriteIds: (favRes.data || []).map((row) => row.miniature_id).filter(Boolean),
          libraries,
          source: 'supabase',
        };
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.loadCollections();
        }
        throw err;
      }
    },

    async toggleFavourite(miniatureId, nextValue) {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.toggleFavourite(miniatureId, nextValue);
      }
      const supabase = await getClient();
      try {
        if (nextValue) {
          const { error } = await supabase
            .from('user_favourites')
            .upsert(
              { user_id: currentUser.id, miniature_id: miniatureId },
              { onConflict: 'user_id,miniature_id', ignoreDuplicates: true }
            );
          if (error) throw error;
          return true;
        }
        const { error } = await supabase
          .from('user_favourites')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('miniature_id', miniatureId);
        if (error) throw error;
        return false;
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.toggleFavourite(miniatureId, nextValue);
        }
        throw err;
      }
    },

    async loadFollows() {
      if (!currentUser || followsUseLocal) {
        return localFollows.loadFollows();
      }
      const supabase = await getClient();
      try {
        const { data, error } = await supabase
          .from('user_follows')
          .select('followed_user_id')
          .eq('user_id', currentUser.id);
        if (error) throw error;
        return {
          followedUserIds: (data || []).map((row) => row.followed_user_id).filter(Boolean),
          source: 'supabase',
        };
      } catch (err) {
        if (isMissingFollowsTableError(err)) {
          followsUseLocal = true;
          return localFollows.loadFollows();
        }
        throw err;
      }
    },

    async toggleFollow(followedUserId, nextValue) {
      if (!currentUser || followsUseLocal) {
        return localFollows.toggleFollow(followedUserId, nextValue);
      }
      const supabase = await getClient();
      try {
        if (nextValue) {
          const { error } = await supabase
            .from('user_follows')
            .upsert(
              { user_id: currentUser.id, followed_user_id: followedUserId },
              { onConflict: 'user_id,followed_user_id', ignoreDuplicates: true }
            );
          if (error) throw error;
          return true;
        }
        const { error } = await supabase
          .from('user_follows')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('followed_user_id', followedUserId);
        if (error) throw error;
        return false;
      } catch (err) {
        if (isMissingFollowsTableError(err)) {
          followsUseLocal = true;
          return localFollows.toggleFollow(followedUserId, nextValue);
        }
        throw err;
      }
    },

    async createLibrary({ name, description = '' }) {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.createLibrary({ name, description });
      }
      const supabase = await getClient();
      try {
        const { data, error } = await supabase
          .from('user_libraries')
          .insert({
            user_id: currentUser.id,
            name,
            description,
          })
          .select()
          .single();
        if (error) throw error;
        return sanitizeLibraryRecord({ ...data, miniatureIds: [] });
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.createLibrary({ name, description });
        }
        throw err;
      }
    },

    async updateLibrary(libraryId, { name, description = '' }) {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.updateLibrary(libraryId, { name, description });
      }
      const supabase = await getClient();
      try {
        const { data, error } = await supabase
          .from('user_libraries')
          .update({ name, description })
          .eq('id', libraryId)
          .eq('user_id', currentUser.id)
          .select()
          .single();
        if (error) throw error;
        return sanitizeLibraryRecord(data);
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.updateLibrary(libraryId, { name, description });
        }
        throw err;
      }
    },

    async deleteLibrary(libraryId) {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.deleteLibrary(libraryId);
      }
      const supabase = await getClient();
      try {
        const { error } = await supabase
          .from('user_libraries')
          .delete()
          .eq('id', libraryId)
          .eq('user_id', currentUser.id);
        if (error) throw error;
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.deleteLibrary(libraryId);
        }
        throw err;
      }
    },

    async setLibraryMiniature(libraryId, miniatureId, included) {
      if (!currentUser || collectionsUseLocal) {
        return localCollections.setLibraryMiniature(libraryId, miniatureId, included);
      }
      const supabase = await getClient();
      try {
        if (included) {
          const { error } = await supabase
            .from('user_library_items')
            .upsert(
              { library_id: libraryId, miniature_id: miniatureId },
              { onConflict: 'library_id,miniature_id', ignoreDuplicates: true }
            );
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('user_library_items')
            .delete()
            .eq('library_id', libraryId)
            .eq('miniature_id', miniatureId);
          if (error) throw error;
        }
      } catch (err) {
        if (isMissingCollectionsTableError(err)) {
          collectionsUseLocal = true;
          return localCollections.setLibraryMiniature(libraryId, miniatureId, included);
        }
        throw err;
      }
    },

    async setLibraryPublic(libraryId, isPublic) {
      if (!currentUser || collectionsUseLocal) {
        const updated = await localCollections.setLibraryPublic(libraryId, isPublic);
        return { library: updated, supported: false };
      }
      const supabase = await getClient();
      try {
        const { data, error } = await supabase
          .from('user_libraries')
          .update({ is_public: Boolean(isPublic) })
          .eq('id', libraryId)
          .eq('user_id', currentUser.id)
          .select()
          .single();
        if (error) throw error;
        return { library: sanitizeLibraryRecord(data), supported: true };
      } catch (err) {
        if (isMissingSharedLibrarySchemaError(err) || isMissingCollectionsTableError(err)) {
          return { library: null, supported: false };
        }
        throw err;
      }
    },

    async getSharedLibrary(libraryId) {
      if (!libraryId) return null;
      const supabase = await getClient();
      try {
        const { data, error } = await supabase.rpc('get_shared_library', {
          p_library_id: libraryId,
        });
        if (error) throw error;
        return data ? sanitizeLibraryRecord(data) : null;
      } catch (err) {
        if (isMissingSharedLibrarySchemaError(err) || isMissingCollectionsTableError(err)) {
          return null;
        }
        throw err;
      }
    },

    async listPublicContributorProfiles() {
      const supabase = await getClient();
      try {
        const { data, error } = await supabase.rpc('get_public_contributor_profiles');
        if (error) throw error;
        return (Array.isArray(data) ? data : []).map(sanitizePublicContributorRecord);
      } catch (err) {
        if (isMissingProfileDetailsSchemaError(err)) {
          return [];
        }
        throw err;
      }
    },

    async updateProfileDetails(details) {
      const check = validateProfileDetailsInput(details);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const v = check.value;
      const legacyPayload = {
        p_location_country: v.location_country || null,
        p_location_region: v.location_region || null,
        p_location_city: v.location_city || null,
        p_pickup_hubs: v.pickup_hubs || null,
        p_exchange_preferences: v.exchange_preferences,
        p_bio: v.bio || null,
        p_favorite_systems: v.favorite_systems,
        p_specialties: v.specialties,
      };
      let { data, error } = await supabase.rpc('update_own_profile_details', {
        ...legacyPayload,
        p_location_place_id: v.location_place_id || null,
        p_local_game_store: v.local_game_store || null,
        p_exchange_notes: v.exchange_notes || null,
      });
      if (error) {
        const code = String(error.code ?? '').toUpperCase();
        const msg = String(error.message ?? '').toLowerCase();
        const hasNewFields = Boolean(
          v.location_place_id ||
          v.local_game_store ||
          v.exchange_notes ||
          v.exchange_preferences.includes('local_game_store')
        );
        if (
          !hasNewFields &&
          (code === '42883' || code === 'PGRST202') &&
          msg.includes('update_own_profile_details')
        ) {
          ({ data, error } = await supabase.rpc('update_own_profile_details', legacyPayload));
        }
      }
      if (error) {
        if (isMissingProfileDetailsSchemaError(error)) {
          throw new Error(t('store.accountMigrationProfileDetails'));
        }
        throw error;
      }
      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },

    async updateProfileDecorations(decorations) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const rpcParams = {
        p_avatar_miniature_id: decorations.avatar_miniature_id || null,
        p_avatar_frame: decorations.avatar_frame || 'none',
        p_profile_backdrop: decorations.profile_backdrop || 'parchment_classic',
        p_profile_theme: decorations.profile_theme || 'crimson',
        p_profile_title: decorations.profile_title || null,
        p_featured_miniature_ids: Array.isArray(decorations.featured_miniature_ids)
          ? decorations.featured_miniature_ids
          : [],
        p_featured_badge: decorations.featured_badge || null,
        p_show_decorations_on_cards: decorations.show_decorations_on_cards !== false,
      };
      let { data, error } = await supabase.rpc('update_own_profile_decorations', rpcParams);
      if (error) {
        const code = String(error.code ?? '').toUpperCase();
        const msg = String(error.message ?? '').toLowerCase();
        if (
          (code === 'PGRST202' || code === '42883') &&
          msg.includes('p_show_decorations_on_cards')
        ) {
          const legacyParams = { ...rpcParams };
          delete legacyParams.p_show_decorations_on_cards;
          ({ data, error } = await supabase.rpc('update_own_profile_decorations', legacyParams));
        }
      }
      if (error) {
        if (isMissingDecorationsSchemaError(error)) {
          throw new Error(t('store.accountMigrationDecorations'));
        }
        throw error;
      }
      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },

    async moderateUser(
      profileId,
      { approved = null, is_blocked = null, blocked_reason = null, role = null } = {}
    ) {
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('moderate_user_account', {
        p_profile_id: profileId,
        p_approved: approved,
        p_is_blocked: is_blocked,
        p_blocked_reason: blocked_reason || null,
        p_role: role || null,
      });
      if (error) {
        if (isMissingModerationSchemaError(error)) {
          if (approved !== null && is_blocked === null && role === null) {
            return this.setUserApproval(profileId, approved);
          }
          throw new Error(t('store.moderationMigrationRequired'));
        }
        if (
          String(error.code ?? '') === '22023' &&
          String(error.message ?? '')
            .toLowerCase()
            .includes('at least one miniature')
        ) {
          throw new Error(t('users.approveRequiresUploadError'));
        }
        throw error;
      }
      return sanitizeProfileRecord(data);
    },

    async setMiniatureActive(miniatureId, isActive, reason = null) {
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('set_miniature_active', {
        p_miniature_id: miniatureId,
        p_is_active: Boolean(isActive),
        p_reason: reason || null,
      });
      if (error) {
        if (isMissingModerationSchemaError(error)) {
          throw new Error(t('store.moderationMigrationRequired'));
        }
        throw error;
      }
      return sanitizeMiniatureRecord(data);
    },

    async listGameListings() {
      const supabase = await getClient();
      const { data: listings, error } = await supabase
        .from('game_listings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        if (isMissingLfgTableError(error)) {
          return { listings: [], tableMissing: true };
        }
        throw error;
      }
      const signupsByListing = new Map();
      if (currentUser && listings && listings.length > 0) {
        const { data: signups } = await supabase
          .from('game_signups')
          .select('*')
          .in(
            'listing_id',
            listings.map((l) => l.id)
          )
          .order('created_at', { ascending: true });
        for (const row of signups || []) {
          if (!signupsByListing.has(row.listing_id)) {
            signupsByListing.set(row.listing_id, []);
          }
          signupsByListing.get(row.listing_id).push(sanitizeGameSignupRecord(row));
        }
      }
      return {
        listings: (listings || []).map((row) =>
          sanitizeGameListingRecord({
            ...row,
            signups: signupsByListing.get(row.id) || [],
          })
        ),
        tableMissing: false,
      };
    },

    async createGameListing(payload) {
      const check = validateGameListingInput(payload);
      if (!check.valid) throw new Error(check.error);
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.lfgApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('game_listings')
        .insert({
          host_id: user.id,
          host_name: currentProfile.username || displayNameFromUser(user),
          ...check.value,
          status: 'open',
        })
        .select()
        .single();
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
      return sanitizeGameListingRecord({ ...data, signups: [] });
    },

    async updateGameListingStatus(listingId, status) {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('game_listings')
        .update({ status })
        .eq('id', listingId)
        .select()
        .single();
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
      return sanitizeGameListingRecord(data);
    },

    async deleteGameListing(listingId) {
      const supabase = await getClient();
      const { error } = await supabase.from('game_listings').delete().eq('id', listingId);
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
    },

    async joinGameListing(listingId, note = '') {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.lfgApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('game_signups')
        .insert({
          listing_id: listingId,
          user_id: user.id,
          player_name: currentProfile.username || displayNameFromUser(user),
          note: String(note ?? '')
            .trim()
            .slice(0, 300),
          status: 'interested',
        })
        .select()
        .single();
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
      return sanitizeGameSignupRecord(data);
    },

    async leaveGameListing(listingId) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) throw new Error(t('store.lfgApprovedOnly'));
      const { error } = await supabase
        .from('game_signups')
        .delete()
        .eq('listing_id', listingId)
        .eq('user_id', user.id);
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
    },

    async updateGameSignupStatus(signupId, status) {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('game_signups')
        .update({ status })
        .eq('id', signupId)
        .select()
        .single();
      if (error) {
        if (isMissingLfgTableError(error)) {
          throw new Error(t('store.lfgMigrationRequired'));
        }
        throw error;
      }
      return sanitizeGameSignupRecord(data);
    },

    async listPaintingContests() {
      const supabase = await getClient();
      try {
        await supabase.rpc('sync_painting_contest_phases');
      } catch {
        // Non-fatal; older deployments without the schedule RPC still list contests
      }
      const { data: contests, error } = await supabase
        .from('painting_contests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          return { contests: [], tableMissing: true };
        }
        throw error;
      }
      const entriesByContest = new Map();
      const votesByEntry = new Map();
      if (contests && contests.length > 0) {
        const contestIds = contests.map((c) => c.id);
        const [{ data: entries }, { data: votes }] = await Promise.all([
          supabase
            .from('painting_contest_entries')
            .select('*')
            .in('contest_id', contestIds)
            .order('created_at', { ascending: true }),
          supabase.from('painting_contest_votes').select('*').in('contest_id', contestIds),
        ]);
        for (const v of votes || []) {
          if (!votesByEntry.has(v.entry_id)) votesByEntry.set(v.entry_id, []);
          votesByEntry.get(v.entry_id).push(v.user_id);
        }
        for (const e of entries || []) {
          if (!entriesByContest.has(e.contest_id)) entriesByContest.set(e.contest_id, []);
          entriesByContest.get(e.contest_id).push(
            sanitizeContestEntryRecord({
              ...e,
              votes: votesByEntry.get(e.id) || [],
            })
          );
        }
      }
      return {
        contests: (contests || []).map((c) =>
          sanitizeContestRecord({
            ...c,
            entries: entriesByContest.get(c.id) || [],
          })
        ),
        tableMissing: false,
      };
    },

    async createPaintingContest(payload) {
      const check = validateContestInput(payload);
      if (!check.valid) throw new Error(check.error);
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile) throw new Error(t('store.contestsModeratorsOnly'));
      try {
        await supabase.rpc('sync_painting_contest_phases');
      } catch {
        // Non-fatal; older deployments without the schedule RPC still allow checking active contests
      }
      const { data: activeRows, error: activeErr } = await supabase
        .from('painting_contests')
        .select(
          'id, status, submissions_end_at, voting_end_at, winner_display_until, updated_at, created_at'
        )
        .in('status', ['open', 'voting'])
        .limit(10);
      if (!activeErr && getActivePaintingContest(activeRows)) {
        throw new Error(t('contests.activeContestExistsError'));
      }
      const insertRow = {
        ...check.value,
        status: 'open',
        created_by: user.id,
        created_by_name: currentProfile.username || displayNameFromUser(user),
      };
      let { data, error } = await supabase
        .from('painting_contests')
        .insert(insertRow)
        .select()
        .single();
      if (error && ['42703', 'PGRST204'].includes(String(error.code ?? ''))) {
        const msg = String(error.message ?? '').toLowerCase();
        const legacyRow = { ...insertRow };
        let stripped = false;
        if (msg.includes('badge_label') || msg.includes('badge_tooltip')) {
          delete legacyRow.badge_label;
          delete legacyRow.badge_tooltip;
          stripped = true;
        }
        if (msg.includes('submissions_end_at')) {
          delete legacyRow.submissions_end_at;
          delete legacyRow.voting_end_at;
          delete legacyRow.winner_display_until;
          stripped = true;
        }
        if (stripped) {
          ({ data, error } = await supabase
            .from('painting_contests')
            .insert(legacyRow)
            .select()
            .single());
        }
      }
      if (error) {
        if (
          String(error.code ?? '') === '23505' ||
          String(error.message ?? '')
            .toLowerCase()
            .includes('only one painting contest')
        ) {
          throw new Error(t('contests.activeContestExistsError'));
        }
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
      return sanitizeContestRecord({ ...data, entries: [] });
    },

    async updateContestStatus(contestId, status) {
      const supabase = await getClient();
      const updatePayload = { status };
      if (status === 'voting') {
        const { data: current } = await supabase
          .from('painting_contests')
          .select('submissions_end_at, voting_end_at, winner_display_until')
          .eq('id', contestId)
          .maybeSingle();
        if (current) {
          const nowMs = Date.now();
          const subMs = current.submissions_end_at ? Date.parse(current.submissions_end_at) : null;
          if (subMs !== null && Number.isFinite(subMs) && subMs > nowMs) {
            const voteMs = current.voting_end_at ? Date.parse(current.voting_end_at) : null;
            const winMs = current.winner_display_until
              ? Date.parse(current.winner_display_until)
              : null;
            const dayMs = 86400000;
            const votingDuration =
              voteMs !== null && Number.isFinite(voteMs) && voteMs > subMs
                ? voteMs - subMs
                : 7 * dayMs;
            const winnerDuration =
              winMs !== null &&
              Number.isFinite(winMs) &&
              voteMs !== null &&
              Number.isFinite(voteMs) &&
              winMs > voteMs
                ? winMs - voteMs
                : 7 * dayMs;
            const newVoteEnd = nowMs + votingDuration;
            updatePayload.submissions_end_at = new Date(nowMs).toISOString();
            updatePayload.voting_end_at = new Date(newVoteEnd).toISOString();
            updatePayload.winner_display_until = new Date(
              newVoteEnd + winnerDuration
            ).toISOString();
          }
        }
      }
      let { data, error } = await supabase
        .from('painting_contests')
        .update(updatePayload)
        .eq('id', contestId)
        .select()
        .single();
      if (
        error &&
        ['42703', 'PGRST204'].includes(String(error.code ?? '')) &&
        String(error.message ?? '')
          .toLowerCase()
          .includes('submissions_end_at')
      ) {
        ({ data, error } = await supabase
          .from('painting_contests')
          .update({ status })
          .eq('id', contestId)
          .select()
          .single());
      }
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
      return sanitizeContestRecord(data);
    },

    async deletePaintingContest(contestId) {
      const supabase = await getClient();
      const { error } = await supabase.from('painting_contests').delete().eq('id', contestId);
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
    },

    async submitContestEntry(contestId, mini, note = '') {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.contestsApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('painting_contest_entries')
        .insert({
          contest_id: contestId,
          user_id: user.id,
          author_name: currentProfile.username || displayNameFromUser(user),
          miniature_id: mini.id,
          miniature_name: mini.name,
          image_url: mini.thumbnail_url || mini.image_url,
          note: String(note ?? '')
            .trim()
            .slice(0, 300),
        })
        .select()
        .single();
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
      return sanitizeContestEntryRecord({ ...data, votes: [] });
    },

    async deleteContestEntry(entryId) {
      const supabase = await getClient();
      const { error } = await supabase.from('painting_contest_entries').delete().eq('id', entryId);
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
    },

    async voteContestEntry(contestId, entryId) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.contestsApprovedOnly'));
      }
      const { error } = await supabase.from('painting_contest_votes').insert({
        contest_id: contestId,
        entry_id: entryId,
        user_id: user.id,
      });
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
    },

    async unvoteContestEntry(contestId, entryId) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) throw new Error(t('store.contestsApprovedOnly'));
      const { error } = await supabase
        .from('painting_contest_votes')
        .delete()
        .eq('contest_id', contestId)
        .eq('entry_id', entryId)
        .eq('user_id', user.id);
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
    },

    async finalizePaintingContest(contestId) {
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('finalize_painting_contest', {
        p_contest_id: contestId,
      });
      if (error) {
        if (isMissingContestsSchemaError(error)) {
          throw new Error(t('store.contestsMigrationRequired'));
        }
        throw error;
      }
      return sanitizeContestRecord(data);
    },

    async listForumPosts() {
      const supabase = await getClient();
      const { data: posts, error } = await supabase
        .from('forum_posts')
        .select('*')
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        if (isMissingForumSchemaError(error)) {
          return { posts: [], tableMissing: true };
        }
        throw error;
      }
      const commentsByPost = new Map();
      if (posts && posts.length > 0) {
        const { data: comments } = await supabase
          .from('forum_comments')
          .select('*')
          .in(
            'post_id',
            posts.map((p) => p.id)
          )
          .order('created_at', { ascending: true });
        for (const c of comments || []) {
          if (!commentsByPost.has(c.post_id)) commentsByPost.set(c.post_id, []);
          commentsByPost.get(c.post_id).push(sanitizeForumCommentRecord(c));
        }
      }
      return {
        posts: (posts || []).map((p) =>
          sanitizeForumPostRecord({
            ...p,
            comments: commentsByPost.get(p.id) || [],
          })
        ),
        tableMissing: false,
      };
    },

    async createForumPost(payload) {
      const check = validateForumPostInput(payload);
      if (!check.valid) throw new Error(check.error);
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.forumApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('forum_posts')
        .insert({
          author_id: user.id,
          author_name: currentProfile.username || displayNameFromUser(user),
          ...check.value,
          is_pinned: false,
          is_locked: false,
        })
        .select()
        .single();
      if (error) {
        if (isMissingForumSchemaError(error)) {
          throw new Error(t('store.forumMigrationRequired'));
        }
        throw error;
      }
      return sanitizeForumPostRecord({ ...data, comments: [] });
    },

    async updateForumPostFlags(postId, flags = {}) {
      const supabase = await getClient();
      const patch = {};
      if (typeof flags.is_pinned === 'boolean') patch.is_pinned = flags.is_pinned;
      if (typeof flags.is_locked === 'boolean') patch.is_locked = flags.is_locked;
      const { data, error } = await supabase
        .from('forum_posts')
        .update(patch)
        .eq('id', postId)
        .select()
        .single();
      if (error) {
        if (isMissingForumSchemaError(error)) {
          throw new Error(t('store.forumMigrationRequired'));
        }
        throw error;
      }
      return sanitizeForumPostRecord(data);
    },

    async deleteForumPost(postId) {
      const supabase = await getClient();
      const { error } = await supabase.from('forum_posts').delete().eq('id', postId);
      if (error) {
        if (isMissingForumSchemaError(error)) {
          throw new Error(t('store.forumMigrationRequired'));
        }
        throw error;
      }
    },

    async createForumComment(postId, body) {
      const check = validateForumCommentInput(body);
      if (!check.valid) throw new Error(check.error);
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.forumApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('forum_comments')
        .insert({
          post_id: postId,
          author_id: user.id,
          author_name: currentProfile.username || displayNameFromUser(user),
          body: check.value,
        })
        .select()
        .single();
      if (error) {
        if (isMissingForumSchemaError(error)) {
          throw new Error(t('store.forumMigrationRequired'));
        }
        throw error;
      }
      return sanitizeForumCommentRecord(data);
    },

    async deleteForumComment(commentId) {
      const supabase = await getClient();
      const { error } = await supabase.from('forum_comments').delete().eq('id', commentId);
      if (error) {
        if (isMissingForumSchemaError(error)) {
          throw new Error(t('store.forumMigrationRequired'));
        }
        throw error;
      }
    },

    async listDmConversations() {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) return { conversations: [], tableMissing: false };
      const { data: convs, error } = await supabase
        .from('dm_conversations')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(50);
      if (error) {
        if (isMissingDmSchemaError(error)) {
          return { conversations: [], tableMissing: true };
        }
        throw error;
      }
      if (!convs || convs.length === 0) {
        return { conversations: [], tableMissing: false };
      }
      const convIds = convs.map((c) => c.id);
      const [{ data: participants }, { data: messages }] = await Promise.all([
        supabase.from('dm_participants').select('*').in('conversation_id', convIds),
        supabase
          .from('dm_messages')
          .select('*')
          .in('conversation_id', convIds)
          .order('created_at', { ascending: true }),
      ]);
      const partsByConv = new Map();
      for (const p of participants || []) {
        if (!partsByConv.has(p.conversation_id)) partsByConv.set(p.conversation_id, []);
        partsByConv.get(p.conversation_id).push(p);
      }
      const msgsByConv = new Map();
      for (const m of messages || []) {
        if (!msgsByConv.has(m.conversation_id)) msgsByConv.set(m.conversation_id, []);
        msgsByConv.get(m.conversation_id).push(sanitizeDmMessageRecord(m));
      }
      return {
        conversations: convs.map((c) =>
          sanitizeDmConversationRecord({
            ...c,
            participants: partsByConv.get(c.id) || [],
            messages: msgsByConv.get(c.id) || [],
          })
        ),
        tableMissing: false,
      };
    },

    async openDmConversation(otherUserId) {
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('get_or_create_dm_conversation', {
        p_other_user_id: otherUserId,
      });
      if (error) {
        if (isMissingDmSchemaError(error)) {
          throw new Error(t('store.dmMigrationRequired'));
        }
        throw error;
      }
      return String(data);
    },

    async sendDmMessage(conversationId, body) {
      const check = validateDirectMessageInput(body);
      if (!check.valid) throw new Error(check.error);
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved || currentProfile?.is_blocked) {
        throw new Error(t('store.dmApprovedOnly'));
      }
      const { data, error } = await supabase
        .from('dm_messages')
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          sender_name: currentProfile.username || displayNameFromUser(user),
          body: check.value,
        })
        .select()
        .single();
      if (error) {
        if (isMissingDmSchemaError(error)) {
          throw new Error(t('store.dmMigrationRequired'));
        }
        throw error;
      }
      return sanitizeDmMessageRecord(data);
    },

    async markDmConversationRead(conversationId) {
      const supabase = await getClient();
      const { error } = await supabase.rpc('mark_dm_conversation_read', {
        p_conversation_id: conversationId,
      });
      if (error && !isMissingDmSchemaError(error)) {
        throw error;
      }
    },

    async uploadProfileAvatar(file) {
      if (!file) throw new Error(t('store.imageRequired'));
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) throw new Error(t('store.accountSignInUsername'));

      const oldPath = currentProfile?.avatar_path || null;
      const compressed = await compressImage(file, {
        maxDimension: 512,
        quality: 0.85,
      });
      const newPath = buildStorageAvatarPath(user.id, compressed.extension);

      const { error: uploadError } = await supabase.storage
        .from(CONFIG.STORAGE_BUCKET)
        .upload(newPath, compressed.blob, {
          contentType: compressed.contentType,
          cacheControl: CONFIG.IMAGE_CACHE_CONTROL,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from(CONFIG.STORAGE_BUCKET).getPublicUrl(newPath);
      const newUrl = urlData?.publicUrl || '';

      const { data, error } = await supabase.rpc('update_own_avatar', {
        p_avatar_url: newUrl,
        p_avatar_path: newPath,
      });
      if (error) {
        try {
          await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([newPath]);
        } catch {
          // Best-effort cleanup
        }
        if (isMissingAvatarSchemaError(error)) {
          throw new Error(t('store.accountMigrationAvatar'));
        }
        throw error;
      }

      // Strictly keep only 1 avatar file per user: remove previous path + any leftover files in <uid>/avatar/
      const toDelete = new Set();
      if (oldPath && oldPath !== newPath) toDelete.add(oldPath);
      try {
        const { data: existingFiles } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .list(`${user.id}/avatar`);
        for (const item of existingFiles || []) {
          const full = `${user.id}/avatar/${item.name}`;
          if (full !== newPath) toDelete.add(full);
        }
      } catch {
        // Non-fatal cleanup listing error
      }
      if (toDelete.size > 0) {
        try {
          await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(Array.from(toDelete));
        } catch {
          // Best-effort cleanup
        }
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },

    async removeProfileAvatar() {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) throw new Error(t('store.accountSignInUsername'));

      const oldPath = currentProfile?.avatar_path || null;
      const { data, error } = await supabase.rpc('update_own_avatar', {
        p_avatar_url: null,
        p_avatar_path: null,
      });
      if (error) {
        if (isMissingAvatarSchemaError(error)) {
          throw new Error(t('store.accountMigrationAvatar'));
        }
        throw error;
      }

      const toDelete = new Set();
      if (oldPath) toDelete.add(oldPath);
      try {
        const { data: existingFiles } = await supabase.storage
          .from(CONFIG.STORAGE_BUCKET)
          .list(`${user.id}/avatar`);
        for (const item of existingFiles || []) {
          toDelete.add(`${user.id}/avatar/${item.name}`);
        }
      } catch {
        // Non-fatal cleanup listing error
      }
      if (toDelete.size > 0) {
        try {
          await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove(Array.from(toDelete));
        } catch {
          // Best-effort cleanup
        }
      }

      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },

    async listInviteCodes() {
      const supabase = await getClient();
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) {
        if (isMissingInviteCodesSchemaError(error)) {
          return { codes: [], tableMissing: true };
        }
        throw error;
      }
      return {
        codes: (Array.isArray(data) ? data : []).map(sanitizeInviteCodeRecord).filter(Boolean),
        tableMissing: false,
      };
    },

    async createInviteCode({ code = '', label = '', maxUses = '', expiresInDays = '' } = {}) {
      const check = validateInviteCodeCreateInput({ code, label, maxUses, expiresInDays });
      if (!check.valid) {
        throw new Error(check.error);
      }
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) throw new Error(t('store.accountSignInUsername'));

      const finalCode = check.value.code || generateRandomInviteCode('MAVIS');
      const expiresAt = check.value.expiresInDays
        ? new Date(Date.now() + check.value.expiresInDays * 86400000).toISOString()
        : null;

      const { data, error } = await supabase
        .from('invite_codes')
        .insert({
          code: finalCode,
          label: check.value.label,
          max_uses: check.value.maxUses,
          expires_at: expiresAt,
          is_active: true,
          created_by: user.id,
          created_by_name: currentProfile?.username || displayNameFromUser(user),
        })
        .select()
        .single();
      if (error) {
        if (isMissingInviteCodesSchemaError(error)) {
          throw new Error(t('store.inviteMigrationRequired'));
        }
        if (String(error.code ?? '') === '23505') {
          throw new Error(t('store.inviteCodeDuplicate'));
        }
        throw error;
      }
      return sanitizeInviteCodeRecord(data);
    },

    async setInviteCodeActive(id, isActive) {
      const supabase = await getClient();
      const active = Boolean(isActive);
      const { data, error } = await supabase
        .from('invite_codes')
        .update({
          is_active: active,
          revoked_at: active ? null : new Date().toISOString(),
        })
        .eq('id', id)
        .select()
        .single();
      if (error) {
        if (isMissingInviteCodesSchemaError(error)) {
          throw new Error(t('store.inviteMigrationRequired'));
        }
        throw error;
      }
      return sanitizeInviteCodeRecord(data);
    },

    async deleteInviteCode(id) {
      const supabase = await getClient();
      const { error } = await supabase.from('invite_codes').delete().eq('id', id);
      if (error) {
        if (isMissingInviteCodesSchemaError(error)) {
          throw new Error(t('store.inviteMigrationRequired'));
        }
        throw error;
      }
    },

    async redeemInviteCode(code) {
      const check = validateInviteCodeFormat(code, { required: true });
      if (!check.valid) {
        throw new Error(check.error);
      }
      const cleanCode = normalizeInviteCode(check.value);
      const supabase = await getClient();
      const { data, error } = await supabase.rpc('redeem_invite_code', {
        p_code: cleanCode,
      });
      if (error) {
        if (isMissingInviteCodesSchemaError(error)) {
          throw new Error(t('store.inviteMigrationRequired'));
        }
        if (String(error.code ?? '') === '22023') {
          throw new Error(t('auth.inviteCodeInvalid'));
        }
        throw error;
      }
      currentProfile = sanitizeProfileRecord(data);
      emitAuth();
      return currentProfile;
    },
  };
}
