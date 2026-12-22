import mongoose from 'mongoose'
import { SosEvent } from '../models/SosEvent.js'
import { TrustedContact } from '../models/TrustedContact.js'

function toPlainContact(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    name: doc.name,
    relationship: doc.relationship,
    phone: doc.phone,
    phoneNormalized: doc.phoneNormalized,
    email: doc.email || '',
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  }
}

function toPlainSosEvent(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    status: doc.status,
    idempotencyKey: doc.idempotencyKey || null,
    emergencyMessage: doc.emergencyMessage,
    locationShared: Boolean(doc.locationShared),
    locationSnapshot: doc.locationSnapshot || null,
    recipientNotifications: (doc.recipientNotifications || []).map((n) => ({
      contactId: String(n.contactId),
      contactName: n.contactName,
      relationship: n.relationship || '',
      phoneMasked: n.phoneMasked || '',
      emailMasked: n.emailMasked || '',
      channel: n.channel,
      status: n.status,
      statusDetail: n.statusDetail || '',
      providerMessageId: n.providerMessageId || null,
      updatedAt: n.updatedAt ? new Date(n.updatedAt).toISOString() : null,
    })),
    confirmedAt: doc.confirmedAt
      ? new Date(doc.confirmedAt).toISOString()
      : null,
    cancelledAt: doc.cancelledAt
      ? new Date(doc.cancelledAt).toISOString()
      : null,
    acknowledgedAt: doc.acknowledgedAt
      ? new Date(doc.acknowledgedAt).toISOString()
      : null,
    acknowledgementNote: doc.acknowledgementNote || '',
    retentionExpiresAt: doc.retentionExpiresAt
      ? new Date(doc.retentionExpiresAt).toISOString()
      : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  }
}

export function createMongooseSosStore() {
  return {
    async listTrustedContactsForUser(userId) {
      if (!mongoose.isValidObjectId(userId)) return []
      const docs = await TrustedContact.find({ userId })
        .sort({ createdAt: 1 })
        .lean()
      return docs.map(toPlainContact)
    },

    async countTrustedContactsForUser(userId) {
      if (!mongoose.isValidObjectId(userId)) return 0
      return TrustedContact.countDocuments({ userId })
    },

    async findTrustedContactByIdForUser(contactId, userId) {
      if (!mongoose.isValidObjectId(contactId) || !mongoose.isValidObjectId(userId)) {
        return null
      }
      const doc = await TrustedContact.findOne({ _id: contactId, userId }).lean()
      return toPlainContact(doc)
    },

    async findTrustedContactByPhoneForUser(phoneNormalized, userId) {
      if (!mongoose.isValidObjectId(userId)) return null
      const doc = await TrustedContact.findOne({
        userId,
        phoneNormalized,
      }).lean()
      return toPlainContact(doc)
    },

    async createTrustedContact({
      userId,
      name,
      relationship,
      phone,
      phoneNormalized,
      email = '',
    }) {
      const created = await TrustedContact.create({
        userId,
        name,
        relationship,
        phone,
        phoneNormalized,
        email,
      })
      return toPlainContact(created.toObject())
    },

    async updateTrustedContactForUser({
      contactId,
      userId,
      name,
      relationship,
      phone,
      phoneNormalized,
      email = '',
    }) {
      if (!mongoose.isValidObjectId(contactId) || !mongoose.isValidObjectId(userId)) {
        return null
      }
      const updated = await TrustedContact.findOneAndUpdate(
        { _id: contactId, userId },
        {
          $set: {
            name,
            relationship,
            phone,
            phoneNormalized,
            email,
          },
        },
        { returnDocument: 'after' },
      ).lean()
      return toPlainContact(updated)
    },

    async deleteTrustedContactForUser(contactId, userId) {
      if (!mongoose.isValidObjectId(contactId) || !mongoose.isValidObjectId(userId)) {
        return false
      }
      const res = await TrustedContact.deleteOne({ _id: contactId, userId })
      return res.deletedCount > 0
    },

    async createSosEvent(eventData) {
      const created = await SosEvent.create({
        userId: eventData.userId,
        status: eventData.status || 'PREPARED',
        idempotencyKey: eventData.idempotencyKey || null,
        emergencyMessage: eventData.emergencyMessage,
        locationShared: Boolean(eventData.locationShared),
        locationSnapshot: eventData.locationSnapshot || null,
        recipientNotifications: eventData.recipientNotifications || [],
        confirmedAt: eventData.confirmedAt || null,
        retentionExpiresAt: eventData.retentionExpiresAt,
      })
      return toPlainSosEvent(created.toObject())
    },

    async findSosEventByIdForUser(eventId, userId) {
      if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(userId)) {
        return null
      }
      const doc = await SosEvent.findOne({ _id: eventId, userId }).lean()
      return toPlainSosEvent(doc)
    },

    async findRecentDuplicateSosEvent({ userId, idempotencyKey, since }) {
      if (!mongoose.isValidObjectId(userId)) return null
      const orClauses = [
        {
          status: 'ACTIVE',
          confirmedAt: { $gte: since },
        },
      ]
      if (idempotencyKey) {
        orClauses.push({ idempotencyKey })
      }
      const doc = await SosEvent.findOne({
        userId,
        status: { $ne: 'CANCELLED' },
        $or: orClauses,
      })
        .sort({ createdAt: -1 })
        .lean()
      return toPlainSosEvent(doc)
    },

    async listRecentSosEventsForUser(userId, { limit = 10, now = new Date() } = {}) {
      if (!mongoose.isValidObjectId(userId)) return []
      const docs = await SosEvent.find({
        userId,
        retentionExpiresAt: { $gt: now },
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
      return docs.map(toPlainSosEvent)
    },

    async updateSosEventForUser({ eventId, userId, updates }) {
      if (!mongoose.isValidObjectId(eventId) || !mongoose.isValidObjectId(userId)) {
        return null
      }
      const doc = await SosEvent.findOneAndUpdate(
        { _id: eventId, userId },
        { $set: updates },
        { returnDocument: 'after' },
      ).lean()
      return toPlainSosEvent(doc)
    },
  }
}
