import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { createNominatimService } from '../src/services/nominatimService.js'
import { createOsmHttpClient } from '../src/services/osmHttpClient.js'
import { evaluateOsmOpeningHours } from '../src/services/overpassService.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'

function createJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function createOsmTestHarness({
  mapsFetch,
  configOverrides = {},
  nowProvider = () => new Date(2026, 11, 22, 11, 0, 0),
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
    osmUserAgent: 'SafePathAI-Test/1.0',
    osmContactEmail: 'dev@example.org',
    mapsTimeoutMs: 2000,
    osmMinIntervalMs: 0,
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    rateLimitMaxGlobal: 500,
    rateLimitMaxAuth: 50,
    rateLimitMaxMaps: configOverrides.rateLimitMaxMaps ?? 40,
    ...configOverrides,
  })

  const app = createApp({ config, store, mapsFetch, nowProvider })
  return { app }
}

async function loginAgent(app) {
  const agent = request.agent(app)
  const csrfRes = await agent
    .get('/api/auth/csrf')
    .set('Origin', 'http://localhost:5173')
  const csrf = csrfRes.body.csrfToken

  const loginRes = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'asha@example.com', password: 'SafePass123' })

  assert.equal(loginRes.status, 200)
  return { agent, csrf: loginRes.body.csrfToken }
}

test('maps endpoints enforce authentication, CSRF, and dynamic capabilities', async () => {
  const { app } = await createOsmTestHarness({
    mapsFetch: async () => createJsonResponse([]),
    configOverrides: {
      osrmWalkBaseUrl: '',
      osrmBikeBaseUrl: '',
    },
  })

  const unauthCaps = await request(app).get('/api/maps/capabilities')
  assert.equal(unauthCaps.status, 401)
  assert.equal(unauthCaps.body.error.code, 'UNAUTHENTICATED')

  const unauthSearch = await request(app)
    .post('/api/maps/search')
    .send({ query: 'Central Station' })
  assert.equal(unauthSearch.status, 401)

  const { agent, csrf } = await loginAgent(app)

  const missingCsrf = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .send({ query: 'Central Station' })
  assert.equal(missingCsrf.status, 403)
  assert.equal(missingCsrf.body.error.code, 'CSRF_TOKEN_INVALID')

  const capsRes = await agent.get('/api/maps/capabilities')
  assert.equal(capsRes.status, 200)
  assert.deepEqual(capsRes.body.supportedTravelModes, [
    { id: 'DRIVE', label: 'Drive' },
  ])

  const disabledWalkRes = await agent
    .post('/api/maps/routes')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      destination: { type: 'coordinates', latitude: 13.09, longitude: 80.28 },
      travelMode: 'WALK',
    })
  assert.equal(disabledWalkRes.status, 400)
  assert.equal(disabledWalkRes.body.error.code, 'UNSUPPORTED_TRAVEL_MODE')
})

