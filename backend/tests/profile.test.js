import assert from 'node:assert/strict'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { UserPreferences } from '../src/models/UserPreferences.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'
import { createMemoryPreferencesStore } from '../src/stores/memoryPreferencesStore.js'
import { createMemorySosStore } from '../src/stores/memorySosStore.js'

const ORIGIN = 'http://localhost:5173'

async function createProfileTestHarness() {
  const store = createMemoryAuthStore()
  const sosStore = createMemorySosStore()
  const preferencesStore = createMemoryPreferencesStore()
  const passwordHash = await bcrypt.hash('SafePass123', 4)

  const userA = await store.upsertPendingUser({
    name: 'Asha Menon',
    emailNormalized: 'asha@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(userA.id)

  const userB = await store.upsertPendingUser({
    name: 'Vikram Rao',
    emailNormalized: 'vikram@example.com',
    passwordHash,
  })
  await store.markUserEmailVerified(userB.id)

  await sosStore.createTrustedContact({
    userId: userA.id,
    name: 'Priya Menon',
    relationship: 'Sister',
    phone: '+919840011223',
    email: 'priya@example.com',
    now: new Date(),
  })

  const config = loadConfig({
    nodeEnv: 'test',
    corsOrigins: [ORIGIN],
    mongodbUri: 'mongodb://localhost:27017/safepath_test',
    resendApiKey: 're_secret_should_never_leak',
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
    sosRetentionHours: 72,
  })

  const app = createApp({
    config,
    store,
    sosStore,
    preferencesStore,
  })

  const loginAs = async (email, password = 'SafePass123') => {
    const agent = request.agent(app)
    const csrfRes = await agent.get('/api/auth/csrf').set('Origin', ORIGIN)
    assert.equal(csrfRes.status, 200)
    const loginRes = await agent
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email, password })
    assert.equal(loginRes.status, 200)
    return { agent, csrf: loginRes.body.csrfToken }
  }

  return { app, loginAs }
}

test('profile endpoints enforce authentication, CSRF protection, and secret redaction', async () => {
  const { app, loginAs } = await createProfileTestHarness()

  const unauthGet = await request(app).get('/api/profile')
  assert.equal(unauthGet.status, 401)

  const unauthPut = await request(app).put('/api/profile').send({ name: 'Hacker' })
  assert.equal(unauthPut.status, 401)

  const sessionA = await loginAs('asha@example.com')

  const noCsrfRes = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .send({ defaultCheckInIntervalMinutes: 15 })
  assert.equal(noCsrfRes.status, 403)

  const profileRes = await sessionA.agent.get('/api/profile')
  assert.equal(profileRes.status, 200)
  assert.equal(profileRes.body.user.name, 'Asha Menon')
  assert.equal(profileRes.body.user.email, 'asha@example.com')
  assert.equal(profileRes.body.user.isEmailVerified, true)
  assert.equal(profileRes.body.trustedContactsCount, 1)
  assert.equal(profileRes.body.preferences.defaultShareLocationSnapshot, false)
  assert.equal(profileRes.body.providerSupport.emailChangeSupported, false)
  assert.equal(profileRes.body.providerSupport.pushNotificationsSupported, false)
  assert.equal(profileRes.body.providerSupport.autoSmsSupported, false)

  const serialized = JSON.stringify(profileRes.body)
  assert.equal(serialized.includes('passwordHash'), false)
  assert.equal(serialized.includes('re_secret_should_never_leak'), false)
  assert.equal(serialized.includes('sessionSecret'), false)
})

