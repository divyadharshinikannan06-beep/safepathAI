import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/env.js'
import { createEmailService } from '../src/services/emailService.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'
import { OTP_PURPOSES } from '../src/utils/crypto.js'

function createTestHarness(configOverrides = {}) {
  let currentTimeMs = Date.UTC(2026, 11, 15, 10, 0, 0)
  const nowProvider = () => new Date(currentTimeMs)
  const advanceTimeMs = (ms) => {
    currentTimeMs += ms
  }

  const sentEmails = []
  let failEmailDelivery = false

  const store = createMemoryAuthStore()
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
    bcryptSaltRounds: 4,
    cookieSecure: false,
    cookieSameSite: 'lax',
    rateLimitMaxGlobal: 500,
    rateLimitMaxAuth: 25,
    rateLimitMaxOtp: 25,
    ...configOverrides,
  })

  const emailService = createEmailService({
    resendApiKey: config.resendApiKey,
    resendFromEmail: config.resendFromEmail,
    clientFactory: () => ({
      emails: {
        async send(payload) {
          if (failEmailDelivery) {
            return {
              data: null,
              error: { name: 'api_error', message: 'Resend outage' },
            }
          }
          const match = payload.text.match(/\b(\d{6})\b/)
          sentEmails.push({
            to: payload.to,
            subject: payload.subject,
            otp: match ? match[1] : null,
            text: payload.text,
          })
          return { data: { id: `msg_${sentEmails.length}` }, error: null }
        },
      },
    }),
  })

  const app = createApp({ config, store, emailService, nowProvider })

  return {
    app,
    store,
    sentEmails,
    advanceTimeMs,
    setFailEmailDelivery(value) {
      failEmailDelivery = value
    },
  }
}

async function fetchCsrf(agent) {
  const res = await agent
    .get('/api/auth/csrf')
    .set('Origin', 'http://localhost:5173')
  assert.equal(res.status, 200)
  assert.ok(res.body.csrfToken)
  return res.body.csrfToken
}

test('CORS and CSRF protection enforce origin allowlist and signed CSRF tokens', async () => {
  const { app } = createTestHarness()
  const agent = request.agent(app)

  const blockedCors = await agent
    .get('/api/auth/csrf')
    .set('Origin', 'https://evil-site.example')
  assert.equal(blockedCors.status, 403)
  assert.equal(blockedCors.headers['access-control-allow-origin'], undefined)

  const allowedCors = await agent
    .get('/api/auth/csrf')
    .set('Origin', 'http://localhost:5173')
  assert.equal(allowedCors.status, 200)
  assert.equal(
    allowedCors.headers['access-control-allow-origin'],
    'http://localhost:5173',
  )
  assert.equal(allowedCors.headers['access-control-allow-credentials'], 'true')

  const missingCsrf = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .send({ email: 'a@example.com', password: 'Password1' })
  assert.equal(missingCsrf.status, 403)
  assert.equal(missingCsrf.body.error.code, 'CSRF_TOKEN_INVALID')

  const csrfToken = await fetchCsrf(agent)
  const evilOriginPost = await agent
    .post('/api/auth/login')
    .set('Origin', 'https://evil-site.example')
    .set('X-CSRF-Token', csrfToken)
    .send({ email: 'a@example.com', password: 'Password1' })
  assert.equal(evilOriginPost.status, 403)
})

test('registration, hashed secrets, 6-digit OTP verification, single-use, and HttpOnly session flow', async () => {
  const { app, store, sentEmails } = createTestHarness()
  const agent = request.agent(app)
  const csrf = await fetchCsrf(agent)

  const registerRes = await agent
    .post('/api/auth/register')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      name: 'Asha Patel',
      email: 'Asha@Example.com',
      password: 'SafePassword1',
      confirmPassword: 'SafePassword1',
    })

  assert.equal(registerRes.status, 201)
  assert.equal(registerRes.body.email, 'asha@example.com')
  assert.equal(registerRes.body.cooldownSeconds, 60)
  assert.equal(registerRes.body.expiresInSeconds, 300)
  assert.equal(sentEmails.length, 1)

  const issuedOtp = sentEmails[0].otp
  assert.match(issuedOtp, /^\d{6}$/)

  const storedUser = await store.findUserByEmail('asha@example.com')
  assert.ok(storedUser)
  assert.notEqual(storedUser.passwordHash, 'SafePassword1')
  assert.equal(storedUser.isEmailVerified, false)

  const storedOtp = await store.getOtpChallenge({
    emailNormalized: 'asha@example.com',
    purpose: OTP_PURPOSES.REGISTER,
  })
  assert.ok(storedOtp)
  assert.notEqual(storedOtp.otpHash, issuedOtp)

  // Unverified user cannot log in yet
  const unverifiedLogin = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'asha@example.com', password: 'SafePassword1' })
  assert.equal(unverifiedLogin.status, 403)
  assert.equal(unverifiedLogin.body.error.code, 'EMAIL_NOT_VERIFIED')

  // Verify OTP establishes HttpOnly session cookie
  const verifyRes = await agent
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'asha@example.com', otp: issuedOtp })

  assert.equal(verifyRes.status, 200)
  assert.equal(verifyRes.body.user.email, 'asha@example.com')
  assert.equal(verifyRes.body.user.passwordHash, undefined)

  const cookies = verifyRes.headers['set-cookie'] || []
  const sessionCookie = cookies.find((c) => c.startsWith('sp_session='))
  assert.ok(sessionCookie)
  assert.match(sessionCookie, /HttpOnly/i)
  assert.match(sessionCookie, /SameSite=Lax/i)

  const meRes = await agent.get('/api/auth/me')
  assert.equal(meRes.status, 200)
  assert.equal(meRes.body.user.name, 'Asha Patel')

  // Reusing the same OTP must fail (single-use)
  const freshCsrf = verifyRes.body.csrfToken
  const replayOtp = await agent
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', freshCsrf)
    .send({ email: 'asha@example.com', otp: issuedOtp })
  assert.equal(replayOtp.status, 409)
  assert.equal(replayOtp.body.error.code, 'EMAIL_ALREADY_VERIFIED')
})