test('Nominatim search validates input, sends User-Agent, caches identical queries, and enforces 1 req/s spacing', async () => {
  const upstreamCalls = []
  const { app } = await createOsmTestHarness({
    mapsFetch: async (url, init) => {
      upstreamCalls.push({ url: String(url), headers: init?.headers || {} })
      return createJsonResponse([
        {
          place_id: 901,
          osm_type: 'way',
          osm_id: 444555,
          name: 'Central Park',
          display_name: 'Central Park, Midtown, City',
          lat: '40.7829',
          lon: '-73.9654',
          category: 'leisure',
          type: 'park',
          address: {
            city: 'New York',
            country: 'United States',
            country_code: 'us',
          },
          boundingbox: ['40.76', '40.80', '-73.98', '-73.94'],
        },
      ])
    },
  })

  const { agent, csrf } = await loginAgent(app)

  const shortQuery = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'a' })
  assert.equal(shortQuery.status, 400)
  assert.equal(shortQuery.body.error.code, 'INVALID_QUERY')

  const firstRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'Central Park', limit: 5 })

  assert.equal(firstRes.status, 200)
  assert.equal(firstRes.body.source, 'nominatim')
  assert.equal(firstRes.body.cached, false)
  assert.equal(firstRes.body.results.length, 1)
  assert.equal(firstRes.body.results[0].shortLabel, 'Central Park, New York, United States')
  assert.deepEqual(firstRes.body.results[0].location, { lat: 40.7829, lng: -73.9654 })
  assert.equal(upstreamCalls.length, 1)
  assert.match(upstreamCalls[0].headers['User-Agent'], /SafePathAI-Test\/1\.0/)

  const cachedRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'central park', limit: 5 })
  assert.equal(cachedRes.status, 200)
  assert.equal(cachedRes.body.cached, true)
  assert.equal(upstreamCalls.length, 1)

  // Verify Nominatim 1 request/second rate-limit queue behavior directly
  let simulatedTime = 10_000
  const sleepDurations = []
  const queueClient = createOsmHttpClient({
    userAgent: 'SafePathAI-QueueTest/1.0',
    fetchImpl: async () => createJsonResponse([]),
  })
  const strictNominatim = createNominatimService({
    httpClient: queueClient,
    minIntervalMs: 1100,
    nowProvider: () => simulatedTime,
    sleepFn: async (ms) => {
      sleepDurations.push(ms)
      simulatedTime += ms
    },
  })

  await strictNominatim.search({ query: 'First Place' })
  await strictNominatim.search({ query: 'Second Place' })
  assert.deepEqual(sleepDurations, [1100])
})

test('OSRM routing returns alternative routes, identifies fastest route honestly, and rejects unsupported modes', async () => {
  const seenUrls = []
  const { app } = await createOsmTestHarness({
    mapsFetch: async (url) => {
      const urlStr = String(url)
      seenUrls.push(urlStr)

      if (urlStr.includes('nominatim.openstreetmap.org/search')) {
        return createJsonResponse([
          {
            place_id: 222,
            osm_type: 'node',
            osm_id: 987,
            name: 'Union Station',
            display_name: 'Union Station, Downtown',
            lat: '13.0950',
            lon: '80.2850',
            address: { city: 'Chennai', country: 'India' },
          },
        ])
      }

      if (urlStr.includes('routed-foot')) {
        return createJsonResponse({
          code: 'Ok',
          routes: [
            {
              distance: 2150.4,
              duration: 1580.6,
              geometry: 'm~o~A}vuiN??',
              legs: [{ summary: 'Park Avenue' }],
            },
            {
              distance: 1980.1,
              duration: 1410.2,
              geometry: 'm~o~A}vuiN_@_@',
              legs: [{ summary: 'Riverfront Path' }],
            },
          ],
        })
      }

      return createJsonResponse({ code: 'NoRoute', routes: [] })
    },
  })

  const { agent, csrf } = await loginAgent(app)

  const routeRes = await agent
    .post('/api/maps/routes')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: {
        type: 'coordinates',
        latitude: 13.08,
        longitude: 80.27,
        label: 'Current location (GPS)',
      },
      destination: { type: 'address', address: 'Union Station' },
      travelMode: 'WALK',
    })

  assert.equal(routeRes.status, 200)
  assert.equal(routeRes.body.provider, 'osrm')
  assert.equal(routeRes.body.travelMode, 'WALK')
  assert.equal(routeRes.body.routes.length, 2)
  assert.equal(routeRes.body.routes[0].isFastest, false)
  assert.equal(routeRes.body.routes[1].isFastest, true)
  assert.equal(routeRes.body.routes[1].durationSeconds, 1410)
  assert.equal(routeRes.body.routes[1].distanceMeters, 1980)
  assert.equal(routeRes.body.routes[1].trafficAware, false)
  assert.equal(routeRes.body.routes[1].description, 'Via Riverfront Path')
  assert.match(routeRes.body.trafficNotice, /do not include live traffic/i)
  assert.ok(routeRes.body.betaNotice)
  assert.ok(seenUrls.some((u) => u.includes('routed-foot/route/v1/driving/80.27,13.08;80.285,13.095')))

  // Unsupported modes (e.g. TRANSIT or TWO_WHEELER) must fail honestly
  const transitRes = await agent
    .post('/api/maps/routes')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      destination: { type: 'coordinates', latitude: 13.09, longitude: 80.28 },
      travelMode: 'TRANSIT',
    })
  assert.equal(transitRes.status, 400)
  assert.equal(transitRes.body.error.code, 'UNSUPPORTED_TRAVEL_MODE')

  // NoRoute from OSRM maps cleanly to 404 NO_ROUTE_FOUND
  const noRouteRes = await agent
    .post('/api/maps/routes')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      destination: { type: 'coordinates', latitude: 13.09, longitude: 80.28 },
      travelMode: 'DRIVE',
    })
  assert.equal(noRouteRes.status, 404)
  assert.equal(noRouteRes.body.error.code, 'NO_ROUTE_FOUND')

  // Same origin & destination rejected
  const sameRes = await agent
    .post('/api/maps/routes')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      origin: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      destination: { type: 'coordinates', latitude: 13.08, longitude: 80.27 },
      travelMode: 'DRIVE',
    })
  assert.equal(sameRes.status, 400)
  assert.equal(sameRes.body.error.code, 'SAME_ORIGIN_DESTINATION')
})

