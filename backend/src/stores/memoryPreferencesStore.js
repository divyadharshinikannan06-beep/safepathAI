export const DEFAULT_PREFERENCES = Object.freeze({
  defaultCheckInIntervalMinutes: 10,
  preferredTravelMode: 'DRIVE',
  defaultShareLocationSnapshot: false,
  journeyReminderEnabled: true,
  companionVoiceEnabled: false,
  companionSpeechRate: 1.0,
  companionSpeechLang: 'en-IN',
  inAppJourneyReminders: true,
  trustedContactCheckInPrompt: true,
  showCommunityAdvisoriesOnExplore: true,
  deletionRequest: {
    status: 'NONE',
    reason: '',
    requestedAt: null,
  },
})

function clonePrefs(doc) {
  return {
    ...DEFAULT_PREFERENCES,
    ...doc,
    deletionRequest: {
      ...DEFAULT_PREFERENCES.deletionRequest,
      ...(doc?.deletionRequest || {}),
    },
  }
}

export function createMemoryPreferencesStore() {
  const byUserId = new Map()

  return {
    async getPreferencesForUser(userId) {
      const uid = String(userId)
      const existing = byUserId.get(uid)
      return existing ? clonePrefs(existing) : clonePrefs({})
    },

    async upsertPreferencesForUser(userId, updates, now = new Date()) {
      const uid = String(userId)
      const current = byUserId.get(uid) || clonePrefs({})
      const next = {
        ...current,
        ...updates,
        deletionRequest:
          updates.deletionRequest !== undefined
            ? {
                ...current.deletionRequest,
                ...updates.deletionRequest,
                requestedAt:
                  updates.deletionRequest.requestedAt instanceof Date
                    ? updates.deletionRequest.requestedAt.toISOString()
                    : updates.deletionRequest.requestedAt ?? null,
              }
            : current.deletionRequest,
        updatedAt: now.toISOString(),
      }
      byUserId.set(uid, next)
      return clonePrefs(next)
    },
  }
}
