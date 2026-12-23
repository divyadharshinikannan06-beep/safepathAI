import { Router } from 'express'

/**
 * Authenticated, rate-limited, CSRF-protected routes for OpenStreetMap services.
 */
export function createMapsRouter({
  controller,
  requireAuth,
  csrfMiddleware,
  mapsLimiter,
}) {
  const router = Router()

  router.use(requireAuth)
  router.use(mapsLimiter)
  router.use(csrfMiddleware)

  router.get('/capabilities', controller.getCapabilities)
  router.post('/search', controller.searchLocations)
  router.post('/reverse', controller.reverseLocation)
  router.post('/routes', controller.computeRoutes)
  router.post('/routes/analyze', controller.analyzeRoutes)
  router.post('/places/nearby', controller.searchNearbyPlaces)

  return router
}
