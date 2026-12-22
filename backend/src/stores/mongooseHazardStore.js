import mongoose from 'mongoose'
import { ReportModerationLog } from '../models/ReportModerationLog.js'
import { SafetyReport } from '../models/SafetyReport.js'

function toPlainReport(doc) {
  if (!doc) return null
  const coords = doc.generalizedLocation?.coordinates || [0, 0]
  return {
    id: String(doc._id),
    category: doc.category,
    areaLabel: doc.areaLabel,
    description: doc.description,
    generalizedLocation: {
      lat: Number(coords[1]),
      lng: Number(coords[0]),
    },
    generalizationRadiusMeters: doc.generalizationRadiusMeters ?? 350,
    locationBucket: doc.locationBucket,
    sourceType: doc.sourceType,
    reporterUserId: doc.reporterUserId ? String(doc.reporterUserId) : null,
    verificationStatus: doc.verificationStatus,
    resolutionStatus: doc.resolutionStatus,
    corroborationCount: doc.corroborationCount ?? 1,
    corroboratingUserIds: Array.isArray(doc.corroboratingUserIds)
      ? doc.corroboratingUserIds.map(String)
      : [],
    complaintWorkflow: doc.complaintWorkflow
      ? {
          isComplaint: Boolean(doc.complaintWorkflow.isComplaint),
          complaintReferenceCode:
            doc.complaintWorkflow.complaintReferenceCode || null,
          complaintStatus: doc.complaintWorkflow.complaintStatus || 'NONE',
          officialChannelGuidance:
            doc.complaintWorkflow.officialChannelGuidance || '',
          dispatchedToAuthority: Boolean(
            doc.complaintWorkflow.dispatchedToAuthority,
          ),
        }
      : {
          isComplaint: false,
          complaintReferenceCode: null,
          complaintStatus: 'NONE',
          officialChannelGuidance: '',
          dispatchedToAuthority: false,
        },
    isSyntheticDemo: Boolean(doc.isSyntheticDemo),
    reportedAt: doc.reportedAt,
    expiresAt: doc.expiresAt,
    lastVerifiedAt: doc.lastVerifiedAt || null,
    resolvedAt: doc.resolvedAt || null,
  }
}

function toPlainModerationLog(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    reportId: String(doc.reportId),
    actorType: doc.actorType,
    action: doc.action,
    previousVerificationStatus: doc.previousVerificationStatus || null,
    newVerificationStatus: doc.newVerificationStatus || null,
    previousResolutionStatus: doc.previousResolutionStatus || null,
    newResolutionStatus: doc.newResolutionStatus || null,
    note: doc.note || '',
    actedAt: doc.actedAt,
  }
}

/**
 * Production MongoDB Atlas store backed by Mongoose SafetyReport and
 * ReportModerationLog models with 2dsphere geospatial queries.
 */
