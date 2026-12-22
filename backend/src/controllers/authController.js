import bcrypt from 'bcryptjs'
import { issueCsrfToken } from '../middleware/csrf.js'
import { toSafeUser } from '../services/sessionService.js'
import { OTP_PURPOSES } from '../utils/crypto.js'
import {
  badRequest,
  conflict,
  forbidden,
  tooManyRequests,
  unauthorized,
} from '../utils/errors.js'
import {
  maskEmail,
  validateEmail,
  validateLoginPassword,
  validateName,
  validateOtpCode,
  validatePassword,
} from '../utils/validators.js'

/**
 * Creates Express route handlers for SafePath AI authentication flows.
 */
export function createAuthController({
  store,
  otpService,
  sessionService,
  emailService,
  config,
  nowProvider = () => new Date(),
}) {
  const dummyPasswordHash = bcrypt.hashSync(
    'safepath-timing-guard-placeholder',
    config.bcryptSaltRounds,
  )

  return {
    getCsrf(req, res) {
      const csrfToken = issueCsrfToken(req, res, config)
      res.status(200).json({ csrfToken })
    },

    getMe(req, res) {
      res.status(200).json({ user: toSafeUser(req.auth.user, config) })
    },

    async register(req, res, next) {
      try {
        const nameCheck = validateName(req.body?.name)
        if (!nameCheck.valid) {
          throw badRequest('INVALID_NAME', nameCheck.error)
        }

        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        const passwordCheck = validatePassword(req.body?.password)
        if (!passwordCheck.valid) {
          throw badRequest('WEAK_PASSWORD', passwordCheck.error)
        }

        if (req.body?.confirmPassword !== passwordCheck.value) {
          throw badRequest(
            'PASSWORDS_DO_NOT_MATCH',
            'Passwords do not match.',
          )
        }

        emailService.assertConfigured()

        const existingUser = await store.findUserByEmail(emailCheck.value)
        if (existingUser?.isEmailVerified) {
          throw conflict(
            'EMAIL_ALREADY_REGISTERED',
            'An account with this email already exists. Please sign in instead.',
          )
        }

        const existingChallenge = await store.getOtpChallenge({
          emailNormalized: emailCheck.value,
          purpose: OTP_PURPOSES.REGISTER,
        })
        const now = nowProvider()
        if (
          existingChallenge?.resendAvailableAt &&
          existingChallenge.resendAvailableAt > now
        ) {
          const retryAfterSeconds = Math.ceil(
            (existingChallenge.resendAvailableAt.getTime() - now.getTime()) /
              1000,
          )
          throw tooManyRequests(
            'OTP_COOLDOWN_ACTIVE',
            `Please wait ${retryAfterSeconds}s before requesting a new verification code.`,
            { retryAfterSeconds },
          )
        }

        const passwordHash = await bcrypt.hash(
          passwordCheck.value,
          config.bcryptSaltRounds,
        )

        const otpMeta = await otpService.issueAndSendOtp({
          emailNormalized: emailCheck.value,
          purpose: OTP_PURPOSES.REGISTER,
          name: nameCheck.value,
        })

        await store.upsertPendingUser({
          name: nameCheck.value,
          emailNormalized: emailCheck.value,
          passwordHash,
        })

        res.status(201).json({
          email: emailCheck.value,
          emailMasked: maskEmail(emailCheck.value),
          cooldownSeconds: otpMeta.cooldownSeconds,
          expiresInSeconds: otpMeta.expiresInSeconds,
          message:
            'Account created. Enter the 6-digit verification code sent to your email.',
        })
      } catch (error) {
        next(error)
      }
    },

    async verifyRegistrationOtp(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        const otpCheck = validateOtpCode(req.body?.otp)
        if (!otpCheck.valid) {
          throw badRequest('INVALID_OTP_FORMAT', otpCheck.error)
        }

        const user = await store.findUserByEmail(emailCheck.value)
        if (!user) {
          throw badRequest(
            'REGISTRATION_NOT_FOUND',
            'No pending registration was found for this email. Please register first.',
          )
        }

        if (user.isEmailVerified) {
          throw conflict(
            'EMAIL_ALREADY_VERIFIED',
            'This email is already verified. Please sign in.',
          )
        }

        await otpService.verifyAndConsumeOtp({
          emailNormalized: emailCheck.value,
          purpose: OTP_PURPOSES.REGISTER,
          otpCode: otpCheck.value,
        })

        const verifiedUser = await store.markUserEmailVerified(
          user.id,
          nowProvider(),
        )

        await sessionService.createUserSession({
          user: verifiedUser,
          userAgent: req.get('user-agent'),
          res,
        })

        const csrfToken = issueCsrfToken(req, res, config, { rotate: true })

        res.status(200).json({
          user: toSafeUser(verifiedUser, config),
          csrfToken,
        })
      } catch (error) {
        next(error)
      }
    },

    async resendRegistrationOtp(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        emailService.assertConfigured()

        const user = await store.findUserByEmail(emailCheck.value)
        if (!user) {
          throw badRequest(
            'REGISTRATION_NOT_FOUND',
            'No pending registration was found for this email. Please create an account first.',
          )
        }

        if (user.isEmailVerified) {
          throw conflict(
            'EMAIL_ALREADY_VERIFIED',
            'This email is already verified. Please sign in.',
          )
        }

        const otpMeta = await otpService.issueAndSendOtp({
          emailNormalized: user.email,
          purpose: OTP_PURPOSES.REGISTER,
          name: user.name,
        })

        res.status(200).json({
          email: user.email,
          emailMasked: maskEmail(user.email),
          cooldownSeconds: otpMeta.cooldownSeconds,
          expiresInSeconds: otpMeta.expiresInSeconds,
          message: 'A new 6-digit verification code has been sent to your email.',
        })
      } catch (error) {
        next(error)
      }
    },

    async login(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        const passwordCheck = validateLoginPassword(req.body?.password)
        if (!passwordCheck.valid) {
          throw badRequest('INVALID_PASSWORD', passwordCheck.error)
        }

        const user = await store.findUserByEmail(emailCheck.value)
        const targetHash = user?.passwordHash || dummyPasswordHash
        const passwordValid = await bcrypt.compare(
          passwordCheck.value,
          targetHash,
        )

        if (!user || !passwordValid) {
          throw unauthorized(
            'INVALID_CREDENTIALS',
            'Invalid email or password.',
          )
        }

        if (!user.isEmailVerified) {
          throw forbidden(
            'EMAIL_NOT_VERIFIED',
            'Please verify your email address before signing in.',
            {
              email: user.email,
              emailMasked: maskEmail(user.email),
            },
          )
        }

        await sessionService.createUserSession({
          user,
          userAgent: req.get('user-agent'),
          res,
        })

        const csrfToken = issueCsrfToken(req, res, config, { rotate: true })

        res.status(200).json({
          user: toSafeUser(user, config),
          csrfToken,
        })
      } catch (error) {
        next(error)
      }
    },

    async logout(req, res, next) {
      try {
        await sessionService.revokeCurrentSession(req, res)
        const csrfToken = issueCsrfToken(req, res, config, { rotate: true })
        res.status(200).json({
          message: 'Signed out successfully.',
          csrfToken,
        })
      } catch (error) {
        next(error)
      }
    },

    async forgotPassword(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        emailService.assertConfigured()

        const user = await store.findUserByEmail(emailCheck.value)
        let otpMeta

        if (user && user.isEmailVerified) {
          otpMeta = await otpService.issueAndSendOtp({
            emailNormalized: user.email,
            purpose: OTP_PURPOSES.PASSWORD_RESET,
            name: user.name,
          })
        } else {
          otpMeta = otpService.enforceNeutralCooldown(
            emailCheck.value,
            OTP_PURPOSES.PASSWORD_RESET,
          )
        }

        res.status(200).json({
          email: emailCheck.value,
          emailMasked: maskEmail(emailCheck.value),
          cooldownSeconds: otpMeta.cooldownSeconds,
          expiresInSeconds: otpMeta.expiresInSeconds,
          message:
            'If a verified account exists for this email, a 6-digit password reset code has been sent.',
        })
      } catch (error) {
        next(error)
      }
    },

    async resendPasswordResetOtp(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        emailService.assertConfigured()

        const user = await store.findUserByEmail(emailCheck.value)
        let otpMeta

        if (user && user.isEmailVerified) {
          otpMeta = await otpService.issueAndSendOtp({
            emailNormalized: user.email,
            purpose: OTP_PURPOSES.PASSWORD_RESET,
            name: user.name,
          })
        } else {
          otpMeta = otpService.enforceNeutralCooldown(
            emailCheck.value,
            OTP_PURPOSES.PASSWORD_RESET,
          )
        }

        res.status(200).json({
          email: emailCheck.value,
          emailMasked: maskEmail(emailCheck.value),
          cooldownSeconds: otpMeta.cooldownSeconds,
          expiresInSeconds: otpMeta.expiresInSeconds,
          message:
            'If a verified account exists for this email, a new 6-digit password reset code has been sent.',
        })
      } catch (error) {
        next(error)
      }
    },

    async verifyPasswordResetOtp(req, res, next) {
      try {
        const emailCheck = validateEmail(req.body?.email)
        if (!emailCheck.valid) {
          throw badRequest('INVALID_EMAIL', emailCheck.error)
        }

        const otpCheck = validateOtpCode(req.body?.otp)
        if (!otpCheck.valid) {
          throw badRequest('INVALID_OTP_FORMAT', otpCheck.error)
        }

        await otpService.verifyAndConsumeOtp({
          emailNormalized: emailCheck.value,
          purpose: OTP_PURPOSES.PASSWORD_RESET,
          otpCode: otpCheck.value,
        })

        const user = await store.findUserByEmail(emailCheck.value)
        if (!user || !user.isEmailVerified) {
          throw badRequest(
            'OTP_NOT_FOUND',
            'No active verification code was found. Please request a new code.',
          )
        }

        const resetMeta = await sessionService.issueResetAuthorization({
          user,
          res,
        })

        res.status(200).json({
          verified: true,
          expiresInSeconds: resetMeta.expiresInSeconds,
          emailMasked: maskEmail(user.email),
          message:
            'Verification succeeded. You may now create a new password.',
        })
      } catch (error) {
        next(error)
      }
    },

    async getPasswordResetStatus(req, res, next) {
      try {
        const record = await sessionService.findActiveResetAuthorization(req)
        if (!record) {
          sessionService.clearResetAuthorizationCookie(res)
          res.status(200).json({ authorized: false, emailMasked: null })
          return
        }

        res.status(200).json({
          authorized: true,
          emailMasked: maskEmail(record.emailNormalized),
        })
      } catch (error) {
        next(error)
      }
    },

    async confirmPasswordReset(req, res, next) {
      try {
        const activeReset =
          await sessionService.findActiveResetAuthorization(req)
        if (!activeReset) {
          sessionService.clearResetAuthorizationCookie(res)
          throw unauthorized(
            'RESET_AUTHORIZATION_REQUIRED',
            'Valid password reset verification is required before changing your password.',
          )
        }

        const passwordCheck = validatePassword(req.body?.password)
        if (!passwordCheck.valid) {
          throw badRequest('WEAK_PASSWORD', passwordCheck.error)
        }

        if (req.body?.confirmPassword !== passwordCheck.value) {
          throw badRequest(
            'PASSWORDS_DO_NOT_MATCH',
            'Passwords do not match.',
          )
        }

        const consumedReset = await sessionService.consumeResetAuthorization(req)
        if (!consumedReset) {
          sessionService.clearResetAuthorizationCookie(res)
          throw unauthorized(
            'RESET_AUTHORIZATION_INVALID',
            'Your password reset authorization has expired or was already used. Please request a new code.',
          )
        }

        const passwordHash = await bcrypt.hash(
          passwordCheck.value,
          config.bcryptSaltRounds,
        )

        await store.updateUserPasswordAndBumpSessionVersion({
          userId: consumedReset.userId,
          passwordHash,
          changedAt: nowProvider(),
        })

        await sessionService.revokeAllUserSessions(consumedReset.userId, res)
        sessionService.clearResetAuthorizationCookie(res)

        const csrfToken = issueCsrfToken(req, res, config, { rotate: true })

        res.status(200).json({
          message:
            'Your password has been updated. Please sign in with your new password.',
          csrfToken,
        })
      } catch (error) {
        next(error)
      }
    },
  }
}
