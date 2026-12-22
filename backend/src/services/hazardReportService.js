import crypto from 'node:crypto'
import {
  HAZARD_CATEGORIES,
  REPORT_SOURCE_TYPES,
  RESOLUTION_STATUSES,
  VERIFICATION_STATUSES,
} from '../models/SafetyReport.js'
import {
  AppError,
  badRequest,
  conflict,
  tooManyRequests,
} from '../utils/errors.js'

const GRID_STEP_DEGREES = 0.003 // ~330m quantization grid for location privacy
const GENERALIZATION_RADIUS_METERS = 350
const USER_HOURLY_REPORT_LIMIT = 5

const CATEGORY_METADATA = Object.freeze({
  broken_streetlight: {
    id: 'broken_streetlight',
    label: 'Broken streetlight',
    defaultExpiryHours: 14 * 24,
    supportsComplaintWorkflow: true,
    officialGuidance:
      'Recorded in SafePath AI only — NOT automatically sent to municipal authorities. For official streetlight repairs in Chennai, report via Greater Chennai Corporation Namma Chennai app or dial 1913 (or your local municipal helpline).',
  },
  damaged_road: {
    id: 'damaged_road',
    label: 'Damaged road',
    defaultExpiryHours: 21 * 24,
    supportsComplaintWorkflow: true,
    officialGuidance:
      'Recorded in SafePath AI only — NOT automatically sent to government authorities. Report potholes or surface damage directly via your municipal civic grievance portal or 1913 helpline.',
  },
  road_obstruction: {
    id: 'road_obstruction',
    label: 'Road obstruction',
    defaultExpiryHours: 72,
    supportsComplaintWorkflow: false,
    officialGuidance: '',
  },
  flooding: {
    id: 'flooding',
    label: 'Flooding',
    defaultExpiryHours: 48,
    supportsComplaintWorkflow: false,
    officialGuidance: '',
  },
  public_infrastructure: {
    id: 'public_infrastructure',
    label: 'Public infrastructure issue',
    defaultExpiryHours: 14 * 24,
    supportsComplaintWorkflow: true,
    officialGuidance:
      'Recorded in SafePath AI only — NOT automatically dispatched to government bodies. Submit official civic infrastructure complaints through your city corporation grievance portal.',
  },
  general_travel_concern: {
    id: 'general_travel_concern',
    label: 'General travel safety concern',
    defaultExpiryHours: 7 * 24,
    supportsComplaintWorkflow: false,
    officialGuidance: '',
  },
})

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const LONG_DIGIT_SEQUENCE_PATTERN = /(?:\+?\d[\d\s-]{8,}\d)/

function assertNoPrivateIdentifiers(text, fieldName) {
  if (EMAIL_PATTERN.test(text) || LONG_DIGIT_SEQUENCE_PATTERN.test(text)) {
    throw badRequest(
      'PRIVACY_VIOLATION',
      `${fieldName} must not include personal email addresses, phone numbers, or victim-identifying contact details.`,
    )
  }
}

/**
 * Quantizes exact coordinates onto a generalized ~330-350m neighborhood grid cell
 * so exact personal GPS positions are never stored or exposed.
 */
export function generalizeCoordinates(latitude, longitude) {
  const lat = Number(latitude)
  const lng = Number(longitude)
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
      'Valid latitude (-90..90) and longitude (-180..180) are required.',
    )
  }

  const snapCellCenter = (val) =>
    Number(
      (
        (Math.floor(val / GRID_STEP_DEGREES) + 0.5) *
        GRID_STEP_DEGREES
      ).toFixed(4),
    )

  const genLat = Math.max(-89.99, Math.min(89.99, snapCellCenter(lat)))
  const genLng = Math.max(-179.99, Math.min(179.99, snapCellCenter(lng)))
  const locationBucket = `${genLat.toFixed(3)}:${genLng.toFixed(3)}`

  return {
    lat: genLat,
    lng: genLng,
    locationBucket,
    generalizationRadiusMeters: GENERALIZATION_RADIUS_METERS,
  }
}

