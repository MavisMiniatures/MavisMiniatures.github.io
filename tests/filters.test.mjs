import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AI_FORBIDDEN_TAGS,
  CONFIG,
  CREATURE_TYPES,
  SIZES,
  SYSTEMS,
  isSupabaseConfigured,
} from '../js/config.js';
import { renderNotificationEmail } from '../scripts/notification-templates.mjs';
import {
  buildSupabaseRestHeaders,
  buildSupabaseRestUrl,
  buildTransactionalEmailRequest,
} from '../scripts/send-notifications.mjs';
import { SEED_LOANS, SEED_MINIATURES } from '../js/seed-data.js';
import {
  buildBorrowedQuantityMap,
  buildFilterSearch,
  buildInviteUrl,
  buildLoansStateFingerprint,
  buildModalSearch,
  buildSharedLibraryUrl,
  buildShareUrl,
  canContribute,
  canEditMiniature,
  canRequestBorrow,
  canUploadMiniatures,
  categorizeLoansForUser,
  collectDistinctTags,
  collectFacets,
  computeCollectionStats,
  containsEmoji,
  countMiniatureImages,
  countUnreadMessages,
  countUserUploadedImages,
  describeAvailability,
  displayNameFromUser,
  expandLocalizedSearchQuery,
  filterForumPosts,
  filterGameListings,
  filterMiniatures,
  filterProfilesByQuery,
  formatAiRateLimitMessage,
  formatCoarseLocation,
  formatModelInfoLinkLabel,
  generateRandomInviteCode,
  getDetailNavigationState,
  getEffectiveMiniatureLocation,
  getEmailConfirmationState,
  getImageNavigationState,
  getInviteCodeStatus,
  getMiniatureAvailability,
  getMiniatureImages,
  getPaginationRange,
  getPasswordResetEligibilityMessage,
  getRegisteredEmail,
  getUserRole,
  groupBorrowBagByOwner,
  isAdmin,
  isBlocked,
  isCommunityAdmin,
  isMiniatureOwner,
  isModerator,
  isMyMiniaturesFilterActive,
  isRealEmail,
  normalizeAdditionalImages,
  normalizeInviteCode,
  normalizeTag,
  normalizeTags,
  paginateItems,
  parseAuthCallbackParams,
  parseFilterParams,
  parseInviteCodeParam,
  parseModalRoute,
  partitionOwnerFacets,
  CONTEST_PHASE_DEFAULTS,
  getActivePaintingContest,
  getContestBannerState,
  getEffectiveContestPhase,
  parseSharedLibraryParams,
  resolveDetailArrowAction,
  sanitizeAiNameHint,
  sanitizeAiSuggestion,
  sanitizeAuthRedirectUrl,
  sanitizePostgrestSearchTerm,
  sortFeedbackItems,
  sortProfilesForAdmin,
  summarizeBorrowBag,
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
  validateLibraryInput,
  validateModelInfoUrl,
  validatePasswordChange,
  validateProfileDetailsInput,
  validateUsername,
} from '../js/filters.js';
import {
  buildStorageAvatarPath,
  buildStorageFeedbackImagePath,
  buildStorageImagePaths,
} from '../js/image-utils.js';
import { buildSentryEnvelope, parseSentryDsn, scrubUrlForTelemetry } from '../js/telemetry.js';
import { setLocale } from '../js/i18n.js';
import {
  createLocalFollowsAdapter,
  isMissingAdditionalImagesColumnError,
  isMissingFeedbackCommentsTableError,
  isMissingFollowsTableError,
  isMissingInviteCodesSchemaError,
  isMissingModelInfoUrlColumnError,
  normalizeServerStatsPayload,
  sanitizeContestRecord,
  sanitizeFeedbackCommentRecord,
  sanitizeFeedbackRecord,
  sanitizeInviteCodeRecord,
  sanitizeMiniatureRecord,
  sanitizePublicContributorRecord,
  sanitizeWinningMiniatureRecord,
} from '../js/stores/shared.js';

test('isSupabaseConfigured returns true with clean base Supabase URL and key', () => {
  assert.equal(isSupabaseConfigured(), true);
  assert.equal(CONFIG.SUPABASE_URL.includes('/rest/v1'), false);
});

test('normalizeTag cleans whitespace, casing, underscores, and special chars', () => {
  assert.equal(normalizeTag('  Boss_Fight! '), 'boss-fight');
  assert.equal(normalizeTag('CR1/2'), 'cr1/2');
  assert.equal(normalizeTag('---Painted   Mini---'), 'painted-mini');
  assert.equal(normalizeTag('   '), '');
  assert.equal(normalizeTag(null), '');
});

test('normalizeTags handles arrays and comma-separated strings with deduplication and sorting', () => {
  assert.deepEqual(normalizeTags(['Rogue', 'rogue', ' Tabaxi ', 'support_unit']), [
    'rogue',
    'support-unit',
    'tabaxi',
  ]);
  assert.deepEqual(normalizeTags('minion, Boss, minion, flying'), ['boss', 'flying', 'minion']);
  assert.deepEqual(normalizeTags(undefined), []);
});

test('usernameToEmail and displayNameFromUser convert simple usernames cleanly', () => {
  assert.equal(usernameToEmail('Mavis'), 'mavis@mavis.local');
  assert.equal(usernameToEmail('alex@example.com'), 'alex@example.com');
  assert.equal(usernameToEmail('   '), '');

  assert.equal(
    displayNameFromUser({ user_metadata: { display_name: 'Alex' }, email: 'alex@mavis.local' }),
    'Alex'
  );
  assert.equal(displayNameFromUser({ email: 'sarah@mavis.local' }), 'Sarah');
  assert.equal(displayNameFromUser(null), 'Adventurer');
});

test('SEED_MINIATURES contains all 8 valid miniatures with normalized tags', () => {
  assert.equal(SEED_MINIATURES.length, 8);
  for (const mini of SEED_MINIATURES) {
    assert.ok(mini.id, 'id is required');
    assert.ok(mini.name, 'name is required');
    assert.ok(mini.owner, 'owner is required');
    assert.ok(mini.image_url, 'image_url is required');
    assert.ok(mini.quantity >= 1, 'quantity must be >= 1');
    assert.deepEqual(mini.tags, normalizeTags(mini.tags));
  }
});

const SAMPLE_SET = [
  ...SEED_MINIATURES,
  {
    id: 'extra-1',
    name: 'Red Dragon Wyrmling',
    owner: 'Alex',
    creature_type: 'Dragon',
    size: 'Medium',
    subtitle: 'Medium dragon',
    quantity: 2,
    tags: ['boss', 'flying', 'painted'],
    notes: 'Stored in red box',
    image_url: 'https://example.com/dragon.png',
    created_at: '2025-02-10T12:00:00.000Z',
  },
  {
    id: 'extra-2',
    name: 'Skeleton Warrior',
    owner: 'Sarah',
    creature_type: 'Undead',
    size: 'Medium',
    subtitle: 'Medium undead',
    quantity: 4,
    tags: ['minion', 'painted'],
    notes: 'Boneyards set',
    image_url: 'https://example.com/skeleton.png',
    created_at: '2025-03-01T12:00:00.000Z',
  },
];

test('collectFacets computes sorted counts for owners, tags, types, and sizes', () => {
  const facets = collectFacets(SAMPLE_SET);
  assert.deepEqual(facets.owners, [
    { value: 'Alex', count: 1 },
    { value: 'Mavis', count: 8 },
    { value: 'Sarah', count: 1 },
  ]);
  const minionTag = facets.tags.find((t) => t.value === 'minion');
  assert.deepEqual(minionTag, { value: 'minion', count: 3 });
  const paintedTag = facets.tags.find((t) => t.value === 'painted');
  assert.deepEqual(paintedTag, { value: 'painted', count: 2 });
});

test('filterMiniatures filters by query, owners, type, size, and tags (AND vs OR)', () => {
  // Query matches notes and tags as well as name
  const boxMatches = filterMiniatures(SAMPLE_SET, { query: 'red box' });
  assert.deepEqual(
    boxMatches.map((m) => m.name),
    ['Red Dragon Wyrmling']
  );

  // Multi-owner OR filter
  const multiOwner = filterMiniatures(SAMPLE_SET, { owners: ['alex', 'sarah'] });
  assert.deepEqual(
    multiOwner.map((m) => m.name),
    ['Red Dragon Wyrmling', 'Skeleton Warrior']
  );

  // Creature type + size
  const smallHumanoids = filterMiniatures(SAMPLE_SET, {
    creatureType: 'Humanoid',
    size: 'Small',
  });
  assert.deepEqual(
    smallHumanoids.map((m) => m.name),
    ['Goblin', 'Kobold']
  );

  // Multi-tag AND mode
  const flyingAndPainted = filterMiniatures(SAMPLE_SET, {
    tags: ['flying', 'painted'],
    tagMode: 'and',
  });
  assert.deepEqual(
    flyingAndPainted.map((m) => m.name),
    ['Red Dragon Wyrmling']
  );

  // Multi-tag OR mode
  const flyingOrPainted = filterMiniatures(SAMPLE_SET, {
    tags: ['flying', 'painted'],
    tagMode: 'or',
  });
  assert.deepEqual(
    flyingOrPainted.map((m) => m.name),
    ['Banana Warriors', 'Red Dragon Wyrmling', 'Skeleton Warrior']
  );
});

test('filterMiniatures supports all 4 sort orders without mutating input', () => {
  const snapshot = SAMPLE_SET.map((m) => m.id);

  const desc = filterMiniatures(SAMPLE_SET, { sortBy: 'name-desc' });
  assert.equal(desc[0].name, 'Skeleton Warrior');
  assert.equal(desc[desc.length - 1].name, 'Banana Warriors');

  const newest = filterMiniatures(SAMPLE_SET, { sortBy: 'newest' });
  assert.equal(newest[0].name, 'Skeleton Warrior');
  assert.equal(newest[1].name, 'Red Dragon Wyrmling');

  const byOwner = filterMiniatures(SAMPLE_SET, { sortBy: 'owner' });
  assert.equal(byOwner[0].owner, 'Alex');
  assert.equal(byOwner[byOwner.length - 1].owner, 'Sarah');

  assert.deepEqual(
    SAMPLE_SET.map((m) => m.id),
    snapshot
  );
});

test('canContribute and isAdmin check approval and admin flags safely', () => {
  assert.equal(canContribute(null), false);
  assert.equal(canContribute({ approved: false, is_admin: true }), false);
  assert.equal(canContribute({ approved: true, is_admin: false }), true);

  assert.equal(isAdmin(undefined), false);
  assert.equal(isAdmin({ approved: true, is_admin: false }), false);
  assert.equal(isAdmin({ approved: true, is_admin: true }), true);
});

test('sortProfilesForAdmin places pending newest first, then admins, then approved alphabetically without mutating input', () => {
  const input = [
    {
      id: '1',
      username: 'Zara',
      approved: true,
      is_admin: false,
      created_at: '2025-01-01T00:00:00Z',
    },
    {
      id: '2',
      username: 'Alex',
      approved: false,
      is_admin: false,
      created_at: '2025-01-02T00:00:00Z',
    },
    {
      id: '3',
      username: 'Mavis',
      approved: true,
      is_admin: true,
      created_at: '2025-01-01T00:00:00Z',
    },
    {
      id: '4',
      username: 'Bella',
      approved: false,
      is_admin: false,
      created_at: '2025-01-05T00:00:00Z',
    },
    {
      id: '5',
      username: 'Chris',
      approved: true,
      is_admin: false,
      created_at: '2025-01-03T00:00:00Z',
    },
  ];
  const snapshot = input.map((p) => p.id);

  const sorted = sortProfilesForAdmin(input);
  assert.deepEqual(
    sorted.map((p) => p.username),
    ['Bella', 'Alex', 'Mavis', 'Chris', 'Zara']
  );
  assert.deepEqual(
    input.map((p) => p.id),
    snapshot
  );
});

test('SEED_LOANS is valid', () => {
  assert.equal(SEED_LOANS.length, 1);
  assert.equal(SEED_LOANS[0].status, 'pending');
});

test('canEditMiniature enforces owner-only editing with admin override', () => {
  const alexMini = { id: 'm1', owner: 'Alex', created_by: 'uid-alex' };
  const legacyMavisMini = { id: 'm2', owner: 'Mavis', created_by: null };
  const adminProfile = { id: 'uid-admin', username: 'Marc', approved: true, is_admin: true };
  const alexProfile = { id: 'uid-alex', username: 'Alex', approved: true, is_admin: false };
  const alexCaseProfile = { id: 'uid-other', username: 'alex', approved: true, is_admin: false };
  const sarahProfile = { id: 'uid-sarah', username: 'Sarah', approved: true, is_admin: false };
  const pendingAlex = { id: 'uid-alex', username: 'Alex', approved: false, is_admin: false };

  assert.equal(canEditMiniature(alexMini, null), false);
  assert.equal(canEditMiniature(null, adminProfile), false);
  assert.equal(canEditMiniature(alexMini, pendingAlex), false);
  assert.equal(canEditMiniature(alexMini, adminProfile), true);
  assert.equal(canEditMiniature(legacyMavisMini, adminProfile), true);
  assert.equal(canEditMiniature(alexMini, alexProfile), true);
  assert.equal(canEditMiniature(alexMini, alexCaseProfile), true);
  assert.equal(canEditMiniature(alexMini, sarahProfile), false);
  assert.equal(canEditMiniature(legacyMavisMini, sarahProfile), false);
});

test('validateFeedbackSubmission validates category, summary length, and details length', () => {
  assert.deepEqual(
    validateFeedbackSubmission({
      category: 'bug',
      title: '  Camera broken  ',
      description: '  The mobile camera button does not open on Safari iOS.  ',
    }),
    {
      valid: true,
      category: 'bug',
      title: 'Camera broken',
      description: 'The mobile camera button does not open on Safari iOS.',
      error: '',
    }
  );
  assert.equal(
    validateFeedbackSubmission({
      category: 'feature',
      title: 'Filter by base size',
      description: 'Would love a quick filter for 25mm/32mm/50mm bases.',
    }).valid,
    true
  );
  assert.equal(
    validateFeedbackSubmission({
      category: 'other',
      title: 'Valid title',
      description: 'Valid description text.',
    }).valid,
    false
  );
  assert.equal(
    validateFeedbackSubmission({
      category: 'bug',
      title: 'Hi',
      description: 'Valid description text.',
    }).valid,
    false
  );
  assert.equal(
    validateFeedbackSubmission({
      category: 'bug',
      title: 'A'.repeat(121),
      description: 'Valid description text.',
    }).valid,
    false
  );
  assert.equal(
    validateFeedbackSubmission({
      category: 'feature',
      title: 'Short body',
      description: 'Too short',
    }).valid,
    false
  );
});

test('getMiniatureAvailability computes available, partial, borrowed, display-only, and pending counts', () => {
  const goblins = { id: 'm1', quantity: 6, lendable: true };
  const dragon = { id: 'm2', quantity: 1, lendable: true };
  const showcase = { id: 'm3', quantity: 2, lendable: false };

  const loans = [
    { id: 'l1', miniature_id: 'm1', quantity: 2, status: 'active', borrower_name: 'Alex' },
    { id: 'l2', miniature_id: 'm1', quantity: 1, status: 'pending', borrower_name: 'Sarah' },
    { id: 'l3', miniature_id: 'm1', quantity: 4, status: 'returned', borrower_name: 'Bob' },
    { id: 'l4', miniature_id: 'm2', quantity: 1, status: 'active', borrower_name: 'Alex' },
  ];

  const a1 = getMiniatureAvailability(goblins, loans);
  assert.equal(a1.status, 'partial');
  assert.equal(a1.availableQty, 4);
  assert.equal(a1.borrowedQty, 2);
  assert.equal(a1.pendingCount, 1);

  const a2 = getMiniatureAvailability(dragon, loans);
  assert.equal(a2.status, 'borrowed');
  assert.equal(a2.availableQty, 0);

  const a3 = getMiniatureAvailability(showcase, loans);
  assert.equal(a3.status, 'not-lendable');
  assert.equal(a3.availableQty, 0);
});

