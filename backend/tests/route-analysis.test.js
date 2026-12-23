import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'

/**
 * Helper to encode `[lat, lng]` coordinate arrays into precision-5 polylines
 * matching OSRM geometries=polyline output for synthetic algorithm tests.
 */
function encodeSyntheticPolyline(coords) {
  let prevLat = 0
  let prevLng = 0
  let output = ''

  const encodeValue = (num) => {
    let val = num < 0 ? ~(num << 1) : num << 1
    while (val >= 0x20) {
      output += String.fromCharCode((0x20 | (val & 0x1f)) + 63)
      val >>= 5
    }
    output += String.fromCharCode(val + 63)
  }

  for (const [lat, lng] of coords) {
    const e5Lat = Math.round(lat * 1e5)
    const e5Lng = Math.round(lng * 1e5)
    encodeValue(e5Lat - prevLat)
    encodeValue(e5Lng - prevLng)
    prevLat = e5Lat
    prevLng = e5Lng
  }
  return output
}

function createJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function createRouteAnalysisHarness({
  mapsFetch,
  nowProvider = () => new Date('2026-12-22T09:30:00.000Z'), // 15:00 IST
} = {}) {
  const store = createMemoryAuthStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)
  const user = await store.upsertPendingUser({
    name: 'Asha Patel',
    emailNormalized: 'asha@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(user.id)

  const config = loadConfig({
    nodeEnv: 'test',
    corsOrigins: ['http://localhost:5173'],
    mongodbUri: 'mongodb://localhost:27017/safepath_test',
    resendApiKey: 're_test_key',
    resendFromEmail: 'SafePath AI <onboarding@resend.dev>',
    sessionSecret: 's'.repeat(64),
    otpHmacSecret: 'o'.repeat(64),
    csrfSecret: 'c'.repeat(64),
    resetTokenSecret: 'r'.repeat(64),
    osmUserAgent: 'SafePathAI-Phase6Test/1.0',
    mapsTimeoutMs: 2000,
    osmMinIntervalMs: 0,
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    rateLimitMaxGlobal: 500,
    rateLimitMaxAuth: 50,
    rateLimitMaxMaps: 50,
  })

  const app = createApp({ config, store, mapsFetch, nowProvider })
  const agent = request.agent(app)
  const csrfRes = await agent
    .get('/api/auth/csrf')
    .set('Origin', 'http://localhost:5173')
  const loginRes = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrfRes.body.csrfToken)
    .send({ email: 'asha@example.com', password: 'SafePass123' })

  assert.equal(loginRes.status, 200)
  return { app, agent, csrf: loginRes.body.csrfToken }
}

// Synthetic Chennai corridors (~2.2 km south-to-north west vs east corridors)
const FAST_CORRIDOR_POLY = encodeSyntheticPolyline([
  [13.020, 80.230],
  [13.030, 80.230],
  [13.040, 80.230],
])
const ALT_CORRIDOR_POLY = encodeSyntheticPolyline([
  [13.020, 80.230],
  [13.025, 80.242],
  [13.035, 80.242],
  [13.040, 80.230],
])