test('profile name update persists while email updates and invalid names are rejected', async () => {
  const { loginAs } = await createProfileTestHarness()
  const sessionA = await loginAs('asha@example.com')

  const emailChangeAttempt = await sessionA.agent
    .put('/api/profile')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ name: 'Asha Menon', email: 'newemail@example.com' })
  assert.equal(emailChangeAttempt.status, 400)
  assert.equal(emailChangeAttempt.body.error.code, 'EMAIL_CHANGE_NOT_SUPPORTED')

  const badName = await sessionA.agent
    .put('/api/profile')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ name: 'A' })
  assert.equal(badName.status, 400)
  assert.equal(badName.body.error.code, 'INVALID_NAME')

  const updateRes = await sessionA.agent
    .put('/api/profile')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ name: 'Asha Krishnan' })
  assert.equal(updateRes.status, 200)
  assert.equal(updateRes.body.user.name, 'Asha Krishnan')

  const verifyGet = await sessionA.agent.get('/api/profile')
  assert.equal(verifyGet.status, 200)
  assert.equal(verifyGet.body.user.name, 'Asha Krishnan')
})

test('preferences updates validate inputs, persist across requests, and remain isolated per user', async () => {
  const { loginAs } = await createProfileTestHarness()
  const sessionA = await loginAs('asha@example.com')
  const sessionB = await loginAs('vikram@example.com')

  const badInterval = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ defaultCheckInIntervalMinutes: 7 })
  assert.equal(badInterval.status, 400)

  const badMode = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ preferredTravelMode: 'FLIGHT' })
  assert.equal(badMode.status, 400)

  const badRate = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ companionSpeechRate: 2.5 })
  assert.equal(badRate.status, 400)

  const badBool = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ companionVoiceEnabled: 'yes' })
  assert.equal(badBool.status, 400)

  const saveRes = await sessionA.agent
    .put('/api/profile/preferences')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({
      defaultCheckInIntervalMinutes: 15,
      preferredTravelMode: 'WALK',
      defaultShareLocationSnapshot: true,
      companionVoiceEnabled: true,
      companionSpeechRate: 1.15,
      companionSpeechLang: 'ta-IN',
      showCommunityAdvisoriesOnExplore: false,
    })
  assert.equal(saveRes.status, 200)
  assert.equal(saveRes.body.preferences.defaultCheckInIntervalMinutes, 15)
  assert.equal(saveRes.body.preferences.preferredTravelMode, 'WALK')
  assert.equal(saveRes.body.preferences.defaultShareLocationSnapshot, true)
  assert.equal(saveRes.body.preferences.companionVoiceEnabled, true)
  assert.equal(saveRes.body.preferences.companionSpeechRate, 1.15)
  assert.equal(saveRes.body.preferences.companionSpeechLang, 'ta-IN')
  assert.equal(saveRes.body.preferences.showCommunityAdvisoriesOnExplore, false)

  // Confirm reload retrieves persisted settings for Asha
  const reloadA = await sessionA.agent.get('/api/profile')
  assert.equal(reloadA.body.preferences.defaultCheckInIntervalMinutes, 15)
  assert.equal(reloadA.body.preferences.preferredTravelMode, 'WALK')
  assert.equal(reloadA.body.preferences.showCommunityAdvisoriesOnExplore, false)

  // Confirm Vikram retains safe defaults
  const reloadB = await sessionB.agent.get('/api/profile')
  assert.equal(reloadB.body.preferences.defaultCheckInIntervalMinutes, 10)
  assert.equal(reloadB.body.preferences.preferredTravelMode, 'DRIVE')
  assert.equal(reloadB.body.preferences.defaultShareLocationSnapshot, false)
})

