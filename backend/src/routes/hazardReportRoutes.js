import { Router } from 'express'

/**
 * Authenticated, rate-limited, CSRF-protected router for community safety reports,
 * local streetlight/infrastructure complaint tracking, advisories, and moderation.
 */
export function createHazardReportRouter({
  controller,
  requireAuth,
  requireModerator,
  csrfMiddleware,
  reportsLimiter,
}) {
  const router = Router()

  router.use(requireAuth)
  router.use(csrfMiddleware)

  router.get('/categories', controller.getCategories)
  router.get('/advisories', controller.getExploreAdvisories)
  router.get('/', controller.listReports)
  router.post('/', reportsLimiter, controller.submitReport)
  router.get('/:reportId/history', controller.getModerationHistory)
  router.post(
    '/:reportId/moderate',
    reportsLimiter,
    requireModerator,
    controller.moderateReport,
  )

  return router
}
