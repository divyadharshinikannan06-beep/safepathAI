import {
  OTP_PURPOSES,
  generateRandomToken,
  generateSixDigitOtp,
  hashOtp,
  timingSafeHexEqual,
} from '../utils/crypto.js'
import { badRequest, tooManyRequests } from '../utils/errors.js'

/**
 * Manages cryptographically generated, purpose-separated, rate-limited,
 * keyed-HMAC-hashed, single-use 6-digit email OTP challenges.
 */
export function createOtpService({
  store,
  emailService,
  config,
  nowProvider = () => new Date(),
}) {
  const ttlMs = config.otpExpiryMinutes * 60 * 1000
  const cooldownMs = config.otpResendCooldownSeconds * 1000
  const cleanupGraceMs = 15 * 60 * 1000
  const maxAttempts = config.otpMaxAttempts

  // Tracks cooldowns for unknown/unverified forgot-password requests without leaking account existence
  const neutralCooldowns = new Map()

  function getCooldownRemainingSeconds(resendAvailableAt, now) {
    if (!resendAvailableAt) return 0
    const diffMs = resendAvailableAt.getTime() - now.getTime()
    return diffMs > 0 ? Math.ceil(diffMs / 1000) : 0
  }

  return {
    async issueAndSendOtp({ emailNormalized, purpose, name }) {
      emailService.assertConfigured()

      const now = nowProvider()
      const existing = await store.getOtpChallenge({ emailNormalized, purpose })
      const remaining = getCooldownRemainingSeconds(
        existing?.resendAvailableAt,
        now,
      )

      if (remaining > 0) {
        throw tooManyRequests(
          'OTP_COOLDOWN_ACTIVE',
          `Please wait ${remaining}s before requesting a new verification code.`,
          { retryAfterSeconds: remaining },
        )
      }

      const otp = generateSixDigitOtp()
      const otpSalt = generateRandomToken(16)
      const otpHash = hashOtp({
        otp,
        emailNormalized,
        purpose,
        salt: otpSalt,
        secret: config.otpHmacSecret,
      })

      const expiresAt = new Date(now.getTime() + ttlMs)
      const resendAvailableAt = new Date(now.getTime() + cooldownMs)
      const cleanupAt = new Date(expiresAt.getTime() + cleanupGraceMs)

      await emailService.sendOtpEmail({
        to: emailNormalized,
        name,
        otp,
        purpose,
        expiryMinutes: config.otpExpiryMinutes,
      })

      await store.upsertOtpChallenge({
        emailNormalized,
        purpose,
        otpHash,
        otpSalt,
        maxAttempts,
        expiresAt,
        resendAvailableAt,
        cleanupAt,
      })

      return {
        cooldownSeconds: config.otpResendCooldownSeconds,
        expiresInSeconds: config.otpExpiryMinutes * 60,
      }
    },

    enforceNeutralCooldown(emailNormalized, purpose) {
      const now = nowProvider()
      const key = `${purpose}:${emailNormalized}`
      const until = neutralCooldowns.get(key)
      const remaining = getCooldownRemainingSeconds(until, now)
      if (remaining > 0) {
        throw tooManyRequests(
          'OTP_COOLDOWN_ACTIVE',
          `Please wait ${remaining}s before requesting a new verification code.`,
          { retryAfterSeconds: remaining },
        )
      }
      neutralCooldowns.set(key, new Date(now.getTime() + cooldownMs))
      return {
        cooldownSeconds: config.otpResendCooldownSeconds,
        expiresInSeconds: config.otpExpiryMinutes * 60,
      }
    },

    async verifyAndConsumeOtp({ emailNormalized, purpose, otpCode }) {
      if (
        purpose !== OTP_PURPOSES.REGISTER &&
        purpose !== OTP_PURPOSES.PASSWORD_RESET
      ) {
        throw new Error(`Invalid OTP purpose: "${purpose}"`)
      }

      const now = nowProvider()
      const challenge = await store.getOtpChallenge({ emailNormalized, purpose })

      if (!challenge) {
        throw badRequest(
          'OTP_NOT_FOUND',
          'No active verification code was found. Please request a new code.',
        )
      }

      if (challenge.consumedAt) {
        throw badRequest(
          'OTP_ALREADY_USED',
          'This verification code has already been used. Please request a new code.',
        )
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        throw tooManyRequests(
          'OTP_MAX_ATTEMPTS_EXCEEDED',
          'Maximum verification attempts reached. Please request a new verification code.',
          { remainingAttempts: 0 },
        )
      }

      if (challenge.expiresAt <= now) {
        throw badRequest(
          'OTP_EXPIRED',
          'This verification code has expired. Please request a new code.',
        )
      }

      const candidateHash = hashOtp({
        otp: otpCode,
        emailNormalized,
        purpose,
        salt: challenge.otpSalt,
        secret: config.otpHmacSecret,
      })

      const isMatch = timingSafeHexEqual(candidateHash, challenge.otpHash)
      if (!isMatch) {
        const updated = await store.incrementOtpAttemptsIfMatch({
          challengeId: challenge.id,
          expectedHash: challenge.otpHash,
        })

        const attemptsUsed = updated?.attempts ?? challenge.attempts + 1
        const remainingAttempts = Math.max(0, challenge.maxAttempts - attemptsUsed)

        if (remainingAttempts === 0) {
          throw tooManyRequests(
            'OTP_MAX_ATTEMPTS_EXCEEDED',
            'Maximum verification attempts reached. Please request a new verification code.',
            { remainingAttempts: 0 },
          )
        }

        throw badRequest(
          'OTP_INVALID',
          `Incorrect verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`,
          { remainingAttempts },
        )
      }

      const consumed = await store.consumeOtpChallengeIfValid({
        challengeId: challenge.id,
        expectedHash: challenge.otpHash,
        now,
        maxAttempts: challenge.maxAttempts,
      })

      if (!consumed) {
        throw badRequest(
          'OTP_ALREADY_USED',
          'This verification code is no longer valid. Please request a new code.',
        )
      }

      return consumed
    },
  }
}
