import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { ReportModerationLog } from '../src/models/ReportModerationLog.js'
import { SafetyReport } from '../src/models/SafetyReport.js'
import {
  createHazardReportService,
  generalizeCoordinates,
} from '../src/services/hazardReportService.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'
import { createMemoryHazardStore } from '../src/stores/memoryHazardStore.js'

const ORIGIN = 'http://localhost:5173'

async function createHazardTestHarness({
  initialTimeMs = Date.UTC(2026, 11, 22, 12, 0, 0),
  moderatorEmails = ['mod-env@example.com'],
} = {}) {
  let currentTimeMs = initialTimeMs
  const nowProvider = () => new Date(currentTimeMs)
  const advanceHours = (hours) => {
    currentTimeMs += hours * 60 * 60 * 1000
  }

  const store = createMemoryAuthStore()
  const hazardStore = createMemoryHazardStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)

  const createVerifiedUser = async ({ name, email, role = 'user' }) => {
    const user = await store.upsertPendingUser({
      name,
      emailNormalized: email,
      passwordHash,
    })
    await store.markUserEmailVerified(user.id)
    if (role !== 'user') {
      await store.setUserRole(user.id, role)
    }
    return user
  }

  const reporterA = await createVerifiedUser({
    name: 'Asha Reporter',
    email: 'asha@example.com',
  })
  const reporterB = await createVerifiedUser({
    name: 'Vikram Commuter',
    email: 'vikram@example.com',
  })
  const envModerator = await createVerifiedUser({
    name: 'Divya Moderator',
    email: 'mod-env@example.com',
  })

  const config = loadConfig({
    nodeEnv: 'test',
    corsOrigins: [ORIGIN],
    mongodbUri: 'mongodb://localhost:27017/safepath_test',
    resendApiKey: 're_test_key',
    resendFromEmail: 'SafePath AI <onboarding@resend.dev>',
    sessionSecret: 's'.repeat(64),
    otpHmacSecret: 'o'.repeat(64),
    csrfSecret: 'c'.repeat(64),
    resetTokenSecret: 'r'.repeat(64),
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    rateLimitMaxGlobal: 500,
    rateLimitMaxAuth: 50,
    rateLimitMaxReports: 80,
    moderatorEmails,
  })

  const app = createApp({ config, store, hazardStore, nowProvider })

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
    return {
      agent,
      csrf: loginRes.body.csrfToken,
      user: loginRes.body.user,
    }
  }

  return {
    app,
    store,
    hazardStore,
    nowProvider,
    reporterA,
    reporterB,
    envModerator,
    advanceHours,
    loginAs,
  }
}

