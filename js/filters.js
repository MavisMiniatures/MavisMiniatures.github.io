/**
 * Pure filtering, normalization, and facet helpers (no DOM/browser globals).
 */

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
  const clean = String(input ?? '').trim().toLowerCase();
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
  return 'Adventurer';
}

function sortFacetMap(map) {
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, undefined, { sensitivity: 'base' }));
}

/**
 * Collects counts for owners, tags, creatureTypes, and sizes across miniatures.
 * @param {Array<object>} miniatures
 * @returns {{ owners: Array, tags: Array, creatureTypes: Array, sizes: Array }}
 */
export function collectFacets(miniatures) {
  const ownerMap = new Map();
  const tagMap = new Map();
  const typeMap = new Map();
  const sizeMap = new Map();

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
  };
}

/**
 * Filters and sorts miniatures without mutating the input array.
 * @param {Array<object>} miniatures
 * @param {object} [state]
 * @returns {Array<object>}
 */
export function filterMiniatures(miniatures, state = {}) {
  const {
    query = '',
    owners = [],
    creatureType = '',
    size = '',
    tags = [],
    tagMode = 'and',
    sortBy = 'name-asc',
  } = state;

  const q = String(query).trim().toLowerCase();
  const selectedOwners = new Set(
    (owners || []).map((o) => String(o).trim().toLowerCase()).filter(Boolean)
  );
  const selectedType = String(creatureType).trim().toLowerCase();
  const selectedSize = String(size).trim().toLowerCase();
  const selectedTags = normalizeTags(tags);

  const filtered = (miniatures || []).filter((mini) => {
    if (selectedOwners.size > 0) {
      const miniOwner = String(mini.owner ?? '').trim().toLowerCase();
      if (!selectedOwners.has(miniOwner)) return false;
    }

    if (selectedType) {
      const miniType = String(mini.creature_type ?? '').trim().toLowerCase();
      if (miniType !== selectedType) return false;
    }

    if (selectedSize) {
      const miniSize = String(mini.size ?? '').trim().toLowerCase();
      if (miniSize !== selectedSize) return false;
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
        mini.size,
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
 * Returns true when a contributor profile has been approved by an admin.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function canContribute(profile) {
  return Boolean(profile && profile.approved === true);
}

/**
 * Returns true when a contributor profile has admin privileges.
 * @param {object|null|undefined} profile
 * @returns {boolean}
 */
export function isAdmin(profile) {
  return Boolean(profile && profile.is_admin === true);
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
  if (!mini || !canContribute(profile)) return false;
  if (isAdmin(profile)) return true;

  if (mini.created_by && profile.id && mini.created_by === profile.id) {
    return true;
  }

  const miniOwner = String(mini.owner ?? '').trim().toLowerCase();
  const profileName = String(profile.username ?? '').trim().toLowerCase();
  if (miniOwner && profileName && miniOwner === profileName) {
    return true;
  }

  return false;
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
      const aAdmin = Boolean(a.is_admin);
      const bAdmin = Boolean(b.is_admin);
      if (aAdmin !== bAdmin) {
        return aAdmin ? -1 : 1;
      }
    }

    return String(a.username ?? '').localeCompare(String(b.username ?? ''), undefined, {
      sensitivity: 'base',
    });
  });
}

/**
 * Sorts roadmap items: incomplete (!done) first, then completed (done),
 * ordered by sort_order asc, created_at asc, and title asc.
 * @param {Array<object>} items
 * @returns {Array<object>}
 */
export function sortRoadmapItems(items) {
  return (items || []).slice().sort((a, b) => {
    const aDone = Boolean(a.done);
    const bDone = Boolean(b.done);
    if (aDone !== bDone) {
      return aDone ? 1 : -1;
    }

    const orderA = Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : 0;
    const orderB = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 0;
    if (orderA !== orderB) return orderA - orderB;

    const timeA = Date.parse(a.created_at || '') || 0;
    const timeB = Date.parse(b.created_at || '') || 0;
    if (timeA !== timeB) return timeA - timeB;

    return String(a.title ?? '').localeCompare(String(b.title ?? ''), undefined, {
      sensitivity: 'base',
    });
  });
}
