import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectCommunityGameStores,
  collectCommunityPlaces,
  FALLBACK_PLACES,
  formatPlaceLabel,
  isRedundantRegion,
  mergePlaceSuggestions,
  normalizeOpenMeteoPlace,
  normalizePlaceText,
  searchVerifiedPlaces,
} from '../js/locations.js';

test('normalizePlaceText strips diacritics, collapses spaces, and lowercases', () => {
  assert.equal(normalizePlaceText('  Zürich   City  '), 'zurich city');
  assert.equal(normalizePlaceText('München'), 'munchen');
  assert.equal(normalizePlaceText(null), '');
});

test('isRedundantRegion catches duplicate city/region names', () => {
  assert.equal(isRedundantRegion('Zurich', 'Zurich'), true);
  assert.equal(isRedundantRegion('Zurich', 'Zürich'), true);
  assert.equal(isRedundantRegion('Zurich', 'Canton of Zurich'), true);
  assert.equal(isRedundantRegion('Berlin', 'State of Berlin'), true);
  assert.equal(isRedundantRegion('Zurich', ''), true);
  assert.equal(isRedundantRegion('Zurich', 'ZH'), false);
  assert.equal(isRedundantRegion('Winterthur', 'Zurich'), false);
});

test('formatPlaceLabel omits redundant region names', () => {
  assert.equal(
    formatPlaceLabel({ city: 'Zurich', region: 'Canton of Zurich', country: 'Switzerland' }),
    'Zurich, Switzerland'
  );
  assert.equal(
    formatPlaceLabel({ city: 'Winterthur', region: 'Zurich', country: 'Switzerland' }),
    'Winterthur, Zurich, Switzerland'
  );
});

test('normalizeOpenMeteoPlace normalizes valid results and rejects invalid items', () => {
  assert.deepEqual(
    normalizeOpenMeteoPlace({
      id: 2657896,
      name: 'Zurich',
      admin1: 'Zurich',
      country: 'Switzerland',
      country_code: 'ch',
      population: 341730,
    }),
    {
      place_id: 'geonames:2657896',
      city: 'Zurich',
      region: '',
      country: 'Switzerland',
      country_code: 'CH',
      label: 'Zurich, Switzerland',
      population: 341730,
      source: 'geonames',
    }
  );
  assert.equal(normalizeOpenMeteoPlace(null), null);
  assert.equal(normalizeOpenMeteoPlace({ id: 0, name: 'Nowhere', country: 'X' }), null);
  assert.equal(normalizeOpenMeteoPlace({ id: 123, name: '', country: 'CH' }), null);
});

test('collectCommunityPlaces and collectCommunityGameStores deduplicate and rank by count', () => {
  const contributors = new Map([
    [
      'alice',
      {
        location_place_id: 'geonames:2657896',
        location_city: 'Zurich',
        location_region: 'Zurich',
        location_country: 'Switzerland',
        local_game_store: 'Tactica Games',
      },
    ],
    [
      'bob',
      {
        location_place_id: 'geonames:2657896',
        location_city: 'Zürich',
        location_region: '',
        location_country: 'Switzerland',
        local_game_store: 'tactica games',
      },
    ],
    [
      'carol',
      {
        location_place_id: 'geonames:2661604',
        location_city: 'Basel',
        location_region: 'Basel-City',
        location_country: 'Switzerland',
        local_game_store: 'Fantastic Empire',
      },
    ],
  ]);

  const places = collectCommunityPlaces(contributors);
  assert.equal(places.length, 2);
  assert.equal(places[0].place_id, 'geonames:2657896');
  assert.equal(places[0].contributorCount, 2);
  assert.equal(places[1].place_id, 'geonames:2661604');
  assert.equal(places[1].contributorCount, 1);

  assert.deepEqual(collectCommunityGameStores(contributors), ['Tactica Games', 'Fantastic Empire']);
});

test('mergePlaceSuggestions prioritizes community places, deduplicates, and caps at 8', () => {
  const community = [
    {
      place_id: 'geonames:2657896',
      city: 'Zurich',
      region: '',
      country: 'Switzerland',
      label: 'Zurich, Switzerland',
      contributorCount: 3,
      source: 'community',
    },
  ];
  const remote = [
    {
      place_id: 'geonames:2657896',
      city: 'Zürich',
      region: 'Zurich',
      country: 'Switzerland',
      label: 'Zürich, Switzerland',
      source: 'geonames',
    },
    ...Array.from({ length: 10 }, (_, i) => ({
      place_id: `geonames:${100 + i}`,
      city: `Zurich Town ${i}`,
      region: '',
      country: 'Switzerland',
      label: `Zurich Town ${i}, Switzerland`,
      source: 'geonames',
    })),
  ];

  const merged = mergePlaceSuggestions('zurich', community, remote, []);
  assert.equal(merged.length, 8);
  assert.equal(merged[0].source, 'community');
  assert.equal(merged.filter((p) => p.place_id === 'geonames:2657896').length, 1);
});

test('searchVerifiedPlaces skips fetch for short queries, merges API results, and falls back offline', async () => {
  const community = [
    {
      place_id: 'geonames:2657896',
      city: 'Zurich',
      region: '',
      country: 'Switzerland',
      label: 'Zurich, Switzerland',
      contributorCount: 2,
      source: 'community',
    },
  ];

  let called = 0;
  const shortRes = await searchVerifiedPlaces('z', {
    communityPlaces: community,
    fetchImpl: async () => {
      called += 1;
      throw new Error('Should not be called');
    },
  });
  assert.equal(called, 0);
  assert.equal(shortRes.usedFallback, false);
  assert.equal(shortRes.results.length, 1);

  const apiRes = await searchVerifiedPlaces('basel', {
    communityPlaces: community,
    fetchImpl: async (url) => {
      assert.match(url, /geocoding-api\.open-meteo\.com\/v1\/search\?name=basel/);
      assert.match(url, /language=en/);
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              id: 2661604,
              name: 'Basel',
              admin1: 'Basel-City',
              country: 'Switzerland',
              country_code: 'CH',
            },
          ],
        }),
      };
    },
  });
  assert.equal(apiRes.usedFallback, false);
  assert.equal(apiRes.results[0].place_id, 'geonames:2661604');
  assert.equal(apiRes.results[0].label, 'Basel, Switzerland');

  const offlineRes = await searchVerifiedPlaces('munchen', {
    communityPlaces: community,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(offlineRes.usedFallback, true);
  assert.ok(offlineRes.results.some((p) => p.place_id === 'geonames:2867714'));
  assert.ok(FALLBACK_PLACES.length >= 25);
});