test('filterMiniatures filters by availability (available, borrowed, display-only)', () => {
  const minis = [
    { id: 'm1', name: 'Goblin Squad', owner: 'Marc', quantity: 4, lendable: true, tags: [] },
    { id: 'm2', name: 'Red Dragon', owner: 'Marc', quantity: 1, lendable: true, tags: [] },
    { id: 'm3', name: 'Tiamat Statue', owner: 'Marc', quantity: 1, lendable: false, tags: [] },
  ];
  const loans = [
    { id: 'l1', miniature_id: 'm1', quantity: 1, status: 'active', borrower_name: 'Alex' },
    { id: 'l2', miniature_id: 'm2', quantity: 1, status: 'active', borrower_name: 'Alex' },
  ];

  assert.deepEqual(
    filterMiniatures(minis, { availability: 'available' }, loans).map((m) => m.id),
    ['m1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { availability: 'borrowed' }, loans).map((m) => m.id),
    ['m1', 'm2']
  );
  assert.deepEqual(
    filterMiniatures(minis, { availability: 'display-only' }, loans).map((m) => m.id),
    ['m3']
  );
});

test('categorizeLoansForUser separates incoming, lentOut, and myBorrows newest first', () => {
  const minis = new Map([
    ['m1', { id: 'm1', name: 'Goblin', owner: 'Alex', created_by: 'uid-alex' }],
    ['m2', { id: 'm2', name: 'Dragon', owner: 'Sarah', created_by: 'uid-sarah' }],
  ]);
  const alexProfile = { id: 'uid-alex', username: 'Alex', approved: true, is_admin: false };

  const loans = [
    {
      id: 'l1',
      miniature_id: 'm1',
      borrower_id: 'uid-sarah',
      borrower_name: 'Sarah',
      status: 'pending',
      created_at: '2025-01-01T00:00:00Z',
    },
    {
      id: 'l2',
      miniature_id: 'm1',
      borrower_id: 'uid-bob',
      borrower_name: 'Bob',
      status: 'active',
      created_at: '2025-01-02T00:00:00Z',
    },
    {
      id: 'l3',
      miniature_id: 'm2',
      borrower_id: 'uid-alex',
      borrower_name: 'Alex',
      status: 'pending',
      created_at: '2025-01-03T00:00:00Z',
    },
    {
      id: 'l4',
      miniature_id: 'm2',
      borrower_id: null,
      borrower_name: 'alex',
      status: 'active',
      created_at: '2025-01-04T00:00:00Z',
    },
    {
      id: 'l5',
      miniature_id: 'm2',
      borrower_id: 'uid-alex',
      borrower_name: 'Alex',
      status: 'returned',
      created_at: '2025-01-05T00:00:00Z',
    },
  ];

  const cat = categorizeLoansForUser(loans, minis, alexProfile);
  assert.deepEqual(
    cat.incoming.map((l) => l.id),
    ['l1']
  );
  assert.deepEqual(
    cat.lentOut.map((l) => l.id),
    ['l2']
  );
  assert.deepEqual(
    cat.myBorrows.map((l) => l.id),
    ['l4', 'l3']
  );
});

test('getDetailNavigationState computes prev/next and stops at ends', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  const first = getDetailNavigationState(list, 'a');
  assert.equal(first.index, 0);
  assert.equal(first.total, 3);
  assert.equal(first.hasPrev, false);
  assert.equal(first.hasNext, true);
  assert.equal(first.prev, null);
  assert.equal(first.next?.id, 'b');

  const middle = getDetailNavigationState(list, 'b');
  assert.equal(middle.index, 1);
  assert.equal(middle.hasPrev, true);
  assert.equal(middle.hasNext, true);
  assert.equal(middle.prev?.id, 'a');
  assert.equal(middle.next?.id, 'c');

  const last = getDetailNavigationState(list, 'c');
  assert.equal(last.index, 2);
  assert.equal(last.hasPrev, true);
  assert.equal(last.hasNext, false);
  assert.equal(last.prev?.id, 'b');
  assert.equal(last.next, null);

  const single = getDetailNavigationState([{ id: 'only' }], 'only');
  assert.deepEqual(single, {
    index: 0,
    total: 1,
    hasPrev: false,
    hasNext: false,
    prev: null,
    next: null,
  });

  const missing = getDetailNavigationState(list, 'nope');
  assert.equal(missing.index, -1);
  assert.equal(missing.hasPrev, false);
  assert.equal(missing.hasNext, false);

  const empty = getDetailNavigationState([], 'a');
  assert.equal(empty.index, -1);
  assert.equal(empty.total, 0);
});

test('parseModalRoute parses mini, faq (with valid tabs), loans (with valid tabs), users, and none', () => {
  assert.deepEqual(parseModalRoute('?mini=abc-123'), { type: 'mini', id: 'abc-123' });
  assert.deepEqual(parseModalRoute('?mini=abc-123&modal=faq'), {
    type: 'mini',
    id: 'abc-123',
  });
  assert.deepEqual(parseModalRoute('?modal=faq'), { type: 'faq', tab: null });
  assert.deepEqual(parseModalRoute('?modal=faq&tab=disclaimer'), {
    type: 'faq',
    tab: 'disclaimer',
  });
  assert.deepEqual(parseModalRoute('?modal=faq&tab=feedback'), {
    type: 'faq',
    tab: 'feedback',
  });
  assert.deepEqual(parseModalRoute('?modal=faq&tab=invalid'), {
    type: 'faq',
    tab: null,
  });
  assert.deepEqual(parseModalRoute('?modal=loans&tab=lent'), {
    type: 'loans',
    tab: 'lent',
  });
  assert.deepEqual(parseModalRoute('?modal=loans&tab=bag'), {
    type: 'loans',
    tab: 'bag',
  });
  assert.deepEqual(parseModalRoute('?modal=loans&tab=invalid'), {
    type: 'loans',
    tab: null,
  });
  assert.deepEqual(parseModalRoute('?modal=users'), { type: 'users' });
  assert.deepEqual(parseModalRoute('?modal=unknown'), { type: 'none' });
  assert.deepEqual(parseModalRoute(''), { type: 'none' });
});

test('buildModalSearch updates modal params while preserving unrelated query params', () => {
  assert.equal(
    buildModalSearch('?foo=bar&modal=faq&tab=feedback', { type: 'mini', id: 'm1' }),
    '?foo=bar&mini=m1'
  );
  assert.equal(buildModalSearch('?foo=bar&mini=m1', { type: 'faq' }), '?foo=bar&modal=faq');
  assert.equal(
    buildModalSearch('?foo=bar&mini=m1', { type: 'faq', tab: 'faq' }),
    '?foo=bar&modal=faq'
  );
  assert.equal(
    buildModalSearch('?foo=bar&mini=m1', { type: 'faq', tab: 'disclaimer' }),
    '?foo=bar&modal=faq&tab=disclaimer'
  );
  assert.equal(
    buildModalSearch('?foo=bar', { type: 'loans', tab: 'mine' }),
    '?foo=bar&modal=loans&tab=mine'
  );
  assert.equal(buildModalSearch('', { type: 'loans', tab: 'bag' }), '?modal=loans&tab=bag');
  assert.equal(buildModalSearch('?foo=bar&modal=loans&tab=mine', null), '?foo=bar');
  assert.equal(buildModalSearch('?mini=m1', { type: 'none' }), '');
});

test('buildShareUrl produces clean canonical deep links without unrelated params', () => {
  assert.equal(
    buildShareUrl('https://mavis.example', '/compendium/', {
      type: 'mini',
      id: 'goblin-1',
    }),
    'https://mavis.example/compendium/?mini=goblin-1'
  );
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'faq', tab: 'feedback' }),
    'https://mavis.example/?modal=faq&tab=feedback'
  );
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'loans', tab: 'lent' }),
    'https://mavis.example/?modal=loans&tab=lent'
  );
});

test('CONFIG.PAGE_SIZE defaults to 100 miniatures per page', () => {
  assert.equal(CONFIG.PAGE_SIZE, 100);
});

test('paginateItems slices items, computes bounds, clamps pages, and preserves input', () => {
  const empty = paginateItems([], 1, 100);
  assert.deepEqual(empty, {
    items: [],
    currentPage: 1,
    totalPages: 1,
    pageSize: 100,
    totalItems: 0,
    startItem: 0,
    endItem: 0,
    hasPrev: false,
    hasNext: false,
  });

  const makeItems = (n) => Array.from({ length: n }, (_, i) => ({ id: `m-${i + 1}` }));

  const list65 = makeItems(65);
  const p65 = paginateItems(list65, 1, 100);
  assert.equal(p65.items.length, 65);
  assert.equal(p65.totalPages, 1);
  assert.equal(p65.startItem, 1);
  assert.equal(p65.endItem, 65);
  assert.equal(p65.hasPrev, false);
  assert.equal(p65.hasNext, false);

  const list100 = makeItems(100);
  const p100 = paginateItems(list100, 1, 100);
  assert.equal(p100.items.length, 100);
  assert.equal(p100.totalPages, 1);
  assert.equal(p100.hasNext, false);

  const list101 = makeItems(101);
  const p101Page1 = paginateItems(list101, 1, 100);
  assert.equal(p101Page1.items.length, 100);
  assert.equal(p101Page1.totalPages, 2);
  assert.equal(p101Page1.startItem, 1);
  assert.equal(p101Page1.endItem, 100);
  assert.equal(p101Page1.hasPrev, false);
  assert.equal(p101Page1.hasNext, true);

  const p101Page2 = paginateItems(list101, 2, 100);
  assert.equal(p101Page2.items.length, 1);
  assert.equal(p101Page2.items[0].id, 'm-101');
  assert.equal(p101Page2.startItem, 101);
  assert.equal(p101Page2.endItem, 101);
  assert.equal(p101Page2.hasPrev, true);
  assert.equal(p101Page2.hasNext, false);

  const list250 = makeItems(250);
  const snapshot = list250.map((m) => m.id);
  const p250Page3 = paginateItems(list250, 3, 100);
  assert.equal(p250Page3.items.length, 50);
  assert.equal(p250Page3.totalPages, 3);
  assert.equal(p250Page3.startItem, 201);
  assert.equal(p250Page3.endItem, 250);

  // Page clamping for out-of-range or invalid page values
  assert.equal(paginateItems(list250, 0, 100).currentPage, 1);
  assert.equal(paginateItems(list250, -2, 100).currentPage, 1);
  assert.equal(paginateItems(list250, 99, 100).currentPage, 3);
  assert.equal(paginateItems(list250, 'bad', 100).currentPage, 1);
  assert.deepEqual(
    list250.map((m) => m.id),
    snapshot
  );
});

