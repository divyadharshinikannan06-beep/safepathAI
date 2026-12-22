import { badRequest, conflict, notFound } from '../utils/errors.js'
import { maskEmail, validateEmail } from '../utils/validators.js'

export const MAX_TRUSTED_CONTACTS = 5

export const INDIA_EMERGENCY_HELPLINES = Object.freeze([
  {
    id: '112',
    number: '112',
    label: 'National Emergency (112)',
    description: 'India unified Police, Fire & Ambulance helpline',
  },
  {
    id: '100',
    number: '100',
    label: 'Police Helpline (100)',
    description: 'Direct local police control room',
  },
  {
    id: '108',
    number: '108',
    label: 'Medical Ambulance (108)',
    description: 'Emergency medical transport assistance',
  },
  {
    id: '1091',
    number: '1091',
    label: 'Women Helpline (1091)',
    description: 'Dedicated women distress support helpline',
  },
])

function maskPhone(phone) {
  const clean = String(phone || '').trim()
  if (clean.length <= 4) return '****'
  return `${clean.slice(0, Math.min(3, clean.length - 4))}****${clean.slice(-4)}`
}

export function normalizeAndValidatePhone(rawPhone) {
  const display = String(rawPhone || '').trim()
  const compact = display.replace(/[\s\-()]/g, '')
  if (!/^\+?\d{10,15}$/.test(compact)) {
    return {
      valid: false,
      error: 'Enter a valid 10 to 15 digit phone number (with optional + country code).',
    }
  }
  const digitsOnly = compact.replace(/^\+/, '')
  // Normalize 10-digit Indian mobile comparisons cleanly against +91 / 0 prefixes
  const normalizedKey =
    digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly
  return {
    valid: true,
    phone: compact,
    phoneNormalized: normalizedKey,
  }
}

export function validateTrustedContactInput({
  name,
  relationship,
  phone,
  email = '',
}) {
  const cleanedName = String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
  if (cleanedName.length < 2 || cleanedName.length > 80) {
    throw badRequest(
      'INVALID_CONTACT_NAME',
      'Contact name must be between 2 and 80 characters.',
    )
  }

  const cleanedRelationship = String(relationship || '')
    .trim()
    .replace(/\s+/g, ' ')
  if (cleanedRelationship.length < 2 || cleanedRelationship.length > 40) {
    throw badRequest(
      'INVALID_RELATIONSHIP',
      'Relationship must be between 2 and 40 characters.',
    )
  }

  const phoneCheck = normalizeAndValidatePhone(phone)
  if (!phoneCheck.valid) {
    throw badRequest('INVALID_CONTACT_PHONE', phoneCheck.error)
  }

  const rawEmail = String(email || '').trim()
  let cleanedEmail = ''
  if (rawEmail.length > 0) {
    const emailCheck = validateEmail(rawEmail)
    if (!emailCheck.valid) {
      throw badRequest(
        'INVALID_CONTACT_EMAIL',
        emailCheck.error || 'Enter a valid optional contact email address.',
      )
    }
    cleanedEmail = emailCheck.value
  }

  return {
    name: cleanedName,
    relationship: cleanedRelationship,
    phone: phoneCheck.phone,
    phoneNormalized: phoneCheck.phoneNormalized,
    email: cleanedEmail,
  }
}

