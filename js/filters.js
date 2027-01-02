/**
 * Pure filtering, normalization, and facet helpers (no DOM/browser globals).
 */

import { t, translateCreatureType, translateSize } from './i18n.js';
import { isRedundantRegion } from './locations.js';

/**
 * Normalizes a single tag into a clean lowercase slug.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeTag(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-/]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Normalizes an array or comma-separated string of tags into unique sorted slugs.
 * @param {string[]|string|null|undefined} input
 * @returns {string[]}
 */
export function normalizeTags(input) {
  let rawList = [];
  if (Array.isArray(input)) {
    rawList = input;
  } else if (typeof input === 'string') {
    rawList = input.split(',');
  }
  const unique = new Set();
  for (const item of rawList) {
    const clean = normalizeTag(String(item ?? ''));
    if (clean) unique.add(clean);
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}

/**
 * Converts a simple username (or full email) into the login email expected by Supabase Auth.
 * @param {string} input
 * @param {string} [domain='mavis.local']
 * @returns {string}
 */
export function usernameToEmail(input, domain = 'mavis.local') {
  const clean = String(input ?? '')
    .trim()
    .toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return `${clean}@${domain}`;
}

/**
 * Extracts a friendly display name from a Supabase or demo user object.
 * @param {object|null|undefined} user
 * @returns {string}
 */
export function displayNameFromUser(user) {
  const metaName = user?.user_metadata?.display_name;
  if (typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim();
  }
  const email = user?.email;
  if (typeof email === 'string' && email.includes('@')) {
    const local = email.split('@')[0].trim();
    if (local) {
      return local.charAt(0).toUpperCase() + local.slice(1);
    }
  }
  return t('common.adventurer');
}

const EMOJI_PATTERN = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F|\u200D|\u20E3)/u;

/**
 * Returns true if the input string contains an emoji or pictographic sequence.
 * Uses Extended_Pictographic rather than Emoji so ASCII digits, #, and * are allowed.
 * @param {string} raw
 * @returns {boolean}
 */
export function containsEmoji(raw) {
  return EMOJI_PATTERN.test(String(raw ?? ''));
}

/**
 * Validates a contributor username for account updates.
 * @param {string} raw
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateUsername(raw) {
  const value = String(raw ?? '').trim();
  if (value.length < 2 || value.length > 40) {
    return {
      valid: false,
      value,
      error: t('validation.usernameLength'),
    };
  }
  if (value.includes('@')) {
    return {
      valid: false,
      value,
      error: t('validation.usernameAt'),
    };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(value)) {
    return {
      valid: false,
      value,
      error: t('validation.usernameControl'),
    };
  }
  if (containsEmoji(value)) {
    return {
      valid: false,
      value,
      error: t('validation.usernameEmoji'),
    };
  }
  return { valid: true, value, error: '' };
}

/**
 * Validates a real contact email address (rejecting empty, malformed, or synthetic local emails).
 * @param {string} raw
 * @param {string} [syntheticDomain='mavis.local']
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateContactEmail(raw, syntheticDomain = 'mavis.local') {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!value) {
    return { valid: false, value, error: t('validation.emailRequired') };
  }
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return { valid: false, value, error: t('validation.emailInvalid') };
  }
  const cleanDomain = String(syntheticDomain ?? '')
    .trim()
    .toLowerCase();
  if (cleanDomain && value.endsWith(`@${cleanDomain}`)) {
    return { valid: false, value, error: t('validation.emailReal') };
  }
  return { valid: true, value, error: '' };
}

/**
 * Validates a password change submission.
 * @param {string} newPassword
 * @param {string} confirmPassword
 * @returns {{ valid: boolean, error: string }}
 */
export function validatePasswordChange(newPassword, confirmPassword) {
  const next = String(newPassword ?? '');
  const confirm = String(confirmPassword ?? '');
  if (next.length < 6) {
    return { valid: false, error: t('validation.passwordMinLength') };
  }
  if (next !== confirm) {
    return { valid: false, error: t('validation.passwordMismatch') };
  }
  return { valid: true, error: '' };
}

/**
 * Returns true when an email string looks valid and is not on the synthetic local domain.
 * @param {string|null|undefined} raw
 * @param {string} [syntheticDomain='mavis.local']
 * @returns {boolean}
 */
export function isRealEmail(raw, syntheticDomain = 'mavis.local') {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!value || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return false;
  }
  const cleanDomain = String(syntheticDomain ?? '')
    .trim()
    .toLowerCase();
  if (cleanDomain && value.endsWith(`@${cleanDomain}`)) {
    return false;
  }
  return true;
}

/**
 * Computes the user's email confirmation state for Account Settings, password recovery,
 * and email notifications.
 * @param {object|null|undefined} profile
 * @param {string} [syntheticDomain='mavis.local']
 * @returns {{ status: 'confirmed'|'pending'|'unregistered', confirmedEmail: string, pendingEmail: string, draftEmail: string, isEmailChange: boolean, canResetPassword: boolean, canReceiveNotifications: boolean }}
 */
export function getEmailConfirmationState(profile, syntheticDomain = 'mavis.local') {
  if (!profile) {
    return {
      status: 'unregistered',
      confirmedEmail: '',
      pendingEmail: '',
      draftEmail: '',
      isEmailChange: false,
      canResetPassword: false,
      canReceiveNotifications: false,
    };
  }

  const loginEmail = String(profile.email ?? '')
    .trim()
    .toLowerCase();
  const loginIsReal = isRealEmail(loginEmail, syntheticDomain);
  const confirmedEmail = loginIsReal && Boolean(profile.email_confirmed_at) ? loginEmail : '';

  const rawPending = String(profile.pending_email ?? '')
    .trim()
    .toLowerCase();
  const isEmailChange = Boolean(
    isRealEmail(rawPending, syntheticDomain) && rawPending !== confirmedEmail
  );
  let pendingEmail = isEmailChange ? rawPending : '';

  if (!confirmedEmail && loginIsReal && !pendingEmail) {
    pendingEmail = loginEmail;
  }

  let status = 'unregistered';
  if (pendingEmail) {
    status = 'pending';
  } else if (confirmedEmail) {
    status = 'confirmed';
  }

  const canUseEmail = Boolean(confirmedEmail);
  return {
    status,
    confirmedEmail,
    pendingEmail,
    draftEmail: pendingEmail || confirmedEmail,
    isEmailChange,
    canResetPassword: canUseEmail,
    canReceiveNotifications: canUseEmail,
  };
}

/**
 * Parses Supabase auth redirect query parameters and hash fragments.
 * @param {string} search
 * @param {string} hash
 * @returns {{ authAction: string, callbackType: string, isRecovery: boolean, isEmailConfirmation: boolean, hasInfoMessage: boolean, infoMessage: string, hasError: boolean, errorCode: string, errorMessage: string, hasAuthParams: boolean }}
 */
export function parseAuthCallbackParams(search = '', hash = '') {
  const searchParams = new URLSearchParams(String(search ?? ''));
  const cleanHash = String(hash ?? '').replace(/^#/, '');
  const hashParams = new URLSearchParams(cleanHash);

  const authAction = String(searchParams.get('auth') ?? '')
    .trim()
    .toLowerCase();
  const code = String(searchParams.get('code') ?? '').trim();
  const callbackType = String(hashParams.get('type') ?? '')
    .trim()
    .toLowerCase();
  const hasAccessToken = Boolean(hashParams.get('access_token'));
  const infoMessage = String(hashParams.get('message') || searchParams.get('message') || '').trim();
  const hasInfoMessage = Boolean(infoMessage);

  const errorCode = String(
    hashParams.get('error_code') ||
      searchParams.get('error_code') ||
      hashParams.get('error') ||
      searchParams.get('error') ||
      ''
  ).trim();
  const errorDescription = String(
    hashParams.get('error_description') || searchParams.get('error_description') || ''
  ).trim();

  const hasError = Boolean(errorCode || errorDescription);
  const errorMessage = errorDescription || errorCode;
  const isRecovery = !hasError && (authAction === 'recovery' || callbackType === 'recovery');
  const isEmailConfirmation =
    !hasError &&
    !hasInfoMessage &&
    (authAction === 'email-confirmed' ||
      callbackType === 'signup' ||
      callbackType === 'email_change');
  const hasAuthParams = Boolean(
    authAction || code || callbackType || hasAccessToken || hasError || hasInfoMessage
  );

  return {
    authAction,
    callbackType,
    isRecovery,
    isEmailConfirmation,
    hasInfoMessage,
    infoMessage,
    hasError,
    errorCode,
    errorMessage,
    hasAuthParams,
  };
}

/**
 * Returns a clear message explaining why a password reset request is ineligible.
 * @param {{ eligible?: boolean, reason?: string }|null|undefined} result
 * @returns {string}
 */
export function getPasswordResetEligibilityMessage(result) {
  if (result && result.eligible) return '';
  if (result && result.reason === 'unconfirmed') {
    return t('validation.resetUnconfirmed');
  }
  return t('validation.resetNotFound');
}

/**
 * Returns the user's registered real email address, ignoring synthetic local login emails.
 * @param {object|null|undefined} profile
 * @param {string} [syntheticDomain='mavis.local']
 * @returns {string}
 */
export function getRegisteredEmail(profile, syntheticDomain = 'mavis.local') {
  if (!profile) return '';
  const state = getEmailConfirmationState(profile, syntheticDomain);
  if (state.confirmedEmail) return state.confirmedEmail;

  const loginEmail = String(profile.email ?? '').trim();
  if (loginEmail && isRealEmail(loginEmail, syntheticDomain)) {
    return loginEmail;
  }
  return '';
}

function sortFacetMap(map) {
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, undefined, { sensitivity: 'base' }));
}

/**
 * Formats a contributor's coarse location label (City, Region, Country).
 * @param {object|null|undefined} loc
 * @returns {string}
 */
export function formatCoarseLocation(loc) {
  if (!loc) return '';
  const city = String(loc.location_city ?? '').trim();
  const region = isRedundantRegion(city, loc.location_region)
    ? ''
    : String(loc.location_region ?? '').trim();
  const country = String(loc.location_country ?? '').trim();
  return [city, region, country].filter(Boolean).join(', ');
}

/**
 * Resolves the effective public location and exchange preferences for a miniature,
 * preferring an optional per-miniature override over the owner's profile location.
 * @param {object|null|undefined} mini
 * @param {Map<string, object>|null|undefined} contributorsByName
 * @returns {{ label: string, isOverride: boolean, placeId: string, localGameStore: string, pickupHubs: string, exchangePreferences: string[], exchangeNotes: string }}
 */
export function getEffectiveMiniatureLocation(mini, contributorsByName = null) {
  const ownerKey = String(mini?.owner ?? '')
    .trim()
    .toLowerCase();
  const contrib =
    contributorsByName && typeof contributorsByName.get === 'function' && ownerKey
      ? contributorsByName.get(ownerKey) || null
      : null;

  const override = String(mini?.location_override ?? '').trim();
  const profileLoc = formatCoarseLocation(contrib);
  return {
    label: override || profileLoc,
    isOverride: Boolean(override),
    placeId: String(contrib?.location_place_id ?? '').trim(),
    localGameStore: String(contrib?.local_game_store ?? '').trim(),
    pickupHubs: String(contrib?.pickup_hubs ?? '').trim(),
    exchangePreferences: Array.isArray(contrib?.exchange_preferences)
      ? contrib.exchange_preferences
      : [],
    exchangeNotes: String(contrib?.exchange_notes ?? '').trim(),
  };
}

