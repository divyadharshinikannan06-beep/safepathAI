import express from 'express'

export function createJourneyRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  journeyLimiter,
}) {
  const router = express.Router()

  router.get('/current', requireAuth, controller.getCurrent)

  router.post(
    '/',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.start,
  )
  router.post(
    '/:journeyId/progress',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.updateProgress,
  )
  router.post(
    '/:journeyId/checkin',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.recordCheckIn,
  )
  router.post(
    '/:journeyId/check-in-contact',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.checkInContact,
  )
  router.post(
    '/:journeyId/complete',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.complete,
  )
  router.post(
    '/:journeyId/cancel',
    requireAuth,
    journeyLimiter,
    csrfMiddleware,
    controller.cancel,
  )

  return router
}
