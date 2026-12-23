import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { createGeocodingService } from '../src/services/geocoding/geocodingService.js'
import { createNominatimProvider } from '../src/services/geocoding/providers/nominatimProvider.js'
import { createPhotonProvider } from '../src/services/geocoding/providers/photonProvider.js'
import { createOsmHttpClient } from '../src/services/osmHttpClient.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'

function createJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function createGeocodingTestHarness({
  mapsFetch,
  configOverrides = {},
  nowProvider = () => new Date(2026, 11, 23, 11, 30, 0),
} = {}) {
  const store = createMemoryAuthStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)
  const user = await store.upsertPendingUser({
    name: 'Meera Nair',
    emailNormalized: 'meera@example.com',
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
    osmUserAgent: 'SafePathAI-Phase17Test/1.0',
    osmMinIntervalMs: 0,
    mapsTimeoutMs: 2000,
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    ...configOverrides,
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
    .send({ email: 'meera@example.com', password: 'SafePass123' })

  assert.equal(loginRes.status, 200)
  return { app, agent, csrf: loginRes.body.csrfToken }
}

test('loadConfig sets environment-aware GEOCODING_PROVIDERS defaults and honors explicit overrides', () => {
  const prodConfig = loadConfig({ nodeEnv: 'production' })
  assert.deepEqual(prodConfig.geocodingProviders, ['photon', 'nominatim'])

  const devConfig = loadConfig({ nodeEnv: 'development' })
  assert.deepEqual(devConfig.geocodingProviders, ['nominatim', 'photon'])

  const explicitConfig = loadConfig({
    nodeEnv: 'production',
    geocodingProviders: 'photon',
  })
  assert.deepEqual(explicitConfig.geocodingProviders, ['photon'])
})

test('Photon provider normalizes GeoJSON features, ranks Chennai neighborhoods accurately, and maps extent bounds', async () => {
  const requestedUrls = []
  const { agent, csrf } = await createGeocodingTestHarness({
    configOverrides: { geocodingProviders: ['photon'] },
    mapsFetch: async (url) => {
      const target = String(url)
      requestedUrls.push(target)

      if (target.includes('Thyagaraya')) {
        return createJsonResponse({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                osm_type: 'R',
                osm_id: 9001,
                osm_key: 'place',
                osm_value: 'suburb',
                name: 'Thiyagaraya Nagar',
                city: 'சென்னை - Chennai',
                state: 'Tamil Nadu',
                country: 'India',
                countrycode: 'IN',
                extent: [80.228, 13.048, 80.242, 13.032],
              },
              geometry: { type: 'Point', coordinates: [80.23358, 13.03859] },
            },
          ],
        })
      }

      // Return noisy commercial POI first + genuine suburb second to verify ranking
      return createJsonResponse({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              osm_type: 'N',
              osm_id: 101,
              osm_key: 'office',
              osm_value: 'company',
              name: 'Tech Park Chennai',
              district: 'Adyar',
              state: 'Tamil Nadu',
              country: 'India',
              countrycode: 'IN',
            },
            geometry: { type: 'Point', coordinates: [80.2404, 12.9815] },
          },
          {
            type: 'Feature',
            properties: {
              osm_type: 'N',
              osm_id: 202,
              osm_key: 'place',
              osm_value: 'suburb',
              name: 'Velachery',
              district: 'Adyar',
              city: 'சென்னை - Chennai',
              state: 'Tamil Nadu',
              country: 'India',
              countrycode: 'IN',
              extent: [80.205, 12.995, 80.238, 12.965],
            },
            geometry: { type: 'Point', coordinates: [80.2209, 12.9772] },
          },
        ],
      })
    },
  })

  const velacheryRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'Velachery, Chennai', limit: 5 })

  assert.equal(velacheryRes.status, 200)
  assert.equal(velacheryRes.body.source, 'photon')
  assert.equal(velacheryRes.body.results.length, 2)
  assert.equal(velacheryRes.body.results[0].name, 'Velachery')
  assert.equal(velacheryRes.body.results[0].shortLabel, 'Velachery, Adyar, Chennai')
  assert.deepEqual(velacheryRes.body.results[0].boundingBox, {
    south: 12.965,
    west: 80.205,
    north: 12.995,
    east: 80.238,
  })
  assert.ok(requestedUrls[0].includes('lat=13.0827'))

  const tNagarRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'T. Nagar, Chennai', limit: 5 })

  assert.equal(tNagarRes.status, 200)
  assert.equal(tNagarRes.body.results[0].name, 'Thiyagaraya Nagar')
  assert.equal(tNagarRes.body.results[0].shortLabel, 'Thiyagaraya Nagar, Chennai, India')
})

