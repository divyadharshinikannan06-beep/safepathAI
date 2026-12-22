import crypto from 'node:crypto'
import { haversineMeters } from '../services/routeAnalysis/geoGeometry.js'

/**
 * In-memory HazardStore matching the MongooseHazardStore contract
 * for isolated tests and local verification without MongoDB Atlas.
 */
export function createMemoryHazardStore() {
  const reportsById = new Map()
  const logsByReportId = new Map()

  const cloneReport = (report) =>
    report
      ? {
          ...report,
          generalizedLocation: { ...report.generalizedLocation },
          corroboratingUserIds: [...(report.corroboratingUserIds || [])],
          complaintWorkflow: { ...(report.complaintWorkflow || {}) },
        }
      : null

  return {
    async countUserRecentReports({ reporterUserId, since }) {
      const uid = String(reporterUserId)
      let count = 0
      for (const report of reportsById.values()) {
        if (report.reporterUserId === uid && report.reportedAt >= since) {
          count += 1
        }
      }
      return count
    },

    async findActiveDuplicateReport({ category, locationBucket, now }) {
      const candidates = []
      for (const report of reportsById.values()) {
        if (
          report.category === category &&
          report.locationBucket === locationBucket &&
          (report.resolutionStatus === 'OPEN' ||
            report.resolutionStatus === 'IN_PROGRESS') &&
          report.verificationStatus !== 'REJECTED' &&
          report.expiresAt > now
        ) {
          candidates.push(report)
        }
      }
      candidates.sort((a, b) => b.reportedAt - a.reportedAt)
      return cloneReport(candidates[0] || null)
    },

    async createSafetyReport(reportData) {
      const id = crypto.randomUUID()
      const record = {
        id,
        category: reportData.category,
        areaLabel: reportData.areaLabel,
        description: reportData.description,
        generalizedLocation: {
          lat: reportData.generalizedLocation.lat,
          lng: reportData.generalizedLocation.lng,
        },
        generalizationRadiusMeters: reportData.generalizationRadiusMeters ?? 350,
        locationBucket: reportData.locationBucket,
        sourceType: reportData.sourceType || 'COMMUNITY_REPORT',
        reporterUserId: String(reportData.reporterUserId),
        verificationStatus:
          reportData.verificationStatus || 'PENDING_VERIFICATION',
        resolutionStatus: reportData.resolutionStatus || 'OPEN',
        corroborationCount: reportData.corroborationCount ?? 1,
        corroboratingUserIds: (
          reportData.corroboratingUserIds || [String(reportData.reporterUserId)]
        ).map(String),
        complaintWorkflow: { ...(reportData.complaintWorkflow || {}) },
        isSyntheticDemo: Boolean(reportData.isSyntheticDemo),
        reportedAt: new Date(reportData.reportedAt),
        expiresAt: new Date(reportData.expiresAt),
        lastVerifiedAt: reportData.lastVerifiedAt || null,
        resolvedAt: reportData.resolvedAt || null,
      }
      reportsById.set(id, record)
      return cloneReport(record)
    },

    async addCorroborationToReport({ reportId, userId }) {
      const report = reportsById.get(String(reportId))
      if (!report) return null
      const uid = String(userId)
      if (!report.corroboratingUserIds.includes(uid)) {
        report.corroboratingUserIds.push(uid)
      }
      report.corroborationCount += 1
      return cloneReport(report)
    },

    async findSafetyReportById(reportId) {
      return cloneReport(reportsById.get(String(reportId)) || null)
    },

    async listSafetyReports({
      category,
      verificationStatus,
      resolutionStatus,
      includeExpired = true,
      bounds,
      center,
      radiusMeters,
      limit = 60,
      now = new Date(),
    } = {}) {
      const items = []
      for (const report of reportsById.values()) {
        if (category && report.category !== category) continue
        if (
          verificationStatus &&
          report.verificationStatus !== verificationStatus
        ) {
          continue
        }

        const effectiveExpired =
          report.resolutionStatus === 'EXPIRED' || report.expiresAt <= now

        if (resolutionStatus) {
          if (resolutionStatus === 'EXPIRED') {
            if (!effectiveExpired) continue
          } else if (
            resolutionStatus === 'OPEN' ||
            resolutionStatus === 'IN_PROGRESS'
          ) {
            if (report.resolutionStatus !== resolutionStatus || effectiveExpired) {
              continue
            }
          } else if (report.resolutionStatus !== resolutionStatus) {
            continue
          }
        } else if (!includeExpired && effectiveExpired) {
          continue
        }

        const { lat, lng } = report.generalizedLocation
        if (bounds) {
          if (
            lat < bounds.south ||
            lat > bounds.north ||
            lng < bounds.west ||
            lng > bounds.east
          ) {
            continue
          }
        } else if (center && radiusMeters) {
          if (haversineMeters(center, { lat, lng }) > radiusMeters) {
            continue
          }
        }

        items.push(cloneReport(report))
      }

      items.sort((a, b) => b.reportedAt - a.reportedAt)
      return items.slice(0, limit)
    },

    async updateReportModerationStatus({
      reportId,
      verificationStatus,
      resolutionStatus,
      complaintStatus,
      lastVerifiedAt,
      resolvedAt,
      expiresAt,
    }) {
      const report = reportsById.get(String(reportId))
      if (!report) return null
      if (verificationStatus !== undefined) {
        report.verificationStatus = verificationStatus
      }
      if (resolutionStatus !== undefined) {
        report.resolutionStatus = resolutionStatus
      }
      if (complaintStatus !== undefined) {
        report.complaintWorkflow.complaintStatus = complaintStatus
      }
      if (lastVerifiedAt !== undefined) {
        report.lastVerifiedAt = lastVerifiedAt
      }
      if (resolvedAt !== undefined) {
        report.resolvedAt = resolvedAt
      }
      if (expiresAt !== undefined) {
        report.expiresAt = expiresAt
      }
      return cloneReport(report)
    },

    async appendModerationLog({
      reportId,
      moderatorUserId = null,
      actorType = 'USER',
      action,
      previousVerificationStatus = null,
      newVerificationStatus = null,
      previousResolutionStatus = null,
      newResolutionStatus = null,
      note = '',
      actedAt = new Date(),
    }) {
      const rid = String(reportId)
      const log = {
        id: crypto.randomUUID(),
        reportId: rid,
        moderatorUserId: moderatorUserId ? String(moderatorUserId) : null,
        actorType,
        action,
        previousVerificationStatus,
        newVerificationStatus,
        previousResolutionStatus,
        newResolutionStatus,
        note,
        actedAt: new Date(actedAt),
      }
      const list = logsByReportId.get(rid) || []
      list.push(log)
      logsByReportId.set(rid, list)
      const safe = { ...log }
      delete safe.moderatorUserId
      return safe
    },

    async listModerationLogsForReport(reportId) {
      const list = logsByReportId.get(String(reportId)) || []
      return [...list]
        .sort((a, b) => b.actedAt - a.actedAt)
        .map((item) => {
          const safe = { ...item }
          delete safe.moderatorUserId
          return safe
        })
    },
  }
}