test('getPaginationRange builds full ranges and ellipsis ranges cleanly', () => {
  assert.deepEqual(getPaginationRange(1, 1), [1]);
  assert.deepEqual(getPaginationRange(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getPaginationRange(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(getPaginationRange(1, 12), [1, 2, 3, 4, '...', 12]);
  assert.deepEqual(getPaginationRange(6, 12), [1, '...', 5, 6, 7, '...', 12]);
  assert.deepEqual(getPaginationRange(12, 12), [1, '...', 9, 10, 11, 12]);
});

test('getDetailNavigationState restricts modal navigation to the current page items', () => {
  const list150 = Array.from({ length: 150 }, (_, i) => ({ id: `m-${i + 1}` }));

  const page1 = paginateItems(list150, 1, CONFIG.PAGE_SIZE);
  const lastOnPage1 = getDetailNavigationState(page1.items, 'm-100');
  assert.equal(lastOnPage1.index, 99);
  assert.equal(lastOnPage1.total, 100);
  assert.equal(lastOnPage1.hasPrev, true);
  assert.equal(lastOnPage1.prev?.id, 'm-99');
  assert.equal(lastOnPage1.hasNext, false);
  assert.equal(lastOnPage1.next, null);

  const page2 = paginateItems(list150, 2, CONFIG.PAGE_SIZE);
  const firstOnPage2 = getDetailNavigationState(page2.items, 'm-101');
  assert.equal(firstOnPage2.index, 0);
  assert.equal(firstOnPage2.total, 50);
  assert.equal(firstOnPage2.hasPrev, false);
  assert.equal(firstOnPage2.prev, null);
  assert.equal(firstOnPage2.hasNext, true);
  assert.equal(firstOnPage2.next?.id, 'm-102');
});

test('CREATURE_TYPES separates Terrain and Other and filterMiniatures filters each independently', () => {
  assert.equal(CREATURE_TYPES.includes('Terrain'), true);
  assert.equal(CREATURE_TYPES.includes('Other'), true);
  assert.equal(CREATURE_TYPES.includes('Terrain / Other'), false);

  const terrainAndOtherSet = [
    { id: 't1', name: 'Stone Ruin', owner: 'Mavis', creature_type: 'Terrain', tags: [] },
    { id: 'o1', name: 'Treasure Chest', owner: 'Mavis', creature_type: 'Other', tags: [] },
    { id: 'h1', name: 'Goblin', owner: 'Mavis', creature_type: 'Humanoid', tags: [] },
  ];

  assert.deepEqual(
    filterMiniatures(terrainAndOtherSet, { creatureType: 'Terrain' }).map((m) => m.id),
    ['t1']
  );
  assert.deepEqual(
    filterMiniatures(terrainAndOtherSet, { creatureType: 'Other' }).map((m) => m.id),
    ['o1']
  );
});

test('buildBorrowedQuantityMap aggregates summary rows, active loans, and existing Maps', () => {
  const fromSummary = buildBorrowedQuantityMap([
    { miniature_id: 'm1', borrowed_quantity: 2 },
    { miniature_id: 'm1', borrowed_quantity: 1 },
    { miniature_id: 'm2', borrowed_quantity: 0 },
  ]);
  assert.equal(fromSummary.get('m1'), 3);
  assert.equal(fromSummary.has('m2'), false);

  const fromLoans = buildBorrowedQuantityMap([
    { miniature_id: 'm1', status: 'active', quantity: 2 },
    { miniature_id: 'm1', status: 'pending', quantity: 1 },
    { miniature_id: 'm2', status: 'returned', quantity: 1 },
    { miniature_id: 'm3', status: 'declined', quantity: 1 },
    { miniature_id: 'm4', status: 'cancelled', quantity: 1 },
    { miniature_id: 'm5', status: 'active', quantity: 1 },
  ]);
  assert.equal(fromLoans.get('m1'), 2);
  assert.equal(fromLoans.has('m2'), false);
  assert.equal(fromLoans.has('m3'), false);
  assert.equal(fromLoans.has('m4'), false);
  assert.equal(fromLoans.get('m5'), 1);

  const cloned = buildBorrowedQuantityMap(fromLoans);
  assert.equal(cloned.get('m1'), 2);
  assert.equal(cloned.get('m5'), 1);
  assert.notEqual(cloned, fromLoans);
});

test('getMiniatureAvailability and filterMiniatures work with Map and summary rows without borrower data', () => {
  const minis = [
    { id: 'm1', name: 'Goblin Squad', owner: 'Mavis', quantity: 4, lendable: true, tags: [] },
    { id: 'm2', name: 'Red Dragon', owner: 'Mavis', quantity: 1, lendable: true, tags: [] },
    { id: 'm3', name: 'Tiamat Statue', owner: 'Mavis', quantity: 1, lendable: false, tags: [] },
  ];
  const summaryRows = [
    { miniature_id: 'm1', borrowed_quantity: 2 },
    { miniature_id: 'm2', borrowed_quantity: 1 },
  ];
  const availMap = buildBorrowedQuantityMap(summaryRows);

  for (const source of [availMap, summaryRows]) {
    const a1 = getMiniatureAvailability(minis[0], source);
    assert.equal(a1.status, 'partial');
    assert.equal(a1.availableQty, 2);
    assert.equal(a1.borrowedQty, 2);
    assert.deepEqual(a1.activeLoans, []);

    const a2 = getMiniatureAvailability(minis[1], source);
    assert.equal(a2.status, 'borrowed');
    assert.equal(a2.availableQty, 0);

    assert.deepEqual(
      filterMiniatures(minis, { availability: 'available' }, source).map((m) => m.id),
      ['m1']
    );
    assert.deepEqual(
      filterMiniatures(minis, { availability: 'borrowed' }, source).map((m) => m.id),
      ['m1', 'm2']
    );
    assert.deepEqual(
      filterMiniatures(minis, { availability: 'display-only' }, source).map((m) => m.id),
      ['m3']
    );
  }
});

test('describeAvailability shows status labels without exposing borrower names', () => {
  assert.deepEqual(describeAvailability({ lendable: false, status: 'not-lendable', total: 1 }), {
    text: 'Display Only',
    cls: 'not-lendable',
  });

  const singleBorrowed = describeAvailability({
    lendable: true,
    status: 'borrowed',
    total: 1,
    availableQty: 0,
    activeLoans: [{ borrower_name: 'SecretBorrower' }],
  });
  assert.deepEqual(singleBorrowed, { text: 'Borrowed', cls: 'borrowed' });
  assert.equal(singleBorrowed.text.includes('SecretBorrower'), false);

  const multiBorrowed = describeAvailability({
    lendable: true,
    status: 'borrowed',
    total: 3,
    availableQty: 0,
    activeLoans: [{ borrower_name: 'SecretBorrower' }],
  });
  assert.deepEqual(multiBorrowed, { text: 'All Lent Out', cls: 'borrowed' });
  assert.equal(multiBorrowed.text.includes('SecretBorrower'), false);

  assert.deepEqual(
    describeAvailability({ lendable: true, status: 'partial', total: 4, availableQty: 2 }),
    { text: '2/4 Available', cls: 'partial' }
  );
  assert.deepEqual(
    describeAvailability({ lendable: true, status: 'available', total: 1, availableQty: 1 }),
    { text: 'Available', cls: 'available' }
  );
  assert.deepEqual(
    describeAvailability({ lendable: true, status: 'available', total: 4, availableQty: 4 }),
    { text: '4 Available', cls: 'available' }
  );
});

test('isMiniatureOwner identifies owners and distinguishes admin-uploaded minis for other owners', () => {
  const adminProfile = { id: 'uid-admin', username: 'Mavis', approved: true, is_admin: true };
  const alexProfile = { id: 'uid-alex', username: 'Alex', approved: true, is_admin: false };

  const adminOwnMini = { id: 'm1', owner: 'mavis', created_by: 'uid-admin' };
  const alexMini = { id: 'm2', owner: 'Alex', created_by: 'uid-alex' };
  const adminUploadedForAlex = { id: 'm3', owner: 'Alex', created_by: 'uid-admin' };
  const blankOwnerAdminMini = { id: 'm4', owner: '', created_by: 'uid-admin' };
  const alexCreatedWithDiffOwner = { id: 'm5', owner: 'Sarah', created_by: 'uid-alex' };

  assert.equal(isMiniatureOwner(null, adminProfile), false);
  assert.equal(isMiniatureOwner(adminOwnMini, null), false);

  assert.equal(isMiniatureOwner(adminOwnMini, adminProfile), true);
  assert.equal(isMiniatureOwner(alexMini, adminProfile), false);
  assert.equal(isMiniatureOwner(adminUploadedForAlex, adminProfile), false);
  assert.equal(isMiniatureOwner(blankOwnerAdminMini, adminProfile), true);

  assert.equal(isMiniatureOwner(alexMini, alexProfile), true);
  assert.equal(isMiniatureOwner(adminUploadedForAlex, alexProfile), true);
  assert.equal(isMiniatureOwner(alexCreatedWithDiffOwner, alexProfile), true);
  assert.equal(isMiniatureOwner(adminOwnMini, alexProfile), false);
});

test('canRequestBorrow allows approved admins on other owners lendable available minis', () => {
  const adminProfile = { id: 'uid-admin', username: 'Mavis', approved: true, is_admin: true };
  const unapprovedAdmin = { id: 'uid-admin', username: 'Mavis', approved: false, is_admin: true };
  const alexProfile = { id: 'uid-alex', username: 'Alex', approved: true, is_admin: false };

  const alexMini = { id: 'm1', owner: 'Alex', created_by: 'uid-alex', lendable: true, quantity: 2 };
  const mavisMini = {
    id: 'm2',
    owner: 'Mavis',
    created_by: 'uid-admin',
    lendable: true,
    quantity: 2,
  };
  const adminUploadedForAlex = {
    id: 'm3',
    owner: 'Alex',
    created_by: 'uid-admin',
    lendable: true,
    quantity: 1,
  };

  const availAvailable = { lendable: true, availableQty: 1 };
  const availNone = { lendable: true, availableQty: 0 };
  const availDisplayOnly = { lendable: false, availableQty: 0 };

  // Admin can both manage and request to borrow another owner's lendable available mini
  assert.equal(canEditMiniature(alexMini, adminProfile), true);
  assert.equal(canRequestBorrow(alexMini, adminProfile, availAvailable), true);
  assert.equal(canRequestBorrow(adminUploadedForAlex, adminProfile, availAvailable), true);

  // Admin cannot request to borrow their own mini, display-only, unavailable, unapproved, or signed out
  assert.equal(canRequestBorrow(mavisMini, adminProfile, availAvailable), false);
  assert.equal(canRequestBorrow(alexMini, adminProfile, availNone), false);
  assert.equal(canRequestBorrow(alexMini, adminProfile, availDisplayOnly), false);
  assert.equal(canRequestBorrow(alexMini, unapprovedAdmin, availAvailable), false);
  assert.equal(canRequestBorrow(alexMini, null, availAvailable), false);

  // Regular approved contributor behavior preserved
  assert.equal(canRequestBorrow(mavisMini, alexProfile, availAvailable), true);
  assert.equal(canRequestBorrow(alexMini, alexProfile, availAvailable), false);
});

test('categorizeLoansForUser keeps admin own borrows out of incoming and lentOut', () => {
  const minis = new Map([
    ['m1', { id: 'm1', name: 'Goblin', owner: 'Alex', created_by: 'uid-alex' }],
    ['m2', { id: 'm2', name: 'Dragon', owner: 'Mavis', created_by: 'uid-admin' }],
  ]);
  const adminProfile = { id: 'uid-admin', username: 'Mavis', approved: true, is_admin: true };

  const loans = [
    // Admin's own pending request on Alex's mini -> myBorrows only
    {
      id: 'l1',
      miniature_id: 'm1',
      borrower_id: 'uid-admin',
      borrower_name: 'Mavis',
      status: 'pending',
      created_at: '2025-01-01T00:00:00Z',
    },
    // Admin's own active borrow by name (logged hand-off) on Alex's mini -> myBorrows only
    {
      id: 'l2',
      miniature_id: 'm1',
      borrower_id: null,
      borrower_name: 'mavis',
      status: 'active',
      created_at: '2025-01-02T00:00:00Z',
    },
    // Third-party pending request on Alex's mini -> admin incoming
    {
      id: 'l3',
      miniature_id: 'm1',
      borrower_id: 'uid-sarah',
      borrower_name: 'Sarah',
      status: 'pending',
      created_at: '2025-01-03T00:00:00Z',
    },
    // Third-party active loan on Mavis's mini -> admin lentOut
    {
      id: 'l4',
      miniature_id: 'm2',
      borrower_id: 'uid-bob',
      borrower_name: 'Bob',
      status: 'active',
      created_at: '2025-01-04T00:00:00Z',
    },
  ];

  const cat = categorizeLoansForUser(loans, minis, adminProfile);
  assert.deepEqual(
    cat.incoming.map((l) => l.id),
    ['l3']
  );
  assert.deepEqual(
    cat.lentOut.map((l) => l.id),
    ['l4']
  );
  assert.deepEqual(
    cat.myBorrows.map((l) => l.id),
    ['l2', 'l1']
  );
});

test('validateUsername trims valid names and rejects short, long, @, or control characters', () => {
  assert.deepEqual(validateUsername('  Mavis  '), {
    valid: true,
    value: 'Mavis',
    error: '',
  });
  assert.equal(validateUsername('A').valid, false);
  assert.equal(validateUsername('x'.repeat(41)).valid, false);
  assert.equal(validateUsername('mavis@home').valid, false);
  assert.equal(validateUsername('bad\nname').valid, false);
});

test('validateContactEmail validates format and rejects synthetic mavis.local emails', () => {
  assert.deepEqual(validateContactEmail('  Mavis@Example.COM  '), {
    valid: true,
    value: 'mavis@example.com',
    error: '',
  });
  assert.equal(validateContactEmail('').valid, false);
  assert.equal(validateContactEmail('not-an-email').valid, false);
  assert.equal(validateContactEmail('mavis@mavis.local').valid, false);
  assert.equal(validateContactEmail('mavis@MAVIS.LOCAL').valid, false);
});

test('validatePasswordChange enforces minimum length and matching confirmation', () => {
  assert.deepEqual(validatePasswordChange('secret123', 'secret123'), {
    valid: true,
    error: '',
  });
  assert.equal(validatePasswordChange('12345', '12345').valid, false);
  assert.equal(validatePasswordChange('secret123', 'secret124').valid, false);
});

test('getRegisteredEmail returns confirmed or real login email while ignoring synthetic domain', () => {
  assert.equal(getRegisteredEmail(null), '');
  assert.equal(getRegisteredEmail({ email: 'mavis@mavis.local' }), '');
  assert.equal(
    getRegisteredEmail({
      email: 'mavis@example.com',
      email_confirmed_at: '2026-12-04T12:00:00Z',
    }),
    'mavis@example.com'
  );
  assert.equal(getRegisteredEmail({ email: 'friend@example.com' }), 'friend@example.com');
});

test('parseModalRoute, buildModalSearch, and buildShareUrl support account modal route', () => {
  assert.deepEqual(parseModalRoute('?modal=account'), { type: 'account' });
  assert.equal(buildModalSearch('?foo=bar', { type: 'account' }), '?foo=bar&modal=account');
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'account' }),
    'https://mavis.example/?modal=account'
  );
});

test('isRealEmail validates email syntax and rejects synthetic local domain', () => {
  assert.equal(isRealEmail('mavis@example.com'), true);
  assert.equal(isRealEmail('  Friend@Gmail.COM  '), true);
  assert.equal(isRealEmail('alex@mavis.local'), false);
  assert.equal(isRealEmail('alex@MAVIS.LOCAL'), false);
  assert.equal(isRealEmail('not-an-email'), false);
  assert.equal(isRealEmail(''), false);
});

test('getEmailConfirmationState handles legacy, pending signup, confirmed, and pending email change', () => {
  assert.deepEqual(getEmailConfirmationState(null), {
    status: 'unregistered',
    confirmedEmail: '',
    pendingEmail: '',
    draftEmail: '',
    isEmailChange: false,
    canResetPassword: false,
    canReceiveNotifications: false,
  });

  // Legacy @mavis.local user without a confirmed email
  assert.deepEqual(
    getEmailConfirmationState({
      email: 'alex@mavis.local',
      email_confirmed_at: '2026-01-01T00:00:00Z',
      pending_email: null,
    }),
    {
      status: 'unregistered',
      confirmedEmail: '',
      pendingEmail: '',
      draftEmail: '',
      isEmailChange: false,
      canResetPassword: false,
      canReceiveNotifications: false,
    }
  );

  // Legacy @mavis.local user upgrading to a real email via pending_email
  assert.deepEqual(
    getEmailConfirmationState({
      email: 'marc@mavis.local',
      contact_email: null,
      email_confirmed_at: null,
      pending_email: 'marc@example.com',
    }),
    {
      status: 'pending',
      confirmedEmail: '',
      pendingEmail: 'marc@example.com',
      draftEmail: 'marc@example.com',
      isEmailChange: true,
      canResetPassword: false,
      canReceiveNotifications: false,
    }
  );

  // New signup with real email awaiting confirmation
  assert.deepEqual(
    getEmailConfirmationState({
      email: 'newfriend@example.com',
      contact_email: null,
      email_confirmed_at: null,
      pending_email: null,
    }),
    {
      status: 'pending',
      confirmedEmail: '',
      pendingEmail: 'newfriend@example.com',
      draftEmail: 'newfriend@example.com',
      isEmailChange: false,
      canResetPassword: false,
      canReceiveNotifications: false,
    }
  );

  // Confirmed user with no pending change
  assert.deepEqual(
    getEmailConfirmationState({
      email: 'mavis@example.com',
      contact_email: 'mavis@example.com',
      email_confirmed_at: '2026-12-04T12:00:00Z',
      pending_email: null,
    }),
    {
      status: 'confirmed',
      confirmedEmail: 'mavis@example.com',
      pendingEmail: '',
      draftEmail: 'mavis@example.com',
      isEmailChange: false,
      canResetPassword: true,
      canReceiveNotifications: true,
    }
  );

  // Confirmed user with pending email change stays eligible on old email until confirmed
  assert.deepEqual(
    getEmailConfirmationState({
      email: 'mavis@example.com',
      contact_email: 'mavis@example.com',
      email_confirmed_at: '2026-12-04T12:00:00Z',
      pending_email: 'newmavis@example.com',
    }),
    {
      status: 'pending',
      confirmedEmail: 'mavis@example.com',
      pendingEmail: 'newmavis@example.com',
      draftEmail: 'newmavis@example.com',
      isEmailChange: true,
      canResetPassword: true,
      canReceiveNotifications: true,
    }
  );
});

