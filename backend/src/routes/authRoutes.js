import { Router } from 'express'

/**
 * Mounts SafePath AI authentication routes with CSRF, auth, and rate limits.
 */
export function createAuthRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  limiters,
}) {
  const router = Router()

  router.get('/csrf', controller.getCsrf)
  router.get('/me', requireAuth, controller.getMe)
  router.get('/password-reset/status', controller.getPasswordResetStatus)

  router.use(csrfMiddleware)

  router.post('/register', limiters.authLimiter, controller.register)
  router.post(
    '/register/verify-otp',
    limiters.otpLimiter,
    controller.verifyRegistrationOtp,
  )
  router.post(
    '/register/resend-otp',
    limiters.otpLimiter,
    controller.resendRegistrationOtp,
  )

  router.post('/login', limiters.authLimiter, controller.login)
  router.post('/logout', controller.logout)

  router.post(
    '/forgot-password',
    limiters.authLimiter,
    controller.forgotPassword,
  )
  router.post(
    '/password-reset/resend-otp',
    limiters.otpLimiter,
    controller.resendPasswordResetOtp,
  )
  router.post(
    '/password-reset/verify-otp',
    limiters.otpLimiter,
    controller.verifyPasswordResetOtp,
  )
  router.post(
    '/password-reset/confirm',
    limiters.authLimiter,
    controller.confirmPasswordReset,
  )

  return router
}