test('Overpass essential services parse OSM elements and evaluate opening_hours in local timezone', async () => {
  // 2026-12-22T05:30:00Z == 11:00:00 IST in Chennai (Asia/Kolkata, UTC+05:30)
  let currentNow = new Date('2026-12-22T05:30:00.000Z')
  let overpassCallCount = 0

  const { app } = await createOsmTestHarness({
    nowProvider: () => currentNow,
    mapsFetch: async () => {
      overpassCallCount += 1
      return createJsonResponse({
        elements: [
          {
            type: 'node',
            id: 101,
            lat: 13.081,
            lon: 80.271,
            tags: {
              name: 'Apollo 24/7 Pharmacy',
              amenity: 'pharmacy',
              'addr:street': 'Anna Salai',
              'addr:city': 'Chennai',
              opening_hours: '24/7',
            },
          },
          {
            type: 'way',
            id: 202,
            center: { lat: 13.082, lon: 80.272 },
            tags: {
              name: 'Evening Books & Groceries',
              shop: 'convenience',
              'addr:housenumber': '18',
              'addr:street': 'Park Street',
              opening_hours: 'Mo-Fr 18:00-23:00',
            },
          },
          {
            type: 'node',
            id: 303,
            lat: 13.083,
            lon: 80.273,
            tags: {
              name: 'City General Hospital',
              amenity: 'hospital',
            },
          },
          {
            type: 'node',
            id: 404,
            lat: 13.084,
            lon: 80.274,
            tags: {
              name: 'Community Police Post',
              amenity: 'police',
              opening_hours: 'invalid???hours',
            },
          },
          {
            type: 'node',
            id: 505,
            lat: 13.085,
            lon: 80.275,
            tags: {
              name: 'Fuel Stop',
              amenity: 'fuel',
              opening_hours: 'Mo-Fr 09:00-17:00 ? "attendant breaks vary"',
            },
          },
        ],
      })
    },
  })

  const { agent, csrf } = await loginAgent(app)

  const res = await agent
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      latitude: 13.08,
      longitude: 80.27,
      radiusMeters: 2000,
      categories: ['hospital', 'pharmacy', 'police', 'petrol_station', 'shop'],
    })

  assert.equal(res.status, 200)
  assert.equal(res.body.source, 'overpass')
  assert.equal(res.body.places.length, 5)
  assert.deepEqual(res.body.summary, {
    totalReturned: 5,
    withOpeningHoursCount: 4,
    missingOpeningHoursCount: 1,
    conditionalOrUnparseableCount: 2,
    timezone: 'Asia/Kolkata',
  })
  assert.equal(overpassCallCount, 1)

  const byId = Object.fromEntries(res.body.places.map((p) => [p.id, p]))
  assert.equal(byId['osm-node-101'].openingStatus, 'OPEN')
  assert.equal(byId['osm-node-101'].openingLabel, 'Expected open')
  assert.equal(byId['osm-node-101'].openingReason, 'PARSED')
  assert.equal(byId['osm-node-101'].timeZone, 'Asia/Kolkata')

  assert.equal(byId['osm-way-202'].openingStatus, 'CLOSED')
  assert.equal(byId['osm-way-202'].openingLabel, 'Expected closed')
  assert.equal(byId['osm-way-202'].openingReason, 'PARSED')
  assert.equal(byId['osm-way-202'].categoryLabel, 'Convenience shop')
  assert.equal(byId['osm-way-202'].address, '18 Park Street')

  assert.equal(byId['osm-node-303'].openingStatus, 'UNKNOWN')
  assert.equal(byId['osm-node-303'].openingLabel, 'Unknown')
  assert.equal(byId['osm-node-303'].openingReason, 'MISSING_TAG')
  assert.equal(byId['osm-node-303'].address, 'Address unavailable')

  assert.equal(byId['osm-node-404'].openingStatus, 'UNKNOWN')
  assert.equal(byId['osm-node-404'].openingLabel, 'Unknown')
  assert.equal(byId['osm-node-404'].openingReason, 'UNPARSEABLE')

  assert.equal(byId['osm-node-505'].openingStatus, 'UNKNOWN')
  assert.equal(byId['osm-node-505'].openingLabel, 'Unknown')
  assert.equal(byId['osm-node-505'].openingReason, 'CONDITIONAL')

  // Verify direct timezone-aware evaluation across Asia/Kolkata (+05:30) and Europe/London (+00:00)
  const chennaiMorning = evaluateOsmOpeningHours('Mo-Su 11:00-21:00', {
    lat: 13.0418,
    lng: 80.2341,
    now: new Date('2026-12-22T05:00:00.000Z'), // 10:30 IST
  })
  assert.equal(chennaiMorning.status, 'CLOSED')
  assert.equal(chennaiMorning.timeZone, 'Asia/Kolkata')

  const chennaiLateMorning = evaluateOsmOpeningHours('Mo-Su 11:00-21:00', {
    lat: 13.0418,
    lng: 80.2341,
    now: new Date('2026-12-22T06:00:00.000Z'), // 11:30 IST
  })
  assert.equal(chennaiLateMorning.status, 'OPEN')

  const londonSameInstant = evaluateOsmOpeningHours('Mo-Su 11:00-21:00', {
    lat: 51.5074,
    lng: -0.1278,
    now: new Date('2026-12-22T06:00:00.000Z'), // 06:00 GMT
  })
  assert.equal(londonSameInstant.status, 'CLOSED')
  assert.equal(londonSameInstant.timeZone, 'Europe/London')

  // Repeat call within TTL uses cache without calling Overpass again
  const cachedRes = await agent
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      latitude: 13.08,
      longitude: 80.27,
      radiusMeters: 2000,
      categories: ['shop', 'hospital', 'pharmacy', 'police', 'petrol_station'],
    })
  assert.equal(cachedRes.status, 200)
  assert.equal(cachedRes.body.cached, true)
  assert.equal(overpassCallCount, 1)

  // Invalid category check
  const invalidCatRes = await agent
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      latitude: 13.08,
      longitude: 80.27,
      categories: ['nightclub'],
    })
  assert.equal(invalidCatRes.status, 400)
  assert.equal(invalidCatRes.body.error.code, 'INVALID_CATEGORY')
})

