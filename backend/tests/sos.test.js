import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { SosEvent } from '../src/models/SosEvent.js'
import { TrustedContact } from '../src/models/TrustedContact.js'
import { createEmailService } from '../src/services/emailService.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'
import { createMemorySosStore } from '../src/stores/memorySosStore.js'

const ORIGIN = 'http://localhost:5173'

async function createSosTestHarness({
  initialTimeMs = Date.UTC(2026, 11, 22, 16, 0, 0),
  resendConfigured = true,
  configOverrides = {},
} = {}) {
  let currentTimeMs = initialTimeMs
  const nowProvider = () => new Date(currentTimeMs)
  const advanceSeconds = (seconds) => {
    currentTimeMs += seconds * 1000
  }

  const sentEmails = []
  let failEmailMode = false
  let failEmailRecipient = null

  const store = createMemoryAuthStore()
  const sosStore = createMemorySosStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)

  const userA = await store.upsertPendingUser({
    name: 'Asha Commuter',
    emailNormalized: 'asha@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(userA.id)

  const userB = await store.upsertPendingUser({
    name: 'Vikram Commuter',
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
    rateLimitMaxSos: configOverrides.rateLimitMaxSos ?? 40,
    sosDuplicateWindowSeconds: 60,
    sosRetentionHours: 72,
    ...configOverrides,
  })

  const emailService = createEmailService({
    resendApiKey: config.resendApiKey,
    resendFromEmail: config.resendFromEmail,
    clientFactory: () => ({
      emails: {
        async send(payload) {
          if (
            failEmailMode ||
            (failEmailRecipient && payload.to === failEmailRecipient)
          ) {
            return {
              data: null,
              error: {
                name: 'validation_error',
                message: 'Resend sandbox restriction or provider outage',
              },
            }
          }
          sentEmails.push({
            to: payload.to,
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          })
          return {
            data: { id: `resend_sos_${sentEmails.length}` },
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
    setFailEmailMode(v) {
      failEmailMode = v
    },
    setFailEmailRecipient(addr) {
      failEmailRecipient = addr
    },
    loginAs,
  }
}

test('trusted contacts enforce auth, CSRF, ownership isolation, validation, and max limit', async () => {
  const { app, loginAs } = await createSosTestHarness()

  const unauthState = await request(app).get('/api/sos/state')
  assert.equal(unauthState.status, 401)

  const sessionA = await loginAs('asha@example.com')
  const sessionB = await loginAs('vikram@example.com')

  // CSRF check
  const noCsrf = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .send({
      name: 'Meera Nair',
      relationship: 'Family',
      phone: '+919876543210',
    })
  assert.equal(noCsrf.status, 403)

  // Add contact for user A
  const addRes = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Meera Nair',
      relationship: 'Sister',
      phone: '+91 9876543210',
      email: 'meera@example.com',
    })
  assert.equal(addRes.status, 201)
  const contactId = addRes.body.contact.id
  assert.equal(addRes.body.contact.phone, '+919876543210')

  // Duplicate phone rejected
  const dupRes = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Meera Alt',
      relationship: 'Family',
      phone: '9876543210',
    })
  assert.equal(dupRes.status, 409)
  assert.equal(dupRes.body.error.code, 'DUPLICATE_TRUSTED_CONTACT')

  // User B cannot view, edit, or delete User A's contact
  const stateB = await sessionB.agent.get('/api/sos/state')
  assert.equal(stateB.status, 200)
  assert.equal(stateB.body.contacts.length, 0)

  const editByB = await sessionB.agent
    .put(`/api/sos/contacts/${contactId}`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
    .send({
      name: 'Hijacked',
      relationship: 'Other',
      phone: '9998887776',
    })
  assert.equal(editByB.status, 404)

  const deleteByB = await sessionB.agent
    .delete(`/api/sos/contacts/${contactId}`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
  assert.equal(deleteByB.status, 404)

  // User A can edit & delete own contact
  const editByA = await sessionA.agent
    .put(`/api/sos/contacts/${contactId}`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Meera Updated',
      relationship: 'Family',
      phone: '+919876543210',
      email: 'meera.updated@example.com',
    })
  assert.equal(editByA.status, 200)
  assert.equal(editByA.body.contact.name, 'Meera Updated')

  // Enforce max 5 contacts
  for (let i = 1; i <= 4; i += 1) {
    const r = await sessionA.agent
      .post('/api/sos/contacts')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', sessionA.csrf)
      .send({
        name: `Contact ${i}`,
        relationship: 'Friend',
        phone: `900000000${i}`,
      })
    assert.equal(r.status, 201)
  }

  const overLimit = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Contact 6',
      relationship: 'Friend',
      phone: '9000000099',
    })
  assert.equal(overLimit.status, 400)
  assert.equal(overLimit.body.error.code, 'MAX_TRUSTED_CONTACTS_REACHED')

  const delByA = await sessionA.agent
    .delete(`/api/sos/contacts/${contactId}`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
  assert.equal(delByA.status, 200)
  assert.equal(delByA.body.deleted, true)
})

test('SOS prepare, confirm, Resend partial failure, duplicate guard, cancellation, and acknowledgement', async () => {
  const {
    loginAs,
    sentEmails,
    advanceSeconds,
    setFailEmailRecipient,
  } = await createSosTestHarness()

  const sessionA = await loginAs('asha@example.com')
  const sessionB = await loginAs('vikram@example.com')

  // Add 3 contacts: email OK, email failing (e.g. unverified recipient), and phone-only
  const c1 = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Meera Family',
      relationship: 'Family',
      phone: '9876543210',
      email: 'meera@example.com',
    })
  const c2 = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Arjun Friend',
      relationship: 'Friend',
      phone: '9876500001',
      email: 'fail-sandbox@example.com',
    })
  const c3 = await sessionA.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      name: 'Phone Only Contact',
      relationship: 'Partner',
      phone: '9876500002',
    })

  setFailEmailRecipient('fail-sandbox@example.com')

  // Prepare SOS draft (PREPARED status, zero emails dispatched until confirmed)
  const prepRes = await sessionA.agent
    .post('/api/sos/events')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      customMessage: 'Emergency test check-in: please call me urgently.',
      locationShared: true,
      locationSnapshot: { lat: 13.0827, lng: 80.2707, accuracyMeters: 18 },
      selectedContactIds: [
        c1.body.contact.id,
        c2.body.contact.id,
        c3.body.contact.id,
      ],
      idempotencyKey: 'sos-btn-tap-1',
    })
  assert.equal(prepRes.status, 201)
  const eventId = prepRes.body.event.id
  assert.equal(prepRes.body.event.status, 'PREPARED')
  assert.equal(sentEmails.length, 0)
  assert.equal(prepRes.body.event.locationSnapshot.lat, 13.0827)

  // User B cannot confirm or cancel User A's SOS event
  const confirmByB = await sessionB.agent
    .post(`/api/sos/events/${eventId}/confirm`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
  assert.equal(confirmByB.status, 404)

  // Confirm SOS event -> transitions PREPARED -> ACTIVE, handles partial failures honestly
  const confirmRes = await sessionA.agent
    .post(`/api/sos/events/${eventId}/confirm`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
  assert.equal(confirmRes.status, 200)
  assert.equal(confirmRes.body.event.status, 'ACTIVE')
  assert.equal(confirmRes.body.summary.providerAcceptedCount, 1)
  assert.equal(confirmRes.body.summary.failedCount, 1)
  assert.equal(confirmRes.body.summary.manualOnlyCount, 1)
  assert.equal(confirmRes.body.summary.smsSentByServer, false)
  assert.equal(confirmRes.body.summary.policeAutoContacted, false)
  assert.equal(sentEmails.length, 1)
  assert.match(sentEmails[0].text, /13\.0827, 80\.2707/)

  const statusesByContact = Object.fromEntries(
    confirmRes.body.event.recipientNotifications.map((r) => [
      r.contactName,
      r.status,
    ]),
  )
  assert.equal(statusesByContact['Meera Family'], 'PROVIDER_ACCEPTED')
  assert.equal(statusesByContact['Arjun Friend'], 'FAILED')
  assert.equal(statusesByContact['Phone Only Contact'], 'SKIPPED_NO_EMAIL')

  // Duplicate dispatch prevention (re-confirming same or second event inside 60s window -> 409)
  const reConfirmRes = await sessionA.agent
    .post(`/api/sos/events/${eventId}/confirm`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
  assert.equal(reConfirmRes.status, 409)
  assert.equal(reConfirmRes.body.error.code, 'DUPLICATE_SOS_PREVENTED')

  const secondPrepare = await sessionA.agent
    .post('/api/sos/events')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      customMessage: 'Double tap SOS attempt inside cooldown window',
      idempotencyKey: 'sos-btn-tap-2',
    })
  assert.equal(secondPrepare.status, 409)
  assert.equal(secondPrepare.body.error.code, 'DUPLICATE_SOS_PREVENTED')

  // Acknowledge active event
  const ackRes = await sessionA.agent
    .post(`/api/sos/events/${eventId}/acknowledge`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ note: 'Meera called me back.' })
  assert.equal(ackRes.status, 200)
  assert.equal(ackRes.body.event.status, 'ACKNOWLEDGED')
  const ackedMeera = ackRes.body.event.recipientNotifications.find(
    (n) => n.contactName === 'Meera Family',
  )
  assert.equal(ackedMeera.status, 'ACKNOWLEDGED')

  // Advance clock past 60s cooldown, test User B confirming with zero trusted contacts & denied location, then cancelling
  advanceSeconds(65)
  const emptyContactsPrep = await sessionB.agent
    .post('/api/sos/events')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
    .send({
      customMessage: 'Walking home without saved email contacts or GPS.',
      locationShared: false,
      selectedContactIds: [],
      idempotencyKey: 'b-tap-1',
    })
  assert.equal(emptyContactsPrep.status, 201)
  assert.equal(emptyContactsPrep.body.event.locationSnapshot, null)

  const confirmB = await sessionB.agent
    .post(`/api/sos/events/${emptyContactsPrep.body.event.id}/confirm`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
  assert.equal(confirmB.status, 200)
  assert.equal(confirmB.body.summary.totalRecipients, 0)

  const cancelB = await sessionB.agent
    .post(`/api/sos/events/${emptyContactsPrep.body.event.id}/cancel`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionB.csrf)
  assert.equal(cancelB.status, 200)
  assert.equal(cancelB.body.event.status, 'CANCELLED')
})