test('password change verifies current password, rejects weak/same passwords, and invalidates older sessions', async () => {
  const { app, loginAs } = await createProfileTestHarness()

  const activeSession = await loginAs('asha@example.com')
  const secondDeviceSession = await loginAs('asha@example.com')

  const wrongCurrent = await activeSession.agent
    .post('/api/profile/change-password')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', activeSession.csrf)
    .send({
      currentPassword: 'WrongPass999',
      password: 'NewSafePassword9',
      confirmPassword: 'NewSafePassword9',
    })
  assert.equal(wrongCurrent.status, 401)

  const samePassword = await activeSession.agent
    .post('/api/profile/change-password')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', activeSession.csrf)
    .send({
      currentPassword: 'SafePass123',
      password: 'SafePass123',
      confirmPassword: 'SafePass123',
    })
  assert.equal(samePassword.status, 400)
  assert.equal(samePassword.body.error.code, 'PASSWORD_UNCHANGED')

  const mismatchRes = await activeSession.agent
    .post('/api/profile/change-password')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', activeSession.csrf)
    .send({
      currentPassword: 'SafePass123',
      password: 'NewSafePassword9',
      confirmPassword: 'OtherPassword9',
    })
  assert.equal(mismatchRes.status, 400)

  const changeOk = await activeSession.agent
    .post('/api/profile/change-password')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', activeSession.csrf)
    .send({
      currentPassword: 'SafePass123',
      password: 'NewSafePassword9',
      confirmPassword: 'NewSafePassword9',
    })
  assert.equal(changeOk.status, 200)
  assert.equal(changeOk.body.sessionRotated, true)
  assert.ok(changeOk.body.csrfToken)

  // Current rotated agent remains authenticated and receives updated passwordChangedAt metadata
  const currentStillValid = await activeSession.agent.get('/api/profile')
  assert.equal(currentStillValid.status, 200)
  assert.ok(currentStillValid.body.accountMeta.passwordChangedAt)

  // Second device session issued before password change is revoked via sessionVersion + session store clear
  const secondDeviceCheck = await secondDeviceSession.agent.get('/api/profile')
  assert.equal(secondDeviceCheck.status, 401)

  // Old password no longer logs in; new password succeeds
  const oldLoginCsrf = await request(app)
    .get('/api/auth/csrf')
    .set('Origin', ORIGIN)
  const oldPassFail = await request(app)
    .post('/api/auth/login')
    .set('Origin', ORIGIN)
    .set('Cookie', oldLoginCsrf.headers['set-cookie'])
    .set('X-CSRF-Token', oldLoginCsrf.body.csrfToken)
    .send({ email: 'asha@example.com', password: 'SafePass123' })
  assert.equal(oldPassFail.status, 401)

  const reloginNew = await loginAs('asha@example.com', 'NewSafePassword9')
  const reloginProfile = await reloginNew.agent.get('/api/profile')
  assert.equal(reloginProfile.status, 200)
})

test('account data deletion request supports submitting and cancelling cleanly', async () => {
  const { loginAs } = await createProfileTestHarness()
  const sessionA = await loginAs('asha@example.com')

  const reqRes = await sessionA.agent
    .post('/api/profile/deletion-request')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ action: 'request', reason: 'Finished semester commute' })
  assert.equal(reqRes.status, 200)
  assert.equal(reqRes.body.deletionRequest.status, 'REQUESTED')
  assert.equal(reqRes.body.deletionRequest.reason, 'Finished semester commute')

  const cancelRes = await sessionA.agent
    .post('/api/profile/deletion-request')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', sessionA.csrf)
    .send({ action: 'cancel' })
  assert.equal(cancelRes.status, 200)
  assert.equal(cancelRes.body.deletionRequest.status, 'NONE')
})

test('UserPreferences Mongoose schema validates allowed values and defaults safely', async () => {
  const validDoc = new UserPreferences({
    userId: new mongoose.Types.ObjectId(),
  })
  await validDoc.validate()
  assert.equal(validDoc.defaultShareLocationSnapshot, false)
  assert.equal(validDoc.defaultCheckInIntervalMinutes, 10)
  assert.equal(validDoc.preferredTravelMode, 'DRIVE')

  const invalidDoc = new UserPreferences({
    userId: new mongoose.Types.ObjectId(),
    defaultCheckInIntervalMinutes: 30,
    preferredTravelMode: 'TELEPORT',
  })
  await assert.rejects(() => invalidDoc.validate(), (err) => {
    assert.ok(err)
    assert.ok(err.errors.defaultCheckInIntervalMinutes)
    assert.ok(err.errors.preferredTravelMode)
    return true
  })
})