export function classifyReportFreshness(report, now = new Date()) {
  const effectiveExpired =
    report.resolutionStatus === 'EXPIRED' ||
    new Date(report.expiresAt).getTime() <= now.getTime()

  if (report.resolutionStatus === 'RESOLVED') {
    return {
      freshness: 'RESOLVED',
      freshnessLabel: 'Resolved',
      effectiveResolutionStatus: 'RESOLVED',
      isActiveAdvisory: false,
    }
  }

  if (effectiveExpired) {
    return {
      freshness: 'EXPIRED',
      freshnessLabel: 'Expired',
      effectiveResolutionStatus: 'EXPIRED',
      isActiveAdvisory: false,
    }
  }

  const ageHours =
    (now.getTime() - new Date(report.reportedAt).getTime()) / 3_600_000

  if (ageHours <= 24) {
    return {
      freshness: 'FRESH',
      freshnessLabel: 'Recent (within 24h)',
      effectiveResolutionStatus: report.resolutionStatus,
      isActiveAdvisory: report.verificationStatus !== 'REJECTED',
    }
  }
  if (ageHours <= 72) {
    return {
      freshness: 'AGING',
      freshnessLabel: 'Aging (1–3 days)',
      effectiveResolutionStatus: report.resolutionStatus,
      isActiveAdvisory: report.verificationStatus !== 'REJECTED',
    }
  }
  return {
    freshness: 'OUTDATED',
    freshnessLabel: 'Older report (>3 days)',
    effectiveResolutionStatus: report.resolutionStatus,
    isActiveAdvisory: report.verificationStatus !== 'REJECTED',
  }
}

function buildComplaintReferenceCode(category, now) {
  const prefixMap = {
    broken_streetlight: 'SL',
    damaged_road: 'RD',
    public_infrastructure: 'INF',
  }
  const prefix = prefixMap[category] || 'GEN'
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '')
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase()
  return `SP-${prefix}-${datePart}-${suffix}`
}

/**
 * Strips private user fields (reporterUserId, corroboratingUserIds) before any output.
 */
export function toPublicSafetyReport(report, viewerUserId = null, now = new Date()) {
  if (!report) return null
  const catMeta = CATEGORY_METADATA[report.category] || {
    id: report.category,
    label: report.category,
  }
  const freshnessMeta = classifyReportFreshness(report, now)

  return {
    id: String(report.id),
    category: report.category,
    categoryLabel: catMeta.label,
    areaLabel: report.areaLabel,
    description: report.description,
    generalizedLocation: {
      lat: report.generalizedLocation.lat,
      lng: report.generalizedLocation.lng,
    },
    generalizationRadiusMeters: report.generalizationRadiusMeters ?? 350,
    sourceType: report.sourceType || 'COMMUNITY_REPORT',
    verificationStatus: report.verificationStatus,
    resolutionStatus: freshnessMeta.effectiveResolutionStatus,
    freshness: freshnessMeta.freshness,
    freshnessLabel: freshnessMeta.freshnessLabel,
    isActiveAdvisory: freshnessMeta.isActiveAdvisory,
    corroborationCount: report.corroborationCount ?? 1,
    complaintWorkflow: report.complaintWorkflow,
    isSyntheticDemo: Boolean(report.isSyntheticDemo),
    isOwnReport: Boolean(
      viewerUserId &&
        report.reporterUserId &&
        String(viewerUserId) === String(report.reporterUserId),
    ),
    reportedAt: report.reportedAt,
    expiresAt: report.expiresAt,
    lastVerifiedAt: report.lastVerifiedAt || null,
    resolvedAt: report.resolvedAt || null,
  }
}

/**
 * Evidence-aware community safety report, local complaint workflow, moderation,
 * and generalized advisory service.
 */