test('safety reports enforce auth, CSRF, privacy generalization, PII blocking, and streetlight complaint guidance', async () => {
  const { app, loginAs } = await createHazardTestHarness()

  const unauthRes = await request(app).get('/api/safety-reports')
  assert.equal(unauthRes.status, 401)
  assert.equal(unauthRes.body.error.code, 'UNAUTHENTICATED')

  const sessionA = await loginAs('asha@example.com')
  assert.equal(sessionA.user.role, 'user')

  const noCsrfRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .send({
      category: 'broken_streetlight',
      areaLabel: 'Anna Nagar 2nd Ave',
      description: 'Four streetlamps near bus stop remain dark.',
      latitude: 13.084672,
      longitude: 80.214912,
    })
  assert.equal(noCsrfRes.status, 403)

  // Reject PII in public description (phone number / email)
  const piiPhoneRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'general_travel_concern',
      areaLabel: 'Anna Nagar West',
      description: 'Call me at +91 9876543210 near the junction please.',
      latitude: 13.084672,
      longitude: 80.214912,
    })
  assert.equal(piiPhoneRes.status, 400)
  assert.equal(piiPhoneRes.body.error.code, 'PRIVACY_VIOLATION')

  const piiEmailRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'damaged_road',
      areaLabel: 'Anna Nagar West',
      description: 'Contact witness at victim.person@example.com about debris.',
      latitude: 13.084672,
      longitude: 80.214912,
    })
  assert.equal(piiEmailRes.status, 400)
  assert.equal(piiEmailRes.body.error.code, 'PRIVACY_VIOLATION')

  // Valid streetlight submission with local complaint workflow
  const exactLat = 13.084672
  const exactLng = 80.214912
  const expectedGeneralized = generalizeCoordinates(exactLat, exactLng)

  const submitRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'broken_streetlight',
      areaLabel: 'Anna Nagar 2nd Ave service stretch',
      description:
        'Three consecutive streetlight poles near the pedestrian crossing remain unlit.',
      latitude: exactLat,
      longitude: exactLng,
      recordInfrastructureComplaint: true,
    })

  assert.equal(submitRes.status, 201)
  assert.equal(submitRes.body.duplicateDetected, false)
  const report = submitRes.body.report
  assert.equal(report.generalizationRadiusMeters, 350)
  assert.equal(report.generalizedLocation.lat, expectedGeneralized.lat)
  assert.equal(report.generalizedLocation.lng, expectedGeneralized.lng)
  assert.notEqual(report.generalizedLocation.lat, exactLat)
  assert.equal(report.verificationStatus, 'PENDING_VERIFICATION')
  assert.equal(report.resolutionStatus, 'OPEN')
  assert.equal(report.isOwnReport, true)

  // Privacy guard: reporter identity fields MUST NEVER be returned
  assert.equal('reporterUserId' in report, false)
  assert.equal('corroboratingUserIds' in report, false)
  assert.equal('locationBucket' in report, false)

  // Streetlight complaint honesty check
  assert.equal(report.complaintWorkflow.isComplaint, true)
  assert.match(report.complaintWorkflow.complaintReferenceCode, /^SP-SL-/)
  assert.equal(report.complaintWorkflow.complaintStatus, 'RECORDED_LOCALLY')
  assert.equal(report.complaintWorkflow.dispatchedToAuthority, false)
  assert.match(
    report.complaintWorkflow.officialChannelGuidance,
    /1913|municipal/i,
  )
})

test('duplicate detection, corroboration without auto-verification, and hourly spam cooldown', async () => {
  const { loginAs } = await createHazardTestHarness()
  const sessionA = await loginAs('asha@example.com')
  const sessionB = await loginAs('vikram@example.com')

  const firstRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'flooding',
      areaLabel: 'Velachery Inner Ring junction',
      description: 'Ankle-deep rainwater pooling across eastbound lane.',
      latitude: 12.9791,
      longitude: 80.2212,
    })
  assert.equal(firstRes.status, 201)

  // Same user duplicate in same category + bucket -> 409
  const selfDupRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'flooding',
      areaLabel: 'Velachery Inner Ring junction',
      description: 'Same flooded stretch blocking scooter lane.',
      latitude: 12.9793,
      longitude: 80.2214,
    })
  assert.equal(selfDupRes.status, 409)
  assert.equal(selfDupRes.body.error.code, 'DUPLICATE_REPORT_ALREADY_SUBMITTED')

  // Different user reporting same category in same bucket -> corroborates WITHOUT auto-verifying
  const corroborationRes = await sessionB.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
    .send({
      category: 'flooding',
      areaLabel: 'Velachery Inner Ring junction',
      description: 'Confirmed standing water near metro feeder corner.',
      latitude: 12.9792,
      longitude: 80.2211,
    })
  assert.equal(corroborationRes.status, 200)
  assert.equal(corroborationRes.body.duplicateDetected, true)
  assert.equal(corroborationRes.body.mergedIntoReportId, firstRes.body.report.id)
  assert.equal(corroborationRes.body.report.corroborationCount, 2)
  assert.equal(
    corroborationRes.body.report.verificationStatus,
    'PENDING_VERIFICATION',
  )

  // Hourly spam limit (5 active non-corroborated creations/hour for reporterB)
  for (let i = 1; i <= 5; i += 1) {
    const r = await sessionB.agent
      .post('/api/safety-reports')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', sessionB.csrf)
      .send({
        category: 'damaged_road',
        areaLabel: `Separate street stretch ${i}`,
        description: `Large pothole along public carriageway segment number ${i}.`,
        latitude: 13.0 + i * 0.05,
        longitude: 80.2 + i * 0.05,
      })
    assert.equal(r.status, 201)
  }

  // 6th new report in same hour triggers abuse cooldown (429)
  const spamRes = await sessionB.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
    .send({
      category: 'damaged_road',
      areaLabel: 'Separate street stretch 6',
      description: 'Sixth report within one hour should hit cooldown limit.',
      latitude: 13.35,
      longitude: 80.45,
    })
  assert.equal(spamRes.status, 429)
  assert.equal(spamRes.body.error.code, 'REPORT_ABUSE_LIMIT')
})