test('SOS gracefully reports FAILED when Resend is unconfigured and TrustedContact / SosEvent schemas validate & index TTL', async () => {
  const { loginAs } = await createSosTestHarness({ resendConfigured: false })
  const session = await loginAs('asha@example.com')

  const stateRes = await session.agent.get('/api/sos/state')
  assert.equal(stateRes.status, 200)
  assert.equal(stateRes.body.capabilities.emailConfigured, false)

  const contactRes = await session.agent
    .post('/api/sos/contacts')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      name: 'Family Contact',
      relationship: 'Family',
      phone: '9876543219',
      email: 'family@example.com',
    })

  const prepRes = await session.agent
    .post('/api/sos/events')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .send({
      customMessage: 'Testing unconfigured Resend server handling safely.',
      selectedContactIds: [contactRes.body.contact.id],
      idempotencyKey: 'unconf-1',
    })

  const confirmRes = await session.agent
    .post(`/api/sos/events/${prepRes.body.event.id}/confirm`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
  assert.equal(confirmRes.status, 200)
  assert.equal(confirmRes.body.summary.providerAcceptedCount, 0)
  assert.equal(confirmRes.body.summary.failedCount, 1)
  assert.equal(
    confirmRes.body.event.recipientNotifications[0].status,
    'FAILED',
  )

  // Mongoose schemas & TTL retention index check
  const invalidContact = new TrustedContact({ name: 'A' })
  await assert.rejects(() => invalidContact.validate(), (contactErr) => {
    assert.ok(contactErr.errors.userId)
    assert.ok(contactErr.errors.phone)
    return true
  })

  const sosIndexes = SosEvent.schema.indexes()
  assert.ok(
    sosIndexes.some(
      ([fields, opts]) =>
        fields.retentionExpiresAt === 1 && opts.expireAfterSeconds === 0,
    ),
  )
})