export function createHazardReportService({
  hazardStore,
  nowProvider = () => new Date(),
}) {
  return {
    getCategoryCatalog() {
      return Object.values(CATEGORY_METADATA)
    },

    async submitReport({
      userId,
      category,
      areaLabel,
      description,
      latitude,
      longitude,
      recordInfrastructureComplaint = false,
    }) {
      const normalizedCategory = String(category || '').trim()
      if (!HAZARD_CATEGORIES.includes(normalizedCategory)) {
        throw badRequest(
          'INVALID_CATEGORY',
          `Unsupported hazard category. Choose one of: ${HAZARD_CATEGORIES.join(', ')}.`,
        )
      }

      const cleanedArea = String(areaLabel || '')
        .trim()
        .replace(/\s+/g, ' ')
      if (cleanedArea.length < 2 || cleanedArea.length > 140) {
        throw badRequest(
          'INVALID_AREA_LABEL',
          'Provide a general street or neighborhood name between 2 and 140 characters.',
        )
      }

      const cleanedDescription = String(description || '')
        .trim()
        .replace(/\s+/g, ' ')
      if (cleanedDescription.length < 10 || cleanedDescription.length > 500) {
        throw badRequest(
          'INVALID_DESCRIPTION',
          'Description must be between 10 and 500 characters.',
        )
      }

      assertNoPrivateIdentifiers(cleanedArea, 'Area name')
      assertNoPrivateIdentifiers(cleanedDescription, 'Description')

      const generalized = generalizeCoordinates(latitude, longitude)
      const now = nowProvider()

      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)
      const recentCount = await hazardStore.countUserRecentReports({
        reporterUserId: userId,
        since: oneHourAgo,
      })
      if (recentCount >= USER_HOURLY_REPORT_LIMIT) {
        throw tooManyRequests(
          'REPORT_ABUSE_LIMIT',
          'You have submitted the maximum hourly community reports. Please wait before submitting another.',
        )
      }

      // Check for active report of same category in same generalized grid bucket
      const existingActive = await hazardStore.findActiveDuplicateReport({
        category: normalizedCategory,
        locationBucket: generalized.locationBucket,
        now,
      })

      if (existingActive) {
        const uidStr = String(userId)
        const alreadyReported =
          existingActive.reporterUserId === uidStr ||
          existingActive.corroboratingUserIds.includes(uidStr)

        if (alreadyReported) {
          throw conflict(
            'DUPLICATE_REPORT_ALREADY_SUBMITTED',
            'You already reported or corroborated this category in this neighborhood area.',
          )
        }

        // Different authenticated user corroborating: merge cleanly WITHOUT auto-verifying!
        const updated = await hazardStore.addCorroborationToReport({
          reportId: existingActive.id,
          userId,
        })

        await hazardStore.appendModerationLog({
          reportId: existingActive.id,
          moderatorUserId: userId,
          actorType: 'USER',
          action: 'CORROBORATED',
          previousVerificationStatus: existingActive.verificationStatus,
          newVerificationStatus: updated.verificationStatus,
          previousResolutionStatus: existingActive.resolutionStatus,
          newResolutionStatus: updated.resolutionStatus,
          note: `Additional community corroboration recorded (total ${updated.corroborationCount}). Remains ${updated.verificationStatus} until moderator review.`,
          actedAt: now,
        })

        return {
          statusCode: 200,
          duplicateDetected: true,
          mergedIntoReportId: existingActive.id,
          report: toPublicSafetyReport(updated, userId, now),
          message:
            'A matching active report already exists in this area. Your corroboration has been added while moderator verification remains required.',
        }
      }

      const catMeta = CATEGORY_METADATA[normalizedCategory]
      const expiresAt = new Date(
        now.getTime() + catMeta.defaultExpiryHours * 60 * 60 * 1000,
      )

      const enrollComplaint =
        catMeta.supportsComplaintWorkflow &&
        (normalizedCategory === 'broken_streetlight' ||
          Boolean(recordInfrastructureComplaint))

      const complaintWorkflow = enrollComplaint
        ? {
            isComplaint: true,
            complaintReferenceCode: buildComplaintReferenceCode(
              normalizedCategory,
              now,
            ),
            complaintStatus: 'RECORDED_LOCALLY',
            officialChannelGuidance: catMeta.officialGuidance,
            dispatchedToAuthority: false,
          }
        : {
            isComplaint: false,
            complaintReferenceCode: null,
            complaintStatus: 'NONE',
            officialChannelGuidance: catMeta.officialGuidance || '',
            dispatchedToAuthority: false,
          }

      const created = await hazardStore.createSafetyReport({
        category: normalizedCategory,
        areaLabel: cleanedArea,
        description: cleanedDescription,
        generalizedLocation: {
          lat: generalized.lat,
          lng: generalized.lng,
        },
        generalizationRadiusMeters: generalized.generalizationRadiusMeters,
        locationBucket: generalized.locationBucket,
        sourceType: 'COMMUNITY_REPORT',
        reporterUserId: userId,
        verificationStatus: 'PENDING_VERIFICATION',
        resolutionStatus: 'OPEN',
        corroborationCount: 1,
        corroboratingUserIds: [String(userId)],
        complaintWorkflow,
        reportedAt: now,
        expiresAt,
      })

      await hazardStore.appendModerationLog({
        reportId: created.id,
        moderatorUserId: userId,
        actorType: 'USER',
        action: 'CREATED',
        previousVerificationStatus: null,
        newVerificationStatus: 'PENDING_VERIFICATION',
        previousResolutionStatus: null,
        newResolutionStatus: 'OPEN',
        note: enrollComplaint
          ? `Report submitted with local complaint record ${complaintWorkflow.complaintReferenceCode}.`
          : 'Community report submitted for moderator review.',
        actedAt: now,
      })

      return {
        statusCode: 201,
        duplicateDetected: false,
        mergedIntoReportId: null,
        report: toPublicSafetyReport(created, userId, now),
        message: enrollComplaint
          ? `Report saved (${complaintWorkflow.complaintReferenceCode}). Not sent automatically to municipal authorities.`
          : 'Report submitted with Pending verification status.',
      }
    },

    async listReports({
      viewerUserId,
      category,
      verificationStatus,
      resolutionStatus,
      includeExpired = true,
      bounds,
      center,
      radiusMeters,
      limit = 60,
    } = {}) {
      if (category && !HAZARD_CATEGORIES.includes(category)) {
        throw badRequest('INVALID_CATEGORY', 'Unsupported hazard category.')
      }
      if (
        verificationStatus &&
        !VERIFICATION_STATUSES.includes(verificationStatus)
      ) {
        throw badRequest(
          'INVALID_VERIFICATION_STATUS',
          'Unsupported verification status filter.',
        )
      }
      if (resolutionStatus && !RESOLUTION_STATUSES.includes(resolutionStatus)) {
        throw badRequest(
          'INVALID_RESOLUTION_STATUS',
          'Unsupported resolution status filter.',
        )
      }

      const now = nowProvider()
      const clampedLimit = Math.min(100, Math.max(1, Number(limit) || 60))

      const rawReports = await hazardStore.listSafetyReports({
        category,
        verificationStatus,
        resolutionStatus,
        includeExpired,
        bounds,
        center,
        radiusMeters,
        limit: clampedLimit,
        now,
      })

      const reports = rawReports.map((doc) =>
        toPublicSafetyReport(doc, viewerUserId, now),
      )

      const counts = {
        total: reports.length,
        verifiedActive: reports.filter(
          (r) =>
            r.verificationStatus === 'VERIFIED' &&
            r.isActiveAdvisory,
        ).length,
        pendingVerification: reports.filter(
          (r) =>
            r.verificationStatus === 'PENDING_VERIFICATION' &&
            r.isActiveAdvisory,
        ).length,
        resolved: reports.filter((r) => r.resolutionStatus === 'RESOLVED')
          .length,
        expired: reports.filter((r) => r.resolutionStatus === 'EXPIRED').length,
      }

      return {
        reports,
        counts,
        privacyNotice:
          'Locations are generalized to ~350 m neighborhood grid cells and reporter identities are never disclosed.',
        dataAvailabilityNotice:
          reports.length === 0
            ? 'No community reports match these filters. Missing reports do not imply zero hazards or guaranteed road safety.'
            : 'Community submissions reflect user reports and moderator review status; SafePath AI does not verify or connect to live government crime feeds.',
      }
    },

    async getReportModerationHistory({ reportId, viewerUserId }) {
      const existing = await hazardStore.findSafetyReportById(reportId)
      if (!existing) {
        throw new AppError(
          404,
          'REPORT_NOT_FOUND',
          'The requested safety report could not be found.',
        )
      }

      const now = nowProvider()
      const history = await hazardStore.listModerationLogsForReport(reportId)
      return {
        report: toPublicSafetyReport(existing, viewerUserId, now),
        history,
      }
    },

    async moderateReport({
      reportId,
      moderatorUserId,
      action,
      note = '',
    }) {
      const existing = await hazardStore.findSafetyReportById(reportId)
      if (!existing) {
        throw new AppError(
          404,
          'REPORT_NOT_FOUND',
          'The requested safety report could not be found.',
        )
      }

      const normalizedAction = String(action || '')
        .trim()
        .toUpperCase()
      const now = nowProvider()
      const cleanedNote = String(note || '')
        .trim()
        .slice(0, 300)

      let nextVerification = existing.verificationStatus
      let nextResolution = existing.resolutionStatus
      let nextComplaintStatus = existing.complaintWorkflow?.complaintStatus
      let lastVerifiedAt = existing.lastVerifiedAt
      let resolvedAt = existing.resolvedAt
      let expiresAt = existing.expiresAt
      let canonicalLogAction = normalizedAction

      switch (normalizedAction) {
        case 'VERIFY':
        case 'VERIFIED':
          canonicalLogAction = 'VERIFIED'
          nextVerification = 'VERIFIED'
          lastVerifiedAt = now
          if (existing.complaintWorkflow?.isComplaint && nextComplaintStatus !== 'RESOLVED') {
            nextComplaintStatus = 'ACKNOWLEDGED_BY_MODERATOR'
          }
          break
        case 'REJECT':
        case 'REJECTED':
          canonicalLogAction = 'REJECTED'
          nextVerification = 'REJECTED'
          break
        case 'MARK_IN_PROGRESS':
        case 'MARKED_IN_PROGRESS':
          canonicalLogAction = 'MARKED_IN_PROGRESS'
          nextResolution = 'IN_PROGRESS'
          if (existing.verificationStatus === 'PENDING_VERIFICATION') {
            nextVerification = 'VERIFIED'
            lastVerifiedAt = now
          }
          if (existing.complaintWorkflow?.isComplaint) {
            nextComplaintStatus = 'ACKNOWLEDGED_BY_MODERATOR'
          }
          break
        case 'RESOLVED':
        case 'RESOLVE':
          canonicalLogAction = 'RESOLVED'
          nextResolution = 'RESOLVED'
          resolvedAt = now
          if (existing.complaintWorkflow?.isComplaint) {
            nextComplaintStatus = 'RESOLVED'
          }
          break
        case 'EXPIRE':
        case 'EXPIRED':
          canonicalLogAction = 'EXPIRED'
          nextResolution = 'EXPIRED'
          expiresAt = now
          break
        default:
          throw badRequest(
            'INVALID_MODERATION_ACTION',
            'Supported moderation actions: VERIFY, REJECT, MARK_IN_PROGRESS, RESOLVED, EXPIRE.',
          )
      }

      const updated = await hazardStore.updateReportModerationStatus({
        reportId,
        verificationStatus: nextVerification,
        resolutionStatus: nextResolution,
        complaintStatus: nextComplaintStatus,
        lastVerifiedAt,
        resolvedAt,
        expiresAt,
      })

      const log = await hazardStore.appendModerationLog({
        reportId,
        moderatorUserId,
        actorType: 'MODERATOR',
        action: canonicalLogAction,
        previousVerificationStatus: existing.verificationStatus,
        newVerificationStatus: updated.verificationStatus,
        previousResolutionStatus: existing.resolutionStatus,
        newResolutionStatus: updated.resolutionStatus,
        note: cleanedNote || `Moderator action: ${canonicalLogAction}`,
        actedAt: now,
      })

      return {
        report: toPublicSafetyReport(updated, moderatorUserId, now),
        moderationLog: log,
      }
    },

    async getExploreAdvisories({ bounds, center, radiusMeters = 2500, viewerUserId } = {}) {
      const now = nowProvider()
      const allInRegion = await hazardStore.listSafetyReports({
        includeExpired: true,
        bounds,
        center,
        radiusMeters,
        limit: 80,
        now,
      })

      const publicList = allInRegion.map((doc) =>
        toPublicSafetyReport(doc, viewerUserId, now),
      )

      const verifiedActive = publicList.filter(
        (r) =>
          r.verificationStatus === 'VERIFIED' &&
          (r.resolutionStatus === 'OPEN' || r.resolutionStatus === 'IN_PROGRESS') &&
          r.freshness !== 'EXPIRED',
      )

      const unverifiedActive = publicList.filter(
        (r) =>
          r.verificationStatus === 'PENDING_VERIFICATION' &&
          (r.resolutionStatus === 'OPEN' || r.resolutionStatus === 'IN_PROGRESS') &&
          r.freshness !== 'EXPIRED',
      )

      const outdatedOrExpiredCount = publicList.filter(
        (r) => r.freshness === 'OUTDATED' || r.freshness === 'EXPIRED',
      ).length

      return {
        verifiedActive,
        unverifiedActive,
        outdatedOrExpiredCount,
        counts: {
          verifiedActive: verifiedActive.length,
          unverifiedPending: unverifiedActive.length,
          outdatedOrExpired: outdatedOrExpiredCount,
        },
        separateFromTamorsiNotice:
          'Community advisories represent generalized (~350 m) road hazard reports and are kept separate from TAMORSI v1 route scores. Missing advisories do not mean a route is hazard-free.',
      }
    },

    /**
     * Explicit, clearly labelled synthetic dataset seeder for local evaluation
     * when no MongoDB/community records exist yet (only triggered on explicit demo call).
     */
    async seedSyntheticDemoReports({ moderatorUserId }) {
      const existing = await hazardStore.listSafetyReports({ limit: 5 })
      if (existing.length > 0) {
        return { seededCount: 0 }
      }

      const now = nowProvider()
      const demoEntries = [
        {
          category: 'broken_streetlight',
          areaLabel: 'T. Nagar Pondy Bazaar corridor (Synthetic Demo)',
          description:
            '[Synthetic Demo] Streetlight pole non-functional along pedestrian footpath section; verified for route visibility notice.',
          lat: 13.0412,
          lng: 80.2361,
          verificationStatus: 'VERIFIED',
          resolutionStatus: 'OPEN',
          hoursAgo: 4,
          sourceType: 'COMMUNITY_REPORT',
          isComplaint: true,
        },
        {
          category: 'flooding',
          areaLabel: 'Adyar Gandhi Nagar intersection (Synthetic Demo)',
          description:
            '[Synthetic Demo] Waterlogging near curb drainage during rain; pending moderator verification.',
          lat: 13.0072,
          lng: 80.2562,
          verificationStatus: 'PENDING_VERIFICATION',
          resolutionStatus: 'OPEN',
          hoursAgo: 10,
          sourceType: 'COMMUNITY_REPORT',
          isComplaint: false,
        },
        {
          category: 'damaged_road',
          areaLabel: 'Mylapore Luz Church Road area (Synthetic Demo)',
          description:
            '[Synthetic Demo] Uneven road resurfacing work reported earlier; municipal repair completed and marked resolved.',
          lat: 13.0338,
          lng: 80.2642,
          verificationStatus: 'VERIFIED',
          resolutionStatus: 'RESOLVED',
          hoursAgo: 96,
          sourceType: 'OFFICIAL_ADVISORY',
          isComplaint: true,
        },
      ]

      let seededCount = 0
      for (const item of demoEntries) {
        const gen = generalizeCoordinates(item.lat, item.lng)
        const reportedAt = new Date(now.getTime() - item.hoursAgo * 3_600_000)
        const catMeta = CATEGORY_METADATA[item.category]
        const expiresAt = new Date(
          reportedAt.getTime() + catMeta.defaultExpiryHours * 60 * 60 * 1000,
        )
        const complaintWorkflow = item.isComplaint
          ? {
              isComplaint: true,
              complaintReferenceCode: buildComplaintReferenceCode(
                item.category,
                reportedAt,
              ),
              complaintStatus:
                item.resolutionStatus === 'RESOLVED'
                  ? 'RESOLVED'
                  : 'ACKNOWLEDGED_BY_MODERATOR',
              officialChannelGuidance: catMeta.officialGuidance,
              dispatchedToAuthority: false,
            }
          : {
              isComplaint: false,
              complaintReferenceCode: null,
              complaintStatus: 'NONE',
              officialChannelGuidance: '',
              dispatchedToAuthority: false,
            }

        const created = await hazardStore.createSafetyReport({
          category: item.category,
          areaLabel: item.areaLabel,
          description: item.description,
          generalizedLocation: { lat: gen.lat, lng: gen.lng },
          generalizationRadiusMeters: gen.generalizationRadiusMeters,
          locationBucket: gen.locationBucket,
          sourceType: item.sourceType,
          reporterUserId: moderatorUserId,
          verificationStatus: item.verificationStatus,
          resolutionStatus: item.resolutionStatus,
          corroborationCount: 1,
          corroboratingUserIds: [String(moderatorUserId)],
          complaintWorkflow,
          isSyntheticDemo: true,
          reportedAt,
          expiresAt,
          lastVerifiedAt:
            item.verificationStatus === 'VERIFIED' ? reportedAt : null,
          resolvedAt: item.resolutionStatus === 'RESOLVED' ? now : null,
        })

        await hazardStore.appendModerationLog({
          reportId: created.id,
          moderatorUserId,
          actorType: 'SYSTEM',
          action: 'CREATED',
          newVerificationStatus: item.verificationStatus,
          newResolutionStatus: item.resolutionStatus,
          note: 'Clearly labelled synthetic demo record for Phase 7 evaluation.',
          actedAt: reportedAt,
        })
        seededCount += 1
      }

      return { seededCount }
    },
  }
}

export { REPORT_SOURCE_TYPES }