test('geocoding orchestrator respects HTTP 629 / 403 IP blocks via cooldown and falls back cleanly', async () => {
  let currentNow = 1_000_000
  const calls = { nominatim: 0, photon: 0 }

  const httpNominatim = createOsmHttpClient({
    userAgent: 'SafePathAI-Test/1.0',
    fetchImpl: async () => {
      calls.nominatim += 1
      return {
        ok: false,
        status: 629,
        text: async () => 'Access blocked',
      }
    },
  })
  const httpPhoton = createOsmHttpClient({
    userAgent: 'SafePathAI-Test/1.0',
    fetchImpl: async (url) => {
      calls.photon += 1
      const target = String(url)
      if (target.includes('/reverse')) {
        return createJsonResponse({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                osm_type: 'N',
                osm_id: 55,
                osm_key: 'place',
                osm_value: 'suburb',
                name: 'Guindy',
                city: 'Chennai',
                state: 'Tamil Nadu',
                country: 'India',
                countrycode: 'IN',
              },
              geometry: { type: 'Point', coordinates: [80.2206, 13.0067] },
            },
          ],
        })
      }
      return createJsonResponse({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              osm_type: 'N',
              osm_id: 88,
              osm_key: 'place',
              osm_value: 'suburb',
              name: 'Adyar',
              city: 'Chennai',
              state: 'Tamil Nadu',
              country: 'India',
              countrycode: 'IN',
            },
            geometry: { type: 'Point', coordinates: [80.2577, 13.0064] },
          },
        ],
      })
    },
  })

  const service = createGeocodingService({
    providers: [
      createNominatimProvider({
        httpClient: httpNominatim,
        minIntervalMs: 0,
        nowProvider: () => currentNow,
      }),
      createPhotonProvider({
        httpClient: httpPhoton,
        minIntervalMs: 0,
        nowProvider: () => currentNow,
      }),
    ],
    policyCooldownMs: 10 * 60 * 1000,
    nowProvider: () => currentNow,
  })

  const first = await service.search({ query: 'Adyar, Chennai', limit: 3 })
  assert.equal(first.source, 'photon')
  assert.equal(first.fallbackUsed, true)
  assert.deepEqual(first.attemptedProviders, ['nominatim', 'photon'])
  assert.equal(first.results[0].name, 'Adyar')
  assert.equal(calls.nominatim, 1)
  assert.equal(calls.photon, 1)

  // Next uncached search inside cooldown must NOT retry blocked Nominatim host
  currentNow += 5000
  const second = await service.reverse({ latitude: 13.0067, longitude: 80.2206 })
  assert.equal(second.source, 'photon')
  assert.equal(second.fallbackUsed, true)
  assert.equal(second.result.areaLabel, 'Chennai, Tamil Nadu')
  assert.equal(calls.nominatim, 1)
  assert.equal(calls.photon, 2)
})