test('OTP enforces 5-minute expiry, 60-second resend cooldown, max 5 attempts, and purpose separation', async () => {
  const { app, sentEmails, advanceTimeMs } = createTestHarness()
  const agent = request.agent(app)
  const csrf = await fetchCsrf(agent)

  // Register user 1
  const regRes = await agent
    .post('/api/auth/register')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      name: 'Riya Sen',
      email: 'riya@example.com',
      password: 'SafePassword1',
      confirmPassword: 'SafePassword1',
    })
  assert.equal(regRes.status, 201)
  const regOtp = sentEmails[0].otp

  // Registration OTP MUST NOT work on password reset verification endpoint
  const crossPurposeReset = await agent
    .post('/api/auth/password-reset/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com', otp: regOtp })
  assert.equal(crossPurposeReset.status, 400)
  assert.equal(crossPurposeReset.body.error.code, 'OTP_NOT_FOUND')

  // Resend before 60s cooldown must be blocked
  const earlyResend = await agent
    .post('/api/auth/register/resend-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com' })
  assert.equal(earlyResend.status, 429)
  assert.equal(earlyResend.body.error.code, 'OTP_COOLDOWN_ACTIVE')
  assert.ok(earlyResend.body.error.retryAfterSeconds > 0)

  // Five wrong attempts lock out the active OTP
  for (let i = 1; i <= 5; i += 1) {
    const wrongOtp = regOtp === '000000' ? '999999' : '000000'
    const attemptRes = await agent
      .post('/api/auth/register/verify-otp')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'riya@example.com', otp: wrongOtp })

    if (i < 5) {
      assert.equal(attemptRes.status, 400)
      assert.equal(attemptRes.body.error.code, 'OTP_INVALID')
      assert.equal(attemptRes.body.error.remainingAttempts, 5 - i)
    } else {
      assert.equal(attemptRes.status, 429)
      assert.equal(attemptRes.body.error.code, 'OTP_MAX_ATTEMPTS_EXCEEDED')
    }
  }

  // Even the correct OTP is now rejected after 5 failed attempts
  const afterLockout = await agent
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com', otp: regOtp })
  assert.equal(afterLockout.status, 429)
  assert.equal(afterLockout.body.error.code, 'OTP_MAX_ATTEMPTS_EXCEEDED')

  // Advance 61 seconds -> resend works and resets attempts
  advanceTimeMs(61 * 1000)
  const resendRes = await agent
    .post('/api/auth/register/resend-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com' })
  assert.equal(resendRes.status, 200)
  const secondOtp = sentEmails[1].otp

  // Advance 5 minutes + 1 second -> second OTP expires
  advanceTimeMs(5 * 60 * 1000 + 1000)
  const expiredRes = await agent
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com', otp: secondOtp })
  assert.equal(expiredRes.status, 400)
  assert.equal(expiredRes.body.error.code, 'OTP_EXPIRED')

  // Resend again and complete verification
  const thirdSend = await agent
    .post('/api/auth/register/resend-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com' })
  assert.equal(thirdSend.status, 200)
  const thirdOtp = sentEmails[2].otp

  const okVerify = await agent
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'riya@example.com', otp: thirdOtp })
  assert.equal(okVerify.status, 200)
})

