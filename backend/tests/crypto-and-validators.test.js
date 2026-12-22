import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig, validateStartupConfig } from '../src/config/env.js'
import { OtpChallenge } from '../src/models/OtpChallenge.js'
import { PasswordResetAuth } from '../src/models/PasswordResetAuth.js'
import { Session } from '../src/models/Session.js'
import { User } from '../src/models/User.js'
import {
  OTP_PURPOSES,
  createSignedCsrfToken,
  generateSixDigitOtp,
  hashOtp,
  timingSafeHexEqual,
  verifySignedCsrfToken,
} from '../src/utils/crypto.js'
import {
  maskEmail,
  validateEmail,
  validateName,
  validateOtpCode,
  validatePassword,
} from '../src/utils/validators.js'

const TEST_SECRET_A = 'a'.repeat(64)
const TEST_SECRET_B = 'b'.repeat(64)

test('generateSixDigitOtp always generates zero-padded 6-digit numeric codes', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateSixDigitOtp()
    assert.match(code, /^\d{6}$/)
  }
})

test('hashOtp enforces keyed HMAC domain separation across purpose, email, salt, and secret', () => {
  const baseArgs = {
    otp: '482910',
    emailNormalized: 'traveler@example.com',
    purpose: OTP_PURPOSES.REGISTER,
    salt: '0123456789abcdef0123456789abcdef',
    secret: TEST_SECRET_A,
  }

  const registerHash = hashOtp(baseArgs)
  const resetHash = hashOtp({
    ...baseArgs,
    purpose: OTP_PURPOSES.PASSWORD_RESET,
  })
  const differentEmailHash = hashOtp({
    ...baseArgs,
    emailNormalized: 'other@example.com',
  })
  const differentSecretHash = hashOtp({
    ...baseArgs,
    secret: TEST_SECRET_B,
  })

  assert.equal(registerHash.length, 64)
  assert.notEqual(registerHash, baseArgs.otp)
  assert.notEqual(registerHash, resetHash)
  assert.notEqual(registerHash, differentEmailHash)
  assert.notEqual(registerHash, differentSecretHash)
  assert.equal(timingSafeHexEqual(registerHash, registerHash), true)
  assert.equal(timingSafeHexEqual(registerHash, resetHash), false)
})

test('CSRF token signing and double-submit verification', () => {
  const token = createSignedCsrfToken(TEST_SECRET_A)
  assert.equal(verifySignedCsrfToken(token, token, TEST_SECRET_A), true)
  assert.equal(verifySignedCsrfToken(token, token, TEST_SECRET_B), false)

  const otherToken = createSignedCsrfToken(TEST_SECRET_A)
  assert.equal(verifySignedCsrfToken(token, otherToken, TEST_SECRET_A), false)
  assert.equal(verifySignedCsrfToken('tampered.token', token, TEST_SECRET_A), false)
})

test('input validators enforce SafePath AI constraints', () => {
  assert.equal(validateName('  Asha   Patel ').value, 'Asha Patel')
  assert.equal(validateName('A').valid, false)

  assert.equal(validateEmail(' User@Example.COM ').value, 'user@example.com')
  assert.equal(validateEmail('not-an-email').valid, false)

  assert.equal(validatePassword('StrongPass1').valid, true)
  assert.equal(validatePassword('weak').valid, false)
  assert.equal(validatePassword('lowercase1').valid, false)
  assert.equal(validatePassword('UPPERCASE1').valid, false)
  assert.equal(validatePassword('NoDigitsHere').valid, false)
  assert.equal(validatePassword(`${'A'.repeat(70)}a1`).valid, true)
  assert.equal(validatePassword(`${'A'.repeat(71)}a1`).valid, false)

  assert.equal(validateOtpCode('012345').valid, true)
  assert.equal(validateOtpCode('12345').valid, false)
  assert.equal(validateOtpCode('12345a').valid, false)
  assert.equal(maskEmail('asha.patel@example.com'), 'a*****l@example.com')
})

test('Mongoose schemas validate required fields and OTP purpose enum', async () => {
  const invalidOtp = new OtpChallenge({
    emailNormalized: 'user@example.com',
    purpose: 'invalid_purpose',
    otpHash: 'abc',
    otpSalt: 'def',
    expiresAt: new Date(),
    resendAvailableAt: new Date(),
    cleanupAt: new Date(),
  })
  await assert.rejects(() => invalidOtp.validate(), (err) => {
    assert.ok(err?.errors?.purpose)
    return true
  })

  const validUser = new User({
    name: 'Asha Patel',
    email: 'asha@example.com',
    passwordHash: '$2a$12$examplehashvalue',
  })
  await validUser.validate()

  const validSession = new Session({
    userId: validUser._id,
    tokenHash: 'hash',
    sessionVersion: 1,
    expiresAt: new Date(),
  })
  await validSession.validate()

  const validReset = new PasswordResetAuth({
    userId: validUser._id,
    emailNormalized: 'asha@example.com',
    tokenHash: 'hash',
    expiresAt: new Date(),
  })
  await validReset.validate()
})

test('validateStartupConfig rejects missing MongoDB URI, weak secrets, and duplicate secrets', () => {
  const baseConfig = loadConfig({
    nodeEnv: 'production',
    mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/safepath',
    resendApiKey: 're_test_123456',
    resendFromEmail: 'SafePath AI <no-reply@safepath.example>',
    sessionSecret: '1'.repeat(64),
    otpHmacSecret: '2'.repeat(64),
    csrfSecret: '3'.repeat(64),
    resetTokenSecret: '4'.repeat(64),
    cookieSecure: true,
  })
  assert.doesNotThrow(() => validateStartupConfig(baseConfig))

  assert.throws(() =>
    validateStartupConfig({ ...baseConfig, mongodbUri: '' }),
  )
  assert.throws(() =>
    validateStartupConfig({ ...baseConfig, otpHmacSecret: 'too-short' }),
  )
  assert.throws(() =>
    validateStartupConfig({ ...baseConfig, csrfSecret: baseConfig.sessionSecret }),
  )
  assert.throws(() =>
    validateStartupConfig({ ...baseConfig, resendApiKey: '' }),
  )
})
