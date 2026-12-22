import { JOURNEY_INTERVAL_MINUTES } from '../models/JourneySession.js'
import { badRequest, conflict, notFound } from '../utils/errors.js'

const VALID_INTERVALS = new Set(JOURNEY_INTERVAL_MINUTES)
const OPEN_STATUSES = new Set(['ACTIVE', 'CHECK_IN_DUE', 'CHECK_IN_MISSED'])
const VALID_GPS_STATUSES = new Set([
  'IDLE',
  'WATCHING',
  'DENIED',
  'UNAVAILABLE',
  'INACCURATE',
  'STOPPED',
])

export function resolveEffectiveJourneyStatus(
  journey,
  now = new Date(),
  graceSeconds = 120,
) {
  if (!journey || !OPEN_STATUSES.has(journey.status)) {
    return journey?.status || 'NOT_STARTED'
  }
  const dueMs = new Date(journey.nextCheckInAt).getTime()
  const nowMs = now.getTime()
  const missedMs = dueMs + graceSeconds * 1000

  if (Number.isFinite(dueMs) && nowMs >= missedMs) {
    return 'CHECK_IN_MISSED'
  }
  if (Number.isFinite(dueMs) && nowMs >= dueMs) {
    return 'CHECK_IN_DUE'
  }
  return 'ACTIVE'
}

function toPublicJourney(journey, now = new Date(), graceSeconds = 120) {
  if (!journey) return null
  const effectiveStatus = resolveEffectiveJourneyStatus(
    journey,
    now,
    graceSeconds,
  )
  return {
    id: journey.id,
    status: effectiveStatus,
    storedStatus: journey.status,
    routeSummary: journey.routeSummary,
    startedAt: journey.startedAt,
    expectedArrivalAt: journey.expectedArrivalAt,
    checkInIntervalMinutes: journey.checkInIntervalMinutes,
    nextCheckInAt: journey.nextCheckInAt,
    lastCheckInConfirmedAt: journey.lastCheckInConfirmedAt || null,
    lastKnownProgress: journey.lastKnownProgress || {},
    checkInHistory: journey.checkInHistory || [],
    trustedNotifications: journey.trustedNotifications || [],
    endedAt: journey.endedAt || null,
    retentionExpiresAt: journey.retentionExpiresAt,
    autoSosTriggered: false, // Missed check-ins never automatically trigger SOS
    createdAt: journey.createdAt,
    updatedAt: journey.updatedAt,
  }
}

