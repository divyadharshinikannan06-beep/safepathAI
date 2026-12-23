import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_TRAVEL_MODES,
  SERVICE_CATEGORY_FILTERS,
  analyzeTimeAwareRoutes,
  fetchComputedRoutes,
  fetchMapsCapabilities,
  fetchNearbyEssentialServices,
  reverseGeocodeCoordinates,
  searchOsmLocations,
} from '../src/services/mapsService.js'
import {
  formatDateTimeLocalInput,
  parseLocalDepartureToIso,
} from '../src/utils/departureTime.js'
import {
  getNearbyServicesViewState,
  getOpeningDetailsText,
} from '../src/utils/nearbyState.js'

test('frontend exposes only genuinely supported OSRM travel modes and required 5 service filters', () => {
  assert.deepEqual(
    DEFAULT_TRAVEL_MODES.map((m) => m.id),
    ['DRIVE', 'WALK', 'BICYCLE'],
  )
  assert.deepEqual(
    SERVICE_CATEGORY_FILTERS.map((c) => c.id),
    ['hospital', 'pharmacy', 'police', 'petrol_station', 'shop'],
  )
})

test('OSM frontend API helpers call authenticated endpoints with CSRF protection', async () => {
  const originalFetch = globalThis.fetch
  const recordedCalls = []

  globalThis.fetch = async (url, init = {}) => {
    recordedCalls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body })

    if (String(url).endsWith('/api/auth/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'test-csrf-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (String(url).endsWith('/api/maps/capabilities')) {
      return new Response(
        JSON.stringify({ supportedTravelModes: [{ id: 'DRIVE', label: 'Drive' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const caps = await fetchMapsCapabilities()
    assert.deepEqual(caps.supportedTravelModes, [{ id: 'DRIVE', label: 'Drive' }])

    await searchOsmLocations({ query: 'Central Library', limit: 5 })
    await reverseGeocodeCoordinates({ latitude: 13.08, longitude: 80.27 })
    await fetchComputedRoutes({
      origin: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      destination: { type: 'address', address: 'Beach Station' },
      travelMode: 'WALK',
    })
    await fetchNearbyEssentialServices({
      latitude: 13.08,
      longitude: 80.27,
      radiusMeters: 2000,
      categories: ['hospital', 'shop'],
    })
    await analyzeTimeAwareRoutes({
      origin: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.01, longitude: 80.25 },
      travelMode: 'WALK',
      departureTime: '2026-12-22T15:30:00.000Z',
    })

    const postCalls = recordedCalls.filter((c) => c.method === 'POST')
    assert.equal(postCalls.length, 5)
    assert.equal(postCalls[0].url, '/api/maps/search')
    assert.equal(postCalls[1].url, '/api/maps/reverse')
    assert.equal(postCalls[2].url, '/api/maps/routes')
    assert.equal(postCalls[3].url, '/api/maps/places/nearby')
    assert.equal(postCalls[4].url, '/api/maps/routes/analyze')
    for (const call of postCalls) {
      assert.equal(call.headers['X-CSRF-Token'], 'test-csrf-token')
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('departure time utilities format and parse local datetime inputs accurately', () => {
  const sample = new Date(2026, 11, 22, 21, 5)
  assert.equal(formatDateTimeLocalInput(sample), '2026-12-22T21:05')
  assert.equal(
    parseLocalDepartureToIso('2026-12-22T21:05'),
    sample.toISOString(),
  )
  assert.equal(parseLocalDepartureToIso(''), null)
  assert.equal(parseLocalDepartureToIso('invalid-date'), null)
})

test('nearby UI state distinguishes loading, upstream failure without 0 count, genuine empty results, and parsed hours', () => {
  const errorState = getNearbyServicesViewState({
    isSearchingPlaces: false,
    placesError: 'Overpass API is temporarily unavailable (status 502).',
    nearbyPlaces: [],
    selectedCategories: ['pharmacy'],
  })
  assert.equal(errorState.mode, 'error')
  assert.equal(errorState.sectionHeading, 'Nearby services unavailable')
  assert.equal(errorState.showRetry, true)
  assert.ok(!errorState.sectionHeading.includes('(0)'))

  const loadingState = getNearbyServicesViewState({
    isSearchingPlaces: true,
    placesError: '',
    nearbyPlaces: [],
    selectedCategories: ['pharmacy'],
  })
  assert.equal(loadingState.mode, 'loading')
  assert.equal(loadingState.sectionHeading, 'Checking nearby services...')

  const emptyState = getNearbyServicesViewState({
    isSearchingPlaces: false,
    placesError: '',
    nearbyPlaces: [],
    selectedCategories: ['pharmacy'],
  })
  assert.equal(emptyState.mode, 'empty')
  assert.equal(emptyState.sectionHeading, 'Nearby services (0)')
  assert.equal(emptyState.showRetry, false)

  const resultsState = getNearbyServicesViewState({
    isSearchingPlaces: false,
    placesError: '',
    nearbyPlaces: [{ id: '1' }, { id: '2' }],
    selectedCategories: ['shop'],
    placesSummary: {
      totalReturned: 2,
      withOpeningHoursCount: 1,
      timezone: 'Asia/Kolkata',
    },
  })
  assert.equal(resultsState.mode, 'results')
  assert.equal(resultsState.sectionHeading, 'Nearby services (2)')
  assert.equal(
    resultsState.availabilitySummary,
    '1 of 2 list opening_hours (evaluated in Asia/Kolkata).',
  )

  assert.equal(
    getOpeningDetailsText({ openingReason: 'MISSING_TAG', openingHoursTag: null }),
    'Opening hours not recorded in OpenStreetMap',
  )
  assert.equal(
    getOpeningDetailsText({ openingReason: 'CONDITIONAL', openingHoursTag: 'Mo-Fr ? "by appt"' }),
    'Conditional schedule (Mo-Fr ? "by appt") — verify locally',
  )
  assert.equal(
    getOpeningDetailsText({ openingReason: 'PARSED', openingHoursTag: 'Mo-Su 09:00-21:00' }),
    'Hours: Mo-Su 09:00-21:00',
  )
})