test('time-aware evaluation handles closing-before-arrival, opening-before-arrival, overnight hours, missing tags, and duplicate segments in IST', async () => {
  const { agent, csrf } = await createRouteAnalysisHarness({
    mapsFetch: async (url) => {
      const target = String(url)
      if (target.includes('routed-foot')) {
        return createJsonResponse({
          code: 'Ok',
          routes: [
            {
              distance: 2220,
              duration: 1800, // 30 min walk -> midpoint around +15 min, end at +30 min
              geometry: FAST_CORRIDOR_POLY,
              legs: [
                {
                  summary: 'Synthetic Direct Ave',
                  steps: [
                    { distance: 1110, duration: 900, name: 'South Stretch' },
                    { distance: 1110, duration: 900, name: 'North Stretch' },
                  ],
                },
              ],
            },
          ],
        })
      }

      // Overpass synthetic amenities placed near midpoint (~13.030, 80.230 -> +15 min) & end (~13.0395, 80.230 -> +29 min)
      return createJsonResponse({
        elements: [
          {
            type: 'node',
            id: 1,
            lat: 13.030, // segment boundary (~+15 min into trip) -> tests zero duplicate counting across segments!
            lon: 80.2301,
            tags: {
              name: 'Closing Bakery',
              shop: 'bakery',
              opening_hours: 'Mo-Su 08:00-21:10', // Closes at 21:10; arriving at ~21:15 IST -> Expected closed!
            },
          },
          {
            type: 'node',
            id: 2,
            lat: 13.039, // near end (~+28 min into trip)
            lon: 80.2301,
            tags: {
              name: 'Late Opening Night Pharmacy',
              amenity: 'pharmacy',
              opening_hours: 'Mo-Su 21:20-23:59', // Opens at 21:20; departing 21:00 -> passing at ~21:28 IST -> Expected open!
            },
          },
          {
            type: 'node',
            id: 3,
            lat: 13.025, // ~+7.5 min into trip
            lon: 80.2301,
            tags: {
              name: 'Overnight Fuel Station',
              amenity: 'fuel',
              opening_hours: 'Mo-Su 20:00-04:00', // Overnight span across midnight
            },
          },
          {
            type: 'node',
            id: 4,
            lat: 13.035,
            lon: 80.2301,
            tags: {
              name: 'Unmapped Community Hospital',
              amenity: 'hospital',
            },
          },
        ],
      })
    },
  })

  // Depart at 2026-12-22T21:00:00+05:30 (2026-12-22T15:30:00.000Z) in Chennai IST
  const resEvening = await agent
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.02, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      travelMode: 'WALK',
      departureTime: '2026-12-22T15:30:00.000Z',
    })

  assert.equal(resEvening.status, 200)
  assert.equal(resEvening.body.timeZone, 'Asia/Kolkata')
  assert.equal(resEvening.body.routes.length, 1)

  const route = resEvening.body.routes[0]
  assert.equal(route.durationSource, 'OSRM_STEPS')
  assert.equal(route.isApproximation, false)
  // Exactly 4 unique amenities despite overlapping segment boundary at 13.030!
  assert.equal(route.counts.recordedCount, 4)
  assert.equal(route.counts.openCount, 2) // Late Opening Pharmacy (opens 21:20 before arrival 21:28) + Overnight Fuel
  assert.equal(route.counts.closedCount, 1) // Closing Bakery (closes 21:10 before arrival 21:15)
  assert.equal(route.counts.unknownCount, 1) // Unmapped Hospital NOT counted as closed!

  const byId = Object.fromEntries(route.corridorAmenities.map((a) => [a.id, a]))
  assert.equal(byId['osm-node-1'].openingStatus, 'CLOSED')
  assert.equal(byId['osm-node-2'].openingStatus, 'OPEN')
  assert.equal(byId['osm-node-3'].openingStatus, 'OPEN')
  assert.equal(byId['osm-node-4'].openingStatus, 'UNKNOWN')
  assert.equal(byId['osm-node-4'].openingReason, 'MISSING_TAG')

  // Test post-midnight overnight window (02:00 IST = 2026-12-22T20:30:00.000Z)
  const resLateNight = await agent
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.02, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      travelMode: 'WALK',
      departureTime: '2026-12-22T20:30:00.000Z',
    })

  assert.equal(resLateNight.status, 200)
  const overnightById = Object.fromEntries(
    resLateNight.body.routes[0].corridorAmenities.map((a) => [a.id, a]),
  )
  assert.equal(overnightById['osm-node-3'].openingStatus, 'OPEN') // Still open at ~02:08 IST
  assert.equal(overnightById['osm-node-2'].openingStatus, 'CLOSED')
})

