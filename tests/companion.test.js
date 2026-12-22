import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fetchCompanionStatus,
  sendCompanionMessage,
} from '../src/services/companionService.js'
import {
  SUGGESTED_COMPANION_PROMPTS,
  getVoiceSupportStatus,
} from '../src/utils/companionDisplay.js'
import { buildSafeCompanionContext } from '../src/utils/travelContextSanitizer.js'

test('companionService fetches AI status and posts chat prompts with CSRF protection', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || 'GET',
      headers: init.headers || {},
      body: init.body ? JSON.parse(init.body) : null,
    })

    if (String(url).endsWith('/api/auth/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'companion-csrf-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (String(url).endsWith('/api/companion/status')) {
      return new Response(
        JSON.stringify({
          configuredMode: 'auto',
          activeProviderId: 'deterministic',
          isAiModelAvailable: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    return new Response(
      JSON.stringify({
        reply: 'Route option takes about 14 min.',
        providerId: 'deterministic',
        isAiGenerated: false,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }

  try {
    const status = await fetchCompanionStatus()
    assert.equal(status.activeProviderId, 'deterministic')
    assert.equal(status.isAiModelAvailable, false)

    const chatRes = await sendCompanionMessage({
      message: 'Compare my active routes',
      history: [{ role: 'user', text: 'Hi' }],
      travelContext: { hasRouteData: false },
      shareTravelContext: true,
    })
    assert.equal(chatRes.providerId, 'deterministic')

    const postCall = calls.find((c) => c.method === 'POST')
    assert.equal(postCall.url, '/api/companion/chat')
    assert.equal(postCall.headers['X-CSRF-Token'], 'companion-csrf-token')
    assert.equal(postCall.body.shareTravelContext, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('getVoiceSupportStatus handles unsupported and supported browser speech APIs cleanly', () => {
  const unsupported = getVoiceSupportStatus(null)
  assert.equal(unsupported.recognitionSupported, false)
  assert.equal(unsupported.synthesisSupported, false)
  assert.match(unsupported.disclosure, /never records or stores/i)

  const supported = getVoiceSupportStatus({
    webkitSpeechRecognition: function MockRec() {},
    speechSynthesis: {},
    SpeechSynthesisUtterance: function MockUtterance() {},
  })
  assert.equal(supported.recognitionSupported, true)
  assert.equal(supported.synthesisSupported, true)
  assert.ok(SUGGESTED_COMPANION_PROMPTS.length >= 4)
})

test('buildSafeCompanionContext strips raw GPS coordinates and preserves opening-hours counts', () => {
  const snapshot = {
    originLabel: 'Current location (GPS)',
    originIsCurrentLocation: true,
    destinationLabel: 'Chennai Central',
    travelMode: 'WALK',
    selectedRouteId: 'route-1',
    routes: [
      {
        id: 'route-1',
        label: 'Main Avenue Walk',
        metrics: { distanceMeters: 2100, durationSeconds: 1440 },
        isRecommended: true,
        scores: { confidenceLevel: 'HIGH' },
        counts: {
          totalAmenities: 5,
          expectedOpen: 2,
          expectedClosed: 1,
          unknownHours: 2,
        },
        corridorAmenities: [
          {
            name: 'Apollo Pharmacy',
            categoryLabel: 'Pharmacy',
            openingStatus: 'OPEN',
            openingLabel: 'Expected open',
            location: { lat: 13.084672, lng: 80.214912 },
          },
        ],
      },
    ],
    nearbyPlaces: [
      {
        name: 'Corner Medicals',
        categoryLabel: 'Pharmacy',
        openingStatus: 'UNKNOWN',
        openingLabel: 'Unknown',
        location: { lat: 13.081111, lng: 80.211111 },
      },
    ],
    exploreAdvisories: {
      verifiedActive: [
        {
          categoryLabel: 'Broken streetlight',
          areaLabel: 'Park Town corridor',
          freshnessLabel: 'Recent',
          description: 'Two lamps off.',
        },
      ],
      unverifiedActive: [],
      outdatedOrExpiredCount: 1,
    },
  }

  const safeCtx = buildSafeCompanionContext(snapshot)
  assert.equal(safeCtx.hasRouteData, true)
  assert.match(safeCtx.originLabel, /coordinates withheld for privacy/i)
  assert.equal('location' in safeCtx.selectedRoute.corridorAmenitiesSample[0], false)
  assert.equal(safeCtx.nearbyServices.unknownCount, 1)
  assert.equal(safeCtx.advisories.verifiedActive.length, 1)

  // Verify live TAMORSI route schema field names (recordedCount, openCount, closedCount, unknownCount)
  const tamorsiCtx = buildSafeCompanionContext({
    originLabel: 'Egmore',
    destinationLabel: 'Chennai Central',
    selectedRouteId: 'r-tamorsi',
    routes: [
      {
        id: 'r-tamorsi',
        description: 'Via Gandhi Irwin Road',
        durationSeconds: 180,
        distanceMeters: 2700,
        counts: {
          recordedCount: 30,
          openCount: 4,
          closedCount: 0,
          unknownCount: 26,
        },
      },
    ],
  })
  assert.equal(tamorsiCtx.selectedRoute.label, 'Via Gandhi Irwin Road')
  assert.equal(tamorsiCtx.selectedRoute.counts.totalAmenities, 30)
  assert.equal(tamorsiCtx.selectedRoute.counts.expectedOpen, 4)
  assert.equal(tamorsiCtx.selectedRoute.counts.unknownHours, 26)
})