test('parseAuthCallbackParams extracts recovery, confirmation, info message, and error callbacks', () => {
  const recovery = parseAuthCallbackParams(
    '?auth=recovery&mini=123',
    '#access_token=abc&type=recovery'
  );
  assert.equal(recovery.isRecovery, true);
  assert.equal(recovery.isEmailConfirmation, false);
  assert.equal(recovery.hasInfoMessage, false);
  assert.equal(recovery.hasError, false);
  assert.equal(recovery.hasAuthParams, true);

  const confirmed = parseAuthCallbackParams(
    '?auth=email-confirmed',
    '#access_token=xyz&type=signup'
  );
  assert.equal(confirmed.isEmailConfirmation, true);
  assert.equal(confirmed.isRecovery, false);
  assert.equal(confirmed.hasInfoMessage, false);

  const emailChange = parseAuthCallbackParams('?code=abc', '#type=email_change');
  assert.equal(emailChange.isEmailConfirmation, true);

  const partialConfirm = parseAuthCallbackParams(
    '?auth=email-confirmed',
    '#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email'
  );
  assert.equal(partialConfirm.hasInfoMessage, true);
  assert.equal(
    partialConfirm.infoMessage,
    'Confirmation link accepted. Please proceed to confirm link sent to the other email'
  );
  assert.equal(partialConfirm.isEmailConfirmation, false);
  assert.equal(partialConfirm.hasAuthParams, true);

  const errored = parseAuthCallbackParams(
    '?auth=recovery',
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(errored.hasError, true);
  assert.equal(errored.isRecovery, false);
  assert.equal(errored.errorCode, 'otp_expired');
  assert.equal(errored.errorMessage, 'Email link is invalid or has expired');

  const clean = parseAuthCallbackParams('?mini=goblin-1', '');
  assert.equal(clean.hasAuthParams, false);
  assert.equal(clean.hasError, false);
  assert.equal(clean.hasInfoMessage, false);
});

test('getPasswordResetEligibilityMessage returns clear copy for unconfirmed and missing accounts', () => {
  assert.equal(getPasswordResetEligibilityMessage({ eligible: true, reason: 'ok' }), '');
  assert.match(
    getPasswordResetEligibilityMessage({ eligible: false, reason: 'unconfirmed' }),
    /confirm your email address/i
  );
  assert.match(
    getPasswordResetEligibilityMessage({ eligible: false, reason: 'not_found' }),
    /no account was found/i
  );
});

test('renderNotificationEmail renders all 6 notification templates and fallback cleanly', () => {
  const marc = { username: 'Marc' };
  const alex = { username: 'Alex' };

  const req = renderNotificationEmail(
    {
      event_type: 'borrow_requested',
      payload: {
        miniature_name: 'Red Dragon',
        borrower_name: 'Alex',
        quantity: 2,
        needed_by: '2026-12-10',
        note: 'For Friday session',
      },
    },
    marc
  );
  assert.equal(req.subject, 'Borrow request for Red Dragon');
  assert.match(req.text, /Hi Marc,/);
  assert.match(req.text, /Alex requested to borrow Red Dragon \(qty: 2\)\./);
  assert.match(req.text, /Needed by: 2026-12-10/);
  assert.match(req.text, /Note: For Friday session/);
  assert.match(req.text, /\?modal=loans&tab=incoming/);

  const approved = renderNotificationEmail(
    {
      event_type: 'borrow_approved',
      payload: { miniature_name: 'Red Dragon', owner_name: 'Marc', quantity: 2 },
    },
    alex
  );
  assert.equal(approved.subject, 'Borrow request approved: Red Dragon');
  assert.match(approved.text, /from Marc was approved!/);
  assert.match(approved.text, /\?modal=loans&tab=mine/);

  const declined = renderNotificationEmail(
    {
      event_type: 'borrow_declined',
      payload: { miniature_name: 'Red Dragon', owner_name: 'Marc', quantity: 1 },
    },
    alex
  );
  assert.equal(declined.subject, 'Borrow request declined: Red Dragon');
  assert.match(declined.text, /from Marc was declined\./);

  const returned = renderNotificationEmail(
    {
      event_type: 'borrow_returned',
      payload: { miniature_name: 'Red Dragon', quantity: 2 },
    },
    alex
  );
  assert.equal(returned.subject, 'Miniature marked returned: Red Dragon');
  assert.match(returned.text, /marked as returned\./);

  const acctApproved = renderNotificationEmail(
    { event_type: 'account_approved', payload: {} },
    alex
  );
  assert.equal(acctApproved.subject, "Your Mavis' Miniatures contributor access is approved!");
  assert.match(acctApproved.text, /Hi Alex,/);

  const adminReq = renderNotificationEmail(
    {
      event_type: 'admin_approval_request',
      payload: { applicant_name: 'Sam', applicant_email: 'sam@example.com' },
    },
    marc
  );
  assert.equal(adminReq.subject, 'New contributor awaiting approval: Sam');
  assert.match(adminReq.text, /Sam \(sam@example\.com\) confirmed their email/);
  assert.match(adminReq.text, /\?modal=users/);

  const feedbackBug = renderNotificationEmail(
    {
      event_type: 'feedback_submitted',
      payload: {
        category: 'bug',
        title: 'Safari camera crash <test>',
        author_name: 'Alex',
        description: 'Tap Take Photo and it closes immediately.',
        page_url: 'https://mavisminiatures.github.io/',
        image_url: 'https://example.com/shots/bug.png?a=1&b=<2>',
      },
    },
    marc
  );
  assert.equal(feedbackBug.subject, '[Bug Report] Safari camera crash <test>');
  assert.match(feedbackBug.text, /Alex submitted a new bug report:/);
  assert.match(feedbackBug.text, /Screenshot: https:\/\/example\.com\/shots\/bug\.png\?a=1&b=<2>/);
  assert.match(feedbackBug.text, /\?modal=faq&tab=feedback/);
  assert.match(feedbackBug.html, /Safari camera crash &lt;test&gt;/);
  assert.match(
    feedbackBug.html,
    /Screenshot:<\/td><td[^>]*>https:\/\/example\.com\/shots\/bug\.png\?a=1&amp;b=&lt;2&gt;<\/td>/
  );
  assert.match(feedbackBug.html, /\?modal=faq&amp;tab=feedback/);

  const feedbackFeature = renderNotificationEmail(
    {
      event_type: 'feedback_submitted',
      payload: {
        category: 'feature',
        title: 'Base size filter',
        author_name: 'Alex',
        description: 'Filter miniatures by base diameter.',
      },
    },
    marc
  );
  assert.equal(feedbackFeature.subject, '[Feature Request] Base size filter');
  assert.match(feedbackFeature.text, /Type: Feature Request/);
  assert.equal(/Screenshot:/i.test(feedbackFeature.text), false);
  assert.equal(/Screenshot:/i.test(feedbackFeature.html), false);

  assert.equal(
    buildStorageFeedbackImagePath('user-123', 'safari-crash', '.png', 1700000000000),
    'user-123/feedback/1700000000000-safari-crash.png'
  );
  assert.equal(
    buildStorageFeedbackImagePath('user-123', '', '', 1700000000000),
    'user-123/feedback/1700000000000-bug-report.webp'
  );

  const sanitizedWithImg = sanitizeFeedbackRecord({
    id: 'fb-1',
    user_id: 'user-123',
    author_name: 'Alex',
    category: 'bug',
    title: 'Button broken',
    description: 'Cannot click save.',
    image_url: '  https://example.com/bug.webp  ',
    image_path: '  user-123/feedback/bug.webp  ',
  });
  assert.equal(sanitizedWithImg.image_url, 'https://example.com/bug.webp');
  assert.equal(sanitizedWithImg.image_path, 'user-123/feedback/bug.webp');

  const sanitizedWithoutImg = sanitizeFeedbackRecord({
    id: 'fb-2',
    title: 'Feature idea',
    description: 'Add dark parchment.',
  });
  assert.equal(sanitizedWithoutImg.image_url, null);
  assert.equal(sanitizedWithoutImg.image_path, null);

  const fallback = renderNotificationEmail(
    { event_type: 'unknown_event', subject: 'Custom', body_text: 'Body' },
    alex
  );
  assert.equal(fallback.subject, 'Custom');
  assert.equal(fallback.text, 'Body');
  assert.match(fallback.html, /background:#fdf1dc/);
  assert.match(fallback.html, /Open the Compendium/);

  for (const rendered of [
    req,
    approved,
    declined,
    returned,
    acctApproved,
    adminReq,
    feedbackBug,
    feedbackFeature,
    fallback,
  ]) {
    assert.equal(typeof rendered.html, 'string');
    assert.match(rendered.html, /<!DOCTYPE html>/);
    assert.match(rendered.html, /background:#f6efe0/);
    assert.match(rendered.html, /#7a0505/);
    assert.match(rendered.html, /\/brand\/email-banner\.png/);
  }
  assert.match(req.html, /\?modal=loans&amp;tab=incoming/);
  assert.match(approved.html, /\?modal=loans&amp;tab=mine/);
  assert.match(adminReq.html, /\?modal=users/);
});

test('renderNotificationEmail escapes HTML in user-supplied fields', () => {
  const rendered = renderNotificationEmail(
    {
      event_type: 'borrow_requested',
      payload: {
        miniature_name: 'Dragon <script>alert(1)</script>',
        borrower_name: 'Sam & "Co"',
        quantity: 1,
        note: "Meet at 7 o'clock <b>sharp</b>",
      },
    },
    { username: 'Marc <Admin>' }
  );

  assert.equal(rendered.html.includes('<script>'), false);
  assert.equal(rendered.html.includes('<b>sharp</b>'), false);
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(rendered.html, /Sam &amp; &quot;Co&quot;/);
  assert.match(rendered.html, /Meet at 7 o&#39;clock &lt;b&gt;sharp&lt;\/b&gt;/);
  assert.match(rendered.html, /Hi Marc &lt;Admin&gt;,/);
});

test('parseFilterParams parses defaults, multi-value owners/tags, and ignores invalid values', () => {
  assert.deepEqual(parseFilterParams(''), {
    filters: {
      query: '',
      owners: [],
      creatureType: '',
      size: '',
      system: '',
      location: '',
      availability: '',
      visibility: '',
      tags: [],
      tagMode: 'and',
      sortBy: 'name-asc',
      favouritesOnly: false,
      libraryId: '',
    },
    page: 1,
  });

  const parsed = parseFilterParams(
    '?q=dragon&owners=Mavis,alex&owners=MAVIS&type=Dragon&size=Large&system=Warhammer+Age+of+Sigmar&avail=available&tags=boss,Flying&tags=painted&tagMode=or&sort=newest&page=3'
  );
  assert.deepEqual(parsed, {
    filters: {
      query: 'dragon',
      owners: ['Mavis', 'alex'],
      creatureType: 'Dragon',
      size: 'Large',
      system: 'Warhammer Age of Sigmar',
      location: '',
      availability: 'available',
      visibility: '',
      tags: ['boss', 'flying', 'painted'],
      tagMode: 'or',
      sortBy: 'newest',
      favouritesOnly: false,
      libraryId: '',
    },
    page: 3,
  });

  const invalid = parseFilterParams('?avail=invalid&tagMode=xor&sort=random&page=-2');
  assert.equal(invalid.filters.availability, '');
  assert.equal(invalid.filters.tagMode, 'and');
  assert.equal(invalid.filters.sortBy, 'name-asc');
  assert.equal(invalid.page, 1);
});

test('buildFilterSearch omits defaults and preserves modal and unrelated query params', () => {
  assert.equal(
    buildFilterSearch('?mini=m1&foo=bar', { tagMode: 'and', sortBy: 'name-asc' }, 1),
    '?mini=m1&foo=bar'
  );

  const built = buildFilterSearch(
    '?modal=faq&foo=bar&q=old&page=9',
    {
      query: 'goblin',
      owners: ['Mavis', 'Alex', 'mavis'],
      creatureType: 'Humanoid',
      size: 'Small',
      system: 'Homebrew',
      availability: 'available',
      tags: ['Minion', 'painted', 'minion'],
      tagMode: 'or',
      sortBy: 'owner',
    },
    2
  );
  assert.equal(
    built,
    '?modal=faq&foo=bar&q=goblin&owners=Mavis%2CAlex&type=Humanoid&size=Small&system=Homebrew&avail=available&tags=minion%2Cpainted&tagMode=or&sort=owner&page=2'
  );

  assert.equal(buildFilterSearch('?q=goblin&owners=Mavis&page=2&mini=m1', {}, 1), '?mini=m1');
});

test('SYSTEMS defines expected categories and collectFacets/filterMiniatures support system', () => {
  assert.deepEqual(SYSTEMS, [
    'BattleTech',
    'Dungeons and Dragons',
    'Middle-earth Strategy Battle Game',
    'Pathfinder',
    'Star Wars: Legion',
    'Warhammer 40,000',
    'Warhammer Age of Sigmar',
    'Warhammer: The Old World',
    'Homebrew',
    'Other',
  ]);

  const minis = [
    { id: 's1', name: 'Stormcast', owner: 'Tobias', system: 'Warhammer Age of Sigmar', tags: [] },
    { id: 's2', name: 'Banana Warriors', owner: 'Mavis', system: 'Homebrew', tags: [] },
    { id: 's3', name: 'Goblin', owner: 'Mavis', system: 'Dungeons and Dragons', tags: [] },
    { id: 's4', name: 'Mystery Mini', owner: 'Mavis', system: '', tags: [] },
  ];

  const facets = collectFacets(minis);
  assert.deepEqual(facets.systems, [
    { value: 'Dungeons and Dragons', count: 1 },
    { value: 'Homebrew', count: 1 },
    { value: 'Warhammer Age of Sigmar', count: 1 },
  ]);

  assert.deepEqual(
    filterMiniatures(minis, { system: 'warhammer age of sigmar' }).map((m) => m.id),
    ['s1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { system: 'Homebrew' }).map((m) => m.id),
    ['s2']
  );
  assert.deepEqual(
    filterMiniatures(minis, { query: 'sigmar' }).map((m) => m.id),
    ['s1']
  );
});

test('buildSupabaseRestUrl normalizes base URLs with or without /rest/v1', () => {
  assert.equal(
    buildSupabaseRestUrl('https://abc.supabase.co', 'notification_queue?limit=1'),
    'https://abc.supabase.co/rest/v1/notification_queue?limit=1'
  );
  assert.equal(
    buildSupabaseRestUrl('https://abc.supabase.co/', '/notification_queue?limit=1'),
    'https://abc.supabase.co/rest/v1/notification_queue?limit=1'
  );
  assert.equal(
    buildSupabaseRestUrl('https://abc.supabase.co/rest/v1', 'notification_queue?limit=1'),
    'https://abc.supabase.co/rest/v1/notification_queue?limit=1'
  );
  assert.equal(
    buildSupabaseRestUrl('https://abc.supabase.co/rest/v1/', 'notification_queue?limit=1'),
    'https://abc.supabase.co/rest/v1/notification_queue?limit=1'
  );
});

test('buildSupabaseRestHeaders supports both sb_secret_ keys and legacy JWT service_role keys', () => {
  const secretHeaders = buildSupabaseRestHeaders('sb_secret_abc123');
  assert.equal(secretHeaders.apikey, 'sb_secret_abc123');
  assert.equal('Authorization' in secretHeaders, false);

  const jwtHeaders = buildSupabaseRestHeaders('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test');
  assert.equal(jwtHeaders.apikey, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test');
  assert.equal(jwtHeaders.Authorization, 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test');
});

test('collectDistinctTags sorts by frequency, strips forbidden tags, and enforces maxCount', () => {
  const sample = [
    { tags: ['goblin', 'minion', 'FDM', 'painted'] },
    { tags: ['minion', 'boss', 'resin', 'dragon'] },
    { tags: ['minion', 'dragon', 'hard-plastic', 'unpainted'] },
    { tags: ['primed', 'test', 'alpha'] },
  ];

  assert.deepEqual(collectDistinctTags(sample, AI_FORBIDDEN_TAGS), [
    'minion',
    'dragon',
    'alpha',
    'boss',
    'goblin',
  ]);
  assert.deepEqual(collectDistinctTags(sample, AI_FORBIDDEN_TAGS, 2), ['minion', 'dragon']);
});

test('sanitizeAiSuggestion enforces canonical types/sizes, quantity bounds, and strips forbidden tags', () => {
  const sanitized = sanitizeAiSuggestion(
    {
      name: '  Wizard Cat  ',
      creature_type: 'beast',
      size: 'TINY',
      subtitle: '  Tiny beast (familiar)  ',
      quantity: 150,
      tags: [
        'Cat',
        'FDM',
        'painted',
        'resin',
        'Wizard',
        'cat',
        'unpainted',
        'primed',
        'test',
        'hard-plastic',
        'familiar',
      ],
      notes: '  White cat wearing a blue wizard hat.  ',
    },
    CREATURE_TYPES,
    SIZES,
    AI_FORBIDDEN_TAGS
  );

  assert.deepEqual(sanitized, {
    name: 'Wizard Cat',
    creature_type: 'Beast',
    size: 'Tiny',
    subtitle: 'Tiny beast (familiar)',
    quantity: 99,
    tags: ['cat', 'familiar', 'wizard'],
    notes: 'White cat wearing a blue wizard hat.',
  });

  const fallback = sanitizeAiSuggestion(
    {
      name: 'Mystery Blob',
      creature_type: 'NotAType',
      size: 'Colossal',
      quantity: 0,
      tags: 'fdm, Painted, slimy, dungeon',
    },
    CREATURE_TYPES,
    SIZES,
    AI_FORBIDDEN_TAGS
  );

  assert.equal(fallback.creature_type, '');
  assert.equal(fallback.size, '');
  assert.equal(fallback.quantity, 1);
  assert.deepEqual(fallback.tags, ['dungeon', 'slimy']);
});

test('sanitizeAiNameHint collapses control chars/whitespace, trims, and caps at 80 chars', () => {
  assert.equal(sanitizeAiNameHint('  Wizard\n\tCat\x00  '), 'Wizard Cat');
  assert.equal(sanitizeAiNameHint(null), '');
  assert.equal(sanitizeAiNameHint('   '), '');
  assert.equal(sanitizeAiNameHint('A'.repeat(100)).length, 80);
});

test('summarizeBorrowBag and groupBorrowBagByOwner deduplicate, validate, clamp, and group by owner', () => {
  assert.deepEqual(
    summarizeBorrowBag([
      { miniature_id: 'm1', quantity: 2 },
      { miniature_id: 'm1', quantity: 1 },
      { miniature_id: 'm2', quantity: 3 },
      { miniature_id: '', quantity: 5 },
    ]),
    { itemCount: 2, totalUnits: 6 }
  );

  const profile = { id: 'uid-marc', username: 'Marc', approved: true, is_admin: false };
  const minis = new Map([
    ['m1', { id: 'm1', name: 'Zombie', owner: 'Sarah', quantity: 3, lendable: true }],
    ['m2', { id: 'm2', name: 'Banshee', owner: 'sarah', quantity: 2, lendable: true }],
    ['m3', { id: 'm3', name: 'Dragon', owner: 'Alex', quantity: 2, lendable: true }],
    ['m4', { id: 'm4', name: 'Own Goblin', owner: 'Marc', quantity: 4, lendable: true }],
    ['m5', { id: 'm5', name: 'Showcase', owner: 'Alex', quantity: 1, lendable: false }],
    ['m6', { id: 'm6', name: 'All Out', owner: 'Alex', quantity: 1, lendable: true }],
  ]);
  const avail = new Map([
    ['m3', 1],
    ['m6', 1],
  ]);

  const grouped = groupBorrowBagByOwner(
    [
      { miniature_id: 'm1', quantity: 2 },
      { miniature_id: 'm2', quantity: 1 },
      { miniature_id: 'm1', quantity: 1 }, // merges to 3 for m1
      { miniature_id: 'm3', quantity: 5 }, // clamps to 1 available
      { miniature_id: 'm4', quantity: 1 }, // own mini -> removed
      { miniature_id: 'm5', quantity: 1 }, // display-only -> removed
      { miniature_id: 'm6', quantity: 1 }, // unavailable -> removed
      { miniature_id: 'missing', quantity: 1 }, // missing -> removed
    ],
    minis,
    avail,
    profile
  );

  assert.equal(grouped.removedCount, 4);
  assert.equal(grouped.totalItems, 3);
  assert.equal(grouped.totalUnits, 5);
  assert.deepEqual(
    grouped.groups.map((g) => g.owner),
    ['Alex', 'Sarah']
  );
  assert.deepEqual(
    grouped.groups[0].items.map((i) => ({ id: i.miniature_id, qty: i.quantity })),
    [{ id: 'm3', qty: 1 }]
  );
  assert.deepEqual(
    grouped.groups[1].items.map((i) => ({ id: i.miniature_id, qty: i.quantity })),
    [
      { id: 'm2', qty: 1 },
      { id: 'm1', qty: 3 },
    ]
  );
});

test('renderNotificationEmail renders grouped multi-miniature borrow requests cleanly and escapes HTML', () => {
  const grouped = renderNotificationEmail(
    {
      event_type: 'borrow_requested',
      payload: {
        borrower_name: 'Alex',
        needed_by: '2026-12-30',
        note: 'One-shot <boss> fight',
        items: [
          { miniature_id: 'm1', miniature_name: 'Goblin <Archer>', quantity: 3 },
          { miniature_id: 'm2', miniature_name: 'Red Dragon', quantity: 1 },
        ],
      },
    },
    { username: 'Mavis' }
  );
  assert.equal(grouped.subject, 'Borrow request for 2 miniatures from Alex');
  assert.match(grouped.text, /Alex requested to borrow 2 miniatures \(4 total\):/);
  assert.match(grouped.text, /- Goblin <Archer> \(qty: 3\)/);
  assert.match(grouped.text, /- Red Dragon \(qty: 1\)/);
  assert.match(grouped.text, /Needed by: 2026-12-30/);
  assert.match(grouped.text, /Note: One-shot <boss> fight/);
  assert.match(grouped.html, /<ul /);
  assert.match(grouped.html, /Goblin &lt;Archer&gt; \(qty: 3\)/);
  assert.match(grouped.html, /One-shot &lt;boss&gt; fight/);
  assert.equal(grouped.html.includes('<boss>'), false);

  const singleItemBatch = renderNotificationEmail(
    {
      event_type: 'borrow_requested',
      payload: {
        borrower_name: 'Alex',
        items: [{ miniature_id: 'm1', miniature_name: 'Owlbear', quantity: 2 }],
      },
    },
    { username: 'Mavis' }
  );
  assert.equal(singleItemBatch.subject, 'Borrow request for Owlbear');
  assert.match(singleItemBatch.text, /Alex requested to borrow Owlbear \(qty: 2\)\./);
  assert.equal(singleItemBatch.html.includes('<ul '), false);
});

test('isMyMiniaturesFilterActive and computeCollectionStats compute accurate summaries', () => {
  const profile = { id: 'uid-mavis', username: 'Mavis', approved: true, is_admin: true };
  assert.equal(isMyMiniaturesFilterActive({ owners: ['mavis'] }, profile), true);
  assert.equal(isMyMiniaturesFilterActive({ owners: ['Mavis', 'Alex'] }, profile), false);
  assert.equal(isMyMiniaturesFilterActive({ owners: ['Alex'] }, profile), false);
  assert.equal(isMyMiniaturesFilterActive({ owners: ['Mavis'] }, null), false);

  const minis = [
    { id: 'm1', name: 'Goblin', owner: 'Mavis', quantity: 4, lendable: true, tags: ['painted'] },
    { id: 'm2', name: 'Orc', owner: 'Mavis', quantity: 2, lendable: false, tags: ['unpainted'] },
    { id: 'm3', name: 'Dragon', owner: 'Alex', quantity: 1, lendable: true, tags: ['painted'] },
  ];
  const avail = new Map([
    ['m1', 2],
    ['m3', 1],
  ]);
  const loans = [
    { id: 'l1', miniature_id: 'm1', borrower_id: 'uid-alex', status: 'active', quantity: 2 },
    { id: 'l2', miniature_id: 'm2', borrower_id: 'uid-alex', status: 'pending', quantity: 1 },
    { id: 'l3', miniature_id: 'm3', borrower_id: 'uid-mavis', status: 'active', quantity: 1 },
  ];

  const stats = computeCollectionStats(minis, avail, loans, profile);
  assert.deepEqual(stats, {
    uniqueCount: 3,
    totalUnits: 7,
    paintedCount: 5,
    paintedPercent: 71,
    availableCount: 2,
    borrowedCount: 3,
    borrowedUnits: 3,
    displayOnlyCount: 2,
    myMiniCount: 6,
    myActiveLoansCount: 2,
    myPendingIncomingCount: 1,
  });
});

test('buildLoansStateFingerprint is deterministic, order-independent, and sensitive to changes', () => {
  const f1 = buildLoansStateFingerprint(
    [
      { id: 'l2', status: 'pending', quantity: 1, updated_at: '2026-01-02' },
      { id: 'l1', status: 'active', quantity: 2, updated_at: '2026-01-01' },
    ],
    new Map([
      ['m2', 1],
      ['m1', 2],
    ])
  );
  const f2 = buildLoansStateFingerprint(
    [
      { id: 'l1', status: 'active', quantity: 2, updated_at: '2026-01-01' },
      { id: 'l2', status: 'pending', quantity: 1, updated_at: '2026-01-02' },
    ],
    new Map([
      ['m1', 2],
      ['m2', 1],
    ])
  );
  const f3 = buildLoansStateFingerprint(
    [
      { id: 'l1', status: 'returned', quantity: 2, updated_at: '2026-01-03' },
      { id: 'l2', status: 'pending', quantity: 1, updated_at: '2026-01-02' },
    ],
    new Map([['m2', 1]])
  );
  assert.equal(f1, f2);
  assert.notEqual(f1, f3);
});

test('telemetry helpers parse DSN, scrub sensitive URL params, and build Sentry envelopes', () => {
  assert.equal(parseSentryDsn(''), null);
  assert.equal(parseSentryDsn('not-a-url'), null);
  assert.equal(parseSentryDsn('https://example.com/123'), null);

  const dsnInfo = parseSentryDsn('https://abc123@o99.ingest.sentry.io/456789');
  assert.deepEqual(dsnInfo, {
    publicKey: 'abc123',
    host: 'o99.ingest.sentry.io',
    projectId: '456789',
    envelopeUrl:
      'https://o99.ingest.sentry.io/api/456789/envelope/?sentry_key=abc123&sentry_version=7',
  });

  assert.equal(
    scrubUrlForTelemetry(
      'https://mavisminiatures.github.io/?mini=m1&code=secret&email=a@b.com#access_token=tok&type=recovery'
    ),
    'https://mavisminiatures.github.io/?mini=m1&code=%5Bredacted%5D&email=%5Bredacted%5D#access_token=%5Bredacted%5D&type=recovery'
  );

  const envelope = buildSentryEnvelope({
    dsnInfo,
    event: { event_id: 'evt123', level: 'error', message: 'boom' },
  });
  const lines = envelope.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(JSON.parse(lines[0]).event_id, 'evt123');
  assert.equal(JSON.parse(lines[1]).type, 'event');
  assert.equal(JSON.parse(lines[2]).message, 'boom');
});

test('modal route helpers support loans history tab', () => {
  assert.deepEqual(parseModalRoute('?modal=loans&tab=history'), {
    type: 'loans',
    tab: 'history',
  });
  assert.equal(
    buildModalSearch('?q=dragon', { type: 'loans', tab: 'history' }),
    '?q=dragon&modal=loans&tab=history'
  );
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'loans', tab: 'history' }),
    'https://mavis.example/?modal=loans&tab=history'
  );
});

test('filterProfilesByQuery matches username or email case-insensitively without mutating input', () => {
  const input = [
    { id: '1', username: 'Mavis', email: 'mavis@example.com' },
    { id: '2', username: 'Alex', email: 'alex@tabletop.org' },
    { id: '3', username: 'Clara', email: 'clara@mavis.local' },
  ];
  const snapshot = input.map((p) => p.id);

  assert.deepEqual(
    filterProfilesByQuery(input, '').map((p) => p.id),
    ['1', '2', '3']
  );
  assert.deepEqual(
    filterProfilesByQuery(input, '  ALEX ').map((p) => p.id),
    ['2']
  );
  assert.deepEqual(
    filterProfilesByQuery(input, 'tabletop.org').map((p) => p.id),
    ['2']
  );
  assert.deepEqual(
    filterProfilesByQuery(input, 'mavis').map((p) => p.id),
    ['1', '3']
  );
  assert.deepEqual(
    input.map((p) => p.id),
    snapshot
  );
});

test('sanitizePostgrestSearchTerm strips PostgREST filter chars, collapses whitespace, and caps length', () => {
  assert.equal(sanitizePostgrestSearchTerm('  mavis,%_(*\\)  test  '), 'mavis test');
  assert.equal(sanitizePostgrestSearchTerm(null), '');
  assert.equal(sanitizePostgrestSearchTerm('   '), '');
  assert.equal(sanitizePostgrestSearchTerm('x'.repeat(120)).length, 80);
});

test('buildStorageImagePaths creates deterministic full and thumbnail paths', () => {
  assert.deepEqual(buildStorageImagePaths('user-1', 'red-dragon', 'webp', 'webp', 1700000000000), {
    imagePath: 'user-1/1700000000000-red-dragon.webp',
    thumbnailPath: 'user-1/thumbs/1700000000000-red-dragon.webp',
  });
  assert.deepEqual(buildStorageImagePaths('user-2', '', '.jpg', '.webp', 42), {
    imagePath: 'user-2/42-miniature.jpg',
    thumbnailPath: 'user-2/thumbs/42-miniature.webp',
  });
});

test('validateLibraryInput validates trimmed name and optional description bounds', () => {
  assert.deepEqual(validateLibraryInput({ name: '  Friday Bosses  ', description: '  Act 2  ' }), {
    valid: true,
    name: 'Friday Bosses',
    description: 'Act 2',
    error: '',
  });
  assert.equal(validateLibraryInput({ name: '   ' }).valid, false);
  assert.equal(validateLibraryInput({ name: 'A'.repeat(81) }).valid, false);
  assert.equal(validateLibraryInput({ name: 'Valid', description: 'D'.repeat(301) }).valid, false);
});

test('filterMiniatures, filter URL params, and modal routes support favourites and libraries', () => {
  const minis = [
    { id: 'm1', name: 'Goblin', owner: 'Mavis', tags: ['minion'] },
    { id: 'm2', name: 'Dragon', owner: 'Alex', tags: ['boss'] },
    { id: 'm3', name: 'Mimic', owner: 'Mavis', tags: ['trap'] },
  ];
  const collections = {
    favouriteIds: new Set(['m2', 'm3']),
    libraries: [{ id: 'lib-1', name: 'Dungeon', miniatureIds: ['m1', 'm2'] }],
  };

  assert.deepEqual(
    filterMiniatures(minis, { favouritesOnly: true }, [], collections).map((m) => m.id),
    ['m2', 'm3']
  );
  assert.deepEqual(
    filterMiniatures(minis, { libraryId: 'lib-1' }, [], collections).map((m) => m.id),
    ['m2', 'm1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { favouritesOnly: true, libraryId: 'lib-1' }, [], collections).map(
      (m) => m.id
    ),
    ['m2']
  );

  const parsed = parseFilterParams('?fav=1&lib=lib-1&q=dragon');
  assert.equal(parsed.filters.favouritesOnly, true);
  assert.equal(parsed.filters.libraryId, 'lib-1');
  assert.equal(parsed.filters.query, 'dragon');

  assert.equal(
    buildFilterSearch('?modal=libraries', parsed.filters, 1),
    '?modal=libraries&q=dragon&fav=1&lib=lib-1'
  );
  assert.deepEqual(parseModalRoute('?modal=libraries'), { type: 'libraries' });
  assert.equal(buildModalSearch('?fav=1', { type: 'libraries' }), '?fav=1&modal=libraries');
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'libraries' }),
    'https://mavis.example/?modal=libraries'
  );
});

test('parseSharedLibraryParams, buildSharedLibraryUrl, and filterMiniatures support shared libraries', () => {
  assert.equal(parseSharedLibraryParams(''), null);
  assert.deepEqual(parseSharedLibraryParams('?sharedLib=uuid-123'), {
    type: 'live',
    id: 'uuid-123',
  });
  assert.deepEqual(
    parseSharedLibraryParams('?libName=Friday+Bosses&libDesc=Act+2&libItems=m2,m1,m2,'),
    {
      type: 'snapshot',
      name: 'Friday Bosses',
      description: 'Act 2',
      miniatureIds: ['m2', 'm1'],
    }
  );

  const lib = {
    id: 'lib-abc',
    name: 'Undead Crew',
    description: 'Halloween',
    miniatureIds: ['m3', 'm1', 'm3'],
  };
  assert.equal(
    buildSharedLibraryUrl('https://mavis.example', '/', lib, { live: true }),
    'https://mavis.example/?sharedLib=lib-abc'
  );
  assert.equal(
    buildSharedLibraryUrl('https://mavis.example', '/', lib, { live: false }),
    'https://mavis.example/?libName=Undead+Crew&libDesc=Halloween&libItems=m3%2Cm1'
  );

  const minis = [
    { id: 'm1', name: 'Skeleton', owner: 'Mavis', tags: [] },
    { id: 'm2', name: 'Dragon', owner: 'Alex', tags: [] },
    { id: 'm3', name: 'Ghoul', owner: 'Mavis', tags: [] },
  ];
  assert.deepEqual(
    filterMiniatures(minis, {}, [], { sharedLibrary: { miniatureIds: ['m3', 'm1'] } }).map(
      (m) => m.id
    ),
    ['m3', 'm1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { query: 'skel' }, [], {
      sharedLibrary: { miniatureIds: ['m3', 'm1'] },
    }).map((m) => m.id),
    ['m1']
  );
});

test('location helpers, facets, filtering, and URL params support coarse locations and overrides', () => {
  const contributorsByName = new Map([
    [
      'mavis',
      {
        username: 'Mavis',
        location_city: 'Zurich',
        location_region: 'ZH',
        location_country: 'Switzerland',
        pickup_hubs: 'LGS Meetup',
        exchange_preferences: ['local_pickup'],
      },
    ],
  ]);

  assert.equal(
    formatCoarseLocation({ location_city: 'Zurich', location_country: 'Switzerland' }),
    'Zurich, Switzerland'
  );

  const minis = [
    { id: 'l1', name: 'Goblin', owner: 'Mavis', tags: [] },
    { id: 'l2', name: 'Dragon', owner: 'Mavis', location_override: 'Club Locker', tags: [] },
    { id: 'l3', name: 'Wolf', owner: 'Alex', tags: [] },
  ];

  assert.deepEqual(getEffectiveMiniatureLocation(minis[0], contributorsByName), {
    label: 'Zurich, ZH, Switzerland',
    isOverride: false,
    placeId: '',
    localGameStore: '',
    pickupHubs: 'LGS Meetup',
    exchangePreferences: ['local_pickup'],
    exchangeNotes: '',
  });
  assert.equal(
    formatCoarseLocation({
      location_city: 'Zurich',
      location_region: 'Canton of Zurich',
      location_country: 'Switzerland',
    }),
    'Zurich, Switzerland'
  );
  const fullContrib = new Map([
    [
      'mavis',
      {
        location_place_id: 'geonames:2657896',
        location_city: 'Zurich',
        location_region: 'Zurich',
        location_country: 'Switzerland',
        local_game_store: 'Tactica Games',
        pickup_hubs: 'Club locker',
        exchange_preferences: ['local_pickup', 'local_game_store'],
        exchange_notes: 'Tuesday evenings at LGS',
      },
    ],
  ]);
  assert.deepEqual(getEffectiveMiniatureLocation(minis[0], fullContrib), {
    label: 'Zurich, Switzerland',
    isOverride: false,
    placeId: 'geonames:2657896',
    localGameStore: 'Tactica Games',
    pickupHubs: 'Club locker',
    exchangePreferences: ['local_pickup', 'local_game_store'],
    exchangeNotes: 'Tuesday evenings at LGS',
  });
  assert.equal(getEffectiveMiniatureLocation(minis[1], contributorsByName).label, 'Club Locker');
  assert.equal(getEffectiveMiniatureLocation(minis[1], contributorsByName).isOverride, true);

  const facets = collectFacets(minis, contributorsByName);
  assert.deepEqual(facets.locations, [
    { value: 'Club Locker', count: 1 },
    { value: 'Zurich, ZH, Switzerland', count: 1 },
  ]);

  assert.deepEqual(
    filterMiniatures(minis, { location: 'zurich' }, [], { contributorsByName }).map((m) => m.id),
    ['l1']
  );
  assert.deepEqual(
    filterMiniatures(minis, { query: 'locker' }, [], { contributorsByName }).map((m) => m.id),
    ['l2']
  );

  assert.equal(parseFilterParams('?loc=Zurich').filters.location, 'Zurich');
  assert.equal(buildFilterSearch('', { location: 'Club Locker' }, 1), '?loc=Club+Locker');
});

test('profile validation and modal routing work correctly', () => {
  const checked = validateProfileDetailsInput({
    location_place_id: ' geonames:2657896 ',
    location_country: ' Switzerland ',
    location_region: 'Zurich',
    location_city: 'Zurich',
    local_game_store: ' Tactica Games ',
    exchange_preferences: ['local_pickup', 'local_game_store', 'invalid_pref', 'local_pickup'],
    exchange_notes: '  Evenings at LGS  ',
    specialties: ['painter', 'dm', 'unknown'],
    favorite_systems: ['Dungeons and Dragons', ''],
    bio: '  Hello!  ',
  });
  assert.equal(checked.valid, true);
  assert.equal(checked.value.location_place_id, 'geonames:2657896');
  assert.equal(checked.value.location_region, '');
  assert.equal(checked.value.local_game_store, 'Tactica Games');
  assert.deepEqual(checked.value.exchange_preferences, ['local_game_store', 'local_pickup']);
  assert.equal(checked.value.exchange_notes, 'Evenings at LGS');
  assert.deepEqual(checked.value.specialties, ['dm', 'painter']);
  assert.deepEqual(checked.value.favorite_systems, ['Dungeons and Dragons']);
  assert.equal(checked.value.bio, 'Hello!');
  assert.equal(validateProfileDetailsInput({ local_game_store: 'x'.repeat(121) }).valid, false);
  assert.equal(validateProfileDetailsInput({ exchange_notes: 'x'.repeat(241) }).valid, false);
  assert.equal(validateProfileDetailsInput({ bio: 'x'.repeat(301) }).valid, false);

  assert.deepEqual(parseModalRoute('?profile=Mavis'), {
    type: 'profile',
    username: 'Mavis',
  });
  assert.deepEqual(parseModalRoute('?modal=profile&user=Mavis'), {
    type: 'profile',
    username: 'Mavis',
  });
  assert.equal(
    buildModalSearch('?q=dragon', { type: 'profile', username: 'Mavis' }),
    '?q=dragon&profile=Mavis'
  );
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'profile', username: 'Mavis' }),
    'https://mavis.example/?profile=Mavis'
  );
  assert.deepEqual(parseModalRoute('?modal=profile-settings'), { type: 'profile-settings' });
  assert.equal(
    buildModalSearch('?q=dragon', { type: 'profile-settings' }),
    '?q=dragon&modal=profile-settings'
  );
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'profile-settings' }),
    'https://mavis.example/?modal=profile-settings'
  );
});

