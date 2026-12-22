import mongoose from 'mongoose'
import { JourneySession } from '../models/JourneySession.js'

const OPEN_STATUSES = ['ACTIVE', 'CHECK_IN_DUE', 'CHECK_IN_MISSED']

function toIso(val) {
  if (!val) return null
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function toPlainJourney(doc) {
  if (!doc) return null
  const prog = doc.lastKnownProgress || {}
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    status: doc.status,
    routeSummary: doc.routeSummary || {},
    startedAt: toIso(doc.startedAt),
    expectedArrivalAt: toIso(doc.expectedArrivalAt),
    checkInIntervalMinutes: doc.checkInIntervalMinutes,
    nextCheckInAt: toIso(doc.nextCheckInAt),
    lastCheckInConfirmedAt: toIso(doc.lastCheckInConfirmedAt),
    lastKnownProgress: {
      progressPercent: prog.progressPercent ?? 0,
      remainingDistanceMeters: prog.remainingDistanceMeters ?? null,
      remainingDurationSeconds: prog.remainingDurationSeconds ?? null,
      estimatedArrivalAt: toIso(prog.estimatedArrivalAt),
      deviationMeters: prog.deviationMeters ?? null,
      isDeviated: Boolean(prog.isDeviated),
      isDelayed: Boolean(prog.isDelayed),
      inaccurateGps: Boolean(prog.inaccurateGps),
      gpsStatus: prog.gpsStatus || 'IDLE',
      lastLocationRounded: prog.lastLocationRounded || null,
      advisoryDismissedAt: toIso(prog.advisoryDismissedAt),
      updatedAt: toIso(prog.updatedAt),
    },
    checkInHistory: (doc.checkInHistory || []).map((entry) => ({
      eventType: entry.eventType,
      note: entry.note || '',
      recordedAt: toIso(entry.recordedAt),
    })),
    trustedNotifications: (doc.trustedNotifications || []).map((item) => ({
      contactId: String(item.contactId),
      contactName: item.contactName,
      relationship: item.relationship || '',
      channel: item.channel,
      status: item.status,
      statusDetail: item.statusDetail || '',
      messagePreview: item.messagePreview || '',
      sentAt: toIso(item.sentAt),
    })),
    endedAt: toIso(doc.endedAt),
    retentionExpiresAt: toIso(doc.retentionExpiresAt),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  }
}

export function createMongooseJourneyStore() {
  return {
    async findOpenJourneyForUser(userId, now = new Date()) {
      if (!mongoose.isValidObjectId(userId)) return null
      const doc = await JourneySession.findOne({
        userId,
        status: { $in: OPEN_STATUSES },
        retentionExpiresAt: { $gt: now },
      })
        .sort({ createdAt: -1 })
        .lean()
      return toPlainJourney(doc)
    },

    async findJourneyByIdForUser(journeyId, userId) {
      if (
        !mongoose.isValidObjectId(journeyId) ||
        !mongoose.isValidObjectId(userId)
      ) {
        return null
      }
      const doc = await JourneySession.findOne({
        _id: journeyId,
        userId,
      }).lean()
      return toPlainJourney(doc)
    },

    async listRecentJourneysForUser(
      userId,
      { limit = 5, now = new Date() } = {},
    ) {
      if (!mongoose.isValidObjectId(userId)) return []
      const docs = await JourneySession.find({
        userId,
        retentionExpiresAt: { $gt: now },
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
      return docs.map(toPlainJourney)
    },

    async createJourney(data) {
      const created = await JourneySession.create({
        userId: data.userId,
        status: data.status || 'ACTIVE',
        routeSummary: data.routeSummary,
        startedAt: data.startedAt,
        expectedArrivalAt: data.expectedArrivalAt,
        checkInIntervalMinutes: data.checkInIntervalMinutes,
        nextCheckInAt: data.nextCheckInAt,
        lastCheckInConfirmedAt: data.lastCheckInConfirmedAt || null,
        lastKnownProgress: data.lastKnownProgress || {},
        checkInHistory: data.checkInHistory || [],
        trustedNotifications: data.trustedNotifications || [],
        endedAt: data.endedAt || null,
        retentionExpiresAt: data.retentionExpiresAt,
      })
      return toPlainJourney(created.toObject())
    },

    async updateJourneyForUser({
      journeyId,
      userId,
      updates,
      pushCheckInEntry = null,
      pushTrustedNotification = null,
    }) {
      if (
        !mongoose.isValidObjectId(journeyId) ||
        !mongoose.isValidObjectId(userId)
      ) {
        return null
      }

      const updateOp = {}
      if (updates && Object.keys(updates).length > 0) {
        updateOp.$set = updates
      }

      const pushSpec = {}
      if (pushCheckInEntry) {
        pushSpec.checkInHistory = {
          $each: [pushCheckInEntry],
          $slice: -25,
        }
      }
      if (pushTrustedNotification) {
        pushSpec.trustedNotifications = {
          $each: [pushTrustedNotification],
          $slice: -20,
        }
      }
      if (Object.keys(pushSpec).length > 0) {
        updateOp.$push = pushSpec
      }

      const doc = await JourneySession.findOneAndUpdate(
        { _id: journeyId, userId },
        updateOp,
        { returnDocument: 'after' },
      ).lean()
      return toPlainJourney(doc)
    },
  }
}