export function createMongooseHazardStore() {
  return {
    async countUserRecentReports({ reporterUserId, since }) {
      return SafetyReport.countDocuments({
        reporterUserId,
        reportedAt: { $gte: since },
      })
    },

    async findActiveDuplicateReport({ category, locationBucket, now }) {
      const doc = await SafetyReport.findOne({
        category,
        locationBucket,
        resolutionStatus: { $in: ['OPEN', 'IN_PROGRESS'] },
        verificationStatus: { $ne: 'REJECTED' },
        expiresAt: { $gt: now },
      })
        .select('+reporterUserId +corroboratingUserIds')
        .sort({ reportedAt: -1 })
        .lean()
      return toPlainReport(doc)
    },

    async createSafetyReport(reportData) {
      const created = await SafetyReport.create({
        category: reportData.category,
        areaLabel: reportData.areaLabel,
        description: reportData.description,
        generalizedLocation: {
          type: 'Point',
          coordinates: [
            reportData.generalizedLocation.lng,
            reportData.generalizedLocation.lat,
          ],
        },
        generalizationRadiusMeters: reportData.generalizationRadiusMeters ?? 350,
        locationBucket: reportData.locationBucket,
        sourceType: reportData.sourceType || 'COMMUNITY_REPORT',
        reporterUserId: reportData.reporterUserId,
        verificationStatus:
          reportData.verificationStatus || 'PENDING_VERIFICATION',
        resolutionStatus: reportData.resolutionStatus || 'OPEN',
        corroborationCount: reportData.corroborationCount ?? 1,
        corroboratingUserIds: reportData.corroboratingUserIds || [
          String(reportData.reporterUserId),
        ],
        complaintWorkflow: reportData.complaintWorkflow,
        isSyntheticDemo: Boolean(reportData.isSyntheticDemo),
        reportedAt: reportData.reportedAt,
        expiresAt: reportData.expiresAt,
        lastVerifiedAt: reportData.lastVerifiedAt || null,
        resolvedAt: reportData.resolvedAt || null,
      })

      return toPlainReport(created.toObject())
    },

    async addCorroborationToReport({ reportId, userId }) {
      if (!mongoose.isValidObjectId(reportId)) return null
      const doc = await SafetyReport.findByIdAndUpdate(
        reportId,
        {
          $inc: { corroborationCount: 1 },
          $addToSet: { corroboratingUserIds: String(userId) },
        },
        { returnDocument: 'after' },
      )
        .select('+reporterUserId +corroboratingUserIds')
        .lean()
      return toPlainReport(doc)
    },

    async findSafetyReportById(reportId) {
      if (!mongoose.isValidObjectId(reportId)) return null
      const doc = await SafetyReport.findById(reportId)
        .select('+reporterUserId +corroboratingUserIds')
        .lean()
      return toPlainReport(doc)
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
      const query = {}

      if (category) query.category = category
      if (verificationStatus) query.verificationStatus = verificationStatus
      if (resolutionStatus) {
        if (resolutionStatus === 'EXPIRED') {
          query.$or = [
            { resolutionStatus: 'EXPIRED' },
            {
              resolutionStatus: { $in: ['OPEN', 'IN_PROGRESS'] },
              expiresAt: { $lte: now },
            },
          ]
        } else if (
          resolutionStatus === 'OPEN' ||
          resolutionStatus === 'IN_PROGRESS'
        ) {
          query.resolutionStatus = resolutionStatus
          query.expiresAt = { $gt: now }
        } else {
          query.resolutionStatus = resolutionStatus
        }
      } else if (!includeExpired) {
        query.resolutionStatus = { $ne: 'EXPIRED' }
        query.expiresAt = { $gt: now }
      }

      if (bounds) {
        query.generalizedLocation = {
          $geoWithin: {
            $box: [
              [bounds.west, bounds.south],
              [bounds.east, bounds.north],
            ],
          },
        }
      } else if (center && radiusMeters) {
        query.generalizedLocation = {
          $geoWithin: {
            $centerSphere: [[center.lng, center.lat], radiusMeters / 6371000],
          },
        }
      }

      const docs = await SafetyReport.find(query)
        .select('+reporterUserId')
        .sort({ reportedAt: -1 })
        .limit(limit)
        .lean()

      return docs.map(toPlainReport)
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
      if (!mongoose.isValidObjectId(reportId)) return null
      const updates = {}
      if (verificationStatus !== undefined) {
        updates.verificationStatus = verificationStatus
      }
      if (resolutionStatus !== undefined) {
        updates.resolutionStatus = resolutionStatus
      }
      if (complaintStatus !== undefined) {
        updates['complaintWorkflow.complaintStatus'] = complaintStatus
      }
      if (lastVerifiedAt !== undefined) {
        updates.lastVerifiedAt = lastVerifiedAt
      }
      if (resolvedAt !== undefined) {
        updates.resolvedAt = resolvedAt
      }
      if (expiresAt !== undefined) {
        updates.expiresAt = expiresAt
      }

      const doc = await SafetyReport.findByIdAndUpdate(
        reportId,
        { $set: updates },
        { returnDocument: 'after' },
      )
        .select('+reporterUserId +corroboratingUserIds')
        .lean()
      return toPlainReport(doc)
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
      const doc = await ReportModerationLog.create({
        reportId,
        moderatorUserId,
        actorType,
        action,
        previousVerificationStatus,
        newVerificationStatus,
        previousResolutionStatus,
        newResolutionStatus,
        note,
        actedAt,
      })
      return toPlainModerationLog(doc.toObject())
    },

    async listModerationLogsForReport(reportId) {
      if (!mongoose.isValidObjectId(reportId)) return []
      const docs = await ReportModerationLog.find({ reportId })
        .sort({ actedAt: -1 })
        .limit(50)
        .lean()
      return docs.map(toPlainModerationLog)
    },
  }
}