test('role and blocking helpers enforce contributor, community_admin, admin, and blocked rules', () => {
  const superAdmin = { approved: true, is_admin: true, role: 'admin', is_blocked: false };
  const legacyAdmin = { approved: true, is_admin: true, is_blocked: false };
  const communityAdmin = {
    approved: true,
    is_admin: false,
    role: 'community_admin',
    is_blocked: false,
  };
  const contributor = {
    approved: true,
    is_admin: false,
    role: 'contributor',
    is_blocked: false,
  };
  const blockedAdmin = { approved: true, is_admin: true, role: 'admin', is_blocked: true };
  const blockedMod = {
    approved: true,
    is_admin: false,
    role: 'community_admin',
    is_blocked: true,
  };
  const blockedUser = {
    approved: true,
    is_admin: false,
    role: 'contributor',
    is_blocked: true,
  };

  assert.equal(getUserRole(null), 'contributor');
  assert.equal(getUserRole(superAdmin), 'admin');
  assert.equal(getUserRole(legacyAdmin), 'admin');
  assert.equal(getUserRole(communityAdmin), 'community_admin');
  assert.equal(getUserRole(contributor), 'contributor');

  assert.equal(isBlocked(contributor), false);
  assert.equal(isBlocked(blockedUser), true);

  assert.equal(isAdmin(superAdmin), true);
  assert.equal(isAdmin(communityAdmin), false);
  assert.equal(isAdmin(blockedAdmin), false);

  assert.equal(isCommunityAdmin(communityAdmin), true);
  assert.equal(isCommunityAdmin(superAdmin), false);
  assert.equal(isCommunityAdmin(blockedMod), false);

  assert.equal(isModerator(superAdmin), true);
  assert.equal(isModerator(communityAdmin), true);
  assert.equal(isModerator(contributor), false);
  assert.equal(isModerator(blockedAdmin), false);
  assert.equal(isModerator(blockedMod), false);

  assert.equal(canContribute(contributor), true);
  assert.equal(canContribute(communityAdmin), true);
  assert.equal(canContribute(blockedUser), false);
  assert.equal(canContribute(blockedAdmin), false);
});

