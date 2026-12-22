import bcrypt from 'bcryptjs'
import { issueCsrfToken } from '../middleware/csrf.js'
import {
  PREFERENCE_INTERVALS,
  PREFERENCE_SPEECH_LANGUAGES,
  PREFERENCE_TRAVEL_MODES,
} from '../models/UserPreferences.js'
import { toSafeUser } from './sessionService.js'
import { badRequest, unauthorized } from '../utils/errors.js'
import { validateName, validatePassword } from '../utils/validators.js'

const VALID_INTERVALS = new Set(PREFERENCE_INTERVALS)
const VALID_TRAVEL_MODES = new Set(PREFERENCE_TRAVEL_MODES)
const VALID_LANGUAGES = new Set(PREFERENCE_SPEECH_LANGUAGES)

export function validatePreferencesUpdate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw badRequest(
      'INVALID_PREFERENCES',
      'Preferences payload must be an object.',
    )
  }

  const updates = {}

  if (raw.defaultCheckInIntervalMinutes !== undefined) {
    const val = Number(raw.defaultCheckInIntervalMinutes)
    if (!VALID_INTERVALS.has(val)) {
      throw badRequest(
        'INVALID_CHECKIN_INTERVAL',
        'Default journey check-in interval must be 5, 10, or 15 minutes.',
      )
    }
    updates.defaultCheckInIntervalMinutes = val
  }

  if (raw.preferredTravelMode !== undefined) {
    const mode = String(raw.preferredTravelMode).trim().toUpperCase()
    if (!VALID_TRAVEL_MODES.has(mode)) {
      throw badRequest(
        'INVALID_TRAVEL_MODE',
        'Preferred travel mode must be DRIVE, WALK, or BICYCLE.',
      )
    }
    updates.preferredTravelMode = mode
  }

  if (raw.companionSpeechRate !== undefined) {
    const rate = Number(raw.companionSpeechRate)
    if (!Number.isFinite(rate) || rate < 0.7 || rate > 1.4) {
      throw badRequest(
        'INVALID_SPEECH_RATE',
        'Speech rate must be between 0.7 and 1.4.',
      )
    }
    updates.companionSpeechRate = Number(rate.toFixed(2))
  }

  if (raw.companionSpeechLang !== undefined) {
    const lang = String(raw.companionSpeechLang).trim()
    if (!VALID_LANGUAGES.has(lang)) {
      throw badRequest(
        'INVALID_SPEECH_LANGUAGE',
        `Supported speech languages: ${PREFERENCE_SPEECH_LANGUAGES.join(', ')}.`,
      )
    }
    updates.companionSpeechLang = lang
  }

  const booleanFields = [
    'defaultShareLocationSnapshot',
    'journeyReminderEnabled',
    'companionVoiceEnabled',
    'inAppJourneyReminders',
    'trustedContactCheckInPrompt',
    'showCommunityAdvisoriesOnExplore',
  ]

  for (const field of booleanFields) {
    if (raw[field] !== undefined) {
      if (typeof raw[field] !== 'boolean') {
        throw badRequest(
          'INVALID_PREFERENCE_VALUE',
          `${field} must be true or false.`,
        )
      }
      updates[field] = raw[field]
    }
  }

  return updates
}

