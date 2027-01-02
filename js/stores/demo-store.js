import { MENAGERIE_CREATURE_TYPES } from '../badges.js';
import { AI_FORBIDDEN_TAGS, CONFIG, CREATURE_TYPES, SIZES } from '../config.js';
import { SEED_LOANS, SEED_MINIATURES } from '../seed-data.js';
import {
  buildBorrowedQuantityMap,
  canContribute,
  canEditMiniature,
  collectFacets,
  computeCollectionStats,
  countUserUploadedImages,
  filterMiniatures,
  filterProfilesByQuery,
  generateRandomInviteCode,
  getActivePaintingContest,
  getInviteCodeStatus,
  getMiniatureAvailability,
  isAdmin,
  isModerator,
  normalizeAdditionalImages,
  normalizeInviteCode,
  normalizeTags,
  paginateItems,
  parseAuthCallbackParams,
  sanitizeAiNameHint,
  sanitizeAiSuggestion,
  sortFeedbackItems,
  sortProfilesForAdmin,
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
import { blobToDataUrl, compressImage, createGalleryThumbnail } from '../image-utils.js';
import {
  createLocalCollectionsAdapter,
  createLocalFollowsAdapter,
  formatDisplayUsername,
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
  sanitizeLoanRecord,
  sanitizeMiniatureRecord,
  sanitizeProfileRecord,
  sanitizePublicContributorRecord,
  sanitizeWinningMiniatureRecord,
} from './shared.js';

const DEMO_MINIATURES_KEY = 'mavis_demo_miniatures_v1';
const DEMO_USER_KEY = 'mavis_demo_user_v1';
const DEMO_PROFILES_KEY = 'mavis_demo_profiles_v1';
const DEMO_FEEDBACK_KEY = 'mavis_demo_feedback_v1';
const DEMO_LOANS_KEY = 'mavis_demo_loans_v1';
const DEMO_COLLECTIONS_KEY = 'mavis_demo_collections_v1';
const DEMO_FOLLOWS_KEY = 'mavis_demo_follows_v1';
const DEMO_LFG_KEY = 'mavis_demo_lfg_v1';
const DEMO_CONTESTS_KEY = 'mavis_demo_contests_v1';
const DEMO_FORUM_KEY = 'mavis_demo_forum_v1';
const DEMO_DMS_KEY = 'mavis_demo_dms_v1';
const DEMO_INVITES_KEY = 'mavis_demo_invite_codes_v1';

function loadDemoInvites() {
  try {
    const raw = localStorage.getItem(DEMO_INVITES_KEY);
    if (!raw) {
      const seeded = [
        sanitizeInviteCodeRecord({
          id: 'demo-invite-1',
          code: 'MAVIS-DEMO2027',
          label: 'Local Game Night',
          max_uses: 10,
          uses_count: 0,
          expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          is_active: true,
          created_by: 'demo-mavis',
          created_by_name: 'Mavis',
          created_at: new Date().toISOString(),
        }),
      ];
      localStorage.setItem(DEMO_INVITES_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(sanitizeInviteCodeRecord).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveDemoInvites(codes) {
  localStorage.setItem(DEMO_INVITES_KEY, JSON.stringify(codes));
}

function buildSeedDemoContests() {
  const now = Date.now();
  const dayMs = 86400000;
  return [
    {
      id: 'demo-contest-1',
      title: 'Winter Dragon Challenge',
      theme: 'Frost, Ice & Snow Bases',
      description:
        'Paint your favorite cold-themed monster or hero with a snowy base. Voting opens after entries close!',
      status: 'voting',
      badge_id: 'contest_1',
      created_by: 'demo-mavis',
      created_by_name: 'Mavis',
      winner_entry_id: null,
      winner_user_id: null,
      winner_name: '',
      submissions_end_at: new Date(now - dayMs).toISOString(),
      voting_end_at: new Date(now + 5 * dayMs).toISOString(),
      winner_display_until: new Date(now + 12 * dayMs).toISOString(),
      entries: [
        {
          id: 'demo-entry-1',
          contest_id: 'demo-contest-1',
          user_id: 'demo-mavis',
          author_name: 'Mavis',
          miniature_id: SEED_MINIATURES[0]?.id || '',
          miniature_name: SEED_MINIATURES[0]?.name || 'Miniature',
          image_url: SEED_MINIATURES[0]?.image_url || '',
          note: 'Drybrushed pale blue highlights and Valhallan Blizzard snow.',
          votes: [],
          created_at: new Date(now - 3 * dayMs).toISOString(),
        },
      ],
      created_at: new Date(now - 10 * dayMs).toISOString(),
      updated_at: new Date(now - dayMs).toISOString(),
    },
  ];
}

const SEED_DEMO_FORUM = [
  {
    id: 'demo-forum-1',
    author_id: 'demo-mavis',
    author_name: 'Mavis',
    category: 'painting',
    title: 'Quick tabletop wash recipe for goblins & monsters',
    body: 'Prime warm grey, basecoat muted greens and leathers, then hit everything with a 1:1 mix of Agrax Earthshade and Lahmian Medium. Highlights pop in 5 minutes!',
    miniature_id: SEED_MINIATURES[0]?.id || null,
    is_pinned: true,
    is_locked: false,
    comments: [
      {
        id: 'demo-comment-1',
        post_id: 'demo-forum-1',
        author_id: 'demo-alex',
        author_name: 'Alex',
        body: 'Tried this on my kobolds last night — super fast and looks great on the table!',
        created_at: '2026-12-21T16:30:00.000Z',
      },
    ],
    created_at: '2026-12-20T09:00:00.000Z',
    updated_at: '2026-12-21T16:30:00.000Z',
  },
  {
    id: 'demo-forum-2',
    author_id: 'demo-mavis',
    author_name: 'Mavis',
    category: '3d_printing',
    title: 'Resin support tips for thin swords & staffs',
    body: 'Tilt slender weapons at 45°, place a light anchor near the pommel, and warm the print in lukewarm water before peeling supports to avoid snapping.',
    miniature_id: null,
    is_pinned: false,
    is_locked: false,
    comments: [],
    created_at: '2026-12-17T14:00:00.000Z',
    updated_at: '2026-12-17T14:00:00.000Z',
  },
];

const SEED_DEMO_DMS = [
  {
    id: 'demo-dm-1',
    pair_key: 'demo-alex:demo-mavis',
    participants: [
      {
        conversation_id: 'demo-dm-1',
        user_id: 'demo-mavis',
        username: 'Mavis',
        last_read_at: '2026-12-22T09:00:00.000Z',
      },
      {
        conversation_id: 'demo-dm-1',
        user_id: 'demo-alex',
        username: 'Alex',
        last_read_at: '2026-12-22T09:00:00.000Z',
      },
    ],
    messages: [
      {
        id: 'demo-dm-msg-1',
        conversation_id: 'demo-dm-1',
        sender_id: 'demo-alex',
        sender_name: 'Alex',
        body: 'Hey! Could I bring the goblin minis on Friday night?',
        created_at: '2026-12-22T10:15:00.000Z',
      },
    ],
    created_at: '2026-12-22T10:15:00.000Z',
    updated_at: '2026-12-22T10:15:00.000Z',
  },
];

const SEED_DEMO_LFG = [
  {
    id: 'demo-lfg-1',
    host_id: 'demo-mavis',
    host_name: 'Mavis',
    title: 'One-Shot: Crypt of the Brass Lantern',
    game_system: 'Dungeons and Dragons',
    play_format: 'one_shot',
    mode: 'in_person',
    schedule_text: 'Next Friday, 19:00',
    location_text: 'Zurich — Local Game Store',
    open_seats: 4,
    beginner_friendly: true,
    description:
      'Level 3 dungeon crawl with pre-painted minis from the compendium. Beginners welcome — pregens available!',
    status: 'open',
    signups: [],
    created_at: '2026-12-20T18:00:00.000Z',
    updated_at: '2026-12-20T18:00:00.000Z',
  },
  {
    id: 'demo-lfg-2',
    host_id: 'demo-mavis',
    host_name: 'Mavis',
    title: 'Skirmish Night: Warhammer AoS',
    game_system: 'Warhammer Age of Sigmar',
    play_format: 'campaign',
    mode: 'in_person',
    schedule_text: 'Bi-weekly Sundays, 14:00',
    location_text: 'Zurich',
    open_seats: 2,
    beginner_friendly: true,
    description: 'Casual narrative Path to Glory matches — proxy minis from the library welcome.',
    status: 'open',
    signups: [],
    created_at: '2026-12-18T12:00:00.000Z',
    updated_at: '2026-12-18T12:00:00.000Z',
  },
];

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
    role: 'admin',
    location_place_id: 'geonames:2657896',
    location_country: 'Switzerland',
    location_region: '',
    location_city: 'Zurich',
    local_game_store: 'Tactica Games',
    pickup_hubs: 'Local game store meetup',
    exchange_preferences: ['local_pickup', 'local_game_store'],
    exchange_notes: 'Happy to hand off on Thursday hobby nights.',
    bio: 'Collector, painter, and forever DM sharing tabletop miniatures with friends.',
    favorite_systems: ['Dungeons and Dragons'],
    specialties: ['painter', 'dm'],
    badges: ['founder'],
    avatar_frame: 'brass_compass',
    profile_backdrop: 'warm_tavern',
    profile_theme: 'crimson',
    profile_title: 'founder_title',
    featured_badge: 'founder',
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
  const follows = createLocalFollowsAdapter(DEMO_FOLLOWS_KEY);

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

    async signUp(username, email, password, inviteCode = '') {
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

      const inviteCheck = validateInviteCodeFormat(inviteCode, { required: false });
      if (!inviteCheck.valid) {
        throw new Error(inviteCheck.error);
      }
      const cleanInviteCode = inviteCheck.value;
      let approvedByInvite = false;
      if (cleanInviteCode) {
        const invites = loadDemoInvites();
        const inviteIdx = invites.findIndex((c) => c.code === cleanInviteCode);
        if (inviteIdx === -1 || getInviteCodeStatus(invites[inviteIdx]) !== 'active') {
          throw new Error(t('auth.inviteCodeInvalid'));
        }
        invites[inviteIdx] = {
          ...invites[inviteIdx],
          uses_count: invites[inviteIdx].uses_count + 1,
        };
        saveDemoInvites(invites);
        approvedByInvite = true;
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
        approved: approvedByInvite,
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
        usedInviteCode: approvedByInvite,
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
      // Always return a generic response to match production anti-enumeration behavior (#10).
      return { ok: true };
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
      const allMinis = loadMiniatures();
      const filtered = filterProfilesByQuery(loadProfiles(), query);
      const sorted = sortProfilesForAdmin(filtered);
      const paged = paginateItems(sorted, page, pageSize);
      const profiles = paged.items.map((p) => {
        const uid = String(p.id ?? '');
        const pName = String(p.username ?? '')
          .trim()
          .toLowerCase();
        const upload_count = allMinis.filter((m) => {
          const ownerId = String(m.owner_id ?? '');
          const createdBy = String(m.created_by ?? '');
          const ownerName = String(m.owner ?? '')
            .trim()
            .toLowerCase();
          return (
            (uid && (ownerId === uid || createdBy === uid)) ||
            (!ownerId && pName && ownerName === pName)
          );
        }).length;
        return { ...p, upload_count };
      });
      return {
        profiles,
        totalCount: paged.totalItems,
        page: paged.currentPage,
        pageSize: paged.pageSize,
        totalPages: paged.totalPages,
      };
    },

    async getProfileByUsernameForModeration(username) {
      const clean = String(username ?? '')
        .trim()
        .toLowerCase();
      if (!clean) return null;
      const current = getProfile();
      const isOwn =
        current &&
        String(current.username ?? '')
          .trim()
          .toLowerCase() === clean;
      if (!isOwn && !isModerator(current)) return null;
      return (
        loadProfiles().find(
          (p) =>
            String(p.username ?? '')
              .trim()
              .toLowerCase() === clean
        ) || null
      );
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
      if (Boolean(approved) && !profiles[idx].approved) {
        const target = profiles[idx];
        const uid = String(target.id ?? '');
        const pName = String(target.username ?? '')
          .trim()
          .toLowerCase();
        const hasUpload = loadMiniatures().some((m) => {
          const ownerId = String(m.owner_id ?? '');
          const createdBy = String(m.created_by ?? '');
          const ownerName = String(m.owner ?? '')
            .trim()
            .toLowerCase();
          return (
            (uid && (ownerId === uid || createdBy === uid)) ||
            (!ownerId && pName && ownerName === pName)
          );
        });
        if (!hasUpload) {
          throw new Error(t('users.approveRequiresUploadError'));
        }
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
      const current = getProfile();
      const mod = isModerator(current);
      const uid = String(current?.id ?? '');
      const nameKey = String(current?.username ?? '')
        .trim()
        .toLowerCase();
      return loadMiniatures().filter((m) => {
        if (m.is_public !== false) return true;
        if (mod) return true;
        if (!current || current.is_blocked) return false;
        const ownerId = String(m.owner_id ?? '');
        const createdBy = String(m.created_by ?? '');
        const ownerName = String(m.owner ?? '')
          .trim()
          .toLowerCase();
        return (
          (uid && (ownerId === uid || createdBy === uid)) ||
          (!ownerId && nameKey && ownerName === nameKey)
        );
      });
    },

    async getMiniatureById(id) {
      const cleanId = String(id ?? '').trim();
      if (!cleanId) return null;
      const visible = await this.listMiniatures();
      return visible.find((m) => m.id === cleanId) || null;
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
      const all = await this.listMiniatures();
      const idSet = Array.isArray(ids) ? new Set(ids) : null;
      const scoped = idSet ? all.filter((m) => idSet.has(m.id)) : all;
      const loans = loadLoans();
      const availMap = buildBorrowedQuantityMap(loans);
      const contribs = new Map(
        loadProfiles()
          .filter((p) => p.approved && !p.is_blocked)
          .map((p) => [
            String(p.username ?? '')
              .trim()
              .toLowerCase(),
            p,
          ])
      );
      const filtered = filterMiniatures(
        scoped,
        {
          query,
          owners,
          creatureType,
          size,
          system,
          location,
          availability,
          visibility,
          tags,
          tagMode,
          sortBy,
        },
        availMap,
        { contributorsByName: contribs }
      );
      const info = paginateItems(filtered, page, pageSize);
      return {
        items: info.items,
        totalCount: filtered.length,
        page: info.currentPage,
        pageSize,
        totalPages: info.totalPages,
        stats: computeCollectionStats(filtered, availMap, loans, getProfile()),
        source: 'demo',
      };
    },

    async getMiniatureFacets() {
      const all = await this.listMiniatures();
      const loans = loadLoans();
      const availMap = buildBorrowedQuantityMap(loans);
      const contribs = new Map(
        loadProfiles()
          .filter((p) => p.approved && !p.is_blocked)
          .map((p) => [
            String(p.username ?? '')
              .trim()
              .toLowerCase(),
            p,
          ])
      );
      const facets = collectFacets(all, contribs);
      const stats = computeCollectionStats(all, availMap, loans, getProfile());
      return {
        totalCount: all.length,
        ...facets,
        stats,
        source: 'demo',
      };
    },

    async listWinningMiniatures() {
      const { contests } = await this.listPaintingContests();
      const wins = [];
      for (const c of contests) {
        if (c.status !== 'completed' || !c.winner_entry_id) continue;
        const entry = (c.entries || []).find((e) => e.id === c.winner_entry_id);
        if (!entry || !entry.miniature_id) continue;
        const win = sanitizeWinningMiniatureRecord({
          miniature_id: entry.miniature_id,
          contest_id: c.id,
          contest_title: c.title,
          contest_theme: c.theme,
          badge_id: c.badge_id || 'contest_1',
          badge_label: c.badge_label || '',
          badge_tooltip: c.badge_tooltip || '',
          winner_name: c.winner_name || entry.author_name,
          completed_at: c.updated_at,
        });
        if (win) wins.push(win);
      }
      return wins;
    },

    async saveMiniature(data, imageFile) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.signInRequiredEdit'));
      }
      if (profile?.is_blocked) {
        throw new Error(t('banners.blockedTitle'));
      }
      const approved = canContribute(profile);

      const modelInfoCheck = validateModelInfoUrl(data.model_info_url);
      if (!modelInfoCheck.valid) {
        throw new Error(modelInfoCheck.error);
      }

      const list = loadMiniatures();
      let imageUrl = String(data.image_url ?? '').trim();
      let thumbnailUrl = String(data.thumbnail_url ?? '').trim();
      let additionalImages = normalizeAdditionalImages(
        data.additional_images,
        CONFIG.MAX_MINIATURE_IMAGES - 1
      );
      let primaryImageChanged = Boolean(imageFile);

      if (Array.isArray(data.image_items)) {
        const cappedItems = data.image_items
          .filter((item) => item && (item.file || String(item.url ?? '').trim()))
          .slice(0, CONFIG.MAX_MINIATURE_IMAGES);
        if (cappedItems.length === 0) {
          throw new Error(t('store.imageRequired'));
        }
        const resolvedItems = [];
        for (let i = 0; i < cappedItems.length; i++) {
          const item = cappedItems[i];
          const isPrimary = i === 0;
          if (item.file) {
            if (isPrimary) {
              primaryImageChanged = true;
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
              const [fullUrl, thumbUrl] = await Promise.all([
                blobToDataUrl(compressed.blob),
                blobToDataUrl(thumb.blob),
              ]);
              resolvedItems.push({ url: fullUrl, path: null, thumbnail_url: thumbUrl });
            } else {
              const compressed = await compressImage(item.file, {
                maxDimension: CONFIG.IMAGE_MAX_DIMENSION,
                quality: CONFIG.IMAGE_QUALITY,
              });
              const fullUrl = await blobToDataUrl(compressed.blob);
              resolvedItems.push({ url: fullUrl, path: null, thumbnail_url: '' });
            }
          } else {
            resolvedItems.push({
              url: String(item.url ?? '').trim(),
              path: item.path || null,
              thumbnail_url: isPrimary ? String(item.thumbnail_url ?? '').trim() : '',
            });
          }
        }
        imageUrl = resolvedItems[0].url;
        thumbnailUrl = resolvedItems[0].thumbnail_url;
        additionalImages = resolvedItems.slice(1).map((img) => ({
          url: img.url,
          path: img.path || null,
        }));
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
      const isPublic = approved ? data.is_public !== false : false;
      const lendable = isPublic && data.lendable !== false;

      if (!approved) {
        const existingImages = countUserUploadedImages(list, profile, {
          excludeMiniatureId: data.id || null,
        });
        const newImages = 1 + additionalImages.length;
        if (existingImages + newImages > CONFIG.UNAPPROVED_MAX_IMAGES) {
          throw new Error(
            t('editor.unapprovedImageLimitError', { max: CONFIG.UNAPPROVED_MAX_IMAGES })
          );
        }
      }

      if (data.id) {
        const idx = list.findIndex((item) => item.id === data.id);
        if (idx === -1) {
          throw new Error(t('store.miniatureNotFound'));
        }
        if (!canEditMiniature(list[idx], profile)) {
          throw new Error(t('store.editOwnOnly'));
        }
        const nextRecord = {
          ...list[idx],
          ...data,
          is_public: isPublic,
          lendable,
          model_info_url: modelInfoCheck.value,
          owner: effectiveOwner,
          tags,
          quantity,
          image_url: imageUrl,
          additional_images: additionalImages,
          thumbnail_url: primaryImageChanged
            ? thumbnailUrl
            : thumbnailUrl || (imageUrl === list[idx].image_url ? list[idx].thumbnail_url : ''),
          thumbnail_path: null,
          updated_at: now,
        };
        delete nextRecord.image_items;
        delete nextRecord.previous_additional_images;
        const updated = sanitizeMiniatureRecord(nextRecord);
        list[idx] = updated;
        saveMiniatures(list);
        return updated;
      }

      const newId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const nextRecord = {
        ...data,
        is_public: isPublic,
        lendable,
        model_info_url: modelInfoCheck.value,
        id: newId,
        owner: effectiveOwner,
        owner_id: user.id,
        tags,
        quantity,
        image_url: imageUrl,
        image_path: null,
        thumbnail_url: thumbnailUrl,
        thumbnail_path: null,
        additional_images: additionalImages,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      };
      delete nextRecord.image_items;
      delete nextRecord.previous_additional_images;
      const created = sanitizeMiniatureRecord(nextRecord);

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
      const list = sortFeedbackItems(loadFeedbackItems());
      if (isModerator(profile)) {
        return { items: list, tableMissing: false };
      }
      return { items: list.filter((entry) => entry.user_id === user.id), tableMissing: false };
    },

    async submitFeedback({
      category,
      title,
      description,
      pageUrl = '',
      userAgent = '',
      imageFile = null,
    }) {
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

      let imageUrl = null;
      if (check.category === 'bug' && imageFile) {
        const compressed = await compressImage(imageFile, { maxDimension: 900, quality: 0.78 });
        imageUrl = await blobToDataUrl(compressed.blob);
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
        image_url: imageUrl,
        image_path: null,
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
      if (!isModerator(profile)) {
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

    async createFeedbackComment(feedbackId, body) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.feedbackSignInRequired'));
      }
      if (!isModerator(profile)) {
        throw new Error(t('store.feedbackAdminsOnlyUpdate'));
      }
      const check = validateFeedbackCommentInput(body);
      if (!check.valid) {
        throw new Error(check.error);
      }
      const list = loadFeedbackItems();
      const idx = list.findIndex((entry) => entry.id === feedbackId);
      if (idx === -1) {
        throw new Error(t('store.feedbackNotFound'));
      }
      const created = sanitizeFeedbackCommentRecord({
        id: `demo-feedback-comment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        feedback_id: feedbackId,
        author_id: user.id,
        author_name: profile.username,
        body: check.value,
        created_at: new Date().toISOString(),
      });
      const existingComments = Array.isArray(list[idx].comments) ? list[idx].comments : [];
      list[idx] = sanitizeFeedbackRecord({
        ...list[idx],
        comments: [...existingComments, created],
      });
      saveFeedbackItems(list);
      return created;
    },

    async deleteFeedbackComment(commentId) {
      const user = getUser();
      const profile = getProfile();
      if (!user) {
        throw new Error(t('store.feedbackSignInRequired'));
      }
      if (!isModerator(profile)) {
        throw new Error(t('store.feedbackAdminsOnlyUpdate'));
      }
      const list = loadFeedbackItems();
      let found = false;
      for (let i = 0; i < list.length; i++) {
        const comments = Array.isArray(list[i].comments) ? list[i].comments : [];
        const target = comments.find((c) => c.id === commentId);
        if (!target) continue;
        if (target.author_id !== user.id && !isAdmin(profile)) {
          throw new Error(t('store.feedbackCommentDeleteDenied'));
        }
        list[i] = sanitizeFeedbackRecord({
          ...list[i],
          comments: comments.filter((c) => c.id !== commentId),
        });
        found = true;
        break;
      }
      if (found) {
        saveFeedbackItems(list);
      }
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

    async updateUsernameSymbol({ show_username_symbol = true, username_symbol = '' } = {}) {
      const user = getUser();
      if (!user) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === user.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        show_username_symbol: show_username_symbol !== false,
        username_symbol: String(username_symbol ?? '').trim(),
      });
      saveProfiles(profiles);
      notifyAuth('USER_UPDATED');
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
    loadFollows: () => follows.loadFollows(),
    toggleFollow: (followedUserId, nextValue) => follows.toggleFollow(followedUserId, nextValue),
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
      let lfgList;
      try {
        const raw = localStorage.getItem(DEMO_LFG_KEY);
        lfgList = raw ? JSON.parse(raw) : SEED_DEMO_LFG;
      } catch {
        lfgList = SEED_DEMO_LFG;
      }
      const countsByHost = new Map();
      const confirmedSignupsByUser = new Map();
      for (const game of Array.isArray(lfgList) ? lfgList : SEED_DEMO_LFG) {
        if (game?.host_id) {
          countsByHost.set(game.host_id, (countsByHost.get(game.host_id) || 0) + 1);
        }
        for (const signup of Array.isArray(game?.signups) ? game.signups : []) {
          if (signup?.status === 'confirmed' && signup?.user_id) {
            confirmedSignupsByUser.set(
              signup.user_id,
              (confirmedSignupsByUser.get(signup.user_id) || 0) + 1
            );
          }
        }
      }
      let forumList;
      try {
        const rawForum = localStorage.getItem(DEMO_FORUM_KEY);
        forumList = rawForum ? JSON.parse(rawForum) : SEED_DEMO_FORUM;
      } catch {
        forumList = SEED_DEMO_FORUM;
      }
      const forumActivityByUser = new Map();
      for (const post of Array.isArray(forumList) ? forumList : SEED_DEMO_FORUM) {
        if (post?.author_id) {
          forumActivityByUser.set(
            post.author_id,
            (forumActivityByUser.get(post.author_id) || 0) + 1
          );
        }
        for (const comment of Array.isArray(post?.comments) ? post.comments : []) {
          if (comment?.author_id) {
            forumActivityByUser.set(
              comment.author_id,
              (forumActivityByUser.get(comment.author_id) || 0) + 1
            );
          }
        }
      }
      const allMinis = loadMiniatures();
      const minisById = new Map(allMinis.map((m) => [m.id, m]));
      const allLoans = loadLoans();
      const profilesList = loadProfiles();
      const menagerieSet = new Set(MENAGERIE_CREATURE_TYPES);
      const miniStatsByUser = new Map();
      for (const p of profilesList) {
        const pKey = String(p.username ?? '')
          .trim()
          .toLowerCase();
        let total = 0;
        let terrain = 0;
        let activeCount = 0;
        let allPainted = true;
        const typeSet = new Set();
        for (const m of allMinis) {
          if (!m || m.is_active === false) continue;
          const mOwnerKey = String(m.owner ?? '')
            .trim()
            .toLowerCase();
          const isOwner =
            (m.owner_id && m.owner_id === p.id) || (!m.owner_id && pKey && mOwnerKey === pKey);
          if (!isOwner) continue;
          activeCount += 1;
          const qty = Math.max(1, Number.parseInt(m.quantity, 10) || 1);
          total += qty;
          const ct = String(m.creature_type ?? '').trim();
          if (ct === 'Terrain') terrain += qty;
          if (menagerieSet.has(ct)) typeSet.add(ct);
          if (!Array.isArray(m.tags) || !m.tags.includes('painted')) {
            allPainted = false;
          }
        }
        miniStatsByUser.set(p.id, {
          miniatures_total_count: total,
          terrain_total_count: terrain,
          all_miniatures_painted: activeCount > 0 && allPainted,
          menagerie_types_count: typeSet.size,
        });
      }
      const completedLoansByUser = new Map();
      for (const loan of allLoans) {
        if (loan?.status !== 'returned') continue;
        const mini = minisById.get(loan.miniature_id);
        const ownerKey = String(mini?.owner ?? '')
          .trim()
          .toLowerCase();
        for (const p of profilesList) {
          const isOwner =
            mini &&
            ((mini.owner_id && mini.owner_id === p.id) ||
              (!mini.owner_id &&
                ownerKey &&
                ownerKey ===
                  String(p.username ?? '')
                    .trim()
                    .toLowerCase()));
          if (isOwner) {
            completedLoansByUser.set(p.id, (completedLoansByUser.get(p.id) || 0) + 1);
          }
        }
      }
      let publicLibsForCurrent = [];
      let totalLibsForCurrent = 0;
      try {
        const rawCols = localStorage.getItem(DEMO_COLLECTIONS_KEY);
        const parsedCols = rawCols ? JSON.parse(rawCols) : null;
        if (parsedCols && Array.isArray(parsedCols.libraries)) {
          totalLibsForCurrent = parsedCols.libraries.filter(Boolean).length;
          publicLibsForCurrent = parsedCols.libraries
            .filter((lib) => lib && lib.is_public)
            .map((lib) => {
              const ids = Array.isArray(lib.miniatureIds) ? lib.miniatureIds : [];
              const miniatureCount = ids.reduce((sum, id) => {
                const mini = minisById.get(id);
                return sum + (mini ? Math.max(1, Number.parseInt(mini.quantity, 10) || 1) : 0);
              }, 0);
              return {
                id: lib.id,
                name: lib.name,
                description: lib.description || '',
                miniatureIds: ids,
                miniatureCount,
              };
            });
        }
      } catch {
        publicLibsForCurrent = [];
        totalLibsForCurrent = 0;
      }
      const activeUserId = getUser()?.id || null;
      return profilesList
        .filter((p) => p.approved)
        .map((p) =>
          sanitizePublicContributorRecord({
            ...p,
            ...(miniStatsByUser.get(p.id) || {}),
            public_libraries: p.id === activeUserId ? publicLibsForCurrent : [],
            libraries_count: p.id === activeUserId ? totalLibsForCurrent : 0,
            forum_activity_count: forumActivityByUser.get(p.id) || 0,
            completed_loans_count: completedLoansByUser.get(p.id) || 0,
            lfg_games_count: countsByHost.get(p.id) || 0,
            lfg_signups_count: confirmedSignupsByUser.get(p.id) || 0,
          })
        );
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

    async updateProfileDecorations(decorations) {
      const current = getProfile();
      if (!current) {
        throw new Error(t('store.accountSignInUsername'));
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === current.id);
      if (idx === -1) {
        throw new Error(t('store.accountProfileNotFound'));
      }
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        avatar_miniature_id: decorations.avatar_miniature_id || null,
        avatar_frame: decorations.avatar_frame || 'none',
        profile_backdrop: decorations.profile_backdrop || 'parchment_classic',
        profile_theme: decorations.profile_theme || 'crimson',
        profile_title: decorations.profile_title || '',
        featured_miniature_ids: Array.isArray(decorations.featured_miniature_ids)
          ? decorations.featured_miniature_ids.slice(0, 3)
          : [],
        featured_badge: decorations.featured_badge || '',
        show_decorations_on_cards: decorations.show_decorations_on_cards !== false,
      });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[idx];
    },

    async moderateUser(
      profileId,
      { approved = null, is_blocked = null, blocked_reason = null, role = null } = {}
    ) {
      const current = getProfile();
      if (!isModerator(current)) {
        throw new Error(t('store.adminsOnlyApproveContributors'));
      }
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === profileId);
      if (idx === -1) throw new Error(t('store.contributorNotFound'));
      const target = profiles[idx];
      if ((target.is_admin || target.role === 'admin') && !isAdmin(current)) {
        throw new Error(t('store.cannotModerateSuperAdmin'));
      }
      if (role !== null && !isAdmin(current)) {
        throw new Error(t('store.onlySuperAdminRoles'));
      }
      if (approved === true && !target.approved) {
        const uid = String(target.id ?? '');
        const pName = String(target.username ?? '')
          .trim()
          .toLowerCase();
        const hasUpload = loadMiniatures().some((m) => {
          const ownerId = String(m.owner_id ?? '');
          const createdBy = String(m.created_by ?? '');
          const ownerName = String(m.owner ?? '')
            .trim()
            .toLowerCase();
          return (
            (uid && (ownerId === uid || createdBy === uid)) ||
            (!ownerId && pName && ownerName === pName)
          );
        });
        if (!hasUpload) {
          throw new Error(t('users.approveRequiresUploadError'));
        }
      }
      const nextRole = role ?? target.role;
      profiles[idx] = sanitizeProfileRecord({
        ...target,
        approved: approved === null ? target.approved : Boolean(approved),
        role: nextRole,
        is_admin: nextRole === 'admin',
        is_blocked: is_blocked === null ? target.is_blocked : Boolean(is_blocked),
        blocked_at:
          is_blocked === true
            ? new Date().toISOString()
            : is_blocked === false
              ? null
              : target.blocked_at,
        blocked_reason:
          is_blocked === true
            ? String(blocked_reason ?? '').trim()
            : is_blocked === false
              ? ''
              : target.blocked_reason,
      });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[idx];
    },

    async setMiniatureActive(miniatureId, isActive, reason = null) {
      const current = getProfile();
      if (!isModerator(current)) {
        throw new Error(t('store.adminsOnlyApproveContributors'));
      }
      const list = loadMiniatures();
      const idx = list.findIndex((m) => m.id === miniatureId);
      if (idx === -1) throw new Error(t('store.miniatureNotFound'));
      list[idx] = sanitizeMiniatureRecord({
        ...list[idx],
        is_active: Boolean(isActive),
        deactivated_at: isActive ? null : new Date().toISOString(),
        deactivated_reason: isActive ? '' : String(reason ?? '').trim(),
      });
      saveMiniatures(list);
      return list[idx];
    },

    async listGameListings() {
      let list;
      try {
        const raw = localStorage.getItem(DEMO_LFG_KEY);
        list = raw ? JSON.parse(raw) : SEED_DEMO_LFG;
      } catch {
        list = SEED_DEMO_LFG;
      }
      return {
        listings: (Array.isArray(list) ? list : SEED_DEMO_LFG).map(sanitizeGameListingRecord),
        tableMissing: false,
      };
    },

    async createGameListing(payload) {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.lfgApprovedOnly'));
      }
      const check = validateGameListingInput(payload);
      if (!check.valid) throw new Error(check.error);
      const { listings } = await this.listGameListings();
      const now = new Date().toISOString();
      const created = sanitizeGameListingRecord({
        id: `demo-lfg-${Date.now()}`,
        host_id: user.id,
        host_name: current.username,
        ...check.value,
        status: 'open',
        signups: [],
        created_at: now,
        updated_at: now,
      });
      listings.unshift(created);
      localStorage.setItem(DEMO_LFG_KEY, JSON.stringify(listings));
      return created;
    },

    async updateGameListingStatus(listingId, status) {
      const { listings } = await this.listGameListings();
      const idx = listings.findIndex((l) => l.id === listingId);
      if (idx === -1) throw new Error(t('store.lfgNotFound'));
      listings[idx] = sanitizeGameListingRecord({
        ...listings[idx],
        status,
        updated_at: new Date().toISOString(),
      });
      localStorage.setItem(DEMO_LFG_KEY, JSON.stringify(listings));
      return listings[idx];
    },

    async deleteGameListing(listingId) {
      const { listings } = await this.listGameListings();
      localStorage.setItem(
        DEMO_LFG_KEY,
        JSON.stringify(listings.filter((l) => l.id !== listingId))
      );
    },

    async joinGameListing(listingId, note = '') {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.lfgApprovedOnly'));
      }
      const { listings } = await this.listGameListings();
      const idx = listings.findIndex((l) => l.id === listingId);
      if (idx === -1) throw new Error(t('store.lfgNotFound'));
      const signup = sanitizeGameSignupRecord({
        id: `demo-signup-${Date.now()}`,
        listing_id: listingId,
        user_id: user.id,
        player_name: current.username,
        note,
        status: 'interested',
      });
      const existing = listings[idx].signups.filter((s) => s.user_id !== user.id);
      listings[idx].signups = [...existing, signup];
      localStorage.setItem(DEMO_LFG_KEY, JSON.stringify(listings));
      return signup;
    },

    async leaveGameListing(listingId) {
      const user = getUser();
      if (!user) return;
      const { listings } = await this.listGameListings();
      const idx = listings.findIndex((l) => l.id === listingId);
      if (idx === -1) return;
      listings[idx].signups = listings[idx].signups.filter((s) => s.user_id !== user.id);
      localStorage.setItem(DEMO_LFG_KEY, JSON.stringify(listings));
    },

    async updateGameSignupStatus(signupId, status) {
      const { listings } = await this.listGameListings();
      for (const l of listings) {
        const s = l.signups.find((x) => x.id === signupId);
        if (s) {
          s.status = status;
          localStorage.setItem(DEMO_LFG_KEY, JSON.stringify(listings));
          return s;
        }
      }
      throw new Error(t('store.lfgNotFound'));
    },

    async listPaintingContests() {
      let list;
      try {
        const raw = localStorage.getItem(DEMO_CONTESTS_KEY);
        list = raw ? JSON.parse(raw) : buildSeedDemoContests();
      } catch {
        list = buildSeedDemoContests();
      }
      const contests = (Array.isArray(list) ? list : buildSeedDemoContests()).map(
        sanitizeContestRecord
      );
      const nowMs = Date.now();
      const dayMs = 86400000;
      let changed = false;
      let profilesChanged = false;
      let profiles = null;

      for (let i = 0; i < contests.length; i++) {
        const c = contests[i];
        const subMs = c.submissions_end_at ? Date.parse(c.submissions_end_at) : null;
        const voteMs = c.voting_end_at ? Date.parse(c.voting_end_at) : null;

        if (c.status === 'open' && subMs !== null && Number.isFinite(subMs) && nowMs >= subMs) {
          if (voteMs === null || !Number.isFinite(voteMs) || nowMs < voteMs) {
            contests[i] = sanitizeContestRecord({
              ...c,
              status: 'voting',
              updated_at: new Date(nowMs).toISOString(),
            });
            changed = true;
            continue;
          }
        }

        if (
          (c.status === 'open' || c.status === 'voting') &&
          voteMs !== null &&
          Number.isFinite(voteMs) &&
          nowMs >= voteMs
        ) {
          const sorted = [...c.entries].sort(
            (a, b) => (b.votes?.length || 0) - (a.votes?.length || 0)
          );
          const winner = sorted[0] || null;
          contests[i] = sanitizeContestRecord({
            ...c,
            status: 'completed',
            winner_entry_id: winner?.id || null,
            winner_user_id: winner?.user_id || null,
            winner_name: winner?.author_name || '',
            winner_display_until:
              c.winner_display_until || new Date(nowMs + 7 * dayMs).toISOString(),
            updated_at: new Date(nowMs).toISOString(),
          });
          changed = true;
          if (winner?.user_id && c.badge_id) {
            if (!profiles) profiles = loadProfiles();
            const pIdx = profiles.findIndex((p) => p.id === winner.user_id);
            if (pIdx !== -1 && !profiles[pIdx].badges.includes(c.badge_id)) {
              profiles[pIdx].badges = [...profiles[pIdx].badges, c.badge_id];
              profilesChanged = true;
            }
          }
        }
      }

      if (changed) {
        localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
      }
      if (profilesChanged && profiles) {
        saveProfiles(profiles);
        notifyAuth();
      }

      return {
        contests,
        tableMissing: false,
      };
    },

    async createPaintingContest(payload) {
      const current = getProfile();
      const user = getUser();
      if (!isModerator(current)) throw new Error(t('store.contestsModeratorsOnly'));
      const check = validateContestInput(payload);
      if (!check.valid) throw new Error(check.error);
      const { contests } = await this.listPaintingContests();
      if (getActivePaintingContest(contests)) {
        throw new Error(t('contests.activeContestExistsError'));
      }
      const now = new Date().toISOString();
      const created = sanitizeContestRecord({
        id: `demo-contest-${Date.now()}`,
        ...check.value,
        status: 'open',
        created_by: user?.id || null,
        created_by_name: current.username,
        entries: [],
        created_at: now,
        updated_at: now,
      });
      contests.unshift(created);
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
      return created;
    },

    async updateContestStatus(contestId, status) {
      if (!isModerator(getProfile())) throw new Error(t('store.contestsModeratorsOnly'));
      const { contests } = await this.listPaintingContests();
      const idx = contests.findIndex((c) => c.id === contestId);
      if (idx === -1) throw new Error(t('store.contestsNotFound'));
      const current = contests[idx];
      let { submissions_end_at, voting_end_at, winner_display_until } = current;
      const nowMs = Date.now();
      const dayMs = 86400000;
      if (status === 'voting') {
        const subMs = submissions_end_at ? Date.parse(submissions_end_at) : null;
        if (subMs !== null && Number.isFinite(subMs) && subMs > nowMs) {
          const voteMs = voting_end_at ? Date.parse(voting_end_at) : null;
          const winMs = winner_display_until ? Date.parse(winner_display_until) : null;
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
          submissions_end_at = new Date(nowMs).toISOString();
          voting_end_at = new Date(newVoteEnd).toISOString();
          winner_display_until = new Date(newVoteEnd + winnerDuration).toISOString();
        }
      }
      contests[idx] = sanitizeContestRecord({
        ...current,
        status,
        submissions_end_at,
        voting_end_at,
        winner_display_until,
        updated_at: new Date(nowMs).toISOString(),
      });
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
      return contests[idx];
    },

    async deletePaintingContest(contestId) {
      if (!isModerator(getProfile())) throw new Error(t('store.contestsModeratorsOnly'));
      const { contests } = await this.listPaintingContests();
      localStorage.setItem(
        DEMO_CONTESTS_KEY,
        JSON.stringify(contests.filter((c) => c.id !== contestId))
      );
    },

    async submitContestEntry(contestId, mini, note = '') {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.contestsApprovedOnly'));
      }
      const { contests } = await this.listPaintingContests();
      const idx = contests.findIndex((c) => c.id === contestId);
      if (idx === -1) throw new Error(t('store.contestsNotFound'));
      const entry = sanitizeContestEntryRecord({
        id: `demo-entry-${Date.now()}`,
        contest_id: contestId,
        user_id: user.id,
        author_name: current.username,
        miniature_id: mini.id,
        miniature_name: mini.name,
        image_url: mini.thumbnail_url || mini.image_url,
        note,
        votes: [],
      });
      contests[idx].entries = [
        ...contests[idx].entries.filter((e) => e.user_id !== user.id),
        entry,
      ];
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
      return entry;
    },

    async deleteContestEntry(entryId) {
      const { contests } = await this.listPaintingContests();
      for (const c of contests) {
        c.entries = c.entries.filter((e) => e.id !== entryId);
      }
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
    },

    async voteContestEntry(contestId, entryId) {
      const user = getUser();
      if (!user || !getProfile()?.approved || getProfile()?.is_blocked) {
        throw new Error(t('store.contestsApprovedOnly'));
      }
      const { contests } = await this.listPaintingContests();
      const c = contests.find((x) => x.id === contestId);
      if (!c) throw new Error(t('store.contestsNotFound'));
      for (const e of c.entries) {
        e.votes = e.votes.filter((uid) => uid !== user.id);
        if (e.id === entryId && e.user_id !== user.id) {
          e.votes.push(user.id);
        }
      }
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
    },

    async unvoteContestEntry(contestId, entryId) {
      const user = getUser();
      if (!user) return;
      const { contests } = await this.listPaintingContests();
      const c = contests.find((x) => x.id === contestId);
      if (!c) return;
      const e = c.entries.find((x) => x.id === entryId);
      if (e) e.votes = e.votes.filter((uid) => uid !== user.id);
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
    },

    async finalizePaintingContest(contestId) {
      if (!isModerator(getProfile())) throw new Error(t('store.contestsModeratorsOnly'));
      const { contests } = await this.listPaintingContests();
      const idx = contests.findIndex((c) => c.id === contestId);
      if (idx === -1) throw new Error(t('store.contestsNotFound'));
      const contest = contests[idx];
      const sorted = [...contest.entries].sort(
        (a, b) => (b.votes?.length || 0) - (a.votes?.length || 0)
      );
      const winner = sorted[0] || null;
      const nowMs = Date.now();
      const dayMs = 86400000;
      const subMs = contest.submissions_end_at ? Date.parse(contest.submissions_end_at) : null;
      const voteMs = contest.voting_end_at ? Date.parse(contest.voting_end_at) : null;
      const winMs = contest.winner_display_until ? Date.parse(contest.winner_display_until) : null;
      const winnerDuration = Math.max(
        winMs !== null &&
          Number.isFinite(winMs) &&
          voteMs !== null &&
          Number.isFinite(voteMs) &&
          winMs > voteMs
          ? winMs - voteMs
          : 7 * dayMs,
        dayMs
      );
      contests[idx] = sanitizeContestRecord({
        ...contest,
        status: 'completed',
        winner_entry_id: winner?.id || null,
        winner_user_id: winner?.user_id || null,
        winner_name: winner?.author_name || '',
        submissions_end_at:
          subMs !== null && Number.isFinite(subMs) && subMs > nowMs
            ? new Date(nowMs).toISOString()
            : contest.submissions_end_at,
        voting_end_at:
          voteMs !== null && Number.isFinite(voteMs) && voteMs > nowMs
            ? new Date(nowMs).toISOString()
            : contest.voting_end_at,
        winner_display_until:
          winMs !== null &&
          Number.isFinite(winMs) &&
          winMs > nowMs &&
          (voteMs === null || !Number.isFinite(voteMs) || voteMs <= nowMs)
            ? contest.winner_display_until
            : new Date(nowMs + winnerDuration).toISOString(),
        updated_at: new Date(nowMs).toISOString(),
      });
      localStorage.setItem(DEMO_CONTESTS_KEY, JSON.stringify(contests));
      if (winner?.user_id && contest.badge_id) {
        const profiles = loadProfiles();
        const pIdx = profiles.findIndex((p) => p.id === winner.user_id);
        if (pIdx !== -1 && !profiles[pIdx].badges.includes(contest.badge_id)) {
          profiles[pIdx].badges = [...profiles[pIdx].badges, contest.badge_id];
          saveProfiles(profiles);
          notifyAuth();
        }
      }
      return contests[idx];
    },

    async listForumPosts() {
      let list;
      try {
        const raw = localStorage.getItem(DEMO_FORUM_KEY);
        list = raw ? JSON.parse(raw) : SEED_DEMO_FORUM;
      } catch {
        list = SEED_DEMO_FORUM;
      }
      return {
        posts: (Array.isArray(list) ? list : SEED_DEMO_FORUM).map(sanitizeForumPostRecord),
        tableMissing: false,
      };
    },

    async createForumPost(payload) {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.forumApprovedOnly'));
      }
      const check = validateForumPostInput(payload);
      if (!check.valid) throw new Error(check.error);
      const { posts } = await this.listForumPosts();
      const now = new Date().toISOString();
      const created = sanitizeForumPostRecord({
        id: `demo-forum-${Date.now()}`,
        author_id: user.id,
        author_name: current.username,
        ...check.value,
        is_pinned: false,
        is_locked: false,
        comments: [],
        created_at: now,
        updated_at: now,
      });
      posts.unshift(created);
      localStorage.setItem(DEMO_FORUM_KEY, JSON.stringify(posts));
      return created;
    },

    async updateForumPostFlags(postId, flags = {}) {
      if (!isModerator(getProfile())) throw new Error(t('store.adminsOnlyApproveContributors'));
      const { posts } = await this.listForumPosts();
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx === -1) throw new Error(t('store.forumNotFound'));
      posts[idx] = sanitizeForumPostRecord({
        ...posts[idx],
        is_pinned: typeof flags.is_pinned === 'boolean' ? flags.is_pinned : posts[idx].is_pinned,
        is_locked: typeof flags.is_locked === 'boolean' ? flags.is_locked : posts[idx].is_locked,
        updated_at: new Date().toISOString(),
      });
      localStorage.setItem(DEMO_FORUM_KEY, JSON.stringify(posts));
      return posts[idx];
    },

    async deleteForumPost(postId) {
      const { posts } = await this.listForumPosts();
      localStorage.setItem(DEMO_FORUM_KEY, JSON.stringify(posts.filter((p) => p.id !== postId)));
    },

    async createForumComment(postId, body) {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.forumApprovedOnly'));
      }
      const check = validateForumCommentInput(body);
      if (!check.valid) throw new Error(check.error);
      const { posts } = await this.listForumPosts();
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx === -1) throw new Error(t('store.forumNotFound'));
      const comment = sanitizeForumCommentRecord({
        id: `demo-comment-${Date.now()}`,
        post_id: postId,
        author_id: user.id,
        author_name: current.username,
        body: check.value,
      });
      posts[idx].comments.push(comment);
      localStorage.setItem(DEMO_FORUM_KEY, JSON.stringify(posts));
      return comment;
    },

    async deleteForumComment(commentId) {
      const { posts } = await this.listForumPosts();
      for (const p of posts) {
        p.comments = p.comments.filter((c) => c.id !== commentId);
      }
      localStorage.setItem(DEMO_FORUM_KEY, JSON.stringify(posts));
    },

    async listDmConversations() {
      const user = getUser();
      if (!user) return { conversations: [], tableMissing: false };
      let list;
      try {
        const raw = localStorage.getItem(DEMO_DMS_KEY);
        list = raw ? JSON.parse(raw) : SEED_DEMO_DMS;
      } catch {
        list = SEED_DEMO_DMS;
      }
      const mine = (Array.isArray(list) ? list : SEED_DEMO_DMS)
        .map(sanitizeDmConversationRecord)
        .filter((c) => c.participants.some((p) => p.user_id === user.id))
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return { conversations: mine, tableMissing: false };
    },

    async openDmConversation(otherUserId) {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.dmApprovedOnly'));
      }
      const profiles = loadProfiles();
      const other = profiles.find((p) => p.id === otherUserId);
      if (!other) throw new Error(t('store.contributorNotFound'));
      const pairKey = [user.id, other.id].sort().join(':');
      let all;
      try {
        const raw = localStorage.getItem(DEMO_DMS_KEY);
        all = raw ? JSON.parse(raw) : SEED_DEMO_DMS;
      } catch {
        all = SEED_DEMO_DMS;
      }
      const existing = all.find((c) => c.pair_key === pairKey);
      if (existing) return existing.id;
      const now = new Date().toISOString();
      const created = sanitizeDmConversationRecord({
        id: `demo-dm-${Date.now()}`,
        pair_key: pairKey,
        participants: [
          { conversation_id: '', user_id: user.id, username: current.username, last_read_at: now },
          { conversation_id: '', user_id: other.id, username: other.username, last_read_at: now },
        ],
        messages: [],
        created_at: now,
        updated_at: now,
      });
      created.participants = created.participants.map((p) => ({
        ...p,
        conversation_id: created.id,
      }));
      all.unshift(created);
      localStorage.setItem(DEMO_DMS_KEY, JSON.stringify(all));
      return created.id;
    },

    async sendDmMessage(conversationId, body) {
      const current = getProfile();
      const user = getUser();
      if (!user || !current?.approved || current?.is_blocked) {
        throw new Error(t('store.dmApprovedOnly'));
      }
      const check = validateDirectMessageInput(body);
      if (!check.valid) throw new Error(check.error);
      let all;
      try {
        const raw = localStorage.getItem(DEMO_DMS_KEY);
        all = raw ? JSON.parse(raw) : SEED_DEMO_DMS;
      } catch {
        all = SEED_DEMO_DMS;
      }
      const idx = all.findIndex((c) => c.id === conversationId);
      if (idx === -1) throw new Error(t('store.dmNotFound'));
      const now = new Date().toISOString();
      const msg = sanitizeDmMessageRecord({
        id: `demo-dm-msg-${Date.now()}`,
        conversation_id: conversationId,
        sender_id: user.id,
        sender_name: current.username,
        body: check.value,
        created_at: now,
      });
      all[idx].messages = [...(all[idx].messages || []), msg];
      all[idx].updated_at = now;
      all[idx].participants = (all[idx].participants || []).map((p) =>
        p.user_id === user.id ? { ...p, last_read_at: now } : p
      );
      localStorage.setItem(DEMO_DMS_KEY, JSON.stringify(all));
      return msg;
    },

    async markDmConversationRead(conversationId) {
      const user = getUser();
      if (!user) return;
      let all;
      try {
        const raw = localStorage.getItem(DEMO_DMS_KEY);
        all = raw ? JSON.parse(raw) : SEED_DEMO_DMS;
      } catch {
        all = SEED_DEMO_DMS;
      }
      const idx = all.findIndex((c) => c.id === conversationId);
      if (idx === -1) return;
      const now = new Date().toISOString();
      all[idx].participants = (all[idx].participants || []).map((p) =>
        p.user_id === user.id ? { ...p, last_read_at: now } : p
      );
      localStorage.setItem(DEMO_DMS_KEY, JSON.stringify(all));
    },

    async uploadProfileAvatar(file) {
      if (!file) throw new Error(t('store.imageRequired'));
      const current = getProfile();
      if (!current) throw new Error(t('store.accountSignInUsername'));
      const compressed = await compressImage(file, {
        maxDimension: 512,
        quality: 0.85,
      });
      const dataUrl = await blobToDataUrl(compressed.blob);
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === current.id);
      if (idx === -1) throw new Error(t('store.accountProfileNotFound'));
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        avatar_url: dataUrl,
        avatar_path: `demo/${current.id}/avatar/${Date.now()}.${compressed.extension}`,
        avatar_miniature_id: null,
      });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[idx];
    },

    async removeProfileAvatar() {
      const current = getProfile();
      if (!current) throw new Error(t('store.accountSignInUsername'));
      const profiles = loadProfiles();
      const idx = profiles.findIndex((p) => p.id === current.id);
      if (idx === -1) throw new Error(t('store.accountProfileNotFound'));
      profiles[idx] = sanitizeProfileRecord({
        ...profiles[idx],
        avatar_url: '',
        avatar_path: null,
      });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[idx];
    },

    async listInviteCodes() {
      const current = getProfile();
      if (!isAdmin(current)) {
        throw new Error(t('store.superAdminsOnlyInvites'));
      }
      const codes = loadDemoInvites().sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return String(b.created_at).localeCompare(String(a.created_at));
      });
      return { codes, tableMissing: false };
    },

    async createInviteCode({ code = '', label = '', maxUses = '', expiresInDays = '' } = {}) {
      const current = getProfile();
      if (!isAdmin(current)) {
        throw new Error(t('store.superAdminsOnlyInvites'));
      }
      const check = validateInviteCodeCreateInput({ code, label, maxUses, expiresInDays });
      if (!check.valid) throw new Error(check.error);

      const finalCode = check.value.code || generateRandomInviteCode('MAVIS');
      const invites = loadDemoInvites();
      if (invites.some((c) => c.code === finalCode)) {
        throw new Error(t('store.inviteCodeDuplicate'));
      }

      const record = sanitizeInviteCodeRecord({
        id: `demo-invite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: finalCode,
        label: check.value.label || '',
        max_uses: check.value.maxUses,
        uses_count: 0,
        expires_at: check.value.expiresInDays
          ? new Date(Date.now() + check.value.expiresInDays * 86400000).toISOString()
          : null,
        is_active: true,
        created_by: current.id,
        created_by_name: current.username,
        created_at: new Date().toISOString(),
        revoked_at: null,
      });
      invites.unshift(record);
      saveDemoInvites(invites);
      return record;
    },

    async setInviteCodeActive(id, isActive) {
      const current = getProfile();
      if (!isAdmin(current)) {
        throw new Error(t('store.superAdminsOnlyInvites'));
      }
      const invites = loadDemoInvites();
      const idx = invites.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error(t('auth.inviteCodeInvalid'));
      const active = Boolean(isActive);
      invites[idx] = {
        ...invites[idx],
        is_active: active,
        revoked_at: active ? null : new Date().toISOString(),
      };
      saveDemoInvites(invites);
      return invites[idx];
    },

    async deleteInviteCode(id) {
      const current = getProfile();
      if (!isAdmin(current)) {
        throw new Error(t('store.superAdminsOnlyInvites'));
      }
      const next = loadDemoInvites().filter((c) => c.id !== id);
      saveDemoInvites(next);
    },

    async redeemInviteCode(code) {
      const current = getProfile();
      if (!current) throw new Error(t('store.accountSignInUsername'));
      if (current.is_blocked) throw new Error(t('banners.blockedTitle'));
      if (current.approved) return current;

      const check = validateInviteCodeFormat(code, { required: true });
      if (!check.valid) throw new Error(check.error);
      const cleanCode = normalizeInviteCode(check.value);

      const invites = loadDemoInvites();
      const idx = invites.findIndex((c) => c.code === cleanCode);
      if (idx === -1 || getInviteCodeStatus(invites[idx]) !== 'active') {
        throw new Error(t('auth.inviteCodeInvalid'));
      }
      invites[idx] = { ...invites[idx], uses_count: invites[idx].uses_count + 1 };
      saveDemoInvites(invites);

      const profiles = loadProfiles();
      const pIdx = profiles.findIndex((p) => p.id === current.id);
      if (pIdx === -1) throw new Error(t('store.accountProfileNotFound'));
      profiles[pIdx] = sanitizeProfileRecord({ ...profiles[pIdx], approved: true });
      saveProfiles(profiles);
      notifyAuth();
      return profiles[pIdx];
    },

    resetDemoData() {
      const seeded = SEED_MINIATURES.map(sanitizeMiniatureRecord);
      saveMiniatures(seeded);
      const defaultProfiles = DEFAULT_DEMO_PROFILES.map(sanitizeProfileRecord);
      saveProfiles(defaultProfiles);
      localStorage.removeItem(DEMO_FEEDBACK_KEY);
      localStorage.removeItem(DEMO_COLLECTIONS_KEY);
      localStorage.removeItem(DEMO_FOLLOWS_KEY);
      localStorage.removeItem(DEMO_LFG_KEY);
      localStorage.removeItem(DEMO_CONTESTS_KEY);
      localStorage.removeItem(DEMO_FORUM_KEY);
      localStorage.removeItem(DEMO_DMS_KEY);
      localStorage.removeItem(DEMO_INVITES_KEY);
      saveLoans(SEED_LOANS.map(sanitizeLoanRecord));
      localStorage.removeItem(DEMO_USER_KEY);
      notifyAuth();
      return seeded;
    },
  };
}
