import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  MessageSquare,
  PhoneCall,
  RotateCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { SosConfirmationModal } from '../components/sos/SosConfirmationModal'
import { TrustedContactsPanel } from '../components/sos/TrustedContactsPanel'
import { useAuth } from '../hooks/useAuth'
import { useGeolocation } from '../hooks/useGeolocation'
import { usePreferences } from '../hooks/usePreferences'
import { useTravelContext } from '../hooks/useTravelContext'
import {
  acknowledgeSosEvent,
  cancelSosEvent,
  fetchSosState,
} from '../services/sosService'
import { cn } from '../utils/cn'
import {
  INDIA_EMERGENCY_HELPLINES,
  buildSmsHref,
  buildTelHref,
  getDeliveryStatusMeta,
  getEventStatusMeta,
} from '../utils/sosDisplay'

let sosDraftSequence = 0

function nextIdempotencyKey() {
  sosDraftSequence += 1
  return `sos-draft-${sosDraftSequence}-${Date.now()}`
}

export function SosPage() {
  const { user } = useAuth()
  const location = useLocation()
  const { preferences } = usePreferences()
  const { travelSnapshot } = useTravelContext()
  const geolocation = useGeolocation()

  const fromCompanion = Boolean(location.state?.fromCompanion)
  const companionDraftNote = String(location.state?.draftNote || '').trim()

  const [sosState, setSosState] = useState({
    contacts: [],
    recentEvents: [],
    emergencyHelplines: INDIA_EMERGENCY_HELPLINES,
    capabilities: {
      emailConfigured: false,
      smsAutomationSupported: false,
      autoPoliceDispatchSupported: false,
      maxTrustedContacts: 5,
      retentionHours: 72,
    },
    notices: {
      retentionPolicy:
        'SOS event records and optional location snapshots auto-expire after 72 hours.',
      smsDisclaimer:
        'SMS alerts open your messaging app for manual sending and are never auto-sent by the server.',
      emailDisclaimer:
        'Email delivery requires server Resend configuration; accepted emails are not assumed read.',
    },
  })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const [shareLocationOverride, setShareLocationOverride] = useState(null)
  const shareLocation =
    shareLocationOverride !== null
      ? shareLocationOverride
      : Boolean(preferences.defaultShareLocationSnapshot)
  const [confirmModalOpen, setConfirmModalOpen] = useState(false)
  const [draftKey, setDraftKey] = useState('')

  const [pendingDialConfirm, setPendingDialConfirm] = useState(null)
  const [actionLoadingId, setActionLoadingId] = useState('')
  const [actionError, setActionError] = useState('')

  const triggerReload = () => {
    setRefreshTick((prev) => prev + 1)
  }

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetchSosState({ signal: controller.signal })
      .then((res) => {
        if (cancelled) return
        setSosState((prev) => ({
          ...prev,
          ...res,
        }))
        setLoadError('')
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setLoadError(
          error?.message ||
            'Unable to reach SOS backend right now. Direct 112 calling below remains available.',
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [refreshTick])

  const defaultEmergencyMessage = useMemo(() => {
    if (companionDraftNote) return companionDraftNote
    const routeHint = travelSnapshot?.destinationLabel
      ? ` while heading toward ${travelSnapshot.destinationLabel}`
      : ''
    return `Emergency check-in from ${user?.name || 'SafePath user'}${routeHint}: I may need assistance and cannot talk right now. Please call me back or escalate to 112 if unreachable.`
  }, [companionDraftNote, travelSnapshot?.destinationLabel, user?.name])

  const activeEvent = useMemo(
    () =>
      sosState.recentEvents.find((ev) => ev.status === 'ACTIVE') ||
      sosState.recentEvents[0] ||
      null,
    [sosState.recentEvents],
  )

  const contactsById = useMemo(
    () => new Map(sosState.contacts.map((c) => [c.id, c])),
    [sosState.contacts],
  )

  const handleActivateSos = () => {
    setActionError('')
    setDraftKey(nextIdempotencyKey())
    if (shareLocation && geolocation.status !== 'granted') {
      geolocation.requestLocation()
    }
    setConfirmModalOpen(true)
  }

  const handleCancelSos = async (eventId) => {
    setActionError('')
    setActionLoadingId(eventId)
    try {
      await cancelSosEvent(eventId)
      triggerReload()
    } catch (error) {
      setActionError(error?.message || 'Unable to cancel SOS event right now.')
    } finally {
      setActionLoadingId('')
    }
  }

  const handleAcknowledgeSos = async (eventId) => {
    setActionError('')
    setActionLoadingId(eventId)
    try {
      await acknowledgeSosEvent(eventId, {
        note: 'User confirmed assistance / response received.',
      })
      triggerReload()
    } catch (error) {
      setActionError(
        error?.message || 'Unable to mark SOS event acknowledged right now.',
      )
    } finally {
      setActionLoadingId('')
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="rounded-[var(--radius-xl)] bg-surface border border-emergency/35 p-4 sm:p-5 shadow-[0_10px_28px_-18px_rgba(38,59,53,0.18)] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emergency-tint border border-emergency/30 px-3 py-0.5 text-[11px] font-bold text-danger-soft">
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            SOS & Emergency Assistance
          </span>
          <span className="text-[11px] font-medium text-forest-muted">
            Explicit user confirmation required • Zero auto-dispatch
          </span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-forest tracking-tight">
          Emergency Assistance & Trusted Contacts
        </h1>
        <p className="text-xs sm:text-sm text-forest-muted leading-relaxed max-w-2xl">
          Access immediate India emergency helplines (112) at any time, manage
          trusted contacts, and explicitly confirm alert emails or manual SMS
          check-ins when needed.
        </p>
      </header>

      {fromCompanion && (
        <div
          role="note"
          className="rounded-[var(--radius-lg)] border border-lavender bg-lavender/45 px-4 py-3 text-xs text-forest flex items-start gap-2.5"
        >
          <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Opened from <strong>SafePath Travel Companion</strong>. Review
            recipients or helplines and confirm explicitly before taking any
            external action.
          </span>
        </div>
      )}

      {/* 1. Direct Emergency Calling Bar (works even offline, with 0 contacts, or if GPS denied) */}
      <section
        aria-labelledby="emergency-calling-heading"
        className="rounded-[var(--radius-xl)] bg-surface border border-danger-soft/45 p-4 sm:p-5 space-y-3 shadow-[0_8px_22px_-16px_rgba(198,93,93,0.3)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="emergency-calling-heading"
              className="text-base font-bold text-forest flex items-center gap-2"
            >
              <PhoneCall className="h-4.5 w-4.5 text-danger-soft" aria-hidden="true" />
              <span>Immediate Emergency Calling (India)</span>
            </h2>
            <p className="text-xs text-forest-muted mt-0.5">
              Always accessible without waiting for GPS permission, server
              checks, or saved contacts.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {INDIA_EMERGENCY_HELPLINES.map((helpline) => {
            const isPrimary = helpline.number === '112'
            return (
              <button
                key={helpline.id}
                type="button"
                onClick={() =>
                  setPendingDialConfirm({
                    label: helpline.label,
                    description: helpline.description,
                    href: buildTelHref(helpline.number),
                  })
                }
                className={cn(
                  'rounded-[var(--radius-md)] border p-3 text-left transition-colors cursor-pointer space-y-1',
                  isPrimary
                    ? 'bg-danger-soft text-surface border-danger-soft hover:opacity-95 shadow-sm'
                    : 'bg-peach/45 text-forest border-danger-soft/30 hover:bg-peach/75',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-sm font-bold">{helpline.shortLabel}</span>
                  <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </div>
                <p
                  className={cn(
                    'text-[10px] leading-snug',
                    isPrimary ? 'text-surface/90' : 'text-forest-muted',
                  )}
                >
                  {helpline.description}
                </p>
              </button>
            )
          })}
        </div>

        {pendingDialConfirm && (
          <div
            role="alertdialog"
            aria-label="Confirm emergency phone call"
            className="rounded-[var(--radius-md)] border border-danger-soft/50 bg-ivory p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="space-y-0.5 text-xs">
              <p className="font-bold text-forest">
                Confirm calling {pendingDialConfirm.label}?
              </p>
              <p className="text-forest-muted">
                This opens your device phone dialer; SafePath AI never dials or
                monitors calls automatically.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={pendingDialConfirm.href}
                onClick={() => setPendingDialConfirm(null)}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-danger-soft px-3.5 py-2 text-xs font-bold text-surface"
              >
                <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Confirm & Open Dialer</span>
              </a>
              <button
                type="button"
                onClick={() => setPendingDialConfirm(null)}
                className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs font-semibold text-forest cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Prominent SOS Trigger & Opt-in Location Control */}
      <section
        aria-labelledby="sos-trigger-heading"
        className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.18)] flex flex-col md:flex-row md:items-center md:justify-between gap-5"
      >
        <div className="space-y-3 max-w-xl">
          <div className="space-y-1">
            <h2
              id="sos-trigger-heading"
              className="text-lg font-bold text-forest"
            >
              Notify Trusted Contacts with Confirmation
            </h2>
            <p className="text-xs sm:text-sm text-forest-muted leading-relaxed">
              Activating SOS lets you preview your message, recipients, and
              optional location before sending anything.
            </p>
          </div>

          <label className="inline-flex items-start gap-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/80 px-3.5 py-2.5 cursor-pointer text-xs text-forest">
            <input
              type="checkbox"
              checked={shareLocation}
              onChange={(e) => setShareLocationOverride(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-forest shrink-0"
            />
            <span>
              <strong>Include optional GPS location snapshot</strong> when
              activating SOS (if denied or unavailable, alerts and 112 calling
              still work cleanly).
            </span>
          </label>

          <div className="flex flex-wrap gap-2 text-[11px]">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium',
                sosState.capabilities?.emailConfigured
                  ? 'border-[#B6D0BE] bg-sage/55 text-forest'
                  : 'border-[#E6C7BA] bg-peach/60 text-forest',
              )}
            >
              {sosState.capabilities?.emailConfigured
                ? 'Resend Email Alerts Ready'
                : 'Resend Sender Unconfigured (Manual SMS & 112 Active)'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-ivory px-2.5 py-0.5 text-forest-muted">
              SMS: Manual device app only
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleActivateSos}
          className="shrink-0 flex flex-col items-center justify-center rounded-[22px] bg-danger-soft text-surface px-7 py-5 min-w-[200px] shadow-[0_12px_28px_-10px_rgba(198,93,93,0.65)] hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer"
        >
          <ShieldAlert className="h-7 w-7 mb-1.5" aria-hidden="true" />
          <span className="text-base font-bold tracking-tight">
            Activate SOS
          </span>
          <span className="text-[11px] text-surface/90 mt-0.5">
            Review & confirm first
          </span>
        </button>
      </section>

      {loading && (
        <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-6 flex items-center justify-center">
          <LoadingIndicator label="Loading trusted contacts and SOS status" showLabel />
        </div>
      )}

      {!loading && loadError && (
        <div
          role="alert"
          className="rounded-[var(--radius-lg)] bg-peach/65 border border-danger-soft/35 p-4 text-xs text-forest flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-danger-soft shrink-0 mt-0.5" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={triggerReload}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-3 py-1.5 font-semibold text-forest cursor-pointer"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] bg-peach/70 border border-danger-soft/35 px-3.5 py-2.5 text-xs text-danger-soft flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* 3. Active / Latest SOS Assistance Event Status Panel */}
      {!loading && activeEvent && (
        <section
          aria-labelledby="sos-status-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[0_8px_24px_-16px_rgba(38,59,53,0.16)] space-y-3.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="sos-status-heading"
                  className="text-base font-bold text-forest"
                >
                  Latest SOS Assistance Event
                </h2>
                <span
                  className={cn(
                    'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    getEventStatusMeta(activeEvent.status).badgeClass,
                  )}
                >
                  {getEventStatusMeta(activeEvent.status).label}
                </span>
              </div>
              <p className="text-[11px] text-forest-muted flex items-center gap-1.5">
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>
                  Created {new Date(activeEvent.createdAt).toLocaleString()}
                </span>
              </p>
            </div>

            {(activeEvent.status === 'ACTIVE' ||
              activeEvent.status === 'PREPARED') && (
              <div className="flex flex-wrap items-center gap-2">
                {activeEvent.status === 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={actionLoadingId === activeEvent.id}
                    onClick={() => void handleAcknowledgeSos(activeEvent.id)}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-sage/65 border border-[#B6D0BE] px-3 py-1.5 text-xs font-semibold text-forest hover:bg-sage cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark Acknowledged</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionLoadingId === activeEvent.id}
                  onClick={() => void handleCancelSos(activeEvent.id)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-1.5 text-xs font-semibold text-forest hover:bg-peach/50 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark I&apos;m Safe / Cancel</span>
                </button>
              </div>
            )}
          </div>

          <p className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle px-3.5 py-2.5 text-xs text-forest leading-relaxed">
            {activeEvent.emergencyMessage}
          </p>

          {activeEvent.locationSnapshot && (
            <p className="text-xs text-forest-muted flex flex-wrap items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-muted-green shrink-0" aria-hidden="true" />
              <span>
                Attached snapshot ({activeEvent.locationSnapshot.lat},{' '}
                {activeEvent.locationSnapshot.lng})
              </span>
              {activeEvent.locationSnapshot.mapsUrl && (
                <a
                  href={activeEvent.locationSnapshot.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-forest underline underline-offset-2"
                >
                  View on OpenStreetMap
                </a>
              )}
            </p>
          )}

          {activeEvent.recipientNotifications?.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-forest">
                Recipient Delivery Status
              </p>
              <ul className="space-y-2">
                {activeEvent.recipientNotifications.map((rec) => {
                  const statusMeta = getDeliveryStatusMeta(rec.status)
                  const contactObj = contactsById.get(rec.contactId)
                  const smsHref = contactObj
                    ? buildSmsHref(contactObj.phone, activeEvent.emergencyMessage)
                    : ''
                  return (
                    <li
                      key={`${activeEvent.id}-${rec.contactId}`}
                      className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-forest">
                          {rec.contactName} ({rec.relationship}) •{' '}
                          {rec.phoneMasked}
                        </span>
                        <span
                          className={cn(
                            'inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                            statusMeta.badgeClass,
                          )}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-forest-muted leading-snug">
                        {rec.statusDetail}
                      </p>
                      {contactObj && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDialConfirm({
                                label: `Call ${contactObj.name} (${contactObj.phone})`,
                                href: buildTelHref(contactObj.phone),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-sage/40 cursor-pointer"
                          >
                            <PhoneCall className="h-3 w-3" aria-hidden="true" />
                            <span>Call manually</span>
                          </button>
                          {smsHref && (
                            <a
                              href={smsHref}
                              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-sage/40"
                            >
                              <MessageSquare className="h-3 w-3" aria-hidden="true" />
                              <span>Open SMS draft</span>
                            </a>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {activeEvent.status === 'ACTIVE' && (
            <div className="rounded-[var(--radius-md)] border border-danger-soft/35 bg-peach/50 px-3.5 py-2.5 text-xs text-forest flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Cannot reach your trusted contact?</strong> Escalate
                directly by confirming emergency calling.
              </span>
              <button
                type="button"
                onClick={() =>
                  setPendingDialConfirm({
                    label: 'National Emergency Helpline (112)',
                    href: buildTelHref('112'),
                  })
                }
                className="rounded-[var(--radius-sm)] bg-danger-soft px-3 py-1.5 text-[11px] font-bold text-surface cursor-pointer"
              >
                Escalate to 112
              </button>
            </div>
          )}
        </section>
      )}

      {/* 4. Trusted Contacts Management */}
      {!loading && (
        <TrustedContactsPanel
          contacts={sosState.contacts}
          maxContacts={sosState.capabilities?.maxTrustedContacts || 5}
          emergencyDraft={defaultEmergencyMessage}
          onContactsChanged={triggerReload}
          onRequestCallConfirm={setPendingDialConfirm}
        />
      )}

      {/* 5. Honest Provider & Data Retention Disclosures */}
      <footer className="rounded-[var(--radius-lg)] border border-border-subtle bg-lavender/35 px-4 py-3 text-[11px] text-forest-muted space-y-1 leading-relaxed">
        <p>
          <strong className="text-forest">Provider & Delivery Honesty:</strong>{' '}
          {sosState.notices?.emailDisclaimer} {sosState.notices?.smsDisclaimer}
        </p>
        <p>
          <strong className="text-forest">Privacy Retention:</strong>{' '}
          {sosState.notices?.retentionPolicy}
        </p>
      </footer>

      <SosConfirmationModal
        key={draftKey || 'sos-modal'}
        isOpen={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        contacts={sosState.contacts}
        emailConfigured={Boolean(sosState.capabilities?.emailConfigured)}
        shareLocation={shareLocation}
        geoState={geolocation}
        initialMessage={defaultEmergencyMessage}
        idempotencyKey={draftKey}
        onSosConfirmed={() => {
          triggerReload()
        }}
      />
    </div>
  )
}