test('multi-objective ranking compares fastest vs amenity-rich alternative across route lengths and approximation fallback', async () => {
  let overpassCallCount = 0

  const { agent, csrf } = await createRouteAnalysisHarness({
    mapsFetch: async (url) => {
      const target = String(url)
      if (target.includes('routed-car')) {
        // Notice legs lack steps -> exercises explicit DISTANCE_PROPORTIONAL_APPROXIMATION!
        return createJsonResponse({
          code: 'Ok',
          routes: [
            {
              distance: 2200,
              duration: 300, // 5 min fastest route
              geometry: FAST_CORRIDOR_POLY,
              legs: [{ summary: 'Express Bypass' }],
            },
            {
              distance: 3600, // Different longer route length (~3.6 km)
              duration: 360, // 6 min (+1 min vs fastest)
              geometry: ALT_CORRIDOR_POLY,
              legs: [{ summary: 'Commercial High St' }],
            },
          ],
        })
      }

      overpassCallCount += 1
      // Fast route (80.230) has 1 closed shop; Alternate route (80.242) has 6 open amenities along corridor!
      return createJsonResponse({
        elements: [
          {
            type: 'node',
            id: 10,
            lat: 13.030,
            lon: 80.2301,
            tags: { name: 'Quiet Fast Shop', shop: 'convenience', opening_hours: 'Mo-Su 09:00-13:00' },
          },
          ...[1, 2, 3, 4, 5, 6].map((idx) => ({
            type: 'node',
            id: 20 + idx,
            lat: 13.025 + idx * 0.0015,
            lon: 80.242,
            tags: {
              name: `High St Open Service ${idx}`,
              amenity: idx % 2 === 0 ? 'pharmacy' : 'hospital',
              opening_hours: 'Mo-Su 08:00-22:00',
            },
          })),
        ],
      })
    },
  })

  // 15:00 IST (09:30 UTC)
  const res = await agent
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.02, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      travelMode: 'DRIVE',
      departureTime: '2026-12-22T09:30:00.000Z',
    })

  assert.equal(res.status, 200)
  // Single combined Overpass request across both routes, never segment-by-segment!
  assert.equal(overpassCallCount, 1)
  assert.equal(res.body.recommendationStatus, 'RECOMMENDED')
  assert.equal(res.body.fastestRouteId, 'route-1')
  assert.equal(res.body.recommendedRouteId, 'route-2')
  assert.equal(res.body.recommendationSummary.differsFromFastest, true)

  const route1 = res.body.routes[0]
  const route2 = res.body.routes[1]
  assert.equal(route1.isFastest, true)
  assert.equal(route1.isRecommended, false)
  assert.equal(route1.durationSource, 'DISTANCE_PROPORTIONAL_APPROXIMATION')
  assert.equal(route1.isApproximation, true)

  assert.equal(route2.isRecommended, true)
  assert.equal(route2.metrics.extraDurationSeconds, 60)
  assert.equal(route2.counts.openCount, 6)
  assert.ok(route2.scores.suitabilityScore > route1.scores.suitabilityScore)
  assert.ok(
    route2.explanation.reasons.some((r) => r.includes('Recommended #1') || r.includes('Ranked #1')),
  )
  assert.ok(
    route2.explanation.limitations.some((l) => l.includes('approximated proportionally')),
  )
})

