import express from 'express'

export function createProfileRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  limiters,
}) {
  const router = express.Router()

  router.get('/', requireAuth, controller.getProfile)

  router.put(
    '/',
    requireAuth,
    limiters.authLimiter,
    csrfMiddleware,
    controller.updateProfile,
  )
  router.put(
    '/preferences',
    requireAuth,
    limiters.globalLimiter,
    csrfMiddleware,
    controller.updatePreferences,
  )
  router.post(
    '/change-password',
    requireAuth,
    limiters.authLimiter,
    csrfMiddleware,
    controller.changePassword,
  )
  router.post(
    '/deletion-request',
    requireAuth,
    limiters.authLimiter,
    csrfMiddleware,
    controller.deletionRequest,
  )

  return router
}