test('validateGameListingInput, filterGameListings, and LFG modal routing work properly', () => {
  const valid = validateGameListingInput({
    title: '  Curse of Strahd One-Shot  ',
    game_system: '  D&D 5e  ',
    play_format: 'campaign',
    mode: 'hybrid',
    schedule_text: '  Fridays 19:00  ',
    location_text: '  Zurich LGS  ',
    open_seats: '5',
    beginner_friendly: true,
    description: '  Bring a level 3 character.  ',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.value, {
    title: 'Curse of Strahd One-Shot',
    game_system: 'D&D 5e',
    play_format: 'campaign',
    mode: 'hybrid',
    schedule_text: 'Fridays 19:00',
    location_text: 'Zurich LGS',
    open_seats: 5,
    beginner_friendly: true,
    description: 'Bring a level 3 character.',
  });

  // Defaults invalid play_format/mode safely
  const defaults = validateGameListingInput({
    title: 'Goblin Hunt',
    game_system: 'Pathfinder 2e',
    play_format: 'invalid',
    mode: 'invalid',
    schedule_text: 'Saturday',
  });
  assert.equal(defaults.valid, true);
  assert.equal(defaults.value.play_format, 'one_shot');
  assert.equal(defaults.value.mode, 'in_person');
  assert.equal(defaults.value.open_seats, 4);

  assert.equal(
    validateGameListingInput({ title: 'Hi', game_system: '5e', schedule_text: 'Fri' }).valid,
    false
  );
  assert.equal(
    validateGameListingInput({ title: 'Valid Title', game_system: '', schedule_text: 'Fri' }).valid,
    false
  );
  assert.equal(
    validateGameListingInput({ title: 'Valid Title', game_system: '5e', schedule_text: 'x' }).valid,
    false
  );
  assert.equal(
    validateGameListingInput({
      title: 'Valid Title',
      game_system: '5e',
      schedule_text: 'Fri',
      location_text: 'a'.repeat(121),
    }).valid,
    false
  );
  assert.equal(
    validateGameListingInput({
      title: 'Valid Title',
      game_system: '5e',
      schedule_text: 'Fri',
      open_seats: 21,
    }).valid,
    false
  );
  assert.equal(
    validateGameListingInput({
      title: 'Valid Title',
      game_system: '5e',
      schedule_text: 'Fri',
      description: 'a'.repeat(1001),
    }).valid,
    false
  );

  const listings = [
    {
      id: 'g1',
      title: 'Tomb of Annihilation',
      game_system: 'D&D 5e',
      mode: 'in_person',
      status: 'open',
      beginner_friendly: true,
      host_name: 'Mavis',
      location_text: 'Zurich',
    },
    {
      id: 'g2',
      title: 'Call of Cthulhu',
      game_system: 'CoC',
      mode: 'online',
      status: 'full',
      beginner_friendly: false,
      host_name: 'Alex',
      location_text: 'Discord',
    },
  ];
  const snapshot = listings.map((l) => l.id);

  assert.deepEqual(
    filterGameListings(listings, { openOnly: true }).map((l) => l.id),
    ['g1']
  );
  assert.deepEqual(
    filterGameListings(listings, { beginnerOnly: true }).map((l) => l.id),
    ['g1']
  );
  assert.deepEqual(
    filterGameListings(listings, { system: 'coc' }).map((l) => l.id),
    ['g2']
  );
  assert.deepEqual(
    filterGameListings(listings, { mode: 'online' }).map((l) => l.id),
    ['g2']
  );
  assert.deepEqual(
    filterGameListings(listings, { query: 'zurich' }).map((l) => l.id),
    ['g1']
  );
  assert.deepEqual(
    listings.map((l) => l.id),
    snapshot
  );

  assert.deepEqual(parseModalRoute('?modal=lfg'), { type: 'lfg' });
  assert.equal(buildModalSearch('?q=goblin', { type: 'lfg' }), '?q=goblin&modal=lfg');
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'lfg' }),
    'https://mavis.example/?modal=lfg'
  );
});

test('contests, forum, direct message helpers, and modal routes work properly', () => {
  assert.equal(
    validateContestInput({ title: 'Winter', theme: 'Ice', description: 'Rules' }).valid,
    true
  );
  assert.equal(validateContestInput({ title: 'Hi', theme: 'Ice' }).valid, false);
  assert.equal(validateContestInput({ title: 'Winter', theme: 'x' }).valid, false);

  const post = validateForumPostInput({
    category: '3d_printing',
    title: 'Support tips',
    body: 'Tilt slender weapons at 45 degrees.',
    miniature_id: 'm-1',
  });
  assert.equal(post.valid, true);
  assert.equal(post.value.category, '3d_printing');
  assert.equal(validateForumPostInput({ title: 'Hi', body: 'Valid body text' }).valid, false);
  assert.equal(validateForumCommentInput('Great tip!').valid, true);
  assert.equal(validateForumCommentInput('   ').valid, false);

  const posts = [
    {
      id: 'p1',
      category: 'painting',
      title: 'Washed goblins',
      body: 'Agrax mix',
      author_name: 'Mavis',
      is_pinned: false,
      created_at: '2026-12-22T10:00:00Z',
    },
    {
      id: 'p2',
      category: '3d_printing',
      title: 'Resin tips',
      body: 'Angle supports',
      author_name: 'Alex',
      is_pinned: true,
      created_at: '2026-12-20T10:00:00Z',
    },
  ];
  assert.deepEqual(
    filterForumPosts(posts, {}).map((p) => p.id),
    ['p2', 'p1']
  );
  assert.deepEqual(
    filterForumPosts(posts, { category: 'painting' }).map((p) => p.id),
    ['p1']
  );
  assert.deepEqual(
    filterForumPosts(posts, { query: 'supports' }).map((p) => p.id),
    ['p2']
  );

  assert.equal(validateDirectMessageInput('Hello!').valid, true);
  assert.equal(validateDirectMessageInput('').valid, false);
  assert.equal(validateDirectMessageInput('a'.repeat(1001)).valid, false);

  const convs = [
    {
      id: 'c1',
      participants: [{ user_id: 'u1', last_read_at: '2026-12-22T10:00:00Z' }],
      messages: [
        { sender_id: 'u1', created_at: '2026-12-22T10:05:00Z' },
        { sender_id: 'u2', created_at: '2026-12-22T09:50:00Z' },
        { sender_id: 'u2', created_at: '2026-12-22T10:10:00Z' },
      ],
    },
  ];
  assert.equal(countUnreadMessages(convs, 'u1'), 1);

  assert.deepEqual(parseModalRoute('?modal=contests'), { type: 'contests' });
  assert.deepEqual(parseModalRoute('?modal=contests&contest=c-42'), {
    type: 'contests',
    contestId: 'c-42',
  });
  assert.deepEqual(parseModalRoute('?modal=forum'), { type: 'forum' });
  assert.deepEqual(parseModalRoute('?modal=preview'), { type: 'preview' });
  assert.deepEqual(parseModalRoute('?modal=messages'), { type: 'messages' });
  assert.equal(buildModalSearch('', { type: 'contests' }), '?modal=contests');
  assert.equal(
    buildModalSearch('', { type: 'contests', contestId: 'c-42' }),
    '?modal=contests&contest=c-42'
  );
  assert.equal(buildModalSearch('', { type: 'forum' }), '?modal=forum');
  assert.equal(buildModalSearch('', { type: 'preview' }), '?modal=preview');
  assert.equal(
    buildShareUrl('https://mavis.example', '/', { type: 'preview' }),
    'https://mavis.example/?modal=preview'
  );
  assert.equal(buildModalSearch('', { type: 'messages' }), '?modal=messages');
  assert.equal(buildStorageAvatarPath('uid-42', 'webp', 12345), 'uid-42/avatar/12345.webp');
  assert.equal(buildStorageAvatarPath('uid-42', '.jpg', 999), 'uid-42/avatar/999.jpg');
});

test('contest 3-stage schedule, phase resolution, and banner dismissal work properly', () => {
  const dayMs = 86400000;
  const t0 = Date.parse('2027-01-01T12:00:00.000Z');

  const defaultCheck = validateContestInput({ title: 'Winter', theme: 'Ice' }, t0);
  assert.equal(defaultCheck.valid, true);
  assert.equal(
    defaultCheck.value.submissions_end_at,
    new Date(t0 + CONTEST_PHASE_DEFAULTS.submissionDays * dayMs).toISOString()
  );
  assert.equal(
    defaultCheck.value.voting_end_at,
    new Date(
      t0 + (CONTEST_PHASE_DEFAULTS.submissionDays + CONTEST_PHASE_DEFAULTS.votingDays) * dayMs
    ).toISOString()
  );
  assert.equal(
    defaultCheck.value.winner_display_until,
    new Date(
      t0 +
        (CONTEST_PHASE_DEFAULTS.submissionDays +
          CONTEST_PHASE_DEFAULTS.votingDays +
          CONTEST_PHASE_DEFAULTS.winnerDays) *
          dayMs
    ).toISOString()
  );

  const customCheck = validateContestInput(
    {
      title: 'Spring Duel',
      theme: 'Forest',
      submission_days: 5,
      voting_days: 3,
      winner_days: 4,
    },
    t0
  );
  assert.equal(customCheck.valid, true);
  assert.equal(customCheck.value.submissions_end_at, new Date(t0 + 5 * dayMs).toISOString());
  assert.equal(customCheck.value.voting_end_at, new Date(t0 + 8 * dayMs).toISOString());
  assert.equal(customCheck.value.winner_display_until, new Date(t0 + 12 * dayMs).toISOString());

  assert.equal(
    validateContestInput({ title: 'Bad', theme: 'Ice', submission_days: 0 }, t0).valid,
    false
  );
  assert.equal(
    validateContestInput({ title: 'Bad', theme: 'Ice', voting_days: 99 }, t0).valid,
    false
  );
  assert.equal(
    validateContestInput({ title: 'Bad', theme: 'Ice', winner_days: 2.5 }, t0).valid,
    false
  );

  const timedContest = {
    id: 'c-timed',
    title: 'Timed Paint-Off',
    status: 'open',
    created_at: new Date(t0).toISOString(),
    ...customCheck.value,
  };
  assert.equal(getEffectiveContestPhase(timedContest, t0 + 1 * dayMs), 'submissions');
  assert.equal(getEffectiveContestPhase(timedContest, t0 + 6 * dayMs), 'voting');
  assert.equal(getEffectiveContestPhase(timedContest, t0 + 9 * dayMs), 'winner');
  assert.equal(getEffectiveContestPhase(timedContest, t0 + 13 * dayMs), 'archived');

  const legacyCompleted = {
    id: 'c-legacy',
    title: 'Legacy',
    status: 'completed',
    updated_at: new Date(t0).toISOString(),
  };
  assert.equal(getEffectiveContestPhase(legacyCompleted, t0 + 2 * dayMs), 'winner');
  assert.equal(getEffectiveContestPhase(legacyCompleted, t0 + 8 * dayMs), 'archived');

  const list = [
    {
      id: 'c-sub',
      title: 'Submissions One',
      status: 'open',
      created_at: new Date(t0).toISOString(),
      submissions_end_at: new Date(t0 + 4 * dayMs).toISOString(),
      voting_end_at: new Date(t0 + 8 * dayMs).toISOString(),
      winner_display_until: new Date(t0 + 12 * dayMs).toISOString(),
    },
    {
      id: 'c-vote',
      title: 'Voting One',
      status: 'voting',
      created_at: new Date(t0 - dayMs).toISOString(),
      submissions_end_at: new Date(t0 - dayMs).toISOString(),
      voting_end_at: new Date(t0 + 2 * dayMs).toISOString(),
      winner_display_until: new Date(t0 + 6 * dayMs).toISOString(),
    },
    {
      id: 'c-win',
      title: 'Winner One',
      status: 'completed',
      winner_name: 'Mavis',
      created_at: new Date(t0 - 2 * dayMs).toISOString(),
      winner_display_until: new Date(t0 + 5 * dayMs).toISOString(),
    },
  ];

  // Voting takes priority over submissions and winner
  assert.equal(getContestBannerState(list, new Set(), t0)?.dismissKey, 'c-vote:voting');
  // Dismissing voting falls through to submissions
  assert.equal(
    getContestBannerState(list, new Set(['c-vote:voting']), t0)?.dismissKey,
    'c-sub:submissions'
  );
  // Dismissing voting & submissions falls through to winner
  assert.equal(
    getContestBannerState(list, new Set(['c-vote:voting', 'c-sub:submissions']), t0)?.dismissKey,
    'c-win:winner'
  );
  // Once the contest moves to its next stage, dismissal of the previous stage no longer hides it
  assert.equal(
    getContestBannerState([list[0]], new Set(['c-sub:submissions']), t0 + 5 * dayMs)?.dismissKey,
    'c-sub:voting'
  );
  // All dismissed returns null
  assert.equal(
    getContestBannerState(
      list,
      new Set(['c-vote:voting', 'c-sub:submissions', 'c-win:winner']),
      t0
    ),
    null
  );
});