test('insufficient data and Overpass API outage degrade gracefully without claiming a safer route', async () => {
  // Case A: Overpass returns 0 mapped amenities across corridor -> INSUFFICIENT_DATA
  const { agent: aEmpty, csrf: cEmpty } = await createRouteAnalysisHarness({
    mapsFetch: async (url) => {
      if (String(url).includes('routed-car')) {
        return createJsonResponse({
          code: 'Ok',
          routes: [
            { distance: 2200, duration: 300, geometry: FAST_CORRIDOR_POLY },
            { distance: 2600, duration: 360, geometry: ALT_CORRIDOR_POLY },
          ],
        })
      }
      return createJsonResponse({ elements: [] })
    },
  })

  const emptyRes = await aEmpty
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', cEmpty)
    .send({
      origin: { type: 'coordinates', latitude: 13.02, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      travelMode: 'DRIVE',
    })

  assert.equal(emptyRes.status, 200)
  assert.equal(emptyRes.body.amenityDataStatus, 'OK')
  assert.equal(emptyRes.body.recommendationStatus, 'INSUFFICIENT_DATA')
  assert.equal(emptyRes.body.recommendedRouteId, null)
  assert.equal(emptyRes.body.routes[0].isRecommended, false)
  assert.equal(emptyRes.body.routes[1].isRecommended, false)

  // Case B: Overpass fails with 502 outage -> returns OSRM routes cleanly with UNAVAILABLE & INSUFFICIENT_DATA
  const { agent: aOutage, csrf: cOutage } = await createRouteAnalysisHarness({
    mapsFetch: async (url) => {
      if (String(url).includes('routed-car')) {
        return createJsonResponse({
          code: 'Ok',
          routes: [{ distance: 2200, duration: 300, geometry: FAST_CORRIDOR_POLY }],
        })
      }
      return new Response('<html>502 Bad Gateway</html>', { status: 502 })
    },
  })

  const outageRes = await aOutage
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', cOutage)
    .send({
      origin: { type: 'coordinates', latitude: 13.02, longitude: 80.23 },
      destination: { type: 'coordinates', latitude: 13.04, longitude: 80.23 },
      travelMode: 'DRIVE',
    })

  assert.equal(outageRes.status, 200)
  assert.equal(outageRes.body.amenityDataStatus, 'UNAVAILABLE')
  assert.equal(outageRes.body.recommendationStatus, 'INSUFFICIENT_DATA')
  assert.equal(outageRes.body.recommendedRouteId, null)
  assert.equal(outageRes.body.routes.length, 1)
  assert.equal(outageRes.body.routes[0].scores.suitabilityScore, null)
  assert.match(outageRes.body.amenityError, /temporarily unavailable/i)
  const outageReasons = outageRes.body.routes[0].explanation.reasons.join(' ')
  assert.match(outageReasons, /not treated as zero amenities/i)
  assert.doesNotMatch(outageReasons, /No mapped shops/i)
})

test('route analysis rejects invalid departure times and oversized corridor spans cleanly', async () => {
  const { agent, csrf } = await createRouteAnalysisHarness({
    mapsFetch: async () =>
      createJsonResponse({
        code: 'Ok',
        routes: [
          {
            distance: 90000,
            duration: 5400,
            geometry: encodeSyntheticPolyline([
              [13.0, 80.0],
              [13.8, 80.2],
            ]),
          },
        ],
      }),
  })

  const badTime = await agent
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.0, longitude: 80.0 },
      destination: { type: 'coordinates', latitude: 13.8, longitude: 80.2 },
      departureTime: 'not-a-valid-date',
    })

  assert.equal(badTime.status, 400)
  assert.equal(badTime.body.error.code, 'INVALID_DEPARTURE_TIME')

  const longTrip = await agent
    .post('/api/maps/routes/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.0, longitude: 80.0 },
      destination: { type: 'coordinates', latitude: 13.8, longitude: 80.2 },
    })

  assert.equal(longTrip.status, 200)
  assert.equal(longTrip.body.amenityDataStatus, 'SKIPPED_TOO_LONG')
  assert.equal(longTrip.body.recommendationStatus, 'INSUFFICIENT_DATA')
  const skippedReasons = longTrip.body.routes[0].explanation.reasons.join(' ')
  assert.match(skippedReasons, /skipped/i)
  assert.doesNotMatch(skippedReasons, /No mapped shops/i)
})
