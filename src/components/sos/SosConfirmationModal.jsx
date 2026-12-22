import {
  AlertCircle,
  Loader2,
  MapPin,
  PhoneCall,
  ShieldAlert,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { confirmSosEvent, prepareSosEvent } from '../../services/sosService'
import { buildTelHref } from '../../utils/sosDisplay'

/**
 * Confirmation modal shown when the user activates SOS.
 * Reviews recipients, handles optional location state non-blockingly,
 * offers immediate 112 calling at all times, and prevents duplicate submission.
 */
export function SosConfirmationModal({
  isOpen,
  onClose,
  contacts = [],
  emailConfigured = false,
  shareLocation = false,
  geoState,
  initialMessage = '',
  idempotencyKey = '',
  onSosConfirmed,
}) {
  const [message, setMessage] = useState(initialMessage)
  const [selectedIds, setSelectedIds] = useState(() =>
    contacts.map((c) => c.id),
  )
  const [submitting, setSubmitting] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [showCall112Confirm, setShowCall112Confirm] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose, submitting])

  if (!isOpen) return null

  const toggleContact = (contactId) => {
    setSelectedIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId],
    )
  }

  const locationSnapshot =
    shareLocation && geoState?.status === 'granted' && geoState?.coords
      ? {
          lat: geoState.coords.latitude,
          lng: geoState.coords.longitude,
          accuracyMeters: geoState.accuracy,
        }
      : null

  const handleConfirmSos = async (event) => {
    event.preventDefault()
    if (submitting) return
    setConfirmError('')

    if (message.trim().length < 10) {
      setConfirmError(
        'Please enter an emergency message of at least 10 characters.',
      )
      return
    }

    setSubmitting(true)
    try {
      const prepared = await prepareSosEvent({
        customMessage: message.trim(),
        locationShared: Boolean(locationSnapshot),
        locationSnapshot,
        selectedContactIds: selectedIds,
        idempotencyKey,
      })

      const eventId = prepared?.event?.id
      if (!eventId) {
        throw new Error('Server did not return a prepared SOS draft ID.')
      }

      const confirmed = await confirmSosEvent(eventId)
      onSosConfirmed?.(confirmed)
      onClose?.()
    } catch (error) {
      setConfirmError(
        error?.message ||
          'Unable to submit SOS notification right now. Use Call 112 directly if you need immediate help.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-forest/40 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-confirm-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[24px] sm:rounded-[var(--radius-xl)] bg-surface border border-danger-soft/45 shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-danger-soft flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Confirm SOS Emergency Assistance
            </p>
            <h2
              id="sos-confirm-title"
              className="mt-0.5 text-lg font-bold text-forest"
            >
              Review Before Sending Alerts
            </h2>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Cancel and close SOS confirmation"
            className="rounded-full p-1.5 text-forest-muted hover:text-forest hover:bg-sage/40 cursor-pointer disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Immediate 112 Emergency Escape Hatch (NEVER delayed by location/server) */}
        <div className="rounded-[var(--radius-md)] border border-danger-soft/45 bg-peach/55 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-forest">
              Need police, ambulance, or urgent rescue immediately?
            </span>
            <button
              type="button"
              onClick={() => setShowCall112Confirm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-danger-soft px-3 py-1.5 text-xs font-bold text-surface hover:opacity-95 cursor-pointer"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Call 112 Directly</span>
            </button>
          </div>
          {showCall112Confirm && (
            <div className="rounded bg-surface border border-danger-soft/35 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-forest">
                Confirm opening phone dialer for 112?
              </span>
              <a
                href={buildTelHref('112')}
                className="rounded-[var(--radius-sm)] bg-danger-soft px-3 py-1 text-xs font-bold text-surface"
              >
                Confirm Dial 112
              </a>
            </div>
          )}
        </div>

        <form onSubmit={handleConfirmSos} className="space-y-4">
          {/* Location Sharing Status */}
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center gap-2 font-semibold text-forest">
              <MapPin className="h-3.5 w-3.5 text-muted-green shrink-0" aria-hidden="true" />
              <span>Location Snapshot Status</span>
            </div>
            {!shareLocation ? (
              <p className="text-forest-muted">
                Location sharing is turned off for this alert. Only your message
                will be sent.
              </p>
            ) : geoState?.status === 'requesting' ? (
              <p className="text-forest-muted flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>
                  Checking device GPS… You can still confirm SOS alerts or dial
                  112 without waiting.
                </span>
              </p>
            ) : locationSnapshot ? (
              <p className="text-muted-green font-medium">
                GPS location ready ({locationSnapshot.lat.toFixed(4)},{' '}
                {locationSnapshot.lng.toFixed(4)}
                {locationSnapshot.accuracyMeters
                  ? ` • ±${locationSnapshot.accuracyMeters} m`
                  : ''}
                ). Auto-deletes after 72 hours.
              </p>
            ) : (
              <p className="text-danger-soft font-medium">
                {geoState?.errorMessage ||
                  'Location unavailable — continuing cleanly without GPS coordinates.'}
              </p>
            )}
          </div>

          {/* Recipients Preview */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-forest">
              Intended Trusted Recipients ({selectedIds.length})
            </p>
            {contacts.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory p-3 text-xs text-forest-muted leading-relaxed">
                No trusted contacts saved. Confirming will still log this SOS
                checkpoint and show quick 112 calling and manual options, or
                cancel to add trusted contacts first.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {contacts.map((contact) => {
                  const checked = selectedIds.includes(contact.id)
                  return (
                    <li key={contact.id}>
                      <label className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory/75 p-2.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleContact(contact.id)}
                          className="mt-0.5 h-4 w-4 accent-forest shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-forest">
                            {contact.name} ({contact.relationship})
                          </span>
                          <p className="text-[11px] text-forest-muted truncate">
                            {contact.email
                              ? `Email (${contact.email}) • ${emailConfigured ? 'Resend queued' : 'Email unconfigured'} + Manual SMS`
                              : `Phone (${contact.phone}) • Manual SMS / Call only`}
                          </p>
                        </div>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* Editable Emergency Message */}
          <div className="space-y-1.5">
            <label
              htmlFor="sos-emergency-message"
              className="block text-xs font-semibold text-forest"
            >
              Emergency message to confirm
            </label>
            <textarea
              id="sos-emergency-message"
              rows={3}
              required
              maxLength={600}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-danger-soft/45 resize-y"
            />
            <p className="text-[11px] text-forest-muted leading-snug">
              SafePath AI sends emails only through Resend when configured. SMS
              must be sent manually from your device; police/112 are never
              dialed automatically.
            </p>
          </div>

          {confirmError && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] bg-peach/70 border border-danger-soft/35 px-3 py-2 text-xs text-danger-soft flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{confirmError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-4 py-2.5 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer disabled:opacity-50"
            >
              Cancel SOS
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-danger-soft px-4 py-2.5 text-xs font-bold text-surface hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-55"
            >
              {submitting && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>
                {submitting ? 'Submitting SOS...' : 'Confirm & Send SOS Alerts'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