const ALLOWED_EXCHANGE_PREFS = new Set([
  'local_pickup',
  'local_game_store',
  'willing_to_ship',
  'known_players_only',
]);
const ALLOWED_HOBBY_SPECIALTIES = new Set([
  'painter',
  '3d_printer',
  'dm',
  'terrain_builder',
  'sculptor',
  'collector',
]);

/**
 * Validates and normalizes contributor location & hobby profile details.
 * @param {object} [input={}]
 * @returns {{ valid: boolean, value: object, error: string }}
 */
export function validateProfileDetailsInput(input = {}) {
  const location_place_id = String(input.location_place_id ?? '').trim();
  const location_country = String(input.location_country ?? '').trim();
  const rawRegion = String(input.location_region ?? '').trim();
  const location_city = String(input.location_city ?? '').trim();
  const location_region = isRedundantRegion(location_city, rawRegion) ? '' : rawRegion;
  const local_game_store = String(input.local_game_store ?? '').trim();
  const pickup_hubs = String(input.pickup_hubs ?? '').trim();
  const exchange_notes = String(input.exchange_notes ?? '').trim();
  const bio = String(input.bio ?? '').trim();

  if (location_place_id.length > 80) {
    return { valid: false, value: null, error: t('validation.cityLength') };
  }
  if (location_country.length > 60) {
    return { valid: false, value: null, error: t('validation.countryLength') };
  }
  if (location_region.length > 80) {
    return { valid: false, value: null, error: t('validation.regionLength') };
  }
  if (location_city.length > 80) {
    return { valid: false, value: null, error: t('validation.cityLength') };
  }
  if (local_game_store.length > 120) {
    return { valid: false, value: null, error: t('validation.localGameStoreLength') };
  }
  if (pickup_hubs.length > 160) {
    return { valid: false, value: null, error: t('validation.pickupHubsLength') };
  }
  if (exchange_notes.length > 240) {
    return { valid: false, value: null, error: t('validation.exchangeNotesLength') };
  }
  if (bio.length > 300) {
    return { valid: false, value: null, error: t('validation.bioLength') };
  }

  const exchange_preferences = Array.from(
    new Set(
      (Array.isArray(input.exchange_preferences) ? input.exchange_preferences : [])
        .map((v) => String(v ?? '').trim())
        .filter((v) => ALLOWED_EXCHANGE_PREFS.has(v))
    )
  ).sort();

  const specialties = Array.from(
    new Set(
      (Array.isArray(input.specialties) ? input.specialties : [])
        .map((v) => String(v ?? '').trim())
        .filter((v) => ALLOWED_HOBBY_SPECIALTIES.has(v))
    )
  ).sort();

  const favorite_systems = Array.from(
    new Set(
      (Array.isArray(input.favorite_systems) ? input.favorite_systems : [])
        .map((v) => String(v ?? '').trim())
        .filter((v) => v && v.length <= 80)
    )
  ).sort((a, b) => a.localeCompare(b));

  return {
    valid: true,
    value: {
      location_place_id,
      location_country,
      location_region,
      location_city,
      local_game_store,
      pickup_hubs,
      exchange_preferences,
      exchange_notes,
      bio,
      favorite_systems,
      specialties,
    },
    error: '',
  };
}

/**
 * Collects counts for owners, tags, creatureTypes, sizes, systems, and locations across miniatures.
 * @param {Array<object>} miniatures
 * @param {Map<string, object>|null} [contributorsByName=null]
 * @returns {{ owners: Array, tags: Array, creatureTypes: Array, sizes: Array, systems: Array, locations: Array }}
 */
export function collectFacets(miniatures, contributorsByName = null) {
  const ownerMap = new Map();
  const tagMap = new Map();
  const typeMap = new Map();
  const sizeMap = new Map();
  const systemMap = new Map();
  const locationMap = new Map();

  for (const mini of miniatures || []) {
    const owner = String(mini.owner ?? '').trim();
    if (owner) {
      ownerMap.set(owner, (ownerMap.get(owner) || 0) + 1);
    }

    const creatureType = String(mini.creature_type ?? '').trim();
    if (creatureType) {
      typeMap.set(creatureType, (typeMap.get(creatureType) || 0) + 1);
    }

    const size = String(mini.size ?? '').trim();
    if (size) {
      sizeMap.set(size, (sizeMap.get(size) || 0) + 1);
    }

    const system = String(mini.system ?? '').trim();
    if (system) {
      systemMap.set(system, (systemMap.get(system) || 0) + 1);
    }

    const loc = getEffectiveMiniatureLocation(mini, contributorsByName).label;
    if (loc) {
      locationMap.set(loc, (locationMap.get(loc) || 0) + 1);
    }

    const tags = normalizeTags(mini.tags);
    for (const tag of tags) {
      tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    }
  }

  return {
    owners: sortFacetMap(ownerMap),
    tags: sortFacetMap(tagMap),
    creatureTypes: sortFacetMap(typeMap),
    sizes: sortFacetMap(sizeMap),
    systems: sortFacetMap(systemMap),
    locations: sortFacetMap(locationMap),
  };
}

/**
 * Splits owner facet items into followed owners and other owners while preserving order.
 * @param {Array<{ value: string, count?: number }>} owners
 * @param {Set<string>|Array<string>|null|undefined} [followedUserIds=null]
 * @param {Map<string, object>|null|undefined} [contributorsByName=null]
 * @returns {{ followed: Array<{ value: string, count?: number }>, others: Array<{ value: string, count?: number }> }}
 */
export function partitionOwnerFacets(owners, followedUserIds = null, contributorsByName = null) {
  const followedSet = new Set();
  if (followedUserIds instanceof Set || Array.isArray(followedUserIds)) {
    for (const id of followedUserIds) {
      const clean = String(id ?? '').trim();
      if (clean) followedSet.add(clean);
    }
  }

  const followed = [];
  const others = [];
  const hasLookup =
    followedSet.size > 0 && contributorsByName && typeof contributorsByName.get === 'function';

  for (const item of owners || []) {
    let isFollowed = false;
    if (hasLookup) {
      const key = String(item?.value ?? '')
        .trim()
        .toLowerCase();
      const contrib = key ? contributorsByName.get(key) : null;
      const contribId = String(contrib?.id ?? '').trim();
      isFollowed = Boolean(contribId && followedSet.has(contribId));
    }
    if (isFollowed) {
      followed.push(item);
    } else {
      others.push(item);
    }
  }

  return { followed, others };
}

/**
 * Builds a map of miniature_id -> total actively borrowed quantity from
 * either a Map, summary rows ({ miniature_id, borrowed_quantity }), or loan rows.
 * @param {Map<string, number>|Array<object>|null|undefined} entries
 * @returns {Map<string, number>}
 */
export function buildBorrowedQuantityMap(entries) {
  const map = new Map();
  if (!entries) return map;

  if (entries instanceof Map) {
    for (const [miniId, qty] of entries.entries()) {
      if (!miniId) continue;
      const parsed = Math.max(0, Number.parseInt(qty, 10) || 0);
      if (parsed > 0) {
        map.set(miniId, parsed);
      }
    }
    return map;
  }

  for (const entry of entries) {
    if (!entry || !entry.miniature_id) continue;
    if (entry.borrowed_quantity !== undefined) {
      const q = Math.max(0, Number.parseInt(entry.borrowed_quantity, 10) || 0);
      if (q > 0) {
        map.set(entry.miniature_id, (map.get(entry.miniature_id) || 0) + q);
      }
    } else if (entry.status === 'active') {
      const q = Math.max(1, Number.parseInt(entry.quantity, 10) || 1);
      map.set(entry.miniature_id, (map.get(entry.miniature_id) || 0) + q);
    }
  }

  return map;
}

/**
 * Computes lending availability for a miniature given either a borrowed-quantity Map,
 * public availability summary rows, or loan records.
 * @param {object} mini
 * @param {Map<string, number>|Array<object>} [loanData=[]]
 * @returns {{ total: number, borrowedQty: number, availableQty: number, pendingCount: number, lendable: boolean, status: string, activeLoans: Array<object> }}
 */
export function getMiniatureAvailability(mini, loanData = []) {
  const total = Math.max(1, Number.parseInt(mini?.quantity, 10) || 1);
  const lendable = mini?.is_public !== false && mini?.lendable !== false;
  const activeLoans = [];
  let borrowedQty = 0;
  let pendingCount = 0;

  if (loanData instanceof Map) {
    borrowedQty = Math.max(0, Number.parseInt(loanData.get(mini?.id), 10) || 0);
  } else if (Array.isArray(loanData)) {
    for (const entry of loanData) {
      if (!entry || entry.miniature_id !== mini?.id) continue;
      if (entry.borrowed_quantity !== undefined) {
        borrowedQty += Math.max(0, Number.parseInt(entry.borrowed_quantity, 10) || 0);
      } else if (entry.status === 'active') {
        const q = Math.max(1, Number.parseInt(entry.quantity, 10) || 1);
        borrowedQty += q;
        activeLoans.push(entry);
      } else if (entry.status === 'pending') {
        pendingCount += 1;
      }
    }
  }

  const availableQty = lendable ? Math.max(0, total - borrowedQty) : 0;

  let status = 'available';
  if (!lendable) {
    status = 'not-lendable';
  } else if (availableQty === 0) {
    status = 'borrowed';
  } else if (borrowedQty > 0) {
    status = 'partial';
  }

  return {
    total,
    borrowedQty,
    availableQty,
    pendingCount,
    lendable,
    status,
    activeLoans,
  };
}

/**
 * Formats an availability summary into a public pill label and CSS class
 * without exposing any borrower identity.
 * @param {{ lendable?: boolean, status?: string, total?: number, availableQty?: number }|null|undefined} avail
 * @returns {{ text: string, cls: string }}
 */
export function describeAvailability(avail) {
  if (!avail || !avail.lendable) {
    return { text: t('availability.displayOnly'), cls: 'not-lendable' };
  }
  if (avail.status === 'borrowed') {
    return {
      text: (avail.total || 1) > 1 ? t('availability.allLentOut') : t('availability.borrowed'),
      cls: 'borrowed',
    };
  }
  if (avail.status === 'partial') {
    return {
      text: t('availability.partial', { available: avail.availableQty, total: avail.total }),
      cls: 'partial',
    };
  }
  return {
    text:
      (avail.total || 1) > 1
        ? t('availability.availableMulti', { total: avail.total })
        : t('availability.available'),
    cls: 'available',
  };
}

/**
 * Filters and sorts miniatures without mutating the input array.
 * @param {Array<object>} miniatures
 * @param {object} [state]
 * @param {Array<object>|Map<string, number>} [loans=[]]
 * @param {{ favouriteIds?: Set<string>|Array<string>, libraries?: Array<object> }|null} [collections=null]
 * @returns {Array<object>}
 */
