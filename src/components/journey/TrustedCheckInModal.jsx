import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  MessageSquare,
  PhoneCall,
  Send,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { requestTrustedContactCheckIn } from '../../services/journeyService'
import { fetchSosState } from '../../services/sosService'
import { cn } from '../../utils/cn'
import { ROUTES } from '../../utils/routes'
import {
  buildSmsHref,
  buildTelHref,
  getDeliveryStatusMeta,
} from '../../utils/sosDisplay'

export function TrustedCheckInModal({
  isOpen,
  onClose,
  journeyId,
  currentLocation = null,
  onNotificationSent,
}) {
  const [contacts, setContacts] = useState([])
  const [loadingContacts, setLoadingContacts] = useState(true)
  const [contactsError, setContactsError] = useState('')

  const [selectedContactId, setSelectedContactId] = useState('')
  const [includeLocation, setIncludeLocation] = useState(
    Boolean(currentLocation),
  )
  const [customMessage, setCustomMessage] = useState('')

  const [preparedPreview, setPreparedPreview] = useState(null)
  const [sendResult, setSendResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!isOpen) return undefined
    let cancelled = false

    fetchSosState()
      .then((res) => {
        if (cancelled) return
        const list = Array.isArray(res?.contacts) ? res.contacts : []
        setContacts(list)
        if (list[0]?.id) {
          setSelectedContactId((prev) => prev || list[0].id)
        }
        setLoadingContacts(false)
      })
      .catch((error) => {
        if (cancelled) return
        setContactsError(
          error?.message || 'Unable to load saved trusted contacts.',
        )
        setLoadingContacts(false)
      })

    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKey)
    }
  }, [busy, isOpen, onClose])

  if (!isOpen) return null

  const selectedContact =
    contacts.find((c) => c.id === selectedContactId) || null

  const handlePrepare = async (e) => {
    e.preventDefault()
    if (!selectedContactId || busy) return
    setActionError('')
    setBusy(true)
    try {
      const preview = await requestTrustedContactCheckIn(journeyId, {
        contactId: selectedContactId,
        mode: 'prepare',
        includeLocation: includeLocation && Boolean(currentLocation),
        locationSnapshot:
          includeLocation && currentLocation ? currentLocation : null,
        customMessage: customMessage.trim() || undefined,
      })
      setPreparedPreview(preview)
    } catch (error) {
      setActionError(
        error?.message || 'Unable to prepare trusted contact check-in.',
      )
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmSend = async () => {
    if (!preparedPreview || busy) return
    setActionError('')
    setBusy(true)
    try {
      const res = await requestTrustedContactCheckIn(journeyId, {
        contactId: selectedContactId,
        mode: 'confirm',
        includeLocation: includeLocation && Boolean(currentLocation),
        locationSnapshot:
          includeLocation && currentLocation ? currentLocation : null,
        customMessage: preparedPreview.messagePreview,
      })
      setSendResult(res)
      onNotificationSent?.(res.journey)
    } catch (error) {
      setActionError(
        error?.message || 'Unable to send check-in notification right now.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-forest/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trusted-checkin-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[24px] sm:rounded-[var(--radius-xl)] bg-surface border border-border-subtle shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-green">
              Single-Snapshot Check-In
            </p>
            <h2
              id="trusted-checkin-modal-title"
              className="mt-0.5 text-lg font-bold text-forest"
            >
              Update a Trusted Contact
            </h2>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close trusted contact check-in"
            className="rounded-full p-1.5 text-forest-muted hover:text-forest hover:bg-sage/40 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-[var(--radius-md)] border border-[#D9CCE8] bg-lavender/35 px-3 py-2 text-[11px] text-forest flex items-start gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Sends only a one-time status snapshot after your confirmation. No
            public live tracking links or continuous third-party broadcasts are
            created.
          </span>
        </div>

        {loadingContacts && (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-forest-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Loading saved contacts...</span>
          </div>
        )}

        {!loadingContacts && contactsError && (
          <p className="text-xs text-danger-soft">{contactsError}</p>
        )}

        {!loadingContacts && !contactsError && contacts.length === 0 && (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory p-4 space-y-2.5 text-xs text-forest">
            <p className="font-semibold">No trusted contacts configured yet</p>
            <p className="text-forest-muted leading-relaxed">
              Add at least one trusted family member or friend in Emergency
              Contacts to prepare confirmed Journey Guardian check-ins.
            </p>
            <Link
              to={ROUTES.SOS}
              onClick={onClose}
              className="inline-flex items-center rounded-[var(--radius-sm)] bg-forest px-3.5 py-2 text-xs font-semibold text-ivory"
            >
              Manage Contacts on SOS Page
            </Link>
          </div>
        )}

        {!loadingContacts && contacts.length > 0 && sendResult && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-[#B6D0BE] bg-sage/35 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-forest flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-muted-green" aria-hidden="true" />
                  Check-In Status Logged
                </span>
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    getDeliveryStatusMeta(sendResult.status).badgeClass,
                  )}
                >
                  {getDeliveryStatusMeta(sendResult.status).label}
                </span>
              </div>
              <p className="text-forest-muted leading-relaxed">
                {sendResult.notification?.statusDetail}
              </p>
            </div>

            {selectedContact && (
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildSmsHref(
                    selectedContact.phone,
                    sendResult.notification?.messagePreview || '',
                  )}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-2 text-xs font-semibold text-forest hover:bg-sage/40"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open manual SMS draft</span>
                </a>
                <a
                  href={buildTelHref(selectedContact.phone)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-2 text-xs font-semibold text-forest hover:bg-sage/40"
                >
                  <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Call {selectedContact.name}</span>
                </a>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {!loadingContacts && contacts.length > 0 && !sendResult && !preparedPreview && (
          <form onSubmit={handlePrepare} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="checkin-contact-select"
                className="block text-xs font-semibold text-forest"
              >
                Select trusted contact
              </label>
              <select
                id="checkin-contact-select"
                value={selectedContactId}
                onChange={(e) => setSelectedContactId(e.target.value)}
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.relationship}) —{' '}
                    {c.email ? c.email : 'Manual SMS / Call only'}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-3 text-xs text-forest cursor-pointer">
              <input
                type="checkbox"
                checked={includeLocation && Boolean(currentLocation)}
                disabled={!currentLocation}
                onChange={(e) => setIncludeLocation(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-forest shrink-0"
              />
              <span>
                {currentLocation
                  ? 'Include current one-time GPS snapshot link with ETA'
                  : 'Include location snapshot (no current GPS fix available; ETA and destination only)'}
              </span>
            </label>

            <div className="space-y-1.5">
              <label
                htmlFor="checkin-custom-note"
                className="block text-xs font-semibold text-forest"
              >
                Optional custom note (auto-fills destination & ETA if blank)
              </label>
              <textarea
                id="checkin-custom-note"
                rows={2}
                maxLength={400}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="On my way home safely along main road..."
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-xs sm:text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45 resize-y"
              />
            </div>

            {actionError && (
              <p className="text-xs text-danger-soft font-medium flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-4 py-2 text-xs font-semibold text-forest cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !selectedContactId}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 disabled:opacity-50 cursor-pointer"
              >
                {busy && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Prepare & Preview Message</span>
              </button>
            </div>
          </form>
        )}

        {!loadingContacts && !sendResult && preparedPreview && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-sage bg-ivory p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-forest">
                  Preview for {preparedPreview.contact?.name}
                </span>
                <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold text-forest">
                  Prepared (Not sent yet)
                </span>
              </div>
              <p className="rounded bg-surface border border-border-subtle p-2.5 text-forest leading-relaxed">
                {preparedPreview.messagePreview}
              </p>
              <p className="text-[11px] text-forest-muted">
                {preparedPreview.notice}
              </p>
            </div>

            {actionError && (
              <p className="text-xs text-danger-soft font-medium">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPreparedPreview(null)}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-xs font-semibold text-forest cursor-pointer"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmSend()}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 disabled:opacity-50 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {preparedPreview.contact?.hasEmail
                    ? 'Confirm & Send Email Check-In'
                    : 'Confirm & Open Manual SMS'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