test('custom contest badge validation, sanitizers, and single active contest check (#61)', () => {
  const dayMs = 86400000;
  const t0 = Date.parse('2027-01-01T12:00:00.000Z');

  // Defaults to empty strings when omitted
  const defaults = validateContestInput({ title: 'Winter', theme: 'Ice' }, t0);
  assert.equal(defaults.valid, true);
  assert.equal(defaults.value.badge_label, '');
  assert.equal(defaults.value.badge_tooltip, '');

  // Trims valid custom label and tooltip
  const custom = validateContestInput(
    {
      title: 'Winter',
      theme: 'Ice',
      badge_label: '  Frost Champion  ',
      badge_tooltip: '  Winner of the icy painting duel  ',
    },
    t0
  );
  assert.equal(custom.valid, true);
  assert.equal(custom.value.badge_label, 'Frost Champion');
  assert.equal(custom.value.badge_tooltip, 'Winner of the icy painting duel');

  // Rejects overly long custom badge text (> 50) and tooltip (> 200)
  assert.equal(
    validateContestInput({ title: 'Winter', theme: 'Ice', badge_label: 'A'.repeat(51) }, t0).valid,
    false
  );
  assert.equal(
    validateContestInput({ title: 'Winter', theme: 'Ice', badge_tooltip: 'B'.repeat(201) }, t0)
      .valid,
    false
  );

  // Sanitizers preserve trimmed custom badge text & tooltip
  const sanitizedContest = sanitizeContestRecord({
    id: 'c-1',
    title: 'Winter',
    theme: 'Ice',
    badge_id: 'contest_3',
    badge_label: '  Frost Champion ',
    badge_tooltip: ' Best snowy base ',
  });
  assert.equal(sanitizedContest.badge_label, 'Frost Champion');
  assert.equal(sanitizedContest.badge_tooltip, 'Best snowy base');

  const sanitizedWin = sanitizeWinningMiniatureRecord({
    miniature_id: 'm-1',
    contest_id: 'c-1',
    badge_id: 'contest_3',
    badge_label: ' Frost Champion ',
    badge_tooltip: ' Best snowy base ',
  });
  assert.equal(sanitizedWin.badge_label, 'Frost Champion');
  assert.equal(sanitizedWin.badge_tooltip, 'Best snowy base');

  // getActivePaintingContest considers submissions & voting active, winner/archived inactive
  const winnerOnly = [
    {
      id: 'c-win',
      title: 'Finished Contest',
      status: 'completed',
      updated_at: new Date(t0).toISOString(),
      winner_display_until: new Date(t0 + 5 * dayMs).toISOString(),
    },
  ];
  assert.equal(getActivePaintingContest(winnerOnly, t0), null);

  const openContest = {
    id: 'c-open',
    title: 'Active One',
    status: 'open',
    submissions_end_at: new Date(t0 + 3 * dayMs).toISOString(),
    voting_end_at: new Date(t0 + 6 * dayMs).toISOString(),
    winner_display_until: new Date(t0 + 10 * dayMs).toISOString(),
  };
  assert.equal(getActivePaintingContest([...winnerOnly, openContest], t0)?.id, 'c-open');
  assert.equal(getActivePaintingContest([openContest], t0 + 4 * dayMs)?.id, 'c-open');
  assert.equal(getActivePaintingContest([openContest], t0 + 7 * dayMs), null);
});

test('AI rate-limit formatting and auth redirect validation (#6, #10)', () => {
  const hourly = formatAiRateLimitMessage({
    reason: 'hourly_limit',
    hourly_limit: 20,
    retry_after_seconds: 900,
  });
  assert.match(hourly, /20/);
  assert.match(hourly, /15/);

  const daily = formatAiRateLimitMessage({
    reason: 'daily_limit',
    daily_limit: 60,
    retry_after_seconds: 7200,
  });
  assert.match(daily, /60/);
  assert.match(daily, /2/);

  assert.equal(
    sanitizeAuthRedirectUrl('https://mavisminiatures.github.io/?auth=recovery'),
    'https://mavisminiatures.github.io/?auth=recovery'
  );
  assert.equal(
    sanitizeAuthRedirectUrl('http://localhost:5173/?auth=recovery'),
    'http://localhost:5173/?auth=recovery'
  );
  assert.equal(
    sanitizeAuthRedirectUrl('https://evil.example/steal-token'),
    'https://mavisminiatures.github.io/?auth=recovery'
  );
  assert.equal(
    sanitizeAuthRedirectUrl('javascript:alert(1)'),
    'https://mavisminiatures.github.io/?auth=recovery'
  );
});

test('transactional email builder, search expansion, and winning mini sanitizer (#1, #4, #55)', () => {
  const resend = buildTransactionalEmailRequest({
    provider: 'resend',
    apiKey: 're_test_123',
    from: 'noreply@example.com',
    fromName: "Mavis' Miniatures",
    to: 'friend@example.com',
    subject: 'Hi',
    text: 'Body',
    html: '<p>Body</p>',
  });
  assert.equal(resend.url, 'https://api.resend.com/emails');
  assert.equal(resend.headers.Authorization, 'Bearer re_test_123');
  assert.deepEqual(resend.body.to, ['friend@example.com']);

  const brevo = buildTransactionalEmailRequest({
    provider: 'brevo',
    apiKey: 'xkeysib-123',
    from: 'noreply@example.com',
    to: 'friend@example.com',
    subject: 'Hi',
    text: 'Body',
    html: '<p>Body</p>',
  });
  assert.equal(brevo.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(brevo.headers['api-key'], 'xkeysib-123');

  const postmark = buildTransactionalEmailRequest({
    provider: 'postmark',
    apiKey: 'pm-123',
    from: 'noreply@example.com',
    to: 'friend@example.com',
    subject: 'Hi',
    text: 'Body',
    html: '<p>Body</p>',
  });
  assert.equal(postmark.url, 'https://api.postmarkapp.com/email');
  assert.equal(postmark.headers['X-Postmark-Server-Token'], 'pm-123');

  assert.throws(() =>
    buildTransactionalEmailRequest({
      provider: 'unknown',
      apiKey: 'k',
      from: 'a@b.com',
      to: 'c@d.com',
      subject: 'Hi',
      text: 'Body',
      html: '<p>Body</p>',
    })
  );

  setLocale('de', { persist: false });
  assert.equal(expandLocalizedSearchQuery('Drache'), 'Dragon');
  assert.equal(expandLocalizedSearchQuery('Winzig'), 'Tiny');
  assert.equal(expandLocalizedSearchQuery('Goblin'), 'Goblin');
  setLocale('en', { persist: false });

  assert.equal(
    sanitizePublicContributorRecord({ username: 'Mavis' }).show_decorations_on_cards,
    true
  );
  assert.equal(
    sanitizePublicContributorRecord({ username: 'Mavis', show_decorations_on_cards: false })
      .show_decorations_on_cards,
    false
  );
  assert.deepEqual(
    sanitizePublicContributorRecord({
      username: 'Mavis',
      public_libraries: [
        {
          id: 'lib-1',
          name: 'Boss Pack',
          description: 'Endgame bosses',
          miniature_ids: ['m-1', 'm-2', 'm-1'],
          miniature_count: 6,
        },
        { id: '', name: 'Ignored' },
      ],
    }).public_libraries,
    [
      {
        id: 'lib-1',
        name: 'Boss Pack',
        description: 'Endgame bosses',
        miniatureIds: ['m-1', 'm-2'],
        miniatureCount: 6,
      },
    ]
  );
  assert.equal(sanitizeWinningMiniatureRecord({ contest_title: 'Missing ID' }), null);
  assert.deepEqual(
    sanitizeWinningMiniatureRecord({
      miniature_id: 'm-1',
      contest_id: 'c-1',
      contest_title: 'Winter Paint-Off',
      contest_theme: 'Frost',
      badge_id: 'contest_1',
      winner_name: 'Mavis',
      completed_at: '2027-01-01T00:00:00Z',
    }),
    {
      miniature_id: 'm-1',
      contest_id: 'c-1',
      contest_title: 'Winter Paint-Off',
      contest_theme: 'Frost',
      badge_id: 'contest_1',
      badge_label: '',
      badge_tooltip: '',
      winner_name: 'Mavis',
      completed_at: '2027-01-01T00:00:00Z',
    }
  );
});

test('sortFeedbackItems groups open before reviewed, newest first, without mutating input', () => {
  const input = [
    { id: 'r-old', status: 'reviewed', created_at: '2026-12-01T10:00:00.000Z' },
    { id: 'o-old', status: 'open', created_at: '2026-12-02T10:00:00.000Z' },
    { id: 'u-1', status: 'archived', created_at: '2026-12-10T10:00:00.000Z' },
    { id: 'r-new', status: 'reviewed', created_at: '2026-12-05T10:00:00.000Z' },
    { id: 'o-new', status: 'open', created_at: '2026-12-08T10:00:00.000Z' },
    { id: 'o-bad-date', status: 'open', created_at: 'not-a-date' },
  ];
  const originalIds = input.map((i) => i.id);

  const sorted = sortFeedbackItems([...input, null]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['o-new', 'o-old', 'o-bad-date', 'r-new', 'r-old', 'u-1']
  );
  assert.deepEqual(
    input.map((i) => i.id),
    originalIds
  );
});

test('validateFeedbackCommentInput validates length and localizes errors', () => {
  assert.deepEqual(validateFeedbackCommentInput('  Looking into this  '), {
    valid: true,
    value: 'Looking into this',
    error: '',
  });

  assert.equal(validateFeedbackCommentInput('   ').valid, false);
  assert.match(validateFeedbackCommentInput('').error, /1 and 2000/i);
  assert.equal(validateFeedbackCommentInput('a'.repeat(2001)).valid, false);

  setLocale('de', { persist: false });
  assert.match(validateFeedbackCommentInput('').error, /1 und 2000/i);
  setLocale('en', { persist: false });
});

test('sanitizeFeedbackCommentRecord, sanitizeFeedbackRecord comments, and isMissingFeedbackCommentsTableError', () => {
  const comment = sanitizeFeedbackCommentRecord({
    id: 'c-1',
    feedback_id: 'f-1',
    author_id: 'u-1',
    author_name: '  Mavis ',
    body: '  Fixed in next release  ',
    created_at: '2027-01-02T09:00:00.000Z',
  });
  assert.deepEqual(comment, {
    id: 'c-1',
    feedback_id: 'f-1',
    author_id: 'u-1',
    author_name: 'Mavis',
    body: 'Fixed in next release',
    created_at: '2027-01-02T09:00:00.000Z',
  });

  const withComments = sanitizeFeedbackRecord({
    id: 'f-1',
    title: 'Bug',
    description: 'Something broke here',
    comments: [comment],
  });
  assert.equal(withComments.comments.length, 1);
  assert.equal(withComments.comments[0].body, 'Fixed in next release');

  const withoutComments = sanitizeFeedbackRecord({
    id: 'f-2',
    title: 'Feature',
    description: 'Add a cool new thing',
  });
  assert.deepEqual(withoutComments.comments, []);

  assert.equal(isMissingFeedbackCommentsTableError({ code: '42P01', message: '' }), true);
  assert.equal(isMissingFeedbackCommentsTableError({ code: 'PGRST205', message: '' }), true);
  assert.equal(
    isMissingFeedbackCommentsTableError({
      code: '',
      message: "Could not find the table 'public.feedback_comments' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingFeedbackCommentsTableError({
      code: '42501',
      message: 'permission denied for table feedback_comments',
    }),
    false
  );
  assert.equal(isMissingFeedbackCommentsTableError(null), false);
});

test('validateModelInfoUrl, formatModelInfoLinkLabel, and miniature model_info_url sanitizer/error helper', () => {
  assert.deepEqual(validateModelInfoUrl(''), { valid: true, value: '', error: '' });
  assert.deepEqual(validateModelInfoUrl('   '), { valid: true, value: '', error: '' });
  assert.deepEqual(validateModelInfoUrl('  https://www.myminifactory.com/object/3d-print-123  '), {
    valid: true,
    value: 'https://www.myminifactory.com/object/3d-print-123',
    error: '',
  });
  assert.deepEqual(validateModelInfoUrl('http://example.com/shop'), {
    valid: true,
    value: 'http://example.com/shop',
    error: '',
  });

  assert.equal(validateModelInfoUrl('javascript:alert(1)').valid, false);
  assert.equal(validateModelInfoUrl('ftp://example.com/file.stl').valid, false);
  assert.equal(validateModelInfoUrl('not a url').valid, false);
  assert.equal(validateModelInfoUrl(`https://example.com/${'a'.repeat(1000)}`).valid, false);

  setLocale('de', { persist: false });
  assert.match(validateModelInfoUrl('javascript:alert(1)').error, /https:\/\/ oder http:\/\//i);
  setLocale('en', { persist: false });

  assert.equal(
    formatModelInfoLinkLabel('https://www.myminifactory.com/object/dragon'),
    'myminifactory.com'
  );
  assert.equal(formatModelInfoLinkLabel('https://cults3d.com/en/3d-model/goblin'), 'cults3d.com');
  assert.equal(formatModelInfoLinkLabel('not-a-url'), 'not-a-url');
  assert.equal(formatModelInfoLinkLabel(''), '');

  assert.equal(
    sanitizeMiniatureRecord({
      id: 'm-1',
      name: 'Dragon',
      owner: 'Mavis',
      model_info_url: '  https://cults3d.com/dragon  ',
    }).model_info_url,
    'https://cults3d.com/dragon'
  );
  assert.equal(
    sanitizeMiniatureRecord({ id: 'm-2', name: 'Goblin', owner: 'Mavis' }).model_info_url,
    ''
  );

  assert.equal(
    isMissingModelInfoUrlColumnError({ code: '42703', message: 'column model_info_url missing' }),
    true
  );
  assert.equal(
    isMissingModelInfoUrlColumnError({
      code: 'PGRST204',
      message: "Could not find the 'model_info_url' column of 'miniatures' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingModelInfoUrlColumnError({
      code: '42703',
      message: 'column location_override missing',
    }),
    false
  );
  assert.equal(isMissingModelInfoUrlColumnError(null), false);
});

test('containsEmoji and validateUsername reject emojis while allowing normal characters', () => {
  for (const ok of ['Mavis', 'Marc_91', 'Müller-Österreich', 'Jean-Luc', '12345', 'User #1']) {
    assert.equal(containsEmoji(ok), false, `Expected no emoji in "${ok}"`);
    assert.equal(validateUsername(ok).valid, true, `Expected valid username "${ok}"`);
  }

  for (const bad of [
    'Mavis😀',
    'Mavis🛡️',
    'Mavis⚔️',
    'Mavis👑',
    'Mavis🖌️',
    'Mavis✨',
    'Mavis🐉',
    'Mavis🇨🇭',
    'Mavis1️⃣',
    'Mavis❤️',
    'Mavis👨‍🎨',
  ]) {
    assert.equal(containsEmoji(bad), true, `Expected emoji in "${bad}"`);
    const res = validateUsername(bad);
    assert.equal(res.valid, false, `Expected invalid username "${bad}"`);
    assert.equal(res.error, 'Username cannot contain emojis.');
  }

  setLocale('de', { persist: false });
  assert.match(validateUsername('Mavis😀').error, /Emojis/i);
  setLocale('en', { persist: false });
});

test('multiple miniature images helpers normalize, navigate without looping, and prioritize arrows (#80)', () => {
  assert.deepEqual(normalizeAdditionalImages(null), []);
  assert.deepEqual(
    normalizeAdditionalImages([
      { url: ' https://example.com/2.webp ', path: ' u/2.webp ' },
      { url: 'https://example.com/2.webp', path: 'dup' },
      { url: '' },
      null,
      { image_url: 'https://example.com/3.webp' },
    ]),
    [
      { url: 'https://example.com/2.webp', path: 'u/2.webp' },
      { url: 'https://example.com/3.webp', path: null },
    ]
  );
  assert.equal(
    normalizeAdditionalImages(
      Array.from({ length: 15 }, (_, i) => ({ url: `https://example.com/${i}.webp` })),
      9
    ).length,
    9
  );

  const mini = {
    id: 'm1',
    name: 'Knight',
    owner: 'Mavis',
    image_url: 'https://example.com/1.webp',
    image_path: 'u/1.webp',
    thumbnail_url: 'https://example.com/1-thumb.webp',
    thumbnail_path: 'u/thumbs/1.webp',
    additional_images: [
      { url: 'https://example.com/1.webp', path: 'dup-primary' },
      { url: 'https://example.com/2.webp', path: 'u/2.webp' },
      { url: 'https://example.com/3.webp', path: null },
    ],
  };
  const images = getMiniatureImages(mini);
  assert.equal(images.length, 3);
  assert.equal(images[0].isPrimary, true);
  assert.equal(images[0].thumbnail_url, 'https://example.com/1-thumb.webp');
  assert.equal(images[1].url, 'https://example.com/2.webp');
  assert.equal(images[1].isPrimary, false);
  assert.equal(images[2].url, 'https://example.com/3.webp');

  assert.deepEqual(getImageNavigationState([], 0), {
    index: -1,
    total: 0,
    hasPrev: false,
    hasNext: false,
  });
  assert.deepEqual(getImageNavigationState(images, 0), {
    index: 0,
    total: 3,
    hasPrev: false,
    hasNext: true,
  });
  assert.deepEqual(getImageNavigationState(images, 1), {
    index: 1,
    total: 3,
    hasPrev: true,
    hasNext: true,
  });
  assert.deepEqual(getImageNavigationState(images, 2), {
    index: 2,
    total: 3,
    hasPrev: true,
    hasNext: false,
  });
  assert.deepEqual(getImageNavigationState(images, 99), {
    index: 2,
    total: 3,
    hasPrev: true,
    hasNext: false,
  });

  // Arrow priority: images first, skip to next/prev mini only at boundaries, no looping
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 0,
      direction: 1,
      hasPrevMini: true,
      hasNextMini: true,
    }),
    { type: 'image', index: 1 }
  );
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 2,
      direction: 1,
      hasPrevMini: true,
      hasNextMini: true,
    }),
    { type: 'mini', direction: 1 }
  );
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 2,
      direction: 1,
      hasPrevMini: true,
      hasNextMini: false,
    }),
    { type: 'none' }
  );
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 1,
      direction: -1,
      hasPrevMini: true,
      hasNextMini: true,
    }),
    { type: 'image', index: 0 }
  );
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 0,
      direction: -1,
      hasPrevMini: true,
      hasNextMini: true,
    }),
    { type: 'mini', direction: -1 }
  );
  assert.deepEqual(
    resolveDetailArrowAction({
      imageCount: 3,
      imageIndex: 0,
      direction: -1,
      hasPrevMini: false,
      hasNextMini: true,
    }),
    { type: 'none' }
  );

  // Sanitizer and missing column error helper
  const sanitized = sanitizeMiniatureRecord(mini);
  assert.deepEqual(sanitized.additional_images, [
    { url: 'https://example.com/1.webp', path: 'dup-primary' },
    { url: 'https://example.com/2.webp', path: 'u/2.webp' },
    { url: 'https://example.com/3.webp', path: null },
  ]);
  assert.equal(
    isMissingAdditionalImagesColumnError({
      code: '42703',
      message: 'column miniatures.additional_images does not exist',
    }),
    true
  );
  assert.equal(
    isMissingAdditionalImagesColumnError({
      code: 'PGRST204',
      message: "Could not find the 'additional_images' column of 'miniatures' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingAdditionalImagesColumnError({ code: '42703', message: 'column other missing' }),
    false
  );
});