export function filterMiniatures(miniatures, state = {}, loans = [], collections = null) {
  const {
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
    sortBy = 'name-asc',
    favouritesOnly = false,
    libraryId = '',
  } = state;

  const q = String(query).trim().toLowerCase();
  const selectedOwners = new Set(
    (owners || []).map((o) => String(o).trim().toLowerCase()).filter(Boolean)
  );
  const selectedType = String(creatureType).trim().toLowerCase();
  const selectedSize = String(size).trim().toLowerCase();
  const selectedSystem = String(system).trim().toLowerCase();
  const selectedLocation = String(location).trim().toLowerCase();
  const selectedAvailability = String(availability).trim().toLowerCase();
  const selectedVisibility = String(visibility).trim().toLowerCase();
  const selectedTags = normalizeTags(tags);
  const selectedLibraryId = String(libraryId ?? '').trim();
  const contributorsByName = collections?.contributorsByName || null;

  let favouriteSet = null;
  if (favouritesOnly) {
    const rawFavs = collections?.favouriteIds;
    if (rawFavs instanceof Set) {
      favouriteSet = rawFavs;
    } else if (Array.isArray(rawFavs)) {
      favouriteSet = new Set(rawFavs);
    } else {
      favouriteSet = new Set();
    }
  }

  let libraryItemSet = null;
  if (selectedLibraryId) {
    const libs = Array.isArray(collections?.libraries) ? collections.libraries : [];
    const targetLib = libs.find((lib) => lib && lib.id === selectedLibraryId);
    libraryItemSet = new Set(Array.isArray(targetLib?.miniatureIds) ? targetLib.miniatureIds : []);
  } else if (collections?.sharedLibrary && Array.isArray(collections.sharedLibrary.miniatureIds)) {
    libraryItemSet = new Set(collections.sharedLibrary.miniatureIds);
  }

  const filtered = (miniatures || []).filter((mini) => {
    if (favouriteSet && !favouriteSet.has(mini.id)) return false;
    if (libraryItemSet && !libraryItemSet.has(mini.id)) return false;

    if (selectedOwners.size > 0) {
      const miniOwner = String(mini.owner ?? '')
        .trim()
        .toLowerCase();
      if (!selectedOwners.has(miniOwner)) return false;
    }

    if (selectedType) {
      const miniType = String(mini.creature_type ?? '')
        .trim()
        .toLowerCase();
      if (miniType !== selectedType) return false;
    }

    if (selectedSize) {
      const miniSize = String(mini.size ?? '')
        .trim()
        .toLowerCase();
      if (miniSize !== selectedSize) return false;
    }

    if (selectedSystem) {
      const miniSystem = String(mini.system ?? '')
        .trim()
        .toLowerCase();
      if (miniSystem !== selectedSystem) return false;
    }

    if (selectedVisibility === 'public' && mini.is_public === false) return false;
    if (selectedVisibility === 'private' && mini.is_public !== false) return false;

    const effectiveLocation =
      selectedLocation || q
        ? getEffectiveMiniatureLocation(mini, contributorsByName)
        : { label: '', pickupHubs: '' };

    if (selectedLocation) {
      if (!effectiveLocation.label.toLowerCase().includes(selectedLocation)) return false;
    }

    if (selectedAvailability) {
      const avail = getMiniatureAvailability(mini, loans);
      if (selectedAvailability === 'available') {
        if (!avail.lendable || avail.availableQty <= 0) return false;
      } else if (selectedAvailability === 'borrowed') {
        if (avail.borrowedQty <= 0) return false;
      } else if (selectedAvailability === 'display-only') {
        if (avail.lendable) return false;
      }
    }

    const miniTags = normalizeTags(mini.tags);
    if (selectedTags.length > 0) {
      const miniTagSet = new Set(miniTags);
      if (tagMode === 'or') {
        const anyMatch = selectedTags.some((t) => miniTagSet.has(t));
        if (!anyMatch) return false;
      } else {
        const allMatch = selectedTags.every((t) => miniTagSet.has(t));
        if (!allMatch) return false;
      }
    }

    if (q) {
      const haystack = [
        mini.name,
        mini.owner,
        mini.creature_type,
        translateCreatureType(mini.creature_type),
        mini.size,
        translateSize(mini.size),
        mini.system,
        effectiveLocation.label,
        effectiveLocation.pickupHubs,
        mini.subtitle,
        mini.notes,
        miniTags.join(' '),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  const sorted = filtered.slice();
  sorted.sort((a, b) => {
    const nameA = String(a.name ?? '');
    const nameB = String(b.name ?? '');

    if (sortBy === 'name-desc') {
      return nameB.localeCompare(nameA, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'newest') {
      const timeA = Date.parse(a.created_at || '') || 0;
      const timeB = Date.parse(b.created_at || '') || 0;
      if (timeB !== timeA) return timeB - timeA;
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'owner') {
      const ownerA = String(a.owner ?? '');
      const ownerB = String(b.owner ?? '');
      const ownerCmp = ownerA.localeCompare(ownerB, undefined, { sensitivity: 'base' });
      if (ownerCmp !== 0) return ownerCmp;
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    }
    return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  });

  return sorted;
}

/**
 * Returns true when a contributor profile has been approved and is not blocked.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function canContribute(profile) {
  return Boolean(profile && profile.approved === true && !profile.is_blocked);
}

/**
 * Returns true when a signed-in user can upload miniature images (approved users
 * for public/private entries, and unapproved unblocked users for up to 5 private images).
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function canUploadMiniatures(profile) {
  return Boolean(profile && !profile.is_blocked);
}

/**
 * Counts how many total images (cover + additional images) belong to a miniature record.
 * @param {object|null|undefined} mini
 * @returns {number}
 */
export function countMiniatureImages(mini) {
  if (!mini) return 0;
  return 1 + normalizeAdditionalImages(mini.additional_images).length;
}

/**
 * Counts total uploaded images across miniatures owned or created by a profile.
 * @param {Array<object>} miniatures
 * @param {object|null|undefined} profile
 * @param {{ excludeMiniatureId?: string|null }} [options={}]
 * @returns {number}
 */
export function countUserUploadedImages(miniatures, profile, { excludeMiniatureId = null } = {}) {
  if (!profile) return 0;
  const uid = String(profile.id ?? '').trim();
  const nameKey = String(profile.username ?? '')
    .trim()
    .toLowerCase();
  const excludeId = excludeMiniatureId ? String(excludeMiniatureId).trim() : '';
  let total = 0;

  for (const mini of Array.isArray(miniatures) ? miniatures : []) {
    if (!mini) continue;
    if (excludeId && String(mini.id ?? '') === excludeId) continue;
    const ownerId = String(mini.owner_id ?? '').trim();
    const createdBy = String(mini.created_by ?? '').trim();
    const ownerName = String(mini.owner ?? '')
      .trim()
      .toLowerCase();
    const belongsToUser =
      (uid && (ownerId === uid || createdBy === uid)) ||
      (!ownerId && nameKey && ownerName === nameKey);
    if (belongsToUser) {
      total += countMiniatureImages(mini);
    }
  }
  return total;
}

/**
 * Returns true when a contributor profile is blocked by a moderator or admin.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isBlocked(profile) {
  return Boolean(profile && profile.is_blocked === true);
}

/**
 * Returns the normalized role string for a contributor profile.
 * @param {object|null|undefined} profile
 * @returns {'admin'|'community_admin'|'contributor'}
 */
export function getUserRole(profile) {
  if (!profile) return 'contributor';
  if (profile.is_admin === true || profile.role === 'admin') return 'admin';
  if (profile.role === 'community_admin') return 'community_admin';
  return 'contributor';
}

/**
 * Returns true when a contributor profile has Super Admin privileges and is not blocked.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isAdmin(profile) {
  return Boolean(profile && getUserRole(profile) === 'admin' && !profile.is_blocked);
}

/**
 * Returns true when a contributor profile has Community Admin (moderator) privileges and is not blocked.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isCommunityAdmin(profile) {
  return Boolean(profile && getUserRole(profile) === 'community_admin' && !profile.is_blocked);
}

/**
 * Returns true when a contributor profile can moderate users and deactivate uploads.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isModerator(profile) {
  return isAdmin(profile) || isCommunityAdmin(profile);
}

/**
 * Returns true when the given contributor profile can edit or delete a miniature.
 * Admins can manage any entry; approved contributors can manage entries they own
 * (matched by created_by user id or case-insensitive owner username).
 * @param {object|null|undefined} mini
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function canEditMiniature(mini, profile) {
  if (!mini || !profile || profile.is_blocked) return false;
  if (isAdmin(profile)) return true;

  const isCreator = Boolean(mini.created_by && profile.id && mini.created_by === profile.id);
  const isOwnerId = Boolean(mini.owner_id && profile.id && mini.owner_id === profile.id);
  const miniOwner = String(mini.owner ?? '')
    .trim()
    .toLowerCase();
  const profileName = String(profile.username ?? '')
    .trim()
    .toLowerCase();
  const isOwnerName = Boolean(
    !mini.owner_id && miniOwner && profileName && miniOwner === profileName
  );
  const isOwner = isCreator || isOwnerId || isOwnerName;

  if (canContribute(profile)) {
    return isOwner;
  }

  return Boolean(isOwner && mini.is_public === false);
}

/**
 * Returns true when the given profile is the owner of the miniature.
 * For admins, a miniature uploaded on someone else's behalf (different owner name)
 * is not treated as owned by the admin even if created_by matches their id.
 * @param {object|null|undefined} mini
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isMiniatureOwner(mini, profile) {
  if (!mini || !profile) return false;

  const miniOwner = String(mini.owner ?? '')
    .trim()
    .toLowerCase();
  const profileName = String(profile.username ?? '')
    .trim()
    .toLowerCase();

  if (miniOwner && profileName) {
    if (miniOwner === profileName) return true;
    if (isAdmin(profile)) return false;
  }

  return Boolean(mini.created_by && profile.id && mini.created_by === profile.id);
}

/**
 * Returns true when an approved contributor (including admins) can request to borrow
 * a miniature they do not own and that has available lendable quantity.
 * @param {object|null|undefined} mini
 * @param {object|null|undefined} profile
 * @param {{ lendable?: boolean, availableQty?: number }|null|undefined} avail
 * @returns {boolean}
 */
export function canRequestBorrow(mini, profile, avail) {
  if (!mini || !canContribute(profile)) return false;
  if (mini.is_public === false) return false;
  if (isMiniatureOwner(mini, profile)) return false;
  return Boolean(avail && avail.lendable && avail.availableQty > 0);
}

/**
 * Sorts contributor profiles for the admin review panel:
 * 1. Pending users (!approved) first, newest created_at first
 * 2. Admins next, alphabetically by username
 * 3. Approved non-admins, alphabetically by username
 * @param {Array<object>} profiles
 * @returns {Array<object>}
 */
export function sortProfilesForAdmin(profiles) {
  return (profiles || []).slice().sort((a, b) => {
    const aApproved = Boolean(a.approved);
    const bApproved = Boolean(b.approved);
    if (aApproved !== bApproved) {
      return aApproved ? 1 : -1;
    }

    if (!aApproved && !bApproved) {
      const timeA = Date.parse(a.created_at || '') || 0;
      const timeB = Date.parse(b.created_at || '') || 0;
      if (timeB !== timeA) return timeB - timeA;
    } else {
      const roleRank = (p) => {
        const role = getUserRole(p);
        if (role === 'admin') return 0;
        if (role === 'community_admin') return 1;
        return 2;
      };
      const rankDiff = roleRank(a) - roleRank(b);
      if (rankDiff !== 0) {
        return rankDiff;
      }
    }

    return String(a.username ?? '').localeCompare(String(b.username ?? ''), undefined, {
      sensitivity: 'base',
    });
  });
}

/**
 * Parses URL query parameters for a live shared library (`?sharedLib=<id>`) or a
 * self-contained snapshot library (`?libName=...&libDesc=...&libItems=id1,id2`).
 * @param {string} [search='']
 * @returns {{ type: 'live', id: string } | { type: 'snapshot', name: string, description: string, miniatureIds: string[] } | null}
 */
export function parseSharedLibraryParams(search = '') {
  const params = new URLSearchParams(String(search ?? ''));
  const liveId = String(params.get('sharedLib') ?? '').trim();
  if (liveId) {
    return { type: 'live', id: liveId };
  }

  const rawItems = params.get('libItems');
  if (rawItems !== null) {
    const seen = new Set();
    const miniatureIds = [];
    for (const part of String(rawItems).split(',')) {
      const clean = part.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        miniatureIds.push(clean);
        if (miniatureIds.length >= 200) break;
      }
    }
    const name =
      String(params.get('libName') ?? '')
        .trim()
        .slice(0, 80) || 'Shared Library';
    const description = String(params.get('libDesc') ?? '')
      .trim()
      .slice(0, 300);
    return { type: 'snapshot', name, description, miniatureIds };
  }

  return null;
}

/**
 * Builds a shareable URL for a custom library. Uses a short live link when backed by
 * a public Supabase library row, or a self-contained snapshot link otherwise.
 * @param {string} origin
 * @param {string} pathname
 * @param {{ id?: string, name?: string, description?: string, miniatureIds?: string[] }} library
 * @param {{ live?: boolean }} [options]
 * @returns {string}
 */
export function buildSharedLibraryUrl(origin, pathname, library, { live = false } = {}) {
  const base = `${String(origin ?? '')}${String(pathname ?? '')}`;
  if (live && library?.id) {
    return `${base}?sharedLib=${encodeURIComponent(String(library.id))}`;
  }

  const params = new URLSearchParams();
  const name = String(library?.name ?? '')
    .trim()
    .slice(0, 80);
  const desc = String(library?.description ?? '')
    .trim()
    .slice(0, 300);
  const seen = new Set();
  const ids = [];
  for (const id of Array.isArray(library?.miniatureIds) ? library.miniatureIds : []) {
    const clean = String(id ?? '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      ids.push(clean);
      if (ids.length >= 200) break;
    }
  }
  if (name) params.set('libName', name);
  if (desc) params.set('libDesc', desc);
  params.set('libItems', ids.join(','));
  return `${base}?${params.toString()}`;
}

/**
 * Validates a custom library name and description.
 * @param {{ name?: string, description?: string }} [input={}]
 * @returns {{ valid: boolean, name: string, description: string, error: string }}
 */
export function validateLibraryInput({ name = '', description = '' } = {}) {
  const cleanName = String(name ?? '').trim();
  const cleanDescription = String(description ?? '').trim();
  if (cleanName.length < 1 || cleanName.length > 80) {
    return {
      valid: false,
      name: cleanName,
      description: cleanDescription,
      error: t('validation.libraryNameLength'),
    };
  }
  if (cleanDescription.length > 300) {
    return {
      valid: false,
      name: cleanName,
      description: cleanDescription,
      error: t('validation.libraryDescLength'),
    };
  }
  return {
    valid: true,
    name: cleanName,
    description: cleanDescription,
    error: '',
  };
}

/**
 * Filters contributor profiles case-insensitively by username or email without mutating input.
 * @param {Array<object>} profiles
 * @param {string} [query='']
 * @returns {Array<object>}
 */
export function filterProfilesByQuery(profiles, query = '') {
  const list = Array.isArray(profiles) ? profiles.slice() : [];
  const q = String(query ?? '')
    .trim()
    .toLowerCase();
  if (!q) return list;
  return list.filter((profile) => {
    const username = String(profile?.username ?? '').toLowerCase();
    const email = String(profile?.email ?? '').toLowerCase();
    return username.includes(q) || email.includes(q);
  });
}

/**
 * Sanitizes a user-typed search term before interpolating into a PostgREST `ilike` filter.
 * Strips filter syntax and wildcard characters, collapses whitespace, and caps length.
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizePostgrestSearchTerm(raw) {
  return String(raw ?? '')
    .replace(/[,()%_*\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Validates a Looking for Group (LFG) tabletop game listing submission.
 * @param {object} [input={}]
 * @returns {{ valid: boolean, value: object|null, error: string }}
 */
export function validateGameListingInput(input = {}) {
  const title = String(input.title ?? '').trim();
  const game_system = String(input.game_system ?? '').trim();
  const play_format = input.play_format === 'campaign' ? 'campaign' : 'one_shot';
  const mode = ['in_person', 'online', 'hybrid'].includes(input.mode) ? input.mode : 'in_person';
  const schedule_text = String(input.schedule_text ?? '').trim();
  const location_text = String(input.location_text ?? '').trim();
  const description = String(input.description ?? '').trim();
  const parsedSeats = Number.parseInt(String(input.open_seats ?? 4), 10);
  const open_seats = Number.isFinite(parsedSeats) ? parsedSeats : 0;
  const beginner_friendly = Boolean(input.beginner_friendly);

  if (title.length < 3 || title.length > 100) {
    return { valid: false, value: null, error: t('validation.lfgTitleLength') };
  }
  if (!game_system || game_system.length > 80) {
    return { valid: false, value: null, error: t('validation.lfgSystemRequired') };
  }
  if (schedule_text.length < 2 || schedule_text.length > 120) {
    return { valid: false, value: null, error: t('validation.lfgScheduleLength') };
  }
  if (location_text.length > 120) {
    return { valid: false, value: null, error: t('validation.lfgLocationLength') };
  }
  if (open_seats < 1 || open_seats > 20) {
    return { valid: false, value: null, error: t('validation.lfgSeatsRange') };
  }
  if (description.length > 1000) {
    return { valid: false, value: null, error: t('validation.lfgDescLength') };
  }

  return {
    valid: true,
    value: {
      title,
      game_system,
      play_format,
      mode,
      schedule_text,
      location_text,
      open_seats,
      beginner_friendly,
      description,
    },
    error: '',
  };
}

/**
 * Filters LFG game listings without mutating the input array.
 * @param {Array<object>} [listings=[]]
 * @param {{ system?: string, mode?: string, openOnly?: boolean, beginnerOnly?: boolean, query?: string }} [filters={}]
 * @returns {Array<object>}
 */
export function filterGameListings(listings = [], filters = {}) {
  const sys = String(filters.system ?? '')
    .trim()
    .toLowerCase();
  const mode = String(filters.mode ?? '')
    .trim()
    .toLowerCase();
  const openOnly = Boolean(filters.openOnly);
  const beginnerOnly = Boolean(filters.beginnerOnly);
  const q = String(filters.query ?? '')
    .trim()
    .toLowerCase();

  return (Array.isArray(listings) ? listings : []).filter((listing) => {
    if (!listing) return false;
    if (openOnly && listing.status !== 'open') return false;
    if (beginnerOnly && !listing.beginner_friendly) return false;
    if (
      sys &&
      String(listing.game_system ?? '')
        .trim()
        .toLowerCase() !== sys
    ) {
      return false;
    }
    if (
      mode &&
      String(listing.mode ?? '')
        .trim()
        .toLowerCase() !== mode
    ) {
      return false;
    }
    if (q) {
      const hay = [
        listing.title,
        listing.game_system,
        listing.host_name,
        listing.location_text,
        listing.schedule_text,
        listing.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Validates an optional miniature Model Information URL (shop page or 3D print file link).
 * @param {string} raw
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateModelInfoUrl(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) {
    return { valid: true, value: '', error: '' };
  }
  if (clean.length > 1000) {
    return { valid: false, value: clean, error: t('editor.modelInfoUrlTooLong') };
  }
  try {
    const parsed = new URL(clean);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.hostname) {
      return { valid: false, value: clean, error: t('editor.modelInfoUrlProtocolError') };
    }
    return { valid: true, value: clean, error: '' };
  } catch {
    return { valid: false, value: clean, error: t('editor.modelInfoUrlProtocolError') };
  }
}

/**
 * Formats a safe display label for a Model Information link using its hostname.
 * @param {string} raw
 * @returns {string}
 */
export function formatModelInfoLinkLabel(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    return parsed.hostname.replace(/^www\./i, '') || clean;
  } catch {
    return clean;
  }
}

/**
 * Validates a user-submitted bug report or feature request.
 * @param {{ category?: string, title?: string, description?: string }} input
 * @returns {{ valid: boolean, category: string, title: string, description: string, error: string }}
 */
export function validateFeedbackSubmission({ category = '', title = '', description = '' } = {}) {
  const cleanCategory = String(category ?? '')
    .trim()
    .toLowerCase();
  const cleanTitle = String(title ?? '').trim();
  const cleanDescription = String(description ?? '').trim();

  if (cleanCategory !== 'bug' && cleanCategory !== 'feature') {
    return {
      valid: false,
      category: cleanCategory,
      title: cleanTitle,
      description: cleanDescription,
      error: t('validation.feedbackCategory'),
    };
  }
  if (cleanTitle.length < 3 || cleanTitle.length > 120) {
    return {
      valid: false,
      category: cleanCategory,
      title: cleanTitle,
      description: cleanDescription,
      error: t('validation.feedbackTitleLength'),
    };
  }
  if (cleanDescription.length < 10 || cleanDescription.length > 2000) {
    return {
      valid: false,
      category: cleanCategory,
      title: cleanTitle,
      description: cleanDescription,
      error: t('validation.feedbackDescLength'),
    };
  }
  return {
    valid: true,
    category: cleanCategory,
    title: cleanTitle,
    description: cleanDescription,
    error: '',
  };
}

/**
 * Validates a comment on a submitted feedback entry.
 * @param {string} body
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateFeedbackCommentInput(body) {
  const clean = String(body ?? '').trim();
  if (clean.length < 1 || clean.length > 2000) {
    return { valid: false, value: clean, error: t('validation.feedbackCommentLength') };
  }
  return { valid: true, value: clean, error: '' };
}

/**
 * Sorts feedback submissions by state ('open' first, then 'reviewed', then others),
 * newest first within each state, with id tie-breaking. Does not mutate input.
 * @param {Array<object>} [items=[]]
 * @returns {Array<object>}
 */
export function sortFeedbackItems(items = []) {
  const rank = (status) => {
    const clean = String(status ?? '')
      .trim()
      .toLowerCase();
    if (clean === 'open') return 0;
    if (clean === 'reviewed') return 1;
    return 2;
  };
  const ts = (iso) => {
    const parsed = Date.parse(iso || '');
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return (Array.isArray(items) ? items : []).filter(Boolean).sort((a, b) => {
    const rankDiff = rank(a.status) - rank(b.status);
    if (rankDiff !== 0) return rankDiff;
    const timeDiff = ts(b.created_at) - ts(a.created_at);
    if (timeDiff !== 0) return timeDiff;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}

/**
 * Categorizes loans for the current user's Lending Ledger modal (newest first).
 * @param {Array<object>} loans
 * @param {Map<string, object>|Record<string, object>} miniaturesById
 * @param {object|null|undefined} profile
 * @returns {{ incoming: Array<object>, lentOut: Array<object>, myBorrows: Array<object> }}
 */
export function categorizeLoansForUser(loans, miniaturesById, profile) {
  const incoming = [];
  const lentOut = [];
  const myBorrows = [];

  if (!profile) {
    return { incoming, lentOut, myBorrows };
  }

  const getMini = (id) => {
    if (!miniaturesById) return null;
    if (typeof miniaturesById.get === 'function') {
      return miniaturesById.get(id) || null;
    }
    return miniaturesById[id] || null;
  };

  const sorted = (loans || []).slice().sort((a, b) => {
    const timeA = Date.parse(a.created_at || '') || 0;
    const timeB = Date.parse(b.created_at || '') || 0;
    return timeB - timeA;
  });

  const profileId = profile.id || null;
  const profileUsername = String(profile.username ?? '')
    .trim()
    .toLowerCase();

  for (const loan of sorted) {
    const mini = getMini(loan.miniature_id);
    const canManage = mini ? canEditMiniature(mini, profile) : false;

    const isBorrowerById = Boolean(loan.borrower_id && profileId && loan.borrower_id === profileId);
    const loanBorrowerName = String(loan.borrower_name ?? '')
      .trim()
      .toLowerCase();
    const isBorrowerByName = Boolean(
      !loan.borrower_id && profileUsername && loanBorrowerName === profileUsername
    );
    const isBorrower = isBorrowerById || isBorrowerByName;

    if (canManage && !isBorrower && loan.status === 'pending') {
      incoming.push(loan);
    }
    if (canManage && !isBorrower && loan.status === 'active') {
      lentOut.push(loan);
    }

    if (isBorrower && (loan.status === 'pending' || loan.status === 'active')) {
      myBorrows.push(loan);
    }
  }

  return { incoming, lentOut, myBorrows };
}

const VALID_AVAILABILITY_FILTERS = new Set(['available', 'borrowed', 'display-only']);
const VALID_VISIBILITY_FILTERS = new Set(['public', 'private']);
const VALID_SORT_OPTIONS = new Set(['name-asc', 'name-desc', 'newest', 'owner']);

function collectMultiParamValues(params, key) {
  const values = [];
  for (const raw of params.getAll(key)) {
    for (const part of String(raw ?? '').split(',')) {
      const clean = part.trim();
      if (clean) values.push(clean);
    }
  }
  return values;
}

/**
 * Parses URL query parameters into gallery filter state and page number.
 * @param {string} [search='']
 * @returns {{ filters: { query: string, owners: string[], creatureType: string, size: string, system: string, availability: string, tags: string[], tagMode: 'and'|'or', sortBy: string }, page: number }}
 */
export function parseFilterParams(search = '') {
  const params = new URLSearchParams(String(search ?? ''));

  const query = String(params.get('q') ?? '');

  const seenOwners = new Set();
  const owners = [];
  for (const owner of collectMultiParamValues(params, 'owners')) {
    const key = owner.toLowerCase();
    if (!seenOwners.has(key)) {
      seenOwners.add(key);
      owners.push(owner);
    }
  }

  const creatureType = String(params.get('type') ?? '').trim();
  const size = String(params.get('size') ?? '').trim();
  const system = String(params.get('system') ?? '').trim();
  const location = String(params.get('loc') ?? '').trim();

  const rawAvail = String(params.get('avail') ?? '')
    .trim()
    .toLowerCase();
  const availability = VALID_AVAILABILITY_FILTERS.has(rawAvail) ? rawAvail : '';

  const rawVis = String(params.get('vis') ?? '')
    .trim()
    .toLowerCase();
  const visibility = VALID_VISIBILITY_FILTERS.has(rawVis) ? rawVis : '';

  const tags = normalizeTags(collectMultiParamValues(params, 'tags'));

  const rawTagMode = String(params.get('tagMode') ?? '')
    .trim()
    .toLowerCase();
  const tagMode = rawTagMode === 'or' ? 'or' : 'and';

  const rawSort = String(params.get('sort') ?? '')
    .trim()
    .toLowerCase();
  const sortBy = VALID_SORT_OPTIONS.has(rawSort) ? rawSort : 'name-asc';

  const rawFav = String(params.get('fav') ?? '')
    .trim()
    .toLowerCase();
  const favouritesOnly = rawFav === '1' || rawFav === 'true';
  const libraryId = String(params.get('lib') ?? '').trim();

  const rawPage = Number.parseInt(params.get('page') ?? '', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  return {
    filters: {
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
      favouritesOnly,
      libraryId,
    },
    page,
  };
}

/**
 * Builds a query string preserving modal/unrelated params while updating gallery filter params.
 * Default/empty filter values are omitted for clean shareable URLs.
 * @param {string} [currentSearch='']
 * @param {object} [filters={}]
 * @param {number} [page=1]
 * @returns {string}
 */
export function buildFilterSearch(currentSearch = '', filters = {}, page = 1) {
  const params = new URLSearchParams(String(currentSearch ?? ''));
  for (const key of [
    'q',
    'owners',
    'type',
    'size',
    'system',
    'loc',
    'avail',
    'vis',
    'tags',
    'tagMode',
    'sort',
    'fav',
    'lib',
    'page',
  ]) {
    params.delete(key);
  }

  const query = String(filters?.query ?? '').trim();
  if (query) {
    params.set('q', query);
  }

  const seenOwners = new Set();
  const owners = [];
  for (const owner of Array.isArray(filters?.owners) ? filters.owners : []) {
    const clean = String(owner ?? '').trim();
    const key = clean.toLowerCase();
    if (clean && !seenOwners.has(key)) {
      seenOwners.add(key);
      owners.push(clean);
    }
  }
  if (owners.length > 0) {
    params.set('owners', owners.join(','));
  }

  const creatureType = String(filters?.creatureType ?? '').trim();
  if (creatureType) {
    params.set('type', creatureType);
  }

  const size = String(filters?.size ?? '').trim();
  if (size) {
    params.set('size', size);
  }

  const system = String(filters?.system ?? '').trim();
  if (system) {
    params.set('system', system);
  }

  const location = String(filters?.location ?? '').trim();
  if (location) {
    params.set('loc', location);
  }

  const avail = String(filters?.availability ?? '')
    .trim()
    .toLowerCase();
  if (VALID_AVAILABILITY_FILTERS.has(avail)) {
    params.set('avail', avail);
  }

  const vis = String(filters?.visibility ?? '')
    .trim()
    .toLowerCase();
  if (VALID_VISIBILITY_FILTERS.has(vis)) {
    params.set('vis', vis);
  }

  const tags = normalizeTags(filters?.tags);
  if (tags.length > 0) {
    params.set('tags', tags.join(','));
  }

  const tagMode = String(filters?.tagMode ?? '')
    .trim()
    .toLowerCase();
  if (tagMode === 'or') {
    params.set('tagMode', 'or');
  }

  const sortBy = String(filters?.sortBy ?? '')
    .trim()
    .toLowerCase();
  if (VALID_SORT_OPTIONS.has(sortBy) && sortBy !== 'name-asc') {
    params.set('sort', sortBy);
  }

  if (filters?.favouritesOnly) {
    params.set('fav', '1');
  }

  const libraryId = String(filters?.libraryId ?? '').trim();
  if (libraryId) {
    params.set('lib', libraryId);
  }

  const parsedPage = Number.parseInt(page, 10);
  if (Number.isFinite(parsedPage) && parsedPage > 1) {
    params.set('page', String(parsedPage));
  }

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

const VALID_LOAN_TABS = new Set(['incoming', 'lent', 'mine', 'history', 'bag']);
const VALID_FAQ_TABS = new Set(['faq', 'disclaimer', 'feedback']);

/**
 * Normalizes an array of additional miniature image records into clean `{ url, path }` objects.
 * Deduplicates by URL and skips blank entries.
 * @param {Array<object>|null|undefined} raw
 * @param {number} [maxCount=10]
 * @returns {Array<{ url: string, path: string|null }>}
 */
export function normalizeAdditionalImages(raw, maxCount = 10) {
  if (!Array.isArray(raw)) return [];
  const cap = Math.max(0, Number.parseInt(maxCount, 10) || 10);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const url = String(item.url ?? item.image_url ?? '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawPath = item.path ?? item.image_path ?? null;
    const path = rawPath ? String(rawPath).trim() || null : null;
    out.push({ url, path });
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * Returns the ordered list of all images for a miniature, with the cover image first.
 * @param {object|null|undefined} mini
 * @returns {Array<{ url: string, path: string|null, thumbnail_url: string, thumbnail_path: string|null, isPrimary: boolean }>}
 */
export function getMiniatureImages(mini) {
  if (!mini) return [];
  const out = [];
  const seen = new Set();
  const primaryUrl = String(mini.image_url ?? '').trim();
  if (primaryUrl) {
    seen.add(primaryUrl);
    out.push({
      url: primaryUrl,
      path: mini.image_path ? String(mini.image_path).trim() || null : null,
      thumbnail_url: String(mini.thumbnail_url ?? '').trim(),
      thumbnail_path: mini.thumbnail_path ? String(mini.thumbnail_path).trim() || null : null,
      isPrimary: true,
    });
  }
  for (const extra of normalizeAdditionalImages(mini.additional_images)) {
    if (seen.has(extra.url)) continue;
    seen.add(extra.url);
    out.push({
      url: extra.url,
      path: extra.path,
      thumbnail_url: '',
      thumbnail_path: null,
      isPrimary: false,
    });
  }
  return out;
}

/**
 * Computes non-looping previous/next state for images within a single miniature.
 * @param {Array<object>} images
 * @param {number} currentIndex
 * @returns {{ index: number, total: number, hasPrev: boolean, hasNext: boolean }}
 */
export function getImageNavigationState(images, currentIndex) {
  const total = Array.isArray(images) ? images.length : 0;
  if (total === 0) {
    return { index: -1, total: 0, hasPrev: false, hasNext: false };
  }
  const parsed = Number.parseInt(currentIndex, 10);
  const clamped = Math.min(total - 1, Math.max(0, Number.isFinite(parsed) ? parsed : 0));
  return {
    index: clamped,
    total,
    hasPrev: clamped > 0,
    hasNext: clamped < total - 1,
  };
}

/**
 * Resolves what Left/Right arrow navigation should do on the detail modal / lightbox:
 * images of the current miniature take priority and do not loop; only at the first/last
 * image does navigation skip to the previous/next miniature.
 * @param {{ imageCount?: number, imageIndex?: number, direction?: number, hasPrevMini?: boolean, hasNextMini?: boolean }} params
 * @returns {{ type: 'image', index: number } | { type: 'mini', direction: -1|1 } | { type: 'none' }}
 */
export function resolveDetailArrowAction({
  imageCount = 0,
  imageIndex = 0,
  direction = 1,
  hasPrevMini = false,
  hasNextMini = false,
} = {}) {
  const nav = getImageNavigationState(Array.from({ length: Math.max(0, imageCount) }), imageIndex);
  if (direction < 0) {
    if (nav.hasPrev) {
      return { type: 'image', index: nav.index - 1 };
    }
    if (hasPrevMini) {
      return { type: 'mini', direction: -1 };
    }
    return { type: 'none' };
  }
  if (nav.hasNext) {
    return { type: 'image', index: nav.index + 1 };
  }
  if (hasNextMini) {
    return { type: 'mini', direction: 1 };
  }
  return { type: 'none' };
}

/**
 * Computes previous/next navigation state for a miniature within the current visible list.
 * Stops at the ends (no wrap-around).
 * @param {Array<object>} visibleMiniatures
 * @param {string|null|undefined} currentId
 * @returns {{ index: number, total: number, hasPrev: boolean, hasNext: boolean, prev: object|null, next: object|null }}
 */
export function getDetailNavigationState(visibleMiniatures, currentId) {
  const list = Array.isArray(visibleMiniatures) ? visibleMiniatures : [];
  const total = list.length;
  if (!currentId || total === 0) {
    return { index: -1, total, hasPrev: false, hasNext: false, prev: null, next: null };
  }

  const index = list.findIndex((m) => m && m.id === currentId);
  if (index < 0) {
    return { index: -1, total, hasPrev: false, hasNext: false, prev: null, next: null };
  }

  const hasPrev = index > 0;
  const hasNext = index < total - 1;
  return {
    index,
    total,
    hasPrev,
    hasNext,
    prev: hasPrev ? list[index - 1] : null,
    next: hasNext ? list[index + 1] : null,
  };
}

/**
 * Parses URL query parameters into a shareable modal route descriptor.
 * @param {string} search
 * @returns {{ type: 'mini', id: string } | { type: 'faq', tab: string|null } | { type: 'loans', tab: string|null } | { type: 'users' } | { type: 'account' } | { type: 'none' }}
 */
export function parseModalRoute(search) {
  const params = new URLSearchParams(String(search ?? ''));
  const profileUser = String(params.get('profile') ?? '').trim();
  if (profileUser) {
    return { type: 'profile', username: profileUser };
  }
  const miniId = String(params.get('mini') ?? '').trim();
  if (miniId) {
    return { type: 'mini', id: miniId };
  }

  const modal = String(params.get('modal') ?? '')
    .trim()
    .toLowerCase();
  if (modal === 'faq') {
    const rawTab = String(params.get('tab') ?? '')
      .trim()
      .toLowerCase();
    const tab = VALID_FAQ_TABS.has(rawTab) ? rawTab : null;
    return { type: 'faq', tab };
  }
  if (modal === 'loans') {
    const rawTab = String(params.get('tab') ?? '')
      .trim()
      .toLowerCase();
    const tab = VALID_LOAN_TABS.has(rawTab) ? rawTab : null;
    return { type: 'loans', tab };
  }
  if (modal === 'users') {
    return { type: 'users' };
  }
  if (modal === 'account') {
    return { type: 'account' };
  }
  if (modal === 'profile-settings') {
    return { type: 'profile-settings' };
  }
  if (modal === 'libraries') {
    return { type: 'libraries' };
  }
  if (modal === 'lfg') {
    return { type: 'lfg' };
  }
  if (modal === 'contests') {
    const contestId = String(params.get('contest') ?? '').trim();
    return contestId ? { type: 'contests', contestId } : { type: 'contests' };
  }
  if (modal === 'forum') {
    return { type: 'forum' };
  }
  if (modal === 'preview') {
    return { type: 'preview' };
  }
  if (modal === 'messages') {
    return { type: 'messages' };
  }
  if (modal === 'profile') {
    const username = String(params.get('user') ?? '').trim();
    if (username) {
      return { type: 'profile', username };
    }
  }

  return { type: 'none' };
}

/**
 * Builds a query string preserving unrelated parameters while updating modal routing params.
 * @param {string} currentSearch
 * @param {object|null|undefined} route
 * @returns {string}
 */
export function buildModalSearch(currentSearch, route) {
  const params = new URLSearchParams(String(currentSearch ?? ''));
  params.delete('profile');
  params.delete('mini');
  params.delete('modal');
  params.delete('tab');
  params.delete('user');
  params.delete('contest');

  if (route && route.type === 'mini' && route.id) {
    params.set('mini', String(route.id));
  } else if (route && route.type === 'faq') {
    params.set('modal', 'faq');
    const tab = String(route.tab ?? '')
      .trim()
      .toLowerCase();
    if (VALID_FAQ_TABS.has(tab) && tab !== 'faq') {
      params.set('tab', tab);
    }
  } else if (route && route.type === 'loans') {
    params.set('modal', 'loans');
    const tab = String(route.tab ?? '')
      .trim()
      .toLowerCase();
    if (VALID_LOAN_TABS.has(tab)) {
      params.set('tab', tab);
    }
  } else if (route && route.type === 'users') {
    params.set('modal', 'users');
  } else if (route && route.type === 'account') {
    params.set('modal', 'account');
  } else if (route && route.type === 'profile-settings') {
    params.set('modal', 'profile-settings');
  } else if (route && route.type === 'libraries') {
    params.set('modal', 'libraries');
  } else if (route && route.type === 'lfg') {
    params.set('modal', 'lfg');
  } else if (route && route.type === 'contests') {
    params.set('modal', 'contests');
    if (route.contestId) {
      params.set('contest', String(route.contestId));
    }
  } else if (route && route.type === 'forum') {
    params.set('modal', 'forum');
  } else if (route && route.type === 'preview') {
    params.set('modal', 'preview');
  } else if (route && route.type === 'messages') {
    params.set('modal', 'messages');
  } else if (route && route.type === 'profile' && route.username) {
    params.set('profile', String(route.username));
  }

  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

/**
 * Builds a clean share URL (stripping unrelated query params) for a modal route.
 * @param {string} origin
 * @param {string} pathname
 * @param {object|null|undefined} route
 * @returns {string}
 */
export function buildShareUrl(origin, pathname, route) {
  return `${String(origin ?? '')}${String(pathname ?? '')}${buildModalSearch('', route)}`;
}

/**
 * Slices an item list into a 1-indexed page without mutating the input array.
 * @param {Array<any>} items
 * @param {number} [page=1]
 * @param {number} [pageSize=100]
 * @returns {{ items: Array<any>, currentPage: number, totalPages: number, pageSize: number, totalItems: number, startItem: number, endItem: number, hasPrev: boolean, hasNext: boolean }}
 */
export function paginateItems(items, page = 1, pageSize = 100) {
  const list = Array.isArray(items) ? items : [];
  const rawSize = Math.floor(Number(pageSize));
  const size = Number.isFinite(rawSize) && rawSize >= 1 ? rawSize : 100;
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const parsedPage = Number.parseInt(page, 10);
  const currentPage = Math.min(
    totalPages,
    Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1)
  );

  const startIndex = (currentPage - 1) * size;
  const endIndex = Math.min(totalItems, startIndex + size);

  return {
    items: list.slice(startIndex, endIndex),
    currentPage,
    totalPages,
    pageSize: size,
    totalItems,
    startItem: totalItems === 0 ? 0 : startIndex + 1,
    endItem: endIndex,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
  };
}

/**
 * Builds an ordered list of page numbers and '...' ellipsis markers for pagination controls.
 * @param {number} currentPage
 * @param {number} totalPages
 * @returns {Array<number|string>}
 */
export function getPaginationRange(currentPage, totalPages) {
  const total = Math.max(1, Math.floor(Number(totalPages)) || 1);
  if (total <= 1) return [1];
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }

  const page = Math.min(total, Math.max(1, Math.floor(Number(currentPage)) || 1));

  let start = Math.max(2, page - 1);
  let end = Math.min(total - 1, page + 1);

  if (page <= 3) {
    start = 2;
    end = 4;
  } else if (page >= total - 2) {
    start = total - 3;
    end = total - 1;
  }

  const range = [1];
  if (start > 2) {
    range.push('...');
  }
  for (let p = start; p <= end; p++) {
    range.push(p);
  }
  if (end < total - 1) {
    range.push('...');
  }
  range.push(total);
  return range;
}

/**
 * Aggregates tag frequencies across miniatures, removes forbidden tags,
 * and returns up to maxCount tag strings ordered by usage then alphabetically.
 * @param {Array<{ tags?: unknown }>} miniatures
 * @param {string[]} [forbiddenTags]
 * @param {number} [maxCount]
 * @returns {string[]}
 */
export function collectDistinctTags(miniatures = [], forbiddenTags = [], maxCount = 150) {
  const forbiddenSet = new Set(normalizeTags(forbiddenTags));
  const counts = new Map();

  for (const mini of miniatures || []) {
    for (const tag of normalizeTags(mini?.tags)) {
      if (forbiddenSet.has(tag)) continue;
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, maxCount))
    .map(([tag]) => tag);
}

/**
 * Cleans an optional contributor-provided miniature name hint before sending to AI.
 * Collapses control characters and whitespace, trims, and caps length at 80 chars.
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizeAiNameHint(raw) {
  return (
    String(raw ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1F\x7F]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
  );
}

/**
 * Sanitizes an AI-proposed miniature metadata object against allowed types,
 * sizes, quantity bounds, and forbidden tags.
 * @param {Record<string, unknown>} raw
 * @param {string[]} [allowedTypes]
 * @param {string[]} [allowedSizes]
 * @param {string[]} [forbiddenTags]
 * @returns {{ name: string, creature_type: string, size: string, subtitle: string, quantity: number, tags: string[], notes: string }}
 */
export function sanitizeAiSuggestion(
  raw,
  allowedTypes = [],
  allowedSizes = [],
  forbiddenTags = []
) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const matchAllowed = (value, list) => {
    const needle = String(value ?? '')
      .trim()
      .toLowerCase();
    if (!needle) return '';
    return list.find((item) => String(item).toLowerCase() === needle) || '';
  };

  const parsedQty = Number.parseInt(String(src.quantity ?? 1), 10);
  const quantity = Number.isFinite(parsedQty) ? Math.min(99, Math.max(1, parsedQty)) : 1;

  const forbiddenSet = new Set(normalizeTags(forbiddenTags));
  const tags = normalizeTags(src.tags)
    .filter((tag) => !forbiddenSet.has(tag))
    .slice(0, 10);

  return {
    name: String(src.name ?? '')
      .trim()
      .slice(0, 80),
    creature_type: matchAllowed(src.creature_type, allowedTypes),
    size: matchAllowed(src.size, allowedSizes),
    subtitle: String(src.subtitle ?? '')
      .trim()
      .slice(0, 100),
    quantity,
    tags,
    notes: String(src.notes ?? '')
      .trim()
      .slice(0, 280),
  };
}

/**
 * Summarizes the total distinct miniature count and unit count inside a Borrow Bag.
 * @param {Array<{ miniature_id?: string, quantity?: number }>} [bagItems=[]]
 * @returns {{ itemCount: number, totalUnits: number }}
 */
export function summarizeBorrowBag(bagItems = []) {
  const seen = new Map();
  for (const item of Array.isArray(bagItems) ? bagItems : []) {
    const id = String(item?.miniature_id ?? '').trim();
    if (!id) continue;
    const qty = Math.max(1, Number.parseInt(item?.quantity, 10) || 1);
    seen.set(id, (seen.get(id) || 0) + qty);
  }
  let totalUnits = 0;
  for (const qty of seen.values()) {
    totalUnits += qty;
  }
  return {
    itemCount: seen.size,
    totalUnits,
  };
}

/**
 * Deduplicates, validates, clamps, and groups Borrow Bag items by miniature owner.
 * @param {Array<{ miniature_id?: string, quantity?: number }>} bagItems
 * @param {Map<string, object>|Record<string, object>} miniaturesById
 * @param {Map<string, number>|Array<object>} [availability=new Map()]
 * @param {object|null} [profile=null]
 * @returns {{ groups: Array<{ owner: string, ownerKey: string, items: Array<{ miniature_id: string, miniature: object, quantity: number, availableQty: number }> }>, validItems: Array<{ miniature_id: string, quantity: number }>, removedCount: number, totalItems: number, totalUnits: number }}
 */
export function groupBorrowBagByOwner(
  bagItems,
  miniaturesById,
  availability = new Map(),
  profile = null
) {
  const getMini = (id) => {
    if (!miniaturesById) return null;
    if (typeof miniaturesById.get === 'function') {
      return miniaturesById.get(id) || null;
    }
    return miniaturesById[id] || null;
  };

  const merged = new Map();
  for (const entry of Array.isArray(bagItems) ? bagItems : []) {
    const id = String(entry?.miniature_id ?? '').trim();
    if (!id) continue;
    const qty = Math.max(1, Number.parseInt(entry?.quantity, 10) || 1);
    merged.set(id, (merged.get(id) || 0) + qty);
  }

  const groupMap = new Map();
  const validItems = [];
  let removedCount = 0;
  let totalUnits = 0;

  for (const [miniId, requestedQty] of merged.entries()) {
    const mini = getMini(miniId);
    if (!mini) {
      removedCount += 1;
      continue;
    }
    const avail = getMiniatureAvailability(mini, availability);
    if (!canRequestBorrow(mini, profile, avail)) {
      removedCount += 1;
      continue;
    }

    const quantity = Math.min(avail.availableQty, Math.max(1, requestedQty));
    const owner = String(mini.owner ?? '').trim() || t('common.unknown');
    const ownerKey = owner.toLowerCase();

    if (!groupMap.has(ownerKey)) {
      groupMap.set(ownerKey, { owner, ownerKey, items: [] });
    }
    groupMap.get(ownerKey).items.push({
      miniature_id: miniId,
      miniature: mini,
      quantity,
      availableQty: avail.availableQty,
    });
    validItems.push({ miniature_id: miniId, quantity });
    totalUnits += quantity;
  }

  const groups = Array.from(groupMap.values())
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) =>
        String(a.miniature?.name ?? '').localeCompare(String(b.miniature?.name ?? ''), undefined, {
          sensitivity: 'base',
        })
      ),
    }))
    .sort((a, b) => a.owner.localeCompare(b.owner, undefined, { sensitivity: 'base' }));

  return {
    groups,
    validItems,
    removedCount,
    totalItems: validItems.length,
    totalUnits,
  };
}

/**
 * Returns true when the active gallery filter is narrowed exclusively to the signed-in user's miniatures.
 * @param {object|null|undefined} filters
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isMyMiniaturesFilterActive(filters, profile) {
  const username = String(profile?.username ?? '')
    .trim()
    .toLowerCase();
  if (!username) return false;
  const owners = Array.isArray(filters?.owners) ? filters.owners : [];
  if (owners.length !== 1) return false;
  return (
    String(owners[0] ?? '')
      .trim()
      .toLowerCase() === username
  );
}

/**
 * Computes lightweight collection statistics for the gallery stats bar.
 * @param {Array<object>} [miniatures=[]]
 * @param {Map<string, number>|Array<object>} [availability=new Map()]
 * @param {Array<object>} [loans=[]]
 * @param {object|null} [profile=null]
 * @returns {{ uniqueCount: number, totalUnits: number, paintedCount: number, paintedPercent: number, availableCount: number, borrowedCount: number, borrowedUnits: number, displayOnlyCount: number, myMiniCount: number, myActiveLoansCount: number, myPendingIncomingCount: number }}
 */
export function computeCollectionStats(
  miniatures = [],
  availability = new Map(),
  loans = [],
  profile = null
) {
  const list = Array.isArray(miniatures) ? miniatures : [];
  let totalUnits = 0;
  let paintedCount = 0;
  let availableCount = 0;
  let borrowedCount = 0;
  let borrowedUnits = 0;
  let displayOnlyCount = 0;
  let myMiniCount = 0;

  const minisById = new Map();
  for (const mini of list) {
    if (!mini) continue;
    minisById.set(mini.id, mini);
    const qty = Math.max(1, Number.parseInt(mini.quantity, 10) || 1);
    totalUnits += qty;

    const tags = normalizeTags(mini.tags);
    if (tags.includes('painted')) {
      paintedCount += qty;
    }

    const avail = getMiniatureAvailability(mini, availability);
    if (!avail.lendable) {
      displayOnlyCount += qty;
    } else if (avail.availableQty > 0) {
      availableCount += avail.availableQty;
    }
    if (avail.borrowedQty > 0) {
      borrowedCount += avail.borrowedQty;
      borrowedUnits += avail.borrowedQty;
    }

    if (profile && isMiniatureOwner(mini, profile)) {
      myMiniCount += qty;
    }
  }

  const uniqueCount = list.length;
  const paintedPercent = totalUnits > 0 ? Math.round((paintedCount / totalUnits) * 100) : 0;

  let myActiveLoansCount = 0;
  let myPendingIncomingCount = 0;
  if (profile) {
    const cat = categorizeLoansForUser(loans, minisById, profile);
    myPendingIncomingCount = cat.incoming.length;
    myActiveLoansCount =
      cat.lentOut.length + cat.myBorrows.filter((l) => l.status === 'active').length;
  }

  return {
    uniqueCount,
    totalUnits,
    paintedCount,
    paintedPercent,
    availableCount,
    borrowedCount,
    borrowedUnits,
    displayOnlyCount,
    myMiniCount,
    myActiveLoansCount,
    myPendingIncomingCount,
  };
}

/**
 * Builds a deterministic string fingerprint for loans + availability state
 * so background refreshes can avoid unnecessary re-renders when nothing changed.
 * @param {Array<object>} [loans=[]]
 * @param {Map<string, number>|Array<object>} [availability=new Map()]
 * @returns {string}
 */
export function buildLoansStateFingerprint(loans = [], availability = new Map()) {
  const loanParts = (Array.isArray(loans) ? loans : [])
    .filter(Boolean)
    .map((l) => `${l.id || ''}:${l.status || ''}:${l.quantity || 1}:${l.updated_at || ''}`)
    .sort();

  const availMap = buildBorrowedQuantityMap(availability);
  const availParts = Array.from(availMap.entries())
    .map(([id, qty]) => `${id}:${qty}`)
    .sort();

  return `${loanParts.join('|')}#${availParts.join('|')}`;
}

export const CONTEST_PHASE_DEFAULTS = {
  submissionDays: 14,
  votingDays: 7,
  winnerDays: 7,
};

const DAY_MS = 86400000;
const DEFAULT_WINNER_DISPLAY_MS = CONTEST_PHASE_DEFAULTS.winnerDays * DAY_MS;

function parseContestDurationDays(rawValue, fallback, min, max, errorKey) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return { valid: true, value: fallback, error: '' };
  }
  const num = Number(rawValue);
  if (!Number.isInteger(num) || num < min || num > max) {
    return { valid: false, value: null, error: t(errorKey, { min, max }) };
  }
  return { valid: true, value: num, error: '' };
}

/**
 * Validates a painting contest creation form submission (#53).
 * @param {object} [input={}]
 * @param {number} [now=Date.now()]
 * @returns {{ valid: boolean, value: object|null, error: string }}
 */
export function validateContestInput(input = {}, now = Date.now()) {
  const title = String(input.title ?? '').trim();
  const theme = String(input.theme ?? '').trim();
  const description = String(input.description ?? '').trim();
  const badge_id = String(input.badge_id ?? 'contest_1').trim() || 'contest_1';
  const badge_label = String(input.badge_label ?? '').trim();
  const badge_tooltip = String(input.badge_tooltip ?? '').trim();

  if (title.length < 3 || title.length > 100) {
    return { valid: false, value: null, error: t('validation.contestTitleLength') };
  }
  if (theme.length < 2 || theme.length > 100) {
    return { valid: false, value: null, error: t('validation.contestThemeLength') };
  }
  if (description.length > 1000) {
    return { valid: false, value: null, error: t('validation.contestDescLength') };
  }
  if (badge_id.length > 64) {
    return { valid: false, value: null, error: t('validation.contestBadgeLength') };
  }
  if (badge_label.length > 50) {
    return { valid: false, value: null, error: t('validation.contestBadgeLabelLength') };
  }
  if (badge_tooltip.length > 200) {
    return { valid: false, value: null, error: t('validation.contestBadgeTooltipLength') };
  }

  const subCheck = parseContestDurationDays(
    input.submission_days,
    CONTEST_PHASE_DEFAULTS.submissionDays,
    1,
    180,
    'validation.contestSubmissionDays'
  );
  if (!subCheck.valid) return { valid: false, value: null, error: subCheck.error };

  const voteCheck = parseContestDurationDays(
    input.voting_days,
    CONTEST_PHASE_DEFAULTS.votingDays,
    1,
    90,
    'validation.contestVotingDays'
  );
  if (!voteCheck.valid) return { valid: false, value: null, error: voteCheck.error };

  const winCheck = parseContestDurationDays(
    input.winner_days,
    CONTEST_PHASE_DEFAULTS.winnerDays,
    1,
    90,
    'validation.contestWinnerDays'
  );
  if (!winCheck.valid) return { valid: false, value: null, error: winCheck.error };

  const submissionsEndMs = now + subCheck.value * DAY_MS;
  const votingEndMs = submissionsEndMs + voteCheck.value * DAY_MS;
  const winnerUntilMs = votingEndMs + winCheck.value * DAY_MS;

  return {
    valid: true,
    value: {
      title,
      theme,
      description,
      badge_id,
      badge_label,
      badge_tooltip,
      submissions_end_at: new Date(submissionsEndMs).toISOString(),
      voting_end_at: new Date(votingEndMs).toISOString(),
      winner_display_until: new Date(winnerUntilMs).toISOString(),
    },
    error: '',
  };
}

function parseTimestampMs(value) {
  if (!value) return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Determines the effective 3-stage lifecycle phase of a painting contest.
 * @param {object|null|undefined} contest
 * @param {number} [now=Date.now()]
 * @returns {'submissions'|'voting'|'winner'|'archived'}
 */
export function getEffectiveContestPhase(contest, now = Date.now()) {
  if (!contest) return 'archived';
  const submissionsEndMs = parseTimestampMs(contest.submissions_end_at);
  const votingEndMs = parseTimestampMs(contest.voting_end_at);
  const winnerUntilMs = parseTimestampMs(contest.winner_display_until);

  if (contest.status === 'completed') {
    if (winnerUntilMs !== null) {
      return now < winnerUntilMs ? 'winner' : 'archived';
    }
    const updatedMs = parseTimestampMs(contest.updated_at ?? contest.created_at);
    if (updatedMs !== null && now < updatedMs + DEFAULT_WINNER_DISPLAY_MS) {
      return 'winner';
    }
    return 'archived';
  }

  if (votingEndMs !== null && now >= votingEndMs) {
    if (winnerUntilMs !== null) {
      return now < winnerUntilMs ? 'winner' : 'archived';
    }
    return now < votingEndMs + DEFAULT_WINNER_DISPLAY_MS ? 'winner' : 'archived';
  }

  if (contest.status === 'voting') {
    return 'voting';
  }

  if (submissionsEndMs !== null && now >= submissionsEndMs) {
    return 'voting';
  }

  return 'submissions';
}

/**
 * Returns the first contest currently in an active phase ('submissions' or 'voting'),
 * or null when no active contest is running.
 * @param {Array<object>|null|undefined} contests
 * @param {number} [now=Date.now()]
 * @returns {object|null}
 */
export function getActivePaintingContest(contests, now = Date.now()) {
  for (const contest of Array.isArray(contests) ? contests : []) {
    if (!contest) continue;
    const phase = getEffectiveContestPhase(contest, now);
    if (phase === 'submissions' || phase === 'voting') {
      return contest;
    }
  }
  return null;
}

const BANNER_PHASE_PRIORITY = {
  voting: 0,
  submissions: 1,
  winner: 2,
};

/**
 * Selects the highest-priority non-dismissed active contest for the site-wide banner.
 * Dismissals are scoped per contest and phase (`${contest.id}:${phase}`).
 * @param {Array<object>} contests
 * @param {Set<string>|Array<string>} [dismissedKeys=new Set()]
 * @param {number} [now=Date.now()]
 * @returns {{ contest: object, phase: 'submissions'|'voting'|'winner', dismissKey: string, endsAt: string|null }|null}
 */
export function getContestBannerState(contests, dismissedKeys = new Set(), now = Date.now()) {
  const list = Array.isArray(contests) ? contests : [];
  const dismissed =
    dismissedKeys instanceof Set
      ? dismissedKeys
      : new Set(Array.isArray(dismissedKeys) ? dismissedKeys : []);

  const candidates = [];
  for (const contest of list) {
    if (!contest || !contest.id) continue;
    const phase = getEffectiveContestPhase(contest, now);
    if (phase === 'archived') continue;
    const dismissKey = `${contest.id}:${phase}`;
    if (dismissed.has(dismissKey)) continue;
    const endsAt =
      phase === 'submissions'
        ? contest.submissions_end_at || null
        : phase === 'voting'
          ? contest.voting_end_at || null
          : contest.winner_display_until || null;
    candidates.push({
      contest,
      phase,
      dismissKey,
      endsAt,
      priority: BANNER_PHASE_PRIORITY[phase] ?? 99,
      createdMs: parseTimestampMs(contest.created_at) ?? 0,
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.createdMs - a.createdMs;
  });
  const top = candidates[0];
  return {
    contest: top.contest,
    phase: top.phase,
    dismissKey: top.dismissKey,
    endsAt: top.endsAt,
  };
}

const VALID_FORUM_CATEGORIES = new Set(['painting', '3d_printing', 'basing_terrain', 'general_qa']);

/**
 * Validates a community hobby forum post submission (#48).
 * @param {object} [input={}]
 * @returns {{ valid: boolean, value: object|null, error: string }}
 */
export function validateForumPostInput(input = {}) {
  const rawCat = String(input.category ?? 'painting')
    .trim()
    .toLowerCase();
  const category = VALID_FORUM_CATEGORIES.has(rawCat) ? rawCat : 'painting';
  const title = String(input.title ?? '').trim();
  const body = String(input.body ?? '').trim();
  const miniature_id = String(input.miniature_id ?? '').trim() || null;

  if (title.length < 3 || title.length > 120) {
    return { valid: false, value: null, error: t('validation.forumTitleLength') };
  }
  if (body.length < 5 || body.length > 4000) {
    return { valid: false, value: null, error: t('validation.forumBodyLength') };
  }

  return {
    valid: true,
    value: { category, title, body, miniature_id },
    error: '',
  };
}

/**
 * Validates a community hobby forum comment submission (#48).
 * @param {string} body
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateForumCommentInput(body) {
  const clean = String(body ?? '').trim();
  if (clean.length < 1 || clean.length > 2000) {
    return { valid: false, value: clean, error: t('validation.forumCommentLength') };
  }
  return { valid: true, value: clean, error: '' };
}

/**
 * Filters and sorts hobby forum posts (pinned first, then newest) without mutating input (#48).
 * @param {Array<object>} [posts=[]]
 * @param {{ category?: string, query?: string }} [filters={}]
 * @returns {Array<object>}
 */
export function filterForumPosts(posts = [], filters = {}) {
  const cat = String(filters.category ?? '')
    .trim()
    .toLowerCase();
  const q = String(filters.query ?? '')
    .trim()
    .toLowerCase();

  return (Array.isArray(posts) ? posts : [])
    .filter((post) => {
      if (!post) return false;
      if (cat && String(post.category ?? '').toLowerCase() !== cat) return false;
      if (q) {
        const hay = [post.title, post.body, post.author_name, post.miniature_name]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
        return a.is_pinned ? -1 : 1;
      }
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
    });
}

/**
 * Validates a direct message body (#47).
 * @param {string} body
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateDirectMessageInput(body) {
  const clean = String(body ?? '').trim();
  if (clean.length < 1 || clean.length > 1000) {
    return { valid: false, value: clean, error: t('validation.dmBodyLength') };
  }
  return { valid: true, value: clean, error: '' };
}

/**
 * Counts unread direct messages across conversations for the current user (#47).
 * @param {Array<object>} [conversations=[]]
 * @param {string|null|undefined} currentUserId
 * @returns {number}
 */
export function countUnreadMessages(conversations = [], currentUserId = null) {
  if (!currentUserId) return 0;
  let total = 0;
  for (const conv of Array.isArray(conversations) ? conversations : []) {
    if (!conv) continue;
    const me = Array.isArray(conv.participants)
      ? conv.participants.find((p) => p && p.user_id === currentUserId)
      : null;
    const lastReadMs = Date.parse(me?.last_read_at || '') || 0;
    for (const msg of Array.isArray(conv.messages) ? conv.messages : []) {
      if (!msg || msg.sender_id === currentUserId) continue;
      const msgMs = Date.parse(msg.created_at || '') || 0;
      if (msgMs > lastReadMs) {
        total += 1;
      }
    }
  }
  return total;
}

/**
 * Formats a localized message when a user hits an AI Auto-Fill rate limit (#6).
 * @param {object|null|undefined} rateLimit
 * @returns {string}
 */
export function formatAiRateLimitMessage(rateLimit) {
  const info = rateLimit && typeof rateLimit === 'object' ? rateLimit : {};
  const retrySec = Math.max(60, Number.parseInt(String(info.retry_after_seconds ?? 60), 10) || 60);
  if (info.reason === 'daily_limit') {
    const hours = Math.max(1, Math.ceil(retrySec / 3600));
    const limit = Number.parseInt(String(info.daily_limit ?? 60), 10) || 60;
    return t('store.aiRateLimitDaily', { limit, hours });
  }
  const minutes = Math.max(1, Math.ceil(retrySec / 60));
  const limit = Number.parseInt(String(info.hourly_limit ?? 20), 10) || 20;
  return t('store.aiRateLimitHourly', { limit, minutes });
}

/**
 * Validates that an auth redirect URL points to an allowed origin (#10).
 * @param {string} rawUrl
 * @param {string} [fallbackUrl='https://mavisminiatures.github.io/?auth=recovery']
 * @returns {string}
 */
export function sanitizeAuthRedirectUrl(
  rawUrl,
  fallbackUrl = 'https://mavisminiatures.github.io/?auth=recovery'
) {
  const clean = String(rawUrl ?? '').trim();
  if (!clean) return fallbackUrl;
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    return fallbackUrl;
  }
  if (parsed.origin === 'https://mavisminiatures.github.io') {
    return parsed.toString();
  }
  if (
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return parsed.toString();
  }
  return fallbackUrl;
}

const KNOWN_TYPE_KEYS = [
  'Aberration',
  'Beast',
  'Celestial',
  'Construct',
  'Dragon',
  'Elemental',
  'Fey',
  'Fiend',
  'Giant',
  'Humanoid',
  'Monstrosity',
  'Ooze',
  'Plant',
  'Undead',
  'Terrain',
  'Other',
];

const KNOWN_SIZE_KEYS = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

/**
 * Expands localized Creature Type or Size search terms (e.g. German "Drache" -> "Dragon")
 * so Postgres search_miniatures finds canonical English records (#1).
 * @param {string} rawQuery
 * @returns {string}
 */
export function expandLocalizedSearchQuery(rawQuery) {
  const clean = String(rawQuery ?? '').trim();
  if (!clean) return '';
  const needle = clean.toLowerCase();
  for (const type of KNOWN_TYPE_KEYS) {
    if (translateCreatureType(type).toLowerCase() === needle) {
      return type;
    }
  }
  for (const size of KNOWN_SIZE_KEYS) {
    if (translateSize(size).toLowerCase() === needle) {
      return size;
    }
  }
  return clean;
}

const INVITE_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{3,31}$/;
const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Normalizes an invite code by trimming, removing whitespace, and uppercasing.
 * @param {string|null|undefined} raw
 * @returns {string}
 */
export function normalizeInviteCode(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

/**
 * Validates an invite code format. Empty input is allowed when `required` is false.
 * @param {string|null|undefined} raw
 * @param {{ required?: boolean }} [options={}]
 * @returns {{ valid: boolean, value: string, error: string }}
 */
export function validateInviteCodeFormat(raw, { required = false } = {}) {
  const value = normalizeInviteCode(raw);
  if (!value) {
    if (required) {
      return { valid: false, value: '', error: t('validation.inviteCodeRequired') };
    }
    return { valid: true, value: '', error: '' };
  }
  if (!INVITE_CODE_REGEX.test(value)) {
    return { valid: false, value, error: t('validation.inviteCodeFormat') };
  }
  return { valid: true, value, error: '' };
}

/**
 * Generates a readable random uppercase invite code excluding ambiguous characters.
 * @param {string} [prefix='MAVIS']
 * @returns {string}
 */
export function generateRandomInviteCode(prefix = 'MAVIS') {
  const cleanPrefix = normalizeInviteCode(prefix).replace(/[^A-Z0-9]/g, '') || 'MAVIS';
  const length = 6;
  let suffix = '';
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      suffix += INVITE_CODE_ALPHABET[buf[i] % INVITE_CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      suffix += INVITE_CODE_ALPHABET[Math.floor(Math.random() * INVITE_CODE_ALPHABET.length)];
    }
  }
  return `${cleanPrefix.slice(0, 12)}-${suffix}`;
}

/**
 * Validates admin input for creating a new invite code.
 * @param {object} [input={}]
 * @returns {{ valid: boolean, value: object|null, error: string }}
 */
export function validateInviteCodeCreateInput(input = {}) {
  const codeCheck = validateInviteCodeFormat(input.code, { required: false });
  if (!codeCheck.valid) {
    return { valid: false, value: null, error: codeCheck.error };
  }

  const label = String(input.label ?? '').trim();
  if (label.length > 80) {
    return { valid: false, value: null, error: t('validation.inviteLabelLength') };
  }

  const rawMaxUses = String(input.maxUses ?? '').trim();
  let maxUses = null;
  if (rawMaxUses !== '') {
    const parsed = Number.parseInt(rawMaxUses, 10);
    if (!Number.isFinite(parsed) || String(parsed) !== rawMaxUses || parsed < 1 || parsed > 10000) {
      return { valid: false, value: null, error: t('validation.inviteMaxUsesInvalid') };
    }
    maxUses = parsed;
  }

  const rawExpiresDays = String(input.expiresInDays ?? '').trim();
  let expiresInDays = null;
  if (rawExpiresDays !== '') {
    const parsed = Number.parseInt(rawExpiresDays, 10);
    if (
      !Number.isFinite(parsed) ||
      String(parsed) !== rawExpiresDays ||
      parsed < 1 ||
      parsed > 365
    ) {
      return { valid: false, value: null, error: t('validation.inviteExpiresInvalid') };
    }
    expiresInDays = parsed;
  }

  return {
    valid: true,
    value: {
      code: codeCheck.value,
      label: label || null,
      maxUses,
      expiresInDays,
    },
    error: '',
  };
}

/**
 * Computes the effective status of an invite code record.
 * @param {object|null|undefined} invite
 * @param {number} [nowMs=Date.now()]
 * @returns {'revoked'|'expired'|'exhausted'|'active'}
 */
export function getInviteCodeStatus(invite, nowMs = Date.now()) {
  if (!invite || invite.is_active === false) return 'revoked';
  if (invite.expires_at) {
    const exp = Date.parse(invite.expires_at);
    if (Number.isFinite(exp) && exp <= nowMs) return 'expired';
  }
  const maxUses =
    invite.max_uses === null || invite.max_uses === undefined ? null : Number(invite.max_uses);
  const usesCount = Number(invite.uses_count ?? 0);
  if (maxUses !== null && Number.isFinite(maxUses) && usesCount >= maxUses) {
    return 'exhausted';
  }
  return 'active';
}

/**
 * Parses an optional `?invite=CODE` query parameter from a URL search string.
 * @param {string} [search='']
 * @returns {string}
 */
export function parseInviteCodeParam(search = '') {
  const params = new URLSearchParams(String(search ?? ''));
  const raw = params.get('invite');
  if (!raw) return '';
  const check = validateInviteCodeFormat(raw, { required: false });
  return check.valid ? check.value : '';
}

/**
 * Builds a clean shareable signup URL containing an invite code.
 * @param {string} origin
 * @param {string} pathname
 * @param {string} code
 * @returns {string}
 */
export function buildInviteUrl(origin, pathname, code) {
  const cleanCode = normalizeInviteCode(code);
  const base = `${String(origin ?? '').replace(/\/+$/, '')}${String(pathname ?? '/')}`;
  if (!cleanCode) return base;
  return `${base}?invite=${encodeURIComponent(cleanCode)}`;
}