test('POST /api/maps/reverse enforces auth/CSRF/validation and caches responses cleanly', async () => {
  let reverseCalls = 0
  const { app, agent, csrf } = await createGeocodingTestHarness({
    configOverrides: { geocodingProviders: ['photon', 'nominatim'] },
    mapsFetch: async (url) => {
      const target = String(url)
      if (target.includes('photon.komoot.io/reverse')) {
        reverseCalls += 1
        return new Response('Upstream outage', { status: 502 })
      }
      if (target.includes('nominatim.openstreetmap.org/reverse')) {
        reverseCalls += 1
        return createJsonResponse({
          place_id: 321,
          osm_type: 'way',
          osm_id: 654,
          name: 'Anna Nagar West',
          display_name: 'Anna Nagar West, Chennai, Tamil Nadu, India',
          lat: '13.0850',
          lon: '80.2101',
          address: {
            suburb: 'Anna Nagar',
            city: 'Chennai',
            state: 'Tamil Nadu',
            country: 'India',
          },
        })
      }
      return createJsonResponse([])
    },
  })

  const unauthRes = await request(app)
    .post('/api/maps/reverse')
    .send({ latitude: 13.085, longitude: 80.2101 })
  assert.equal(unauthRes.status, 401)

  const badCoords = await agent
    .post('/api/maps/reverse')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ latitude: 120, longitude: 80.2 })
  assert.equal(badCoords.status, 400)
  assert.equal(badCoords.body.error.code, 'INVALID_COORDINATES')

  const rev1 = await agent
    .post('/api/maps/reverse')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ latitude: 13.085, longitude: 80.2101 })
  assert.equal(rev1.status, 200)
  assert.equal(rev1.body.source, 'nominatim')
  assert.equal(rev1.body.fallbackUsed, true)
  assert.equal(rev1.body.cached, false)
  assert.equal(rev1.body.result.areaLabel, 'Anna Nagar, Chennai')
  assert.equal(reverseCalls, 2)

  // Repeat request uses in-memory reverse cache
  const rev2 = await agent
    .post('/api/maps/reverse')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ latitude: 13.085, longitude: 80.2101 })
  assert.equal(rev2.status, 200)
  assert.equal(rev2.body.cached, true)
  assert.equal(reverseCalls, 2)

  // Capabilities endpoint exposes configured geocoding providers
  const caps = await agent.get('/api/maps/capabilities')
  assert.equal(caps.status, 200)
  assert.equal(caps.body.geocodingProviders.length, 2)
})

test('all-provider geocoding failure maps cleanly to honest error statuses', async () => {
  const { agent, csrf } = await createGeocodingTestHarness({
    configOverrides: { geocodingProviders: ['photon', 'nominatim'] },
    mapsFetch: async () => createJsonResponse({ message: 'Too many requests' }, 429),
  })

  const res = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'Anna Nagar, Chennai' })

  assert.equal(res.status, 429)
  assert.equal(res.body.error.code, 'MAPS_RATE_LIMITED')
})

