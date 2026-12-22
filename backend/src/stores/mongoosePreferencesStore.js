import mongoose from 'mongoose'
import { UserPreferences } from '../models/UserPreferences.js'
import { DEFAULT_PREFERENCES } from './memoryPreferencesStore.js'

function toPlainPreferences(doc) {
  if (!doc) {
    return {
      ...DEFAULT_PREFERENCES,
      deletionRequest: { ...DEFAULT_PREFERENCES.deletionRequest },
    }
  }
  return {
    defaultCheckInIntervalMinutes: doc.defaultCheckInIntervalMinutes ?? 10,
    preferredTravelMode: doc.preferredTravelMode || 'DRIVE',
    defaultShareLocationSnapshot: Boolean(doc.defaultShareLocationSnapshot),
    journeyReminderEnabled:
      doc.journeyReminderEnabled !== undefined
        ? Boolean(doc.journeyReminderEnabled)
        : true,
    companionVoiceEnabled: Boolean(doc.companionVoiceEnabled),
    companionSpeechRate: doc.companionSpeechRate ?? 1.0,
    companionSpeechLang: doc.companionSpeechLang || 'en-IN',
    inAppJourneyReminders:
      doc.inAppJourneyReminders !== undefined
        ? Boolean(doc.inAppJourneyReminders)
        : true,
    trustedContactCheckInPrompt:
      doc.trustedContactCheckInPrompt !== undefined
        ? Boolean(doc.trustedContactCheckInPrompt)
        : true,
    showCommunityAdvisoriesOnExplore:
      doc.showCommunityAdvisoriesOnExplore !== undefined
        ? Boolean(doc.showCommunityAdvisoriesOnExplore)
        : true,
    deletionRequest: {
      status: doc.deletionRequest?.status || 'NONE',
      reason: doc.deletionRequest?.reason || '',
      requestedAt: doc.deletionRequest?.requestedAt
        ? new Date(doc.deletionRequest.requestedAt).toISOString()
        : null,
    },
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  }
}

export function createMongoosePreferencesStore() {
  return {
    async getPreferencesForUser(userId) {
      if (!mongoose.isValidObjectId(userId)) {
        return toPlainPreferences(null)
      }
      const doc = await UserPreferences.findOne({ userId }).lean()
      return toPlainPreferences(doc)
    },

    async upsertPreferencesForUser(userId, updates) {
      if (!mongoose.isValidObjectId(userId)) {
        return toPlainPreferences(null)
      }
      const setFields = { ...updates }
      if (updates.deletionRequest) {
        delete setFields.deletionRequest
        setFields['deletionRequest.status'] = updates.deletionRequest.status
        setFields['deletionRequest.reason'] = updates.deletionRequest.reason
        setFields['deletionRequest.requestedAt'] =
          updates.deletionRequest.requestedAt
      }
      const doc = await UserPreferences.findOneAndUpdate(
        { userId },
        { $set: setFields },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      ).lean()
      return toPlainPreferences(doc)
    },
  }
}