export function createJourneyService({
  journeyStore,
  sosStore = null,
  emailService = null,
  config = {},
  nowProvider = () => new Date(),
}) {
  const graceSeconds = config.journeyCheckInGraceSeconds ?? 120
  const retentionHours = config.sosRetentionHours ?? 72

  return {
    async getJourneyState({ userId }) {
      const now = nowProvider()
      const [openJourney, recentJourneys, trustedContactsCount] =
        await Promise.all([
          journeyStore.findOpenJourneyForUser(userId, now),
          journeyStore.listRecentJourneysForUser(userId, { limit: 5, now }),
          sosStore ? sosStore.countTrustedContactsForUser(userId) : 0,
        ])

      const activeJourney = openJourney
        ? toPublicJourney(openJourney, now, graceSeconds)
        : null

      return {
        status: activeJourney ? activeJourney.status : 'NOT_STARTED',
        activeJourney,
        recentJourneys: recentJourneys
          .filter((j) => !activeJourney || j.id !== activeJourney.id)
          .map((j) => toPublicJourney(j, now, graceSeconds)),
        trustedContactsCount,
        capabilities: {
          emailConfigured: Boolean(emailService?.isConfigured?.()),
          supportedIntervalsMinutes: JOURNEY_INTERVAL_MINUTES,
          foregroundOnlyTracking: true,
          autoSosOnMissedCheckIn: false,
        },
        notices: {
          browserLimitation:
            'Foreground browser timers and GPS updates pause or stop if you close the tab, lock your phone, or suspend the browser. SafePath Web cannot guarantee background monitoring.',
          retentionPolicy: `Journey status and approximate last checkpoint expire automatically after ${retentionHours} hours. Detailed location trails are never stored.`,
        },
      }
    },

    async startJourney({ userId, routeSummary, checkInIntervalMinutes = 10 }) {
      const now = nowProvider()
      const existingOpen = await journeyStore.findOpenJourneyForUser(
        userId,
        now,
      )
      if (existingOpen) {
        throw conflict(
          'ACTIVE_JOURNEY_EXISTS',
          'You already have an active Journey Guardian session. Complete or cancel it before starting another.',
        )
      }

      const interval = Number(checkInIntervalMinutes)
      if (!VALID_INTERVALS.has(interval)) {
        throw badRequest(
          'INVALID_CHECKIN_INTERVAL',
          'Check-in interval must be 5, 10, or 15 minutes.',
        )
      }

      if (!routeSummary || typeof routeSummary !== 'object') {
        throw badRequest(
          'INVALID_ROUTE_SUMMARY',
          'Select a valid Explore route before starting Journey Guardian.',
        )
      }

      const originLabel = String(routeSummary.originLabel || '')
        .trim()
        .slice(0, 140)
      const destinationLabel = String(routeSummary.destinationLabel || '')
        .trim()
        .slice(0, 140)
      const distanceMeters = Number(routeSummary.distanceMeters)
      const durationSeconds = Number(routeSummary.durationSeconds)

      if (destinationLabel.length < 2) {
        throw badRequest(
          'INVALID_DESTINATION',
          'Destination label is required to start a journey.',
        )
      }
      if (
        !Number.isFinite(distanceMeters) ||
        distanceMeters <= 0 ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
      ) {
        throw badRequest(
          'INVALID_ROUTE_METRICS',
          'Route distance and estimated duration must be positive numbers.',
        )
      }

      const expectedArrivalAt = new Date(
        now.getTime() + Math.round(durationSeconds) * 1000,
      )
      const nextCheckInAt = new Date(now.getTime() + interval * 60 * 1000)
      const retentionExpiresAt = new Date(
        now.getTime() + retentionHours * 60 * 60 * 1000,
      )

      const created = await journeyStore.createJourney({
        userId,
        status: 'ACTIVE',
        routeSummary: {
          routeId: String(routeSummary.routeId || '').slice(0, 80),
          description: String(routeSummary.description || '').slice(0, 180),
          originLabel: originLabel || 'Selected starting point',
          destinationLabel,
          travelMode: String(routeSummary.travelMode || 'DRIVE').slice(0, 24),
          distanceMeters: Math.round(distanceMeters),
          durationSeconds: Math.round(durationSeconds),
          encodedPolyline: String(routeSummary.encodedPolyline || '').slice(
            0,
            25000,
          ),
        },
        startedAt: now,
        expectedArrivalAt,
        checkInIntervalMinutes: interval,
        nextCheckInAt,
        lastKnownProgress: {
          progressPercent: 0,
          remainingDistanceMeters: Math.round(distanceMeters),
          remainingDurationSeconds: Math.round(durationSeconds),
          estimatedArrivalAt: expectedArrivalAt,
          deviationMeters: null,
          isDeviated: false,
          isDelayed: false,
          inaccurateGps: false,
          gpsStatus: 'IDLE',
          lastLocationRounded: null,
          advisoryDismissedAt: null,
          updatedAt: now,
        },
        retentionExpiresAt,
        createdAt: now,
      })

      return toPublicJourney(created, now, graceSeconds)
    },

    async updateProgress({ userId, journeyId, progress = {} }) {
      const existing = await journeyStore.findJourneyByIdForUser(
        journeyId,
        userId,
      )
      if (!existing) {
        throw notFound(
          'JOURNEY_NOT_FOUND',
          'Journey Guardian session was not found for your account.',
        )
      }
      if (!OPEN_STATUSES.has(existing.status)) {
        throw conflict(
          'JOURNEY_NOT_ACTIVE',
          'Cannot update progress on a completed or cancelled journey.',
        )
      }

      const now = nowProvider()
      const currentProgress = existing.lastKnownProgress || {}

      const gpsStatus = VALID_GPS_STATUSES.has(progress.gpsStatus)
        ? progress.gpsStatus
        : currentProgress.gpsStatus || 'IDLE'

      let roundedLoc = currentProgress.lastLocationRounded || null
      if (progress.clearLocation) {
        roundedLoc = null
      } else if (
        progress.lastLocation &&
        Number.isFinite(Number(progress.lastLocation.lat)) &&
        Number.isFinite(Number(progress.lastLocation.lng))
      ) {
        const lat = Number(progress.lastLocation.lat)
        const lng = Number(progress.lastLocation.lng)
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          // Minimize retention: round coordinates & overwrite single latest snapshot only
          roundedLoc = {
            lat: Number(lat.toFixed(4)),
            lng: Number(lng.toFixed(4)),
            accuracyMeters:
              typeof progress.lastLocation.accuracyMeters === 'number' &&
              Number.isFinite(progress.lastLocation.accuracyMeters)
                ? Math.round(progress.lastLocation.accuracyMeters)
                : null,
          }
        }
      }

      const pctRaw = Number(progress.progressPercent)
      const progressPercent = Number.isFinite(pctRaw)
        ? Math.min(100, Math.max(0, Math.round(pctRaw)))
        : currentProgress.progressPercent ?? 0

      const remDist = Number(progress.remainingDistanceMeters)
      const remDur = Number(progress.remainingDurationSeconds)
      const devMeters = Number(progress.deviationMeters)

      const remainingDurationSeconds =
        Number.isFinite(remDur) && remDur >= 0
          ? Math.round(remDur)
          : currentProgress.remainingDurationSeconds

      const estimatedArrivalAt =
        typeof remainingDurationSeconds === 'number'
          ? new Date(now.getTime() + remainingDurationSeconds * 1000)
          : currentProgress.estimatedArrivalAt

      const effectiveStatus = resolveEffectiveJourneyStatus(
        existing,
        now,
        graceSeconds,
      )

      const updated = await journeyStore.updateJourneyForUser({
        journeyId: existing.id,
        userId,
        updates: {
          status: effectiveStatus,
          lastKnownProgress: {
            progressPercent,
            remainingDistanceMeters:
              Number.isFinite(remDist) && remDist >= 0
                ? Math.round(remDist)
                : currentProgress.remainingDistanceMeters,
            remainingDurationSeconds,
            estimatedArrivalAt,
            deviationMeters:
              progress.deviationMeters === null
                ? null
                : Number.isFinite(devMeters) && devMeters >= 0
                  ? Math.round(devMeters)
                  : currentProgress.deviationMeters,
            isDeviated:
              progress.isDeviated !== undefined
                ? Boolean(progress.isDeviated)
                : Boolean(currentProgress.isDeviated),
            isDelayed:
              progress.isDelayed !== undefined
                ? Boolean(progress.isDelayed)
                : Boolean(currentProgress.isDelayed),
            inaccurateGps:
              progress.inaccurateGps !== undefined
                ? Boolean(progress.inaccurateGps)
                : Boolean(currentProgress.inaccurateGps),
            gpsStatus,
            lastLocationRounded: roundedLoc,
            advisoryDismissedAt: progress.dismissAdvisory
              ? now
              : currentProgress.advisoryDismissedAt || null,
            updatedAt: now,
          },
        },
        now,
      })

      return toPublicJourney(updated, now, graceSeconds)
    },

    async recordCheckIn({
      userId,
      journeyId,
      action = 'IM_SAFE',
      snoozeMinutes = 5,
      note = '',
    }) {
      const existing = await journeyStore.findJourneyByIdForUser(
        journeyId,
        userId,
      )
      if (!existing) {
        throw notFound(
          'JOURNEY_NOT_FOUND',
          'Journey Guardian session was not found.',
        )
      }
      if (!OPEN_STATUSES.has(existing.status)) {
        throw conflict(
          'JOURNEY_NOT_ACTIVE',
          'This journey has already ended.',
        )
      }

      const now = nowProvider()
      const normalized = String(action || '').trim().toUpperCase()
      const cleanedNote = String(note || '').trim().slice(0, 200)

      if (normalized === 'IM_SAFE') {
        const nextCheckInAt = new Date(
          now.getTime() + existing.checkInIntervalMinutes * 60 * 1000,
        )
        const updated = await journeyStore.updateJourneyForUser({
          journeyId: existing.id,
          userId,
          updates: {
            status: 'ACTIVE',
            nextCheckInAt,
            lastCheckInConfirmedAt: now,
          },
          pushCheckInEntry: {
            eventType: 'CONFIRMED_SAFE',
            note: cleanedNote || 'User confirmed I am safe.',
            recordedAt: now,
          },
          now,
        })
        return toPublicJourney(updated, now, graceSeconds)
      }

      if (normalized === 'REMIND_LATER') {
        const snooze = Math.min(10, Math.max(2, Number(snoozeMinutes) || 5))
        const nextCheckInAt = new Date(now.getTime() + snooze * 60 * 1000)
        const updated = await journeyStore.updateJourneyForUser({
          journeyId: existing.id,
          userId,
          updates: {
            status: 'ACTIVE',
            nextCheckInAt,
          },
          pushCheckInEntry: {
            eventType: 'SNOOZED',
            note: cleanedNote || `Reminder deferred by ${snooze} minutes.`,
            recordedAt: now,
          },
          now,
        })
        return toPublicJourney(updated, now, graceSeconds)
      }

      throw badRequest(
        'INVALID_CHECKIN_ACTION',
        'Check-in action must be IM_SAFE or REMIND_LATER.',
      )
    },

    async handleTrustedContactCheckIn({
      userId,
      journeyId,
      requester,
      contactId,
      mode = 'prepare',
      includeLocation = false,
      locationSnapshot = null,
      customMessage = '',
    }) {
      const existing = await journeyStore.findJourneyByIdForUser(
        journeyId,
        userId,
      )
      if (!existing) {
        throw notFound(
          'JOURNEY_NOT_FOUND',
          'Journey Guardian session was not found.',
        )
      }
      if (!OPEN_STATUSES.has(existing.status)) {
        throw conflict(
          'JOURNEY_NOT_ACTIVE',
          'This journey has already ended.',
        )
      }

      if (!sosStore) {
        throw badRequest(
          'CONTACTS_UNAVAILABLE',
          'Trusted contacts store is unavailable.',
        )
      }

      const contact = await sosStore.findTrustedContactByIdForUser(
        contactId,
        userId,
      )
      if (!contact) {
        throw notFound(
          'TRUSTED_CONTACT_NOT_FOUND',
          'Selected trusted contact was not found for your account.',
        )
      }

      const now = nowProvider()
      const etaDate =
        existing.lastKnownProgress?.estimatedArrivalAt ||
        existing.expectedArrivalAt
      const etaLabel = etaDate
        ? new Date(etaDate).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          })
        : 'Unavailable'

      let sanitizedLocation = null
      if (includeLocation && locationSnapshot) {
        const lat = Number(locationSnapshot.lat ?? locationSnapshot.latitude)
        const lng = Number(locationSnapshot.lng ?? locationSnapshot.longitude)
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        ) {
          const rLat = Number(lat.toFixed(5))
          const rLng = Number(lng.toFixed(5))
          sanitizedLocation = {
            lat: rLat,
            lng: rLng,
            mapsUrl: `https://www.openstreetmap.org/?mlat=${rLat}&mlon=${rLng}#map=16/${rLat}/${rLng}`,
          }
        }
      }

      const defaultMsg = `SafePath Journey update from ${requester?.name || 'me'}: headed to ${existing.routeSummary.destinationLabel}. Est. arrival ${etaLabel} IST (${existing.lastKnownProgress?.progressPercent ?? 0}% complete).${sanitizedLocation ? ` Snapshot: ${sanitizedLocation.mapsUrl}` : ''}`
      const messagePreview = String(customMessage || defaultMsg)
        .trim()
        .slice(0, 500)

      const normalizedMode = String(mode || 'prepare')
        .trim()
        .toLowerCase()

      if (normalizedMode !== 'confirm') {
        return {
          prepared: true,
          contact: {
            id: contact.id,
            name: contact.name,
            relationship: contact.relationship,
            phone: contact.phone,
            hasEmail: Boolean(contact.email),
          },
          channel: contact.email ? 'EMAIL' : 'MANUAL_SMS_INTENT',
          status: 'PREPARED',
          messagePreview,
          estimatedArrivalLabel: `${etaLabel} IST`,
          locationSnapshot: sanitizedLocation,
          notice:
            'Prepared locally — nothing has been sent yet. Review the message and confirm explicitly before sending.',
        }
      }

      let notificationEntry
      if (!contact.email) {
        notificationEntry = {
          contactId: contact.id,
          contactName: contact.name,
          relationship: contact.relationship,
          channel: 'MANUAL_SMS_INTENT',
          status: 'SKIPPED_NO_EMAIL',
          statusDetail:
            'No email saved for this contact. Send the prepared check-in via manual SMS or phone call.',
          messagePreview,
          sentAt: now,
        }
      } else if (!emailService || !emailService.isConfigured?.()) {
        notificationEntry = {
          contactId: contact.id,
          contactName: contact.name,
          relationship: contact.relationship,
          channel: 'EMAIL',
          status: 'FAILED',
          statusDetail:
            'Email delivery not configured on server (RESEND_API_KEY / RESEND_FROM_EMAIL missing). Use manual SMS link.',
          messagePreview,
          sentAt: now,
        }
      } else {
        try {
          await emailService.sendJourneyCheckInEmail({
            to: contact.email,
            contactName: contact.name,
            requesterName: requester?.name,
            requesterEmail: requester?.email,
            destinationLabel: existing.routeSummary.destinationLabel,
            estimatedArrivalLabel: `${etaLabel} IST`,
            customMessage: messagePreview,
            locationSnapshot: sanitizedLocation,
            journeyId: existing.id,
          })
          notificationEntry = {
            contactId: contact.id,
            contactName: contact.name,
            relationship: contact.relationship,
            channel: 'EMAIL',
            status: 'PROVIDER_ACCEPTED',
            statusDetail:
              'Accepted by Resend email API. Provider acceptance does not prove the recipient read the message.',
            messagePreview,
            sentAt: now,
          }
        } catch (error) {
          notificationEntry = {
            contactId: contact.id,
            contactName: contact.name,
            relationship: contact.relationship,
            channel: 'EMAIL',
            status: 'FAILED',
            statusDetail:
              error?.message || 'Resend failed to accept check-in email.',
            messagePreview,
            sentAt: now,
          }
        }
      }

      const updated = await journeyStore.updateJourneyForUser({
        journeyId: existing.id,
        userId,
        updates: {},
        pushCheckInEntry: {
          eventType: 'TRUSTED_CHECKIN_SENT',
          note: `Check-in (${notificationEntry.status}) for ${contact.name}.`,
          recordedAt: now,
        },
        pushTrustedNotification: notificationEntry,
        now,
      })

      return {
        prepared: false,
        status: notificationEntry.status,
        notification: notificationEntry,
        journey: toPublicJourney(updated, now, graceSeconds),
      }
    },

    async endJourney({ userId, journeyId, outcome = 'COMPLETED' }) {
      const existing = await journeyStore.findJourneyByIdForUser(
        journeyId,
        userId,
      )
      if (!existing) {
        throw notFound(
          'JOURNEY_NOT_FOUND',
          'Journey Guardian session was not found.',
        )
      }

      const targetStatus =
        String(outcome).toUpperCase() === 'CANCELLED'
          ? 'CANCELLED'
          : 'COMPLETED'

      if (existing.status === targetStatus) {
        return toPublicJourney(existing, nowProvider(), graceSeconds)
      }
      if (!OPEN_STATUSES.has(existing.status)) {
        throw conflict(
          'JOURNEY_ALREADY_ENDED',
          `This journey already ended with status ${existing.status}.`,
        )
      }

      const now = nowProvider()
      const currentProg = existing.lastKnownProgress || {}

      // Immediately clear saved coordinates when ending or cancelling a journey
      const updated = await journeyStore.updateJourneyForUser({
        journeyId: existing.id,
        userId,
        updates: {
          status: targetStatus,
          endedAt: now,
          lastKnownProgress: {
            ...currentProg,
            progressPercent:
              targetStatus === 'COMPLETED'
                ? 100
                : currentProg.progressPercent ?? 0,
            remainingDistanceMeters:
              targetStatus === 'COMPLETED'
                ? 0
                : currentProg.remainingDistanceMeters,
            remainingDurationSeconds:
              targetStatus === 'COMPLETED'
                ? 0
                : currentProg.remainingDurationSeconds,
            gpsStatus: 'STOPPED',
            lastLocationRounded: null,
            updatedAt: now,
          },
        },
        now,
      })

      return toPublicJourney(updated, now, graceSeconds)
    },
  }
}