test('OSM upstream timeout and rate limit errors map cleanly without crashing', async () => {
  const { app: timeoutApp } = await createOsmTestHarness({
    mapsFetch: async () => {
      const err = new Error('The operation was aborted due to timeout')
      err.name = 'AbortError'
      throw err
    },
  })

  const { agent: a1, csrf: c1 } = await loginAgent(timeoutApp)
  const timeoutRes = await a1
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', c1)
    .send({ query: 'Central Library' })

  assert.equal(timeoutRes.status, 504)
  assert.equal(timeoutRes.body.error.code, 'MAPS_TIMEOUT')

  const { app: throttleApp } = await createOsmTestHarness({
    mapsFetch: async () => createJsonResponse({ message: 'Too many requests' }, 429),
  })

  const { agent: a2, csrf: c2 } = await loginAgent(throttleApp)
  const throttleRes = await a2
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', c2)
    .send({ latitude: 13.08, longitude: 80.27, categories: ['hospital'] })

  assert.equal(throttleRes.status, 429)
  assert.equal(throttleRes.body.error.code, 'MAPS_RATE_LIMITED')
})

test('Overpass service falls back cleanly when primary Overpass returns 502/HTML and never masks remarks as empty', async () => {
  const attemptedUrls = []
  const { app } = await createOsmTestHarness({
    mapsFetch: async (url) => {
      const target = String(url)
      attemptedUrls.push(target)
      if (target.includes('overpass-api.de') && !target.includes('lz4.')) {
        return new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        })
      }
      return createJsonResponse({
        elements: [
          {
            type: 'node',
            id: 777,
            lat: 13.081,
            lon: 80.271,
            tags: { name: 'Mirror Hospital', amenity: 'hospital' },
          },
        ],
      })
    },
  })

  const { agent, csrf } = await loginAgent(app)
  const res = await agent
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ latitude: 13.08, longitude: 80.27, categories: ['hospital'] })

  assert.equal(res.status, 200)
  assert.equal(attemptedUrls.length, 2)
  assert.equal(attemptedUrls[0], 'https://overpass-api.de/api/interpreter')
  assert.equal(attemptedUrls[1], 'https://lz4.overpass-api.de/api/interpreter')
  assert.equal(res.body.providerHost, 'lz4.overpass-api.de')
  assert.equal(res.body.places[0].name, 'Mirror Hospital')
  assert.equal(res.body.places[0].openingLabel, 'Unknown')
  assert.equal(res.body.places[0].openingReason, 'MISSING_TAG')

  // When primary FOSSGIS instance returns 429, skip lz4 alias and try independent private.coffee mirror
  const rateLimitAttempted = []
  const { app: rateApp } = await createOsmTestHarness({
    mapsFetch: async (url) => {
      const target = String(url)
      rateLimitAttempted.push(target)
      if (target.includes('overpass-api.de')) {
        return createJsonResponse({ message: 'Rate limited' }, 429)
      }
      return createJsonResponse({
        elements: [
          {
            type: 'node',
            id: 888,
            lat: 13.081,
            lon: 80.271,
            tags: { name: 'Fallback Clinic', amenity: 'hospital' },
          },
        ],
      })
    },
  })
  const { agent: rateAgent, csrf: rateCsrf } = await loginAgent(rateApp)
  const rateFallbackRes = await rateAgent
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', rateCsrf)
    .send({ latitude: 13.08, longitude: 80.27, categories: ['hospital'] })
  assert.equal(rateFallbackRes.status, 200)
  assert.deepEqual(rateLimitAttempted, [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ])
  assert.equal(rateFallbackRes.body.providerHost, 'overpass.private.coffee')

  // Overpass JSON response containing remark error must fail with 502, never empty 200
  const { app: remarkApp } = await createOsmTestHarness({
    mapsFetch: async () =>
      createJsonResponse({
        version: 0.6,
        elements: [],
        remark: 'runtime error: Query timed out in "bbox-query".',
      }),
  })
  const { agent: a3, csrf: c3 } = await loginAgent(remarkApp)
  const remarkRes = await a3
    .post('/api/maps/places/nearby')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', c3)
    .send({ latitude: 13.08, longitude: 80.27, categories: ['shop'] })
  assert.equal(remarkRes.status, 502)
  assert.equal(remarkRes.body.error.code, 'MAPS_UPSTREAM_ERROR')
})
