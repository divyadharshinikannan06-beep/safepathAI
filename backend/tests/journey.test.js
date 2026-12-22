import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { JourneySession } from '../src/models/JourneySession.js'
import { createEmailService } from '../src/services/emailService.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'
import { createMemoryJourneyStore } from '../src/stores/memoryJourneyStore.js'
import { createMemorySosStore } from '../src/stores/memorySosStore.js'

const ORIGIN = 'http://localhost:5173'

async function createJourneyTestHarness({
  initialTimeMs = Date.UTC(2026, 11, 22, 15, 0, 0),
  resendConfigured = true,
  graceSeconds = 120,
} = {}) {
  let currentTimeMs = initialTimeMs
  const nowProvider = () => new Date(currentTimeMs)
  const advanceSeconds = (seconds) => {
    currentTimeMs += seconds * 1000
  }

  const sentEmails = []
  let failEmail = false

  const store = createMemoryAuthStore()
  const sosStore = createMemorySosStore()
  const journeyStore = createMemoryJourneyStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)

  const userA = await store.upsertPendingUser({
    name: 'Asha Traveler',
    emailNormalized: 'asha@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(userA.id)

  const userB = await store.upsertPendingUser({
    name: 'Vikram Traveler',
    emailNormalized: 'vikram@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(userB.id)

  const config = loadConfig({
    nodeEnv: 'test',
    corsOrigins: [ORIGIN],
    mongodbUri: 'mongodb://localhost:27017/safepath_test',
    resendApiKey: resendConfigured ? 're_test_key' : '',
    resendFromEmail: resendConfigured
      ? 'SafePath AI <onboarding@resend.dev>'
      : '',
    sessionSecret: 's'.repeat(64),
    otpHmacSecret: 'o'.repeat(64),
    csrfSecret: 'c'.repeat(64),
    resetTokenSecret: 'r'.repeat(64),
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    rateLimitMaxGlobal: 500,
    rateLimitMaxAuth: 50,
    rateLimitMaxJourney: 100,
    journeyCheckInGraceSeconds: graceSeconds,
    sosRetentionHours: 72,
  })

  const emailService = createEmailService({
    resendApiKey: config.resendApiKey,
    resendFromEmail: config.resendFromEmail,
    clientFactory: () => ({
      emails: {
        async send(payload) {
          if (failEmail) {
            return {
              data: null,
              error: { name: 'api_error', message: 'Resend outage' },
            }
          }
          sentEmails.push({
            to: payload.to,
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          })
          return {
            data: { id: `journey_email_${sentEmails.length}` },
            error: null,
          }
        },
      },
    }),
  })

  const app = createApp({
    config,
    store,
    sosStore,
    journeyStore,
    emailService,
    nowProvider,
  })

  const loginAs = async (email) => {
    const agent = request.agent(app)
    const csrfRes = await agent.get('/api/auth/csrf').set('Origin', ORIGIN)
    assert.equal(csrfRes.status, 200)
    const loginRes = await agent
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email, password: 'SafePass123' })
    assert.equal(loginRes.status, 200)
    return { agent, csrf: loginRes.body.csrfToken }
  }

  return {
    app,
    sentEmails,
    advanceSeconds,
    setFailEmail(v) {
      failEmail = v
    },
    loginAs,
  }
}

test('journey creation enforces auth, CSRF, valid intervals, single active journey, and ownership isolation', async () => {
  const { app, loginAs } = await createJourneyTestHarness()

  const unauthRes = await request(app).get('/api/journey/current')
  assert.equal(unauthRes.status, 401)

  const sessionA = await loginAs('asha@example.com')
  const sessionB = await loginAs('vikram@example.com')

  const initialRes = await sessionA.agent.get('/api/journey/current')
  assert.equal(initialRes.status, 200)
  assert.equal(initialRes.body.status, 'NOT_STARTED')
  assert.equal(initialRes.body.capabilities.autoSosOnMissedCheckIn, false)

  // Missing CSRF rejected
  const noCsrf = await sessionA.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .send({
      routeSummary: {
        originLabel: 'Egmore',
        destinationLabel: 'Chennai Central',
        distanceMeters: 2700,
        durationSeconds: 900,
      },
      checkInIntervalMinutes: 10,
    })
  assert.equal(noCsrf.status, 403)

  // Invalid interval rejected (only 5, 10, 15 allowed)
  const badInterval = await sessionA.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      routeSummary: {
        originLabel: 'Egmore',
        destinationLabel: 'Chennai Central',
        distanceMeters: 2700,
        durationSeconds: 900,
      },
      checkInIntervalMinutes: 30,
    })
  assert.equal(badInterval.status, 400)
  assert.equal(badInterval.body.error.code, 'INVALID_CHECKIN_INTERVAL')

  // Start valid journey
  const startRes = await sessionA.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      routeSummary: {
        routeId: 'route-1',
        description: 'EVR Periyar Salai',
        originLabel: 'Egmore',
        destinationLabel: 'Chennai Central',
        travelMode: 'WALK',
        distanceMeters: 2700,
        durationSeconds: 900,
      },
      checkInIntervalMinutes: 10,
    })
  assert.equal(startRes.status, 201)
  const journeyId = startRes.body.journey.id
  assert.equal(startRes.body.journey.status, 'ACTIVE')
  assert.equal(startRes.body.journey.checkInIntervalMinutes, 10)

  // Duplicate active journey prevented
  const dupStart = await sessionA.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      routeSummary: {
        originLabel: 'Egmore',
        destinationLabel: 'Adyar',
        distanceMeters: 5000,
        durationSeconds: 1200,
      },
      checkInIntervalMinutes: 5,
    })
  assert.equal(dupStart.status, 409)
  assert.equal(dupStart.body.error.code, 'ACTIVE_JOURNEY_EXISTS')

  // Unauthorized access by User B -> 404
  const checkInByB = await sessionB.agent
    .post(`/api/journey/${journeyId}/checkin`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
    .send({ action: 'IM_SAFE' })
  assert.equal(checkInByB.status, 404)

  const completeByB = await sessionB.agent
    .post(`/api/journey/${journeyId}/complete`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
  assert.equal(completeByB.status, 404)
})

