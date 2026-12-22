import express from 'express'

export function createSosRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  sosLimiter,
}) {
  const router = express.Router()

  router.get('/state', requireAuth, controller.getState)

  router.post(
    '/contacts',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.addContact,
  )
  router.put(
    '/contacts/:contactId',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.updateContact,
  )
  router.delete(
    '/contacts/:contactId',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.deleteContact,
  )

  router.post(
    '/events',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.prepareEvent,
  )
  router.post(
    '/events/:eventId/confirm',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.confirmEvent,
  )
  router.post(
    '/events/:eventId/cancel',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.cancelEvent,
  )
  router.post(
    '/events/:eventId/acknowledge',
    requireAuth,
    sosLimiter,
    csrfMiddleware,
    controller.acknowledgeEvent,
  )

  return router
}