function sanitizeLocationSnapshot(rawLocation, locationShared) {
  if (!locationShared) return null
  if (!rawLocation || typeof rawLocation !== 'object') {
    return null
  }
  const lat = Number(rawLocation.lat ?? rawLocation.latitude)
  const lng = Number(rawLocation.lng ?? rawLocation.longitude)
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw badRequest(
      'INVALID_LOCATION_COORDS',
      'Shared location coordinates are invalid.',
    )
  }

  const accuracyMeters =
    typeof rawLocation.accuracyMeters === 'number' &&
    Number.isFinite(rawLocation.accuracyMeters) &&
    rawLocation.accuracyMeters >= 0
      ? Math.round(rawLocation.accuracyMeters)
      : null

  const areaLabel = String(rawLocation.areaLabel || '')
    .trim()
    .slice(0, 120)

  return {
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    accuracyMeters,
    areaLabel,
    mapsUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=16/${lat.toFixed(5)}/${lng.toFixed(5)}`,
    capturedAt: new Date(),
  }
}

function toPublicContact(contact) {
  return {
    id: contact.id,
    name: contact.name,
    relationship: contact.relationship,
    phone: contact.phone,
    email: contact.email || '',
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  }
}

function toPublicSosEvent(ev) {
  return {
    id: ev.id,
    status: ev.status,
    emergencyMessage: ev.emergencyMessage,
    locationShared: Boolean(ev.locationShared),
    locationSnapshot: ev.locationSnapshot || null,
    recipientNotifications: ev.recipientNotifications || [],
    confirmedAt: ev.confirmedAt || null,
    cancelledAt: ev.cancelledAt || null,
    acknowledgedAt: ev.acknowledgedAt || null,
    acknowledgementNote: ev.acknowledgementNote || '',
    retentionExpiresAt: ev.retentionExpiresAt,
    createdAt: ev.createdAt,
    updatedAt: ev.updatedAt,
  }
}

/**
 * Coordinates private Trusted Contacts management and user-confirmed SOS
 * emergency assistance events without automatic police or SMS claims.
 */
export function createSosService({
  sosStore,
  emailService = null,
  config = {},
  nowProvider = () => new Date(),
}) {
  const duplicateWindowMs =
    (config.sosDuplicateWindowSeconds ?? 60) * 1000
  const retentionHours = config.sosRetentionHours ?? 72

  return {
    async getSosState({ userId }) {
      const now = nowProvider()
      const [contacts, events] = await Promise.all([
        sosStore.listTrustedContactsForUser(userId),
        sosStore.listRecentSosEventsForUser(userId, { limit: 10, now }),
      ])

      const emailConfigured = Boolean(emailService?.isConfigured?.())

      return {
        contacts: contacts.map(toPublicContact),
        recentEvents: events.map(toPublicSosEvent),
        emergencyHelplines: INDIA_EMERGENCY_HELPLINES,
        capabilities: {
          emailConfigured,
          smsAutomationSupported: false,
          autoPoliceDispatchSupported: false,
          maxTrustedContacts: MAX_TRUSTED_CONTACTS,
          retentionHours,
        },
        notices: {
          retentionPolicy: `SOS event records and any optional location snapshots auto-expire after ${retentionHours} hours.`,
          smsDisclaimer:
            'SafePath AI prepares SMS text on your device for manual sending and does not deliver SMS automatically.',
          emailDisclaimer: emailConfigured
            ? 'Email alerts are sent via Resend after confirmation. Provider acceptance does not confirm the contact has read the alert.'
            : 'Email alert delivery is not configured on the server (set RESEND_API_KEY and RESEND_FROM_EMAIL in backend/.env). Manual SMS and direct 112 calling remain available.',
        },
      }
    },

    async addTrustedContact({ userId, name, relationship, phone, email }) {
      const count = await sosStore.countTrustedContactsForUser(userId)
      if (count >= MAX_TRUSTED_CONTACTS) {
        throw badRequest(
          'MAX_TRUSTED_CONTACTS_REACHED',
          `You can save up to ${MAX_TRUSTED_CONTACTS} trusted emergency contacts.`,
        )
      }

      const validated = validateTrustedContactInput({
        name,
        relationship,
        phone,
        email,
      })

      const duplicatePhone = await sosStore.findTrustedContactByPhoneForUser(
        validated.phoneNormalized,
        userId,
      )
      if (duplicatePhone) {
        throw conflict(
          'DUPLICATE_TRUSTED_CONTACT',
          'A trusted contact with this phone number is already saved.',
        )
      }

      const created = await sosStore.createTrustedContact({
        userId,
        ...validated,
        now: nowProvider(),
      })
      return toPublicContact(created)
    },

    async updateTrustedContact({
      userId,
      contactId,
      name,
      relationship,
      phone,
      email,
    }) {
      const existing = await sosStore.findTrustedContactByIdForUser(
        contactId,
        userId,
      )
      if (!existing) {
        throw notFound(
          'TRUSTED_CONTACT_NOT_FOUND',
          'Trusted contact was not found for your account.',
        )
      }

      const validated = validateTrustedContactInput({
        name,
        relationship,
        phone,
        email,
      })

      const duplicatePhone = await sosStore.findTrustedContactByPhoneForUser(
        validated.phoneNormalized,
        userId,
      )
      if (duplicatePhone && duplicatePhone.id !== existing.id) {
        throw conflict(
          'DUPLICATE_TRUSTED_CONTACT',
          'Another trusted contact on your account already uses this phone number.',
        )
      }

      const updated = await sosStore.updateTrustedContactForUser({
        contactId: existing.id,
        userId,
        ...validated,
        now: nowProvider(),
      })
      return toPublicContact(updated)
    },

    async deleteTrustedContact({ userId, contactId }) {
      const deleted = await sosStore.deleteTrustedContactForUser(
        contactId,
        userId,
      )
      if (!deleted) {
        throw notFound(
          'TRUSTED_CONTACT_NOT_FOUND',
          'Trusted contact was not found for your account.',
        )
      }
      return { deleted: true, contactId }
    },

    async prepareSosEvent({
      userId,
      requester,
      customMessage,
      locationShared = false,
      locationSnapshot = null,
      selectedContactIds,
      idempotencyKey = null,
    }) {
      const now = nowProvider()
      const cleanIdempotency = idempotencyKey
        ? String(idempotencyKey).trim().slice(0, 80)
        : null

      const duplicate = await sosStore.findRecentDuplicateSosEvent({
        userId,
        idempotencyKey: cleanIdempotency,
        since: new Date(now.getTime() - duplicateWindowMs),
      })

      if (duplicate) {
        if (duplicate.status === 'PREPARED' && cleanIdempotency) {
          return {
            event: toPublicSosEvent(duplicate),
            reusedDraft: true,
          }
        }
        throw conflict(
          'DUPLICATE_SOS_PREVENTED',
          'An active SOS event was recently confirmed. Manage or cancel that event instead of sending duplicate alerts.',
        )
      }

      const defaultMessage = `Emergency check-in from ${requester?.name || 'SafePath user'}: I need assistance and may be unable to answer immediately. Please call me back or escalate to 112 if unreachable.`
      const cleanedMessage = String(customMessage || defaultMessage)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 600)

      if (cleanedMessage.length < 10) {
        throw badRequest(
          'INVALID_SOS_MESSAGE',
          'Emergency assistance message must be at least 10 characters.',
        )
      }

      const sanitizedLocation = sanitizeLocationSnapshot(
        locationSnapshot,
        Boolean(locationShared),
      )

      const userContacts = await sosStore.listTrustedContactsForUser(userId)
      const selectedSet =
        Array.isArray(selectedContactIds) && selectedContactIds.length > 0
          ? new Set(selectedContactIds.map((id) => String(id)))
          : null

      const recipients = selectedSet
        ? userContacts.filter((c) => selectedSet.has(String(c.id)))
        : userContacts

      const recipientNotifications = recipients.map((c) => ({
        contactId: c.id,
        contactName: c.name,
        relationship: c.relationship,
        phoneMasked: maskPhone(c.phone),
        emailMasked: c.email ? maskEmail(c.email) : '',
        channel: c.email ? 'EMAIL' : 'MANUAL_SMS_INTENT',
        status: 'PREPARED',
        statusDetail: c.email
          ? 'Email alert prepared awaiting your final confirmation.'
          : 'No email saved — prepare manual SMS or direct phone call from your device.',
        providerMessageId: null,
        updatedAt: now,
      }))

      const retentionExpiresAt = new Date(
        now.getTime() + retentionHours * 60 * 60 * 1000,
      )

      const created = await sosStore.createSosEvent({
        userId,
        status: 'PREPARED',
        idempotencyKey: cleanIdempotency,
        emergencyMessage: cleanedMessage,
        locationShared: Boolean(sanitizedLocation),
        locationSnapshot: sanitizedLocation,
        recipientNotifications,
        retentionExpiresAt,
        createdAt: now,
      })

      return {
        event: toPublicSosEvent(created),
        reusedDraft: false,
      }
    },

    async confirmSosEvent({ userId, requester, eventId }) {
      const existing = await sosStore.findSosEventByIdForUser(eventId, userId)
      if (!existing) {
        throw notFound(
          'SOS_EVENT_NOT_FOUND',
          'Requested SOS event was not found for your account.',
        )
      }

      if (existing.status === 'CANCELLED') {
        throw conflict(
          'SOS_EVENT_CANCELLED',
          'This SOS draft was already cancelled and cannot be confirmed.',
        )
      }

      if (existing.status === 'ACTIVE' || existing.status === 'ACKNOWLEDGED') {
        throw conflict(
          'DUPLICATE_SOS_PREVENTED',
          'This SOS event was already confirmed and submitted.',
        )
      }

      const now = nowProvider()
      const recentActive = await sosStore.findRecentDuplicateSosEvent({
        userId,
        idempotencyKey: null,
        since: new Date(now.getTime() - duplicateWindowMs),
      })
      if (recentActive && recentActive.id !== existing.id) {
        throw conflict(
          'DUPLICATE_SOS_PREVENTED',
          'Another SOS event is already active within the duplicate prevention window.',
        )
      }

      const userContacts = await sosStore.listTrustedContactsForUser(userId)
      const contactById = new Map(userContacts.map((c) => [c.id, c]))

      const updatedNotifications = []
      let providerAcceptedCount = 0
      let failedCount = 0
      let manualOnlyCount = 0

      for (const entry of existing.recipientNotifications || []) {
        const contact = contactById.get(entry.contactId)

        if (!contact || !contact.email) {
          manualOnlyCount += 1
          updatedNotifications.push({
            ...entry,
            status: contact ? 'SKIPPED_NO_EMAIL' : 'FAILED',
            statusDetail: contact
              ? 'No email address saved for this contact. Use the manual SMS or Call button directly.'
              : 'Contact no longer exists on account.',
            updatedAt: now,
          })
          continue
        }

        // Transition PREPARED -> SUBMITTED before invoking external provider
        const submittedEntry = {
          ...entry,
          status: 'SUBMITTED',
          statusDetail: 'Submitting emergency email alert to Resend API.',
          updatedAt: now,
        }

        try {
          if (!emailService || !emailService.isConfigured?.()) {
            failedCount += 1
            updatedNotifications.push({
              ...submittedEntry,
              status: 'FAILED',
              statusDetail:
                'Email provider is not configured on the server (set RESEND_API_KEY and RESEND_FROM_EMAIL). Use manual SMS or direct 112 calling.',
              updatedAt: nowProvider(),
            })
            continue
          }

          const sendResult = await emailService.sendSosAlertEmail({
            to: contact.email,
            contactName: contact.name,
            requesterName: requester?.name,
            requesterEmail: requester?.email,
            customMessage: existing.emergencyMessage,
            locationSnapshot: existing.locationSnapshot,
            eventId: existing.id,
          })

          providerAcceptedCount += 1
          updatedNotifications.push({
            ...submittedEntry,
            status: 'PROVIDER_ACCEPTED',
            providerMessageId: sendResult?.id || null,
            statusDetail:
              'Accepted by email provider (Resend). Acceptance does not confirm your contact has read it—follow up by call/SMS if needed.',
            updatedAt: nowProvider(),
          })
        } catch (error) {
          failedCount += 1
          updatedNotifications.push({
            ...submittedEntry,
            status: 'FAILED',
            statusDetail:
              error?.message ||
              'Email provider rejected or failed to accept SOS email. Use manual SMS or call directly.',
            updatedAt: nowProvider(),
          })
        }
      }

      const updated = await sosStore.updateSosEventForUser({
        eventId: existing.id,
        userId,
        updates: {
          status: 'ACTIVE',
          confirmedAt: now,
          recipientNotifications: updatedNotifications,
        },
        now,
      })

      return {
        event: toPublicSosEvent(updated),
        summary: {
          totalRecipients: updatedNotifications.length,
          providerAcceptedCount,
          failedCount,
          manualOnlyCount,
          smsSentByServer: false,
          policeAutoContacted: false,
        },
        disclaimer:
          'SafePath AI does not send SMS or contact emergency services automatically. Provider acceptance indicates Resend queued the email, not that a recipient has read it.',
      }
    },

    async cancelSosEvent({ userId, eventId }) {
      const existing = await sosStore.findSosEventByIdForUser(eventId, userId)
      if (!existing) {
        throw notFound(
          'SOS_EVENT_NOT_FOUND',
          'Requested SOS event was not found for your account.',
        )
      }
      if (existing.status === 'CANCELLED') {
        return toPublicSosEvent(existing)
      }

      const now = nowProvider()
      const updated = await sosStore.updateSosEventForUser({
        eventId: existing.id,
        userId,
        updates: {
          status: 'CANCELLED',
          cancelledAt: now,
        },
        now,
      })
      return toPublicSosEvent(updated)
    },

    async acknowledgeSosEvent({ userId, eventId, note = '' }) {
      const existing = await sosStore.findSosEventByIdForUser(eventId, userId)
      if (!existing) {
        throw notFound(
          'SOS_EVENT_NOT_FOUND',
          'Requested SOS event was not found for your account.',
        )
      }
      if (existing.status === 'CANCELLED') {
        throw conflict(
          'SOS_EVENT_CANCELLED',
          'Cancelled SOS events cannot be marked acknowledged.',
        )
      }

      const now = nowProvider()
      const cleanedNote = String(note || '')
        .trim()
        .slice(0, 240)
      const nextRecipients = (existing.recipientNotifications || []).map(
        (entry) =>
          entry.status === 'PROVIDER_ACCEPTED' || entry.status === 'SUBMITTED'
            ? {
                ...entry,
                status: 'ACKNOWLEDGED',
                statusDetail:
                  cleanedNote ||
                  'User confirmed contact response / assistance acknowledged.',
                updatedAt: now,
              }
            : entry,
      )

      const updated = await sosStore.updateSosEventForUser({
        eventId: existing.id,
        userId,
        updates: {
          status: 'ACKNOWLEDGED',
          acknowledgedAt: now,
          acknowledgementNote: cleanedNote,
          recipientNotifications: nextRecipients,
        },
        now,
      })
      return toPublicSosEvent(updated)
    },
  }
}
