import express from 'express'

export function createCompanionRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  limiters,
}) {
  const router = express.Router()

  router.get('/status', requireAuth, controller.getStatus)
  router.post(
    '/chat',
    requireAuth,
    limiters.companionLimiter,
    csrfMiddleware,
    controller.chat,
  )

  return router
}