test('Geoapify & LocationIQ cloud-permitted adapters auto-prioritize when keyed, normalize results, fall back cleanly, and never expose API keys', async () => {
  const autoKeyed = loadConfig({
    nodeEnv: 'production',
    geoapifyApiKey: 'geoapify_secret_test_key',
    locationIqApiKey: 'locationiq_secret_test_key',
  })
  assert.deepEqual(autoKeyed.geocodingProviders, [
    'geoapify',
    'locationiq',
    'photon',
    'nominatim',
  ])

  const requestedUrls = []
  const { agent, csrf } = await createGeocodingTestHarness({
    configOverrides: {
      nodeEnv: 'production',
      geoapifyApiKey: 'geoapify_secret_test_key',
      locationIqApiKey: 'locationiq_secret_test_key',
      geocodingProviders: ['geoapify', 'locationiq', 'photon'],
    },
    mapsFetch: async (url) => {
      const target = String(url)
      requestedUrls.push(target)

      if (target.includes('api.geoapify.com')) {
        if (target.includes('/reverse')) {
          return new Response('Geoapify temporary error', { status: 503 })
        }
        if (target.includes('Thyagaraya')) {
          return createJsonResponse({
            results: [
              {
                place_id: 'geo_tn_noise',
                name: 'T. K. S. Nagar Main Road',
                district: 'Ward 6',
                city: 'Chennai',
                country: 'India',
                country_code: 'in',
                lat: 13.1779,
                lon: 80.2984,
                formatted: 'T. K. S. Nagar Main Road, Chennai, India',
                category: 'highway',
                result_type: 'street',
              },
              {
                place_id: 'geo_tn_real',
                name: 'Thiyagaraya Nagar',
                suburb: 'T. Nagar',
                district: 'Zone 10 Kodambakkam',
                city: 'Chennai',
                state: 'Tamil Nadu',
                country: 'India',
                country_code: 'in',
                lat: 13.0418,
                lon: 80.2341,
                formatted: 'Thiyagaraya Nagar, Chennai, Tamil Nadu, India',
                category: 'administrative',
                result_type: 'suburb',
              },
            ],
          })
        }
        return createJsonResponse({
          results: [
            {
              place_id: 'geo_123',
              name: 'Guindy',
              district: 'Ward 160',
              city: 'Chennai',
              state: 'Tamil Nadu',
              country: 'India',
              country_code: 'in',
              lat: 13.0067,
              lon: 80.2206,
              formatted: 'Guindy, Chennai, Tamil Nadu, India',
              category: 'administrative',
              result_type: 'suburb',
              bbox: [80.19, 12.99, 80.24, 13.03],
            },
          ],
        })
      }

      if (target.includes('us1.locationiq.com')) {
        return createJsonResponse({
          place_id: 'liq_456',
          osm_type: 'suburb',
          osm_id: 789,
          display_name: 'T. Nagar, Chennai, Tamil Nadu, India',
          lat: '13.0418',
          lon: '80.2341',
          address: {
            suburb: 'T. Nagar',
            city: 'Chennai',
            state: 'Tamil Nadu',
            country: 'India',
            country_code: 'in',
          },
        })
      }

      return createJsonResponse({ type: 'FeatureCollection', features: [] })
    },
  })

  const searchRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'Guindy, Chennai', limit: 3 })

  assert.equal(searchRes.status, 200)
  assert.equal(searchRes.body.source, 'geoapify')
  assert.match(searchRes.body.attribution, /Geoapify/)
  assert.equal(searchRes.body.results[0].name, 'Guindy')
  assert.equal(searchRes.body.results[0].shortLabel, 'Guindy, Chennai, India')
  assert.deepEqual(searchRes.body.results[0].location, {
    lat: 13.0067,
    lng: 80.2206,
  })
  assert.ok(requestedUrls[0].includes('apiKey=geoapify_secret_test_key'))

  const tNagarSearchRes = await agent
    .post('/api/maps/search')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ query: 'T. Nagar, Chennai', limit: 3 })
  assert.equal(tNagarSearchRes.status, 200)
  assert.equal(tNagarSearchRes.body.results[0].name, 'Thiyagaraya Nagar')
  assert.deepEqual(tNagarSearchRes.body.results[0].location, {
    lat: 13.0418,
    lng: 80.2341,
  })

  // Geoapify 503 on reverse should fall back cleanly to LocationIQ without leaking keys
  const revRes = await agent
    .post('/api/maps/reverse')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ latitude: 13.0418, longitude: 80.2341 })

  assert.equal(revRes.status, 200)
  assert.equal(revRes.body.source, 'locationiq')
  assert.equal(revRes.body.fallbackUsed, true)
  assert.match(revRes.body.attribution, /LocationIQ/)
  assert.equal(revRes.body.result.areaLabel, 'T. Nagar, Chennai')

  const serializedBody = JSON.stringify({
    s: searchRes.body,
    r: revRes.body,
  })
  assert.doesNotMatch(serializedBody, /secret_test_key/)
})