test('journey check-in lifecycle (DUE, MISSED without auto SOS, IM_SAFE, REMIND_LATER), progress updates, trusted contact snapshot, and Companion integration', async () => {
  const { loginAs, advanceSeconds, sentEmails } =
    await createJourneyTestHarness({ graceSeconds: 120 })

  const session = await loginAs('asha@example.com')

  // Save a trusted contact for check-in testing
  const contactRes = await session.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      name: 'Meera Sister',
      relationship: 'Family',
      phone: '9876543210',
      email: 'meera@example.com',
    })
  assert.equal(contactRes.status, 201)
  const contactId = contactRes.body.contact.id

  // Start 5-minute interval journey
  const startRes = await session.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      routeSummary: {
        routeId: 'route-main',
        originLabel: 'T Nagar',
        destinationLabel: 'Chennai Central',
        travelMode: 'DRIVE',
        distanceMeters: 6200,
        durationSeconds: 1200,
      },
      checkInIntervalMinutes: 5,
    })
  assert.equal(startRes.status, 201)
  const journeyId = startRes.body.journey.id

  // Foreground progress update stores rounded snapshot & detects deviation cleanly
  const progRes = await session.agent
    .post(`/api/journey/${journeyId}/progress`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      progress: {
        progressPercent: 42,
        remainingDistanceMeters: 3590,
        remainingDurationSeconds: 700,
        deviationMeters: 210,
        isDeviated: true,
        isDelayed: false,
        inaccurateGps: false,
        gpsStatus: 'WATCHING',
        lastLocation: { lat: 13.0623456, lng: 80.2456789, accuracyMeters: 14 },
      },
    })
  assert.equal(progRes.status, 200)
  assert.equal(progRes.body.journey.lastKnownProgress.progressPercent, 42)
  assert.equal(
    progRes.body.journey.lastKnownProgress.lastLocationRounded.lat,
    13.0623,
  )

  // Advance 5 minutes -> CHECK_IN_DUE (no auto-dispatch)
  advanceSeconds(5 * 60 + 5)
  const dueState = await session.agent.get('/api/journey/current')
  assert.equal(dueState.status, 200)
  assert.equal(dueState.body.status, 'CHECK_IN_DUE')
  assert.equal(sentEmails.length, 0)

  // Advance past 2 minute grace -> CHECK_IN_MISSED (still ZERO auto SOS/email)
  advanceSeconds(125)
  const missedState = await session.agent.get('/api/journey/current')
  assert.equal(missedState.status, 200)
  assert.equal(missedState.body.status, 'CHECK_IN_MISSED')
  assert.equal(missedState.body.activeJourney.autoSosTriggered, false)
  assert.equal(sentEmails.length, 0)

  // Companion integration reads active journey progress & missed reminder honestly
  const compRes = await session.agent
    .post('/api/companion/chat')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      message: 'How is my active Journey Guardian check-in going?',
      shareTravelContext: true,
      travelContext: { hasRouteData: false },
    })
  assert.equal(compRes.status, 200)
  assert.match(compRes.body.reply, /CHECK_IN_MISSED/)
  assert.match(compRes.body.reply, /42% complete/)
  assert.match(compRes.body.reply, /Chennai Central/)
  assert.match(compRes.body.reply, /never auto-dispatches SOS/i)

  // Snooze check-in -> ACTIVE (+5 min)
  const snoozeRes = await session.agent
    .post(`/api/journey/${journeyId}/checkin`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({ action: 'REMIND_LATER', snoozeMinutes: 5 })
  assert.equal(snoozeRes.status, 200)
  assert.equal(snoozeRes.body.journey.status, 'ACTIVE')

  // Prepare trusted contact check-in preview (does NOT send yet)
  const prepRes = await session.agent
    .post(`/api/journey/${journeyId}/check-in-contact`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      contactId,
      mode: 'prepare',
      includeLocation: true,
      locationSnapshot: { lat: 13.0712, lng: 80.2512 },
    })
  assert.equal(prepRes.status, 200)
  assert.equal(prepRes.body.status, 'PREPARED')
  assert.equal(sentEmails.length, 0)

  // Confirm trusted contact check-in -> Resend PROVIDER_ACCEPTED
  const confRes = await session.agent
    .post(`/api/journey/${journeyId}/check-in-contact`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      contactId,
      mode: 'confirm',
      includeLocation: true,
      locationSnapshot: { lat: 13.0712, lng: 80.2512 },
      customMessage: prepRes.body.messagePreview,
    })
  assert.equal(confRes.status, 200)
  assert.equal(confRes.body.status, 'PROVIDER_ACCEPTED')
  assert.equal(sentEmails.length, 1)
  assert.match(sentEmails[0].text, /no continuous live tracking link/i)

  // Tap I'm Safe -> ACTIVE
  const safeRes = await session.agent
    .post(`/api/journey/${journeyId}/checkin`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({ action: 'IM_SAFE' })
  assert.equal(safeRes.status, 200)
  assert.equal(safeRes.body.journey.status, 'ACTIVE')

  // Complete journey clears stored location snapshot immediately
  const compEndRes = await session.agent
    .post(`/api/journey/${journeyId}/complete`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
  assert.equal(compEndRes.status, 200)
  assert.equal(compEndRes.body.journey.status, 'COMPLETED')
  assert.equal(
    compEndRes.body.journey.lastKnownProgress.lastLocationRounded,
    null,
  )
  assert.equal(compEndRes.body.journey.lastKnownProgress.gpsStatus, 'STOPPED')

  // User can start and cancel another journey afterward cleanly
  const restartRes = await session.agent
    .post('/api/journey')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      routeSummary: {
        originLabel: 'Station A',
        destinationLabel: 'Station B',
        distanceMeters: 1200,
        durationSeconds: 300,
      },
      checkInIntervalMinutes: 15,
    })
  assert.equal(restartRes.status, 201)

  const cancelRes = await session.agent
    .post(`/api/journey/${restartRes.body.journey.id}/cancel`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
  assert.equal(cancelRes.status, 200)
  assert.equal(cancelRes.body.journey.status, 'CANCELLED')
  assert.equal(
    cancelRes.body.journey.lastKnownProgress.lastLocationRounded,
    null,
  )
})

test('JourneySession Mongoose schema enforces interval enums and TTL retention index', async () => {
  const invalid = new JourneySession({
    checkInIntervalMinutes: 25,
  })
  await assert.rejects(() => invalid.validate(), (err) => {
    assert.ok(err.errors.userId)
    assert.ok(err.errors.checkInIntervalMinutes)
    return true
  })

  const indexes = JourneySession.schema.indexes()
  assert.ok(
    indexes.some(
      ([fields, opts]) =>
        fields.retentionExpiresAt === 1 && opts.expireAfterSeconds === 0,
    ),
  )
})
