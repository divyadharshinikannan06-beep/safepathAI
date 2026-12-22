import { badRequest } from '../utils/errors.js'

function parseBoundsQuery(query) {
  const hasAnyBound =
    query?.south !== undefined ||
    query?.west !== undefined ||
    query?.north !== undefined ||
    query?.east !== undefined
  if (!hasAnyBound) return undefined

  const south = Number.parseFloat(String(query.south))
  const west = Number.parseFloat(String(query.west))
  const north = Number.parseFloat(String(query.north))
  const east = Number.parseFloat(String(query.east))

  if (
    !Number.isFinite(south) ||
    !Number.isFinite(west) ||
    !Number.isFinite(north) ||
    !Number.isFinite(east) ||
    south < -90 ||
    north > 90 ||
    west < -180 ||
    east > 180 ||
    south > north ||
    west > east
  ) {
    throw badRequest('INVALID_BOUNDS', 'Map bounds query parameters are invalid.')
  }

  return { south, west, north, east }
}

function parseCenterQuery(query) {
  const hasCenter = query?.lat !== undefined || query?.lng !== undefined
  if (!hasCenter) return {}

  const lat = Number.parseFloat(String(query.lat))
  const lng = Number.parseFloat(String(query.lng))
  const radiusMeters =
    query?.radiusMeters !== undefined
      ? Number.parseFloat(String(query.radiusMeters))
      : 3000

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw badRequest(
      'INVALID_COORDINATES',
      'Valid latitude and longitude query parameters are required.',
    )
  }

  if (!Number.isFinite(radiusMeters) || radiusMeters < 100 || radiusMeters > 25000) {
    throw badRequest(
      'INVALID_RADIUS',
      'Radius must be between 100 and 25,000 meters.',
    )
  }

  return { center: { lat, lng }, radiusMeters }
}

/**
 * Express route handlers for community safety reporting, streetlight complaints,
 * generalized Explore advisories, and moderator review actions.
 */
export function createHazardReportsController({ hazardReportService }) {
  return {
    getCategories(_req, res) {
      res.status(200).json({
        categories: hazardReportService.getCategoryCatalog(),
      })
    },

    async listReports(req, res, next) {
      try {
        const bounds = parseBoundsQuery(req.query)
        const { center, radiusMeters } = parseCenterQuery(req.query)

        const result = await hazardReportService.listReports({
          viewerUserId: req.auth.user.id,
          category: req.query?.category
            ? String(req.query.category).trim()
            : undefined,
          verificationStatus: req.query?.verificationStatus
            ? String(req.query.verificationStatus).trim()
            : undefined,
          resolutionStatus: req.query?.resolutionStatus
            ? String(req.query.resolutionStatus).trim()
            : undefined,
          includeExpired: req.query?.includeExpired !== 'false',
          bounds,
          center,
          radiusMeters,
          limit: req.query?.limit,
        })

        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async getExploreAdvisories(req, res, next) {
      try {
        const bounds = parseBoundsQuery(req.query)
        const { center, radiusMeters } = parseCenterQuery(req.query)
        const result = await hazardReportService.getExploreAdvisories({
          bounds,
          center,
          radiusMeters,
          viewerUserId: req.auth.user.id,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async submitReport(req, res, next) {
      try {
        const result = await hazardReportService.submitReport({
          userId: req.auth.user.id,
          category: req.body?.category,
          areaLabel: req.body?.areaLabel,
          description: req.body?.description,
          latitude: req.body?.latitude,
          longitude: req.body?.longitude,
          recordInfrastructureComplaint:
            req.body?.recordInfrastructureComplaint,
        })

        res.status(result.statusCode).json({
          duplicateDetected: result.duplicateDetected,
          mergedIntoReportId: result.mergedIntoReportId,
          report: result.report,
          message: result.message,
        })
      } catch (error) {
        next(error)
      }
    },

    async getModerationHistory(req, res, next) {
      try {
        const result = await hazardReportService.getReportModerationHistory({
          reportId: req.params?.reportId,
          viewerUserId: req.auth.user.id,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },

    async moderateReport(req, res, next) {
      try {
        const result = await hazardReportService.moderateReport({
          reportId: req.params?.reportId,
          moderatorUserId: req.auth.user.id,
          action: req.body?.action,
          note: req.body?.note,
        })
        res.status(200).json(result)
      } catch (error) {
        next(error)
      }
    },
  }
}