export function createProfileService({
  authStore,
  preferencesStore,
  sosStore = null,
  sessionService,
  config,
  nowProvider = () => new Date(),
}) {
  return {
    async getProfileAndPreferences({ user }) {
      const [preferences, trustedContactsCount] = await Promise.all([
        preferencesStore.getPreferencesForUser(user.id),
        sosStore ? sosStore.countTrustedContactsForUser(user.id) : 0,
      ])

      return {
        user: toSafeUser(user, config),
        accountMeta: {
          emailVerifiedAt: user.emailVerifiedAt || null,
          passwordChangedAt: user.passwordChangedAt || null,
          createdAt: user.createdAt || null,
        },
        preferences,
        trustedContactsCount,
        providerSupport: {
          passwordChangeAvailable: true,
          emailChangeSupported: false,
          emailChangeReason:
            'Registered email changes are disabled until a dedicated email verification workflow is configured.',
          pushNotificationsSupported: false,
          autoSmsSupported: false,
          retentionHours: config.sosRetentionHours ?? 72,
        },
      }
    },

    async updateProfile({ user, name, email }) {
      if (
        email !== undefined &&
        String(email).trim().toLowerCase() !==
          String(user.email).trim().toLowerCase()
      ) {
        throw badRequest(
          'EMAIL_CHANGE_NOT_SUPPORTED',
          'Email updates are currently disabled for account security because verified email-change flows are not active.',
        )
      }

      const nameCheck = validateName(name)
      if (!nameCheck.valid) {
        throw badRequest('INVALID_NAME', nameCheck.error)
      }

      const updated = await authStore.updateUserName({
        userId: user.id,
        name: nameCheck.value,
      })

      return {
        user: toSafeUser(updated, config),
        message: 'Profile details updated.',
      }
    },

    async updatePreferences({ userId, rawPreferences }) {
      const updates = validatePreferencesUpdate(rawPreferences)
      if (Object.keys(updates).length === 0) {
        const current = await preferencesStore.getPreferencesForUser(userId)
        return { preferences: current }
      }

      const preferences = await preferencesStore.upsertPreferencesForUser(
        userId,
        updates,
        nowProvider(),
      )
      return {
        preferences,
        message: 'Preferences saved.',
      }
    },

    async changePassword({
      user,
      currentPassword,
      password,
      confirmPassword,
      userAgent,
      req,
      res,
    }) {
      if (typeof currentPassword !== 'string' || !currentPassword) {
        throw badRequest(
          'CURRENT_PASSWORD_REQUIRED',
          'Please enter your current password.',
        )
      }

      const newPasswordCheck = validatePassword(password)
      if (!newPasswordCheck.valid) {
        throw badRequest('WEAK_PASSWORD', newPasswordCheck.error)
      }

      if (confirmPassword !== newPasswordCheck.value) {
        throw badRequest(
          'PASSWORDS_DO_NOT_MATCH',
          'New password and confirmation do not match.',
        )
      }

      const fullUser = await authStore.findUserByEmail(user.email)
      if (!fullUser?.passwordHash) {
        throw unauthorized(
          'AUTHENTICATION_FAILED',
          'Unable to verify account credentials.',
        )
      }

      const matchesCurrent = await bcrypt.compare(
        currentPassword,
        fullUser.passwordHash,
      )
      if (!matchesCurrent) {
        throw unauthorized(
          'INVALID_CURRENT_PASSWORD',
          'Current password is incorrect.',
        )
      }

      const isSameAsCurrent = await bcrypt.compare(
        newPasswordCheck.value,
        fullUser.passwordHash,
      )
      if (isSameAsCurrent) {
        throw badRequest(
          'PASSWORD_UNCHANGED',
          'Choose a new password that differs from your current password.',
        )
      }

      const passwordHash = await bcrypt.hash(
        newPasswordCheck.value,
        config.bcryptSaltRounds,
      )
      const now = nowProvider()
      const updatedUser = await authStore.updateUserPasswordAndBumpSessionVersion({
        userId: user.id,
        passwordHash,
        changedAt: now,
      })

      await sessionService.revokeAllUserSessions(user.id, res)
      await sessionService.createUserSession({
        user: updatedUser,
        userAgent,
        res,
      })

      const csrfToken = issueCsrfToken(req, res, config, { rotate: true })

      return {
        user: toSafeUser(updatedUser, config),
        csrfToken,
        sessionRotated: true,
        message:
          'Password changed cleanly. Other active sessions were signed out.',
      }
    },

    async handleDeletionRequest({ userId, action = 'request', reason = '' }) {
      const normalized = String(action || 'request')
        .trim()
        .toLowerCase()
      const now = nowProvider()

      const nextDeletion =
        normalized === 'cancel'
          ? { status: 'NONE', reason: '', requestedAt: null }
          : {
              status: 'REQUESTED',
              reason: String(reason || '')
                .trim()
                .slice(0, 240),
              requestedAt: now,
            }

      const preferences = await preferencesStore.upsertPreferencesForUser(
        userId,
        { deletionRequest: nextDeletion },
        now,
      )

      return {
        deletionRequest: preferences.deletionRequest,
        message:
          normalized === 'cancel'
            ? 'Account data deletion request cancelled.'
            : 'Account data deletion request recorded. No external data is transmitted automatically.',
      }
    },
  }
}