test('moderator RBAC, lifecycle state transitions, audit history, expiration, and Explore advisories', async () => {
  const { loginAs, advanceHours, nowProvider, envModerator } =
    await createHazardTestHarness()
  const sessionA = await loginAs('asha@example.com')
  const modSession = await loginAs('mod-env@example.com')

  assert.equal(modSession.user.role, 'moderator')

  // Create streetlight report
  const createdRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'broken_streetlight',
      areaLabel: 'Adyar LB Road junction',
      description: 'Overhead sodium streetlamp near corner shop stays dark.',
      latitude: 13.0067,
      longitude: 80.2565,
      recordInfrastructureComplaint: true,
    })
  assert.equal(createdRes.status, 201)
  const reportId = createdRes.body.report.id

  // Regular user cannot moderate -> 403
  const forbiddenModRes = await sessionA.agent
    .post(`/api/safety-reports/${reportId}/moderate`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ action: 'VERIFY', note: 'Self verify attempt' })
  assert.equal(forbiddenModRes.status, 403)
  assert.equal(forbiddenModRes.body.error.code, 'MODERATOR_REQUIRED')

  // Nonexistent report ID -> 404
  const badIdRes = await modSession.agent
    .post('/api/safety-reports/nonexistent-id/moderate')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', modSession.csrf)
    .send({ action: 'VERIFY' })
  assert.equal(badIdRes.status, 404)

  // Moderator verifies
  const verifyRes = await modSession.agent
    .post(`/api/safety-reports/${reportId}/moderate`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', modSession.csrf)
    .send({ action: 'VERIFY', note: 'Verified via civic lighting notice.' })
  assert.equal(verifyRes.status, 200)
  assert.equal(verifyRes.body.report.verificationStatus, 'VERIFIED')
  assert.equal(
    verifyRes.body.report.complaintWorkflow.complaintStatus,
    'ACKNOWLEDGED_BY_MODERATOR',
  )
  assert.equal(verifyRes.body.report.complaintWorkflow.dispatchedToAuthority, false)

  // Check Explore advisories returns this report as verifiedActive
  const advBeforeResolve = await sessionA.agent.get(
    '/api/safety-reports/advisories?south=12.95&west=80.20&north=13.05&east=80.30',
  )
  assert.equal(advBeforeResolve.status, 200)
  assert.equal(advBeforeResolve.body.verifiedActive.length, 1)
  assert.equal(advBeforeResolve.body.verifiedActive[0].id, reportId)
  assert.match(advBeforeResolve.body.separateFromTamorsiNotice, /TAMORSI/i)

  // Moderator marks in progress -> resolved
  await modSession.agent
    .post(`/api/safety-reports/${reportId}/moderate`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', modSession.csrf)
    .send({ action: 'MARK_IN_PROGRESS', note: 'Municipal ward team notified.' })

  const resolveRes = await modSession.agent
    .post(`/api/safety-reports/${reportId}/moderate`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', modSession.csrf)
    .send({ action: 'RESOLVED', note: 'Streetlight restored.' })
  assert.equal(resolveRes.status, 200)
  assert.equal(resolveRes.body.report.resolutionStatus, 'RESOLVED')
  assert.equal(resolveRes.body.report.freshness, 'RESOLVED')
  assert.equal(resolveRes.body.report.complaintWorkflow.complaintStatus, 'RESOLVED')

  // History contains chronological audit events without leaking moderator user ID
  const histRes = await sessionA.agent.get(`/api/safety-reports/${reportId}/history`)
  assert.equal(histRes.status, 200)
  assert.equal(histRes.body.history.length, 4) // CREATED + VERIFIED + MARKED_IN_PROGRESS + RESOLVED
  assert.equal(
    histRes.body.history.some((h) => h.action === 'VERIFIED'),
    true,
  )
  assert.equal(
    histRes.body.history.some((h) => h.action === 'MARKED_IN_PROGRESS'),
    true,
  )
  assert.equal('moderatorUserId' in histRes.body.history[0], false)

  // Verify clearly labelled synthetic demo seeder & time-based expiration
  const freshStore = createMemoryHazardStore()
  const freshService = createHazardReportService({
    hazardStore: freshStore,
    nowProvider,
  })
  const seedResult = await freshService.seedSyntheticDemoReports({
    moderatorUserId: envModerator.id,
  })
  assert.equal(seedResult.seededCount, 3)

  // Submit another active open flooding report (48h expiry) to test time progression
  const floodingRes = await sessionA.agent
    .post('/api/safety-reports')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      category: 'flooding',
      areaLabel: 'Teynampet Eldams Road crossing',
      description: 'Standing water covering pedestrian curb area.',
      latitude: 13.042,
      longitude: 80.249,
    })
  assert.equal(floodingRes.status, 201)
  const floodId = floodingRes.body.report.id

  await modSession.agent
    .post(`/api/safety-reports/${floodId}/moderate`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', modSession.csrf)
    .send({ action: 'VERIFY' })

  // Advance clock 30h (beyond 24h session TTL -> re-login) -> AGING freshness
  advanceHours(30)
  const sessionAfter30h = await loginAs('asha@example.com')
  const agingList = await sessionAfter30h.agent.get('/api/safety-reports')
  assert.equal(agingList.status, 200)
  const agingFlood = agingList.body.reports.find((r) => r.id === floodId)
  assert.equal(agingFlood.freshness, 'AGING')

  // Advance past 48h flooding expiry + check includeExpired=false hides expired flooding report while keeping non-expired resolved records distinct
  advanceHours(250)
  const sessionAfterExpiry = await loginAs('asha@example.com')
  const activeOnlyList = await sessionAfterExpiry.agent.get(
    '/api/safety-reports?includeExpired=false',
  )
  assert.equal(activeOnlyList.status, 200)
  assert.equal(
    activeOnlyList.body.reports.some((r) => r.id === floodId),
    false,
  )
  assert.equal(
    activeOnlyList.body.reports.every((r) => r.freshness !== 'EXPIRED'),
    true,
  )

  const advAfterExpiry = await sessionAfterExpiry.agent.get(
    '/api/safety-reports/advisories',
  )
  assert.equal(advAfterExpiry.status, 200)
  assert.equal(advAfterExpiry.body.verifiedActive.length, 0)
  assert.ok(advAfterExpiry.body.outdatedOrExpiredCount >= 1)
})

test('SafetyReport and ReportModerationLog Mongoose schemas enforce validation and geospatial indexes', async () => {
  const invalidReport = new SafetyReport({
    category: 'INVALID_CAT',
    areaLabel: 'A',
    description: 'short',
  })
  await assert.rejects(() => invalidReport.validate(), (err) => {
    assert.ok(err.errors.category)
    assert.ok(err.errors.areaLabel)
    return true
  })

  const indexes = SafetyReport.schema.indexes()
  assert.ok(
    indexes.some(
      ([fields]) => fields.generalizedLocation === '2dsphere',
    ),
  )

  const invalidLog = new ReportModerationLog({
    action: 'NOT_AN_ACTION',
  })
  await assert.rejects(() => invalidLog.validate(), (logErr) => {
    assert.ok(logErr.errors.action)
    assert.ok(logErr.errors.reportId)
    return true
  })
})