test('password reset requires server-side reset auth, rejects reuse, and invalidates all active sessions', async () => {
  const { app, sentEmails } = createTestHarness()

  // Register and verify user via Agent 1
  const agent1 = request.agent(app)
  let csrf1 = await fetchCsrf(agent1)

  await agent1
    .post('/api/auth/register')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf1)
    .send({
      name: 'Kabir Mehta',
      email: 'kabir@example.com',
      password: 'OldPassword1',
      confirmPassword: 'OldPassword1',
    })

  const verifyRegRes = await agent1
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf1)
    .send({ email: 'kabir@example.com', otp: sentEmails[0].otp })
  assert.equal(verifyRegRes.status, 200)
  csrf1 = verifyRegRes.body.csrfToken

  // Log in second independent browser session via Agent 2
  const agent2 = request.agent(app)
  const csrf2 = await fetchCsrf(agent2)
  const login2 = await agent2
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf2)
    .send({ email: 'kabir@example.com', password: 'OldPassword1' })
  assert.equal(login2.status, 200)

  // Both sessions are active
  assert.equal((await agent1.get('/api/auth/me')).status, 200)
  assert.equal((await agent2.get('/api/auth/me')).status, 200)

  // Password reset via Agent 3 without reset authorization must fail
  const agent3 = request.agent(app)
  let csrf3 = await fetchCsrf(agent3)

  const preStatus = await agent3.get('/api/auth/password-reset/status')
  assert.equal(preStatus.body.authorized, false)

  const unauthConfirm = await agent3
    .post('/api/auth/password-reset/confirm')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ password: 'NewPassword1', confirmPassword: 'NewPassword1' })
  assert.equal(unauthConfirm.status, 401)
  assert.equal(unauthConfirm.body.error.code, 'RESET_AUTHORIZATION_REQUIRED')

  // Request password reset OTP
  const forgotRes = await agent3
    .post('/api/auth/forgot-password')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com' })
  assert.equal(forgotRes.status, 200)
  assert.equal(sentEmails.length, 2)
  const resetOtp = sentEmails[1].otp

  // Password reset OTP must NOT work on registration verification
  const crossRegVerify = await agent3
    .post('/api/auth/register/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com', otp: resetOtp })
  assert.notEqual(crossRegVerify.status, 200)

  // Verify reset OTP -> issues HttpOnly reset authorization cookie
  const verifyResetRes = await agent3
    .post('/api/auth/password-reset/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com', otp: resetOtp })
  assert.equal(verifyResetRes.status, 200)

  const resetCookie = (verifyResetRes.headers['set-cookie'] || []).find((c) =>
    c.startsWith('sp_reset_auth='),
  )
  assert.ok(resetCookie)
  assert.match(resetCookie, /HttpOnly/i)

  const authStatus = await agent3.get('/api/auth/password-reset/status')
  assert.equal(authStatus.body.authorized, true)

  // Reusing the reset OTP fails (single-use)
  const replayResetOtp = await agent3
    .post('/api/auth/password-reset/verify-otp')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com', otp: resetOtp })
  assert.equal(replayResetOtp.status, 400)
  assert.equal(replayResetOtp.body.error.code, 'OTP_ALREADY_USED')

  // Confirm new password
  const confirmRes = await agent3
    .post('/api/auth/password-reset/confirm')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ password: 'NewPassword1', confirmPassword: 'NewPassword1' })
  assert.equal(confirmRes.status, 200)
  csrf3 = confirmRes.body.csrfToken

  // Confirming again fails (single-use reset authorization)
  const secondConfirm = await agent3
    .post('/api/auth/password-reset/confirm')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ password: 'AnotherPassword1', confirmPassword: 'AnotherPassword1' })
  assert.equal(secondConfirm.status, 401)
  assert.equal(secondConfirm.body.error.code, 'RESET_AUTHORIZATION_REQUIRED')

  // BOTH Agent 1 and Agent 2 existing sessions must now be invalidated
  assert.equal((await agent1.get('/api/auth/me')).status, 401)
  assert.equal((await agent2.get('/api/auth/me')).status, 401)

  // Old password fails; new password succeeds
  const oldPassLogin = await agent3
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com', password: 'OldPassword1' })
  assert.equal(oldPassLogin.status, 401)

  const newPassLogin = await agent3
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf3)
    .send({ email: 'kabir@example.com', password: 'NewPassword1' })
  assert.equal(newPassLogin.status, 200)
  assert.equal((await agent3.get('/api/auth/me')).status, 200)
})

test('email delivery outage fails honestly and rate limiter blocks brute force', async () => {
  const { app, setFailEmailDelivery } = createTestHarness({
    rateLimitMaxAuth: 3,
  })
  const agent = request.agent(app)
  const csrf = await fetchCsrf(agent)

  setFailEmailDelivery(true)
  const failedRegister = await agent
    .post('/api/auth/register')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({
      name: 'Neha Rao',
      email: 'neha@example.com',
      password: 'SafePassword1',
      confirmPassword: 'SafePassword1',
    })
  assert.equal(failedRegister.status, 502)
  assert.equal(failedRegister.body.error.code, 'EMAIL_DELIVERY_FAILED')

  // Next 2 auth calls hit rate limit on 3rd (since failedRegister was 1st auth call)
  const login1 = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'neha@example.com', password: 'SafePassword1' })
  assert.equal(login1.status, 401)

  const login2 = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'neha@example.com', password: 'SafePassword1' })
  assert.equal(login2.status, 401)

  const loginBlocked = await agent
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5173')
    .set('X-CSRF-Token', csrf)
    .send({ email: 'neha@example.com', password: 'SafePassword1' })
  assert.equal(loginBlocked.status, 429)
  assert.equal(loginBlocked.body.error.code, 'RATE_LIMITED')
})
