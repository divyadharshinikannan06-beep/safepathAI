import crypto from 'node:crypto'

const OPEN_STATUSES = new Set(['ACTIVE', 'CHECK_IN_DUE', 'CHECK_IN_MISSED'])

function createId() {
  return crypto.randomBytes(12).toString('hex')
}

function clone(obj) {
  return structuredClone(obj)
}

function normalizeDates(data) {
  const out = { ...data }
  const dateFields = [
    'startedAt',
    'expectedArrivalAt',
    'nextCheckInAt',
    'lastCheckInConfirmedAt',
    'endedAt',
    'retentionExpiresAt',
  ]
  for (const field of dateFields) {
    if (out[field] instanceof Date) {
      out[field] = out[field].toISOString()
    }
  }
  if (out.lastKnownProgress?.estimatedArrivalAt instanceof Date) {
    out.lastKnownProgress = {
      ...out.lastKnownProgress,
      estimatedArrivalAt:
        out.lastKnownProgress.estimatedArrivalAt.toISOString(),
    }
  }
  if (out.lastKnownProgress?.updatedAt instanceof Date) {
    out.lastKnownProgress = {
      ...out.lastKnownProgress,
      updatedAt: out.lastKnownProgress.updatedAt.toISOString(),
    }
  }
  if (out.lastKnownProgress?.advisoryDismissedAt instanceof Date) {
    out.lastKnownProgress = {
      ...out.lastKnownProgress,
      advisoryDismissedAt:
        out.lastKnownProgress.advisoryDismissedAt.toISOString(),
    }
  }
  return out
}

export function createMemoryJourneyStore() {
  const journeys = new Map()

  return {
    async findOpenJourneyForUser(userId, now = new Date()) {
      const uid = String(userId)
      const nowMs = now.getTime()
      const matches = Array.from(journeys.values())
        .filter(
          (j) =>
            j.userId === uid &&
            OPEN_STATUSES.has(j.status) &&
            new Date(j.retentionExpiresAt).getTime() > nowMs,
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      return matches[0] ? clone(matches[0]) : null
    },

    async findJourneyByIdForUser(journeyId, userId) {
      const j = journeys.get(String(journeyId))
      if (!j || j.userId !== String(userId)) return null
      return clone(j)
    },

    async listRecentJourneysForUser(userId, { limit = 5, now = new Date() } = {}) {
      const uid = String(userId)
      const nowMs = now.getTime()
      return Array.from(journeys.values())
        .filter(
          (j) =>
            j.userId === uid &&
            new Date(j.retentionExpiresAt).getTime() > nowMs,
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit)
        .map(clone)
    },

    async createJourney(data) {
      const id = createId()
      const nowIso = (data.createdAt || new Date()).toISOString()
      const normalized = normalizeDates(data)
      const record = {
        id,
        userId: String(data.userId),
        status: normalized.status || 'ACTIVE',
        routeSummary: clone(normalized.routeSummary),
        startedAt: normalized.startedAt || nowIso,
        expectedArrivalAt: normalized.expectedArrivalAt,
        checkInIntervalMinutes: normalized.checkInIntervalMinutes,
        nextCheckInAt: normalized.nextCheckInAt,
        lastCheckInConfirmedAt: null,
        lastKnownProgress: clone(normalized.lastKnownProgress || {}),
        checkInHistory: clone(normalized.checkInHistory || []),
        trustedNotifications: clone(normalized.trustedNotifications || []),
        endedAt: null,
        retentionExpiresAt: normalized.retentionExpiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      journeys.set(id, record)
      return clone(record)
    },

    async updateJourneyForUser({
      journeyId,
      userId,
      updates,
      pushCheckInEntry = null,
      pushTrustedNotification = null,
      now = new Date(),
    }) {
      const existing = journeys.get(String(journeyId))
      if (!existing || existing.userId !== String(userId)) return null

      const normalizedUpdates = normalizeDates(updates || {})
      const nextHistory = pushCheckInEntry
        ? [
            ...existing.checkInHistory,
            {
              ...pushCheckInEntry,
              recordedAt:
                pushCheckInEntry.recordedAt instanceof Date
                  ? pushCheckInEntry.recordedAt.toISOString()
                  : pushCheckInEntry.recordedAt || now.toISOString(),
            },
          ].slice(-25)
        : existing.checkInHistory

      const nextNotifications = pushTrustedNotification
        ? [
            ...existing.trustedNotifications,
            {
              ...pushTrustedNotification,
              sentAt:
                pushTrustedNotification.sentAt instanceof Date
                  ? pushTrustedNotification.sentAt.toISOString()
                  : pushTrustedNotification.sentAt || now.toISOString(),
            },
          ].slice(-20)
        : existing.trustedNotifications

      const next = {
        ...existing,
        ...normalizedUpdates,
        checkInHistory: nextHistory,
        trustedNotifications: nextNotifications,
        updatedAt: now.toISOString(),
      }
      journeys.set(existing.id, next)
      return clone(next)
    },
  }
}
