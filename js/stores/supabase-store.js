import { AI_FORBIDDEN_TAGS, CONFIG, CREATURE_TYPES, SIZES } from '../config.js';
import { SEED_ROADMAP_ITEMS } from '../seed-data.js';
import {
  buildBorrowedQuantityMap,
  displayNameFromUser,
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
import { blobToDataUrl, compressImage, slugifyFilename } from '../image-utils.js';
import { captureError } from '../telemetry.js';
import {
  getAuthRedirectUrl,
  isMissingAccountRpcError,
  isMissingAvailabilityTableError,
  isMissingLoanBatchRpcError,
  isMissingLoansTableError,
  isMissingRoadmapTableError,
  sanitizeLoanRecord,
  sanitizeMiniatureRecord,
  sanitizeProfileRecord,
  sanitizeRoadmapItem,
} from './shared.js';

export function createSupabaseStore() {
  let clientPromise = null;
  let currentUser = null;
  let currentProfile = null;
  let authCallback = null;
  let authSyncSeq = 0;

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

  async function syncUserAndProfile(supabase, user, event = 'AUTH_SYNC', initialCallback = null) {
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
          const { data: resolvedEmail } = await supabase.rpc('resolve_login_email', {
            login_identifier: cleanName,
          });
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
        const { data: available, error: availErr } = await supabase.rpc('is_username_available', {
          candidate_username: userCheck.value,
        });
        if (!availErr && available === false) {
          throw new Error('That username is already taken. Please choose another or sign in.');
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

      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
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

      const { error } = await supabase.auth.resetPasswordForEmail(eligibility.email, {
        redirectTo: getAuthRedirectUrl('recovery'),
      });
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
        system: String(data.system ?? '').trim() || null,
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
        const res = await supabase
          .from('miniatures')
          .update(payload)
          .eq('id', data.id)
          .select()
          .single();
        if (res.error) throw res.error;
        saved = sanitizeMiniatureRecord(res.data);

        if (imageFile && oldImagePath && oldImagePath !== imagePath) {
          await supabase.storage.from(CONFIG.STORAGE_BUCKET).remove([oldImagePath]);
        }
      } else {
        const res = await supabase
          .from('miniatures')
          .insert({
            ...payload,
            created_by: user.id,
          })
          .select()
          .single();
        if (res.error) throw res.error;
        saved = sanitizeMiniatureRecord(res.data);
      }

      return saved;
    },

    async deleteMiniature(mini) {
      const supabase = await getClient();
      const { error } = await supabase.from('miniatures').delete().eq('id', mini.id);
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
      const { error } = await supabase.from('roadmap_items').delete().eq('id', id);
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

    async requestLoanBatch({ items, needed_by, note }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user || !currentProfile?.approved) {
        throw new Error('Only approved contributors can request to borrow miniatures.');
      }

      const normalizedItems = (Array.isArray(items) ? items : [])
        .map((entry) => ({
          miniature_id: String(entry?.miniature_id ?? '').trim(),
          quantity: Math.max(1, Number.parseInt(entry?.quantity, 10) || 1),
        }))
        .filter((entry) => entry.miniature_id);

      if (normalizedItems.length === 0) {
        throw new Error('Your borrow bag is empty.');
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
          throw new Error(
            'Please run the updated supabase/schema.sql in Supabase SQL Editor first to enable borrowing.'
          );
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

    async updateNotificationPreferences({ notify_borrow_requests, notify_admin_approvals }) {
      const supabase = await getClient();
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user) {
        throw new Error('You must be signed in to update notification preferences.');
      }

      const { data, error } = await supabase.rpc('update_own_notification_preferences', {
        p_notify_borrow_requests: Boolean(notify_borrow_requests),
        p_notify_admin_approvals:
          typeof notify_admin_approvals === 'boolean' ? notify_admin_approvals : null,
      });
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
        throw new Error('Choose or upload a photo file first to use AI Auto-Fill.');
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
            message = String(payload?.error ?? '').trim();
          } catch {
            // Fall through to generic error message
          }
        }
        throw new Error(message || error.message || 'AI Auto-Fill failed. Please try again.');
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
