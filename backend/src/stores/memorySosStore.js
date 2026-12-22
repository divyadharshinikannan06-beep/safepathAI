import crypto from 'node:crypto'

function createId() {
  return crypto.randomBytes(12).toString('hex')
}

function clone(obj) {
  return structuredClone(obj)
}

export function createMemorySosStore() {
  const contacts = new Map()
  const events = new Map()

  return {
    async listTrustedContactsForUser(userId) {
      const uid = String(userId)
      return Array.from(contacts.values())
        .filter((c) => c.userId === uid)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .map(clone)
    },

    async countTrustedContactsForUser(userId) {
      const uid = String(userId)
      let count = 0
      for (const c of contacts.values()) {
        if (c.userId === uid) count += 1
      }
      return count
    },

    async findTrustedContactByIdForUser(contactId, userId) {
      const c = contacts.get(String(contactId))
      if (!c || c.userId !== String(userId)) return null
      return clone(c)
    },

    async findTrustedContactByPhoneForUser(phoneNormalized, userId) {
      const uid = String(userId)
      for (const c of contacts.values()) {
        if (c.userId === uid && c.phoneNormalized === phoneNormalized) {
          return clone(c)
        }
      }
      return null
    },

    async createTrustedContact({
      userId,
      name,
      relationship,
      phone,
      phoneNormalized,
      email = '',
      now = new Date(),
    }) {
      const id = createId()
      const record = {
        id,
        userId: String(userId),
        name,
        relationship,
        phone,
        phoneNormalized,
        email,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      }
      contacts.set(id, record)
      return clone(record)
    },

    async updateTrustedContactForUser({
      contactId,
      userId,
      name,
      relationship,
      phone,
      phoneNormalized,
      email = '',
      now = new Date(),
    }) {
      const existing = contacts.get(String(contactId))
      if (!existing || existing.userId !== String(userId)) return null

      const updated = {
        ...existing,
        name,
        relationship,
        phone,
        phoneNormalized,
        email,
        updatedAt: now.toISOString(),
      }
      contacts.set(existing.id, updated)
      return clone(updated)
    },

    async deleteTrustedContactForUser(contactId, userId) {
      const existing = contacts.get(String(contactId))
      if (!existing || existing.userId !== String(userId)) return false
      contacts.delete(existing.id)
      return true
    },

    async createSosEvent(eventData) {
      const id = createId()
      const nowIso = (eventData.createdAt || new Date()).toISOString()
      const record = {
        id,
        userId: String(eventData.userId),
        status: eventData.status || 'PREPARED',
        idempotencyKey: eventData.idempotencyKey || null,
        emergencyMessage: eventData.emergencyMessage,
        locationShared: Boolean(eventData.locationShared),
        locationSnapshot: eventData.locationSnapshot
          ? clone(eventData.locationSnapshot)
          : null,
        recipientNotifications: clone(eventData.recipientNotifications || []),
        confirmedAt: eventData.confirmedAt
          ? eventData.confirmedAt.toISOString()
          : null,
        cancelledAt: null,
        acknowledgedAt: null,
        acknowledgementNote: '',
        retentionExpiresAt: eventData.retentionExpiresAt.toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      events.set(id, record)
      return clone(record)
    },

    async findSosEventByIdForUser(eventId, userId) {
      const ev = events.get(String(eventId))
      if (!ev || ev.userId !== String(userId)) return null
      return clone(ev)
    },

    async findRecentDuplicateSosEvent({
      userId,
      idempotencyKey,
      since,
    }) {
      const uid = String(userId)
      const sinceMs = since.getTime()
      for (const ev of events.values()) {
        if (ev.userId !== uid || ev.status === 'CANCELLED') continue
        if (
          idempotencyKey &&
          ev.idempotencyKey &&
          ev.idempotencyKey === idempotencyKey
        ) {
          return clone(ev)
        }
        if (
          ev.status === 'ACTIVE' &&
          ev.confirmedAt &&
          new Date(ev.confirmedAt).getTime() >= sinceMs
        ) {
          return clone(ev)
        }
      }
      return null
    },

    async listRecentSosEventsForUser(userId, { limit = 10, now = new Date() } = {}) {
      const uid = String(userId)
      const nowMs = now.getTime()
      return Array.from(events.values())
        .filter(
          (ev) =>
            ev.userId === uid &&
            new Date(ev.retentionExpiresAt).getTime() > nowMs,
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, limit)
        .map(clone)
    },

    async updateSosEventForUser({ eventId, userId, updates, now = new Date() }) {
      const existing = events.get(String(eventId))
      if (!existing || existing.userId !== String(userId)) return null

      const next = {
        ...existing,
        ...updates,
        confirmedAt:
          updates.confirmedAt instanceof Date
            ? updates.confirmedAt.toISOString()
            : updates.confirmedAt !== undefined
              ? updates.confirmedAt
              : existing.confirmedAt,
        cancelledAt:
          updates.cancelledAt instanceof Date
            ? updates.cancelledAt.toISOString()
            : updates.cancelledAt !== undefined
              ? updates.cancelledAt
              : existing.cancelledAt,
        acknowledgedAt:
          updates.acknowledgedAt instanceof Date
            ? updates.acknowledgedAt.toISOString()
            : updates.acknowledgedAt !== undefined
              ? updates.acknowledgedAt
              : existing.acknowledgedAt,
        updatedAt: now.toISOString(),
      }
      events.set(existing.id, next)
      return clone(next)
    },
  }
}