test('partitionOwnerFacets groups followed owners first while preserving order and without mutating input', () => {
  const owners = [
    { value: 'Alex', count: 2 },
    { value: 'Bella', count: 5 },
    { value: 'Mavis', count: 8 },
    { value: 'Sarah', count: 1 },
    { value: 'Unmatched', count: 1 },
  ];
  const snapshot = owners.map((o) => o.value);
  const contributorsByName = new Map([
    ['alex', { id: 'u-alex', username: 'Alex' }],
    ['bella', { id: 'u-bella', username: 'Bella' }],
    ['mavis', { id: 'u-mavis', username: 'Mavis' }],
    ['sarah', { id: 'u-sarah', username: 'Sarah' }],
  ]);

  assert.deepEqual(partitionOwnerFacets(owners, null, contributorsByName), {
    followed: [],
    others: owners,
  });

  assert.deepEqual(partitionOwnerFacets(owners, new Set(), contributorsByName), {
    followed: [],
    others: owners,
  });

  const mixed = partitionOwnerFacets(owners, new Set(['u-sarah', 'u-bella']), contributorsByName);
  assert.deepEqual(
    mixed.followed.map((o) => o.value),
    ['Bella', 'Sarah']
  );
  assert.deepEqual(
    mixed.others.map((o) => o.value),
    ['Alex', 'Mavis', 'Unmatched']
  );

  // Array input with mixed-case owner matching
  const caseRes = partitionOwnerFacets(
    [
      { value: 'mAvIs', count: 1 },
      { value: 'Alex', count: 1 },
    ],
    ['u-mavis'],
    contributorsByName
  );
  assert.deepEqual(
    caseRes.followed.map((o) => o.value),
    ['mAvIs']
  );
  assert.deepEqual(
    caseRes.others.map((o) => o.value),
    ['Alex']
  );

  // All matched owners followed
  const allFollowed = partitionOwnerFacets(
    [
      { value: 'Alex', count: 1 },
      { value: 'Mavis', count: 2 },
    ],
    new Set(['u-alex', 'u-mavis']),
    contributorsByName
  );
  assert.deepEqual(
    allFollowed.followed.map((o) => o.value),
    ['Alex', 'Mavis']
  );
  assert.deepEqual(allFollowed.others, []);

  // Original input array untouched
  assert.deepEqual(
    owners.map((o) => o.value),
    snapshot
  );
});

test('isMissingFollowsTableError detects missing table or schema cache errors only', () => {
  assert.equal(
    isMissingFollowsTableError({ code: '42P01', message: 'relation "user_follows" missing' }),
    true
  );
  assert.equal(
    isMissingFollowsTableError({
      code: 'PGRST205',
      message: "Could not find the table 'public.user_follows' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingFollowsTableError({
      code: '42703',
      message: 'column user_follows.other does not exist',
    }),
    true
  );
  assert.equal(
    isMissingFollowsTableError({ code: '42703', message: 'column miniatures.foo does not exist' }),
    false
  );
  assert.equal(isMissingFollowsTableError(null), false);
});

test('createLocalFollowsAdapter persists deduplicated follows and toggles cleanly', async () => {
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, val) => {
        store.set(key, String(val));
      },
      removeItem: (key) => {
        store.delete(key);
      },
    },
  });

  try {
    const adapter = createLocalFollowsAdapter('test_follows_key');
    assert.deepEqual(await adapter.loadFollows(), { followedUserIds: [], source: 'local' });

    assert.equal(await adapter.toggleFollow('u-1', true), true);
    assert.equal(await adapter.toggleFollow(' u-1 ', true), true);
    assert.equal(await adapter.toggleFollow('u-2', true), true);
    assert.deepEqual(await adapter.loadFollows(), {
      followedUserIds: ['u-1', 'u-2'],
      source: 'local',
    });

    assert.equal(await adapter.toggleFollow('u-1', false), false);
    assert.deepEqual(await adapter.loadFollows(), {
      followedUserIds: ['u-2'],
      source: 'local',
    });

    // Malformed JSON degrades gracefully
    globalThis.localStorage.setItem('test_follows_key', '{not-json');
    assert.deepEqual(await adapter.loadFollows(), { followedUserIds: [], source: 'local' });
  } finally {
    if (prevDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test('invite code helpers normalize, validate, generate, evaluate status, and build links (#11)', () => {
  assert.equal(normalizeInviteCode('  mavis-k7 p9  '), 'MAVIS-K7P9');
  assert.equal(normalizeInviteCode(null), '');

  assert.deepEqual(validateInviteCodeFormat(''), { valid: true, value: '', error: '' });
  assert.equal(validateInviteCodeFormat('', { required: true }).valid, false);
  assert.equal(validateInviteCodeFormat('ab').valid, false);
  assert.equal(validateInviteCodeFormat('bad!code').valid, false);
  assert.deepEqual(validateInviteCodeFormat(' mavis-2027_a '), {
    valid: true,
    value: 'MAVIS-2027_A',
    error: '',
  });

  const generated = generateRandomInviteCode('zurich');
  assert.match(generated, /^ZURICH-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

  const validCreate = validateInviteCodeCreateInput({
    code: ' club-night ',
    label: 'Friday Table',
    maxUses: '15',
    expiresInDays: '30',
  });
  assert.deepEqual(validCreate, {
    valid: true,
    value: {
      code: 'CLUB-NIGHT',
      label: 'Friday Table',
      maxUses: 15,
      expiresInDays: 30,
    },
    error: '',
  });
  assert.equal(validateInviteCodeCreateInput({ maxUses: '0' }).valid, false);
  assert.equal(validateInviteCodeCreateInput({ expiresInDays: '400' }).valid, false);
  assert.equal(validateInviteCodeCreateInput({ label: 'x'.repeat(81) }).valid, false);

  const now = Date.parse('2027-01-02T12:00:00Z');
  assert.equal(getInviteCodeStatus({ is_active: true, uses_count: 1, max_uses: 5 }, now), 'active');
  assert.equal(getInviteCodeStatus({ is_active: false, uses_count: 0 }, now), 'revoked');
  assert.equal(
    getInviteCodeStatus(
      { is_active: true, uses_count: 0, expires_at: '2027-01-01T00:00:00Z' },
      now
    ),
    'expired'
  );
  assert.equal(
    getInviteCodeStatus({ is_active: true, uses_count: 5, max_uses: 5 }, now),
    'exhausted'
  );

  assert.equal(parseInviteCodeParam('?invite=mavis-k7p9q2&foo=1'), 'MAVIS-K7P9Q2');
  assert.equal(parseInviteCodeParam('?invite=x!'), '');
  assert.equal(parseInviteCodeParam('?foo=1'), '');
  assert.equal(
    buildInviteUrl('https://mavisminiatures.example/', '/', 'mavis-abc123'),
    'https://mavisminiatures.example/?invite=MAVIS-ABC123'
  );
});

test('sanitizeInviteCodeRecord, isMissingInviteCodesSchemaError, and normalizeServerStatsPayload (#1, #11)', () => {
  assert.equal(sanitizeInviteCodeRecord(null), null);
  const rec = sanitizeInviteCodeRecord({
    id: 'inv-1',
    code: ' mavis-demo ',
    label: ' Demo ',
    max_uses: '10',
    uses_count: '2',
    is_active: true,
    created_by_name: ' Mavis ',
  });
  assert.equal(rec.code, 'MAVIS-DEMO');
  assert.equal(rec.label, 'Demo');
  assert.equal(rec.max_uses, 10);
  assert.equal(rec.uses_count, 2);
  assert.equal(rec.created_by_name, 'Mavis');

  assert.equal(
    isMissingInviteCodesSchemaError({ code: '42P01', message: 'relation missing' }),
    true
  );
  assert.equal(isMissingInviteCodesSchemaError({ code: 'PGRST205', message: 'not found' }), true);
  assert.equal(
    isMissingInviteCodesSchemaError({
      code: '42703',
      message: 'column public.invite_codes.foo does not exist',
    }),
    true
  );
  assert.equal(isMissingInviteCodesSchemaError({ code: '23505', message: 'duplicate key' }), false);

  assert.equal(normalizeServerStatsPayload(null), null);
  assert.deepEqual(
    normalizeServerStatsPayload({
      unique_count: 10,
      total_units: 20,
      painted_count: 15,
      lendable_count: 18,
      display_only_count: 2,
      available_count: 14,
      borrowed_count: 4,
      borrowed_units: 4,
    }),
    {
      uniqueCount: 10,
      totalUnits: 20,
      paintedCount: 15,
      paintedPercent: 75,
      lendableCount: 18,
      displayOnlyCount: 2,
      availableCount: 14,
      borrowedCount: 4,
      borrowedUnits: 4,
    }
  );
  assert.equal(normalizeServerStatsPayload({ total_units: 0, painted_count: 0 }).paintedPercent, 0);
});

test('private vs public visibility and unapproved upload rules (#62)', () => {
  const pending = { id: 'u-pending', username: 'Newbie', approved: false, is_blocked: false };
  const blocked = { id: 'u-blocked', username: 'Banned', approved: false, is_blocked: true };
  const approved = { id: 'u-ok', username: 'Alex', approved: true, is_blocked: false };

  assert.equal(canUploadMiniatures(null), false);
  assert.equal(canUploadMiniatures(blocked), false);
  assert.equal(canUploadMiniatures(pending), true);
  assert.equal(canUploadMiniatures(approved), true);

  const privateOwn = {
    id: 'm1',
    name: 'Private Test',
    owner: 'Newbie',
    owner_id: 'u-pending',
    created_by: 'u-pending',
    is_public: false,
    lendable: true,
    additional_images: [{ url: 'https://example.com/2.jpg' }],
  };
  const publicOwn = {
    id: 'm2',
    name: 'Public Own',
    owner: 'Newbie',
    owner_id: 'u-pending',
    created_by: 'u-pending',
    is_public: true,
    lendable: true,
  };
  const otherPrivate = {
    id: 'm3',
    name: 'Other Private',
    owner: 'Alex',
    owner_id: 'u-ok',
    created_by: 'u-ok',
    is_public: false,
    lendable: false,
  };

  assert.equal(countMiniatureImages(privateOwn), 2);
  assert.equal(countMiniatureImages(publicOwn), 1);
  assert.equal(countUserUploadedImages([privateOwn, publicOwn, otherPrivate], pending), 3);
  assert.equal(
    countUserUploadedImages([privateOwn, publicOwn, otherPrivate], pending, {
      excludeMiniatureId: 'm1',
    }),
    1
  );

  // Unapproved users can edit/delete only their own private miniatures
  assert.equal(canEditMiniature(privateOwn, pending), true);
  assert.equal(canEditMiniature(publicOwn, pending), false);
  assert.equal(canEditMiniature(otherPrivate, pending), false);
  assert.equal(canEditMiniature(privateOwn, blocked), false);

  // Private miniatures are never lendable or borrowable
  const privAvail = getMiniatureAvailability(privateOwn, []);
  assert.equal(privAvail.lendable, false);
  assert.equal(privAvail.status, 'not-lendable');
  assert.equal(canRequestBorrow(otherPrivate, pending, { lendable: true, availableQty: 1 }), false);
  assert.equal(
    canRequestBorrow(otherPrivate, approved, { lendable: true, availableQty: 1 }),
    false
  );

  // Sanitizer defaults is_public to true and forces lendable false when private
  const sanitizedPriv = sanitizeMiniatureRecord(privateOwn);
  assert.equal(sanitizedPriv.is_public, false);
  assert.equal(sanitizedPriv.lendable, false);
  const sanitizedPub = sanitizeMiniatureRecord({ id: 'm4', name: 'Hero', owner: 'Alex' });
  assert.equal(sanitizedPub.is_public, true);
  assert.equal(sanitizedPub.lendable, true);

  // Filter & URL round-trip support visibility
  const all = [privateOwn, publicOwn, otherPrivate];
  assert.deepEqual(
    filterMiniatures(all, { visibility: 'public' }).map((m) => m.id),
    ['m2']
  );
  assert.deepEqual(
    filterMiniatures(all, { visibility: 'private' }).map((m) => m.id),
    ['m3', 'm1']
  );
  assert.equal(parseFilterParams('?vis=private').filters.visibility, 'private');
  assert.equal(parseFilterParams('?vis=public').filters.visibility, 'public');
  assert.equal(parseFilterParams('?vis=invalid').filters.visibility, '');
  assert.equal(buildFilterSearch('', { visibility: 'private' }), '?vis=private');
  assert.equal(buildFilterSearch('?vis=private', { visibility: '' }), '');
});
