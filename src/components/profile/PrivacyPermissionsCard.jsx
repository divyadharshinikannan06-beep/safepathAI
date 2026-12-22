import {
  AlertCircle,
  CheckCircle2,
  Database,
  LocateFixed,
  Mic,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useGeolocation } from '../../hooks/useGeolocation'
import { cn } from '../../utils/cn'

function formatPermissionBadge(state) {
  switch (state) {
    case 'granted':
      return {
        label: 'Granted',
        badgeClass: 'bg-sage/55 border-[#B6D0BE] text-forest',
      }
    case 'denied':
      return {
        label: 'Blocked in browser',
        badgeClass: 'bg-peach/65 border-danger-soft/35 text-danger-soft',
      }
    case 'prompt':
      return {
        label: 'Ask when needed',
        badgeClass: 'bg-lavender/50 border-[#D9CCE8] text-forest',
      }
    case 'unsupported':
    case 'unavailable':
      return {
        label: 'Checked when used',
        badgeClass: 'bg-ivory border-border-subtle text-forest-muted',
      }
    default:
      return {
        label: 'Checking...',
        badgeClass: 'bg-ivory border-border-subtle text-forest-muted',
      }
  }
}

function formatDateTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Displays passive browser permission statuses, explicit opt-in location
 * testing, data retention policies, and account deletion request controls.
 */
export function PrivacyPermissionsCard({
  deletionRequest,
  retentionHours = 72,
  onSubmitDeletionRequest,
  onCancelDeletionRequest,
  deletionBusy = false,
  deletionFeedback = null,
}) {
  const geolocation = useGeolocation()
  const [geoPermStatus, setGeoPermStatus] = useState('checking')
  const [micPermStatus, setMicPermStatus] = useState('checking')

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deletionReason, setDeletionReason] = useState('')

  useEffect(() => {
    let cancelled = false
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      queueMicrotask(() => {
        if (!cancelled) {
          setGeoPermStatus('unsupported')
          setMicPermStatus('unsupported')
        }
      })
      return undefined
    }

    const cleanups = []

    Promise.resolve(navigator.permissions.query({ name: 'geolocation' }))
      .then((perm) => {
        if (cancelled) return
        setGeoPermStatus(perm.state || 'prompt')
        const handleChange = () => {
          if (!cancelled) setGeoPermStatus(perm.state || 'prompt')
        }
        perm.addEventListener?.('change', handleChange)
        cleanups.push(() => perm.removeEventListener?.('change', handleChange))
      })
      .catch(() => {
        if (!cancelled) setGeoPermStatus('unavailable')
      })

    Promise.resolve(navigator.permissions.query({ name: 'microphone' }))
      .then((perm) => {
        if (cancelled) return
        setMicPermStatus(perm.state || 'prompt')
        const handleChange = () => {
          if (!cancelled) setMicPermStatus(perm.state || 'prompt')
        }
        perm.addEventListener?.('change', handleChange)
        cleanups.push(() => perm.removeEventListener?.('change', handleChange))
      })
      .catch(() => {
        if (!cancelled) setMicPermStatus('unavailable')
      })

    return () => {
      cancelled = true
      cleanups.forEach((fn) => fn())
    }
  }, [])

  const effectiveGeoState =
    geolocation.status === 'granted'
      ? 'granted'
      : geolocation.status === 'denied'
        ? 'denied'
        : geoPermStatus

  const geoBadge = formatPermissionBadge(effectiveGeoState)
  const micBadge = formatPermissionBadge(micPermStatus)

  const handleConfirmDeletion = async (event) => {
    event.preventDefault()
    const ok = await onSubmitDeletionRequest?.(deletionReason)
    if (ok) {
      setConfirmOpen(false)
      setDeletionReason('')
    }
  }

  return (
    <section
      aria-labelledby="privacy-permissions-heading"
      className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-5"
    >
      <div className="space-y-1">
        <h2
          id="privacy-permissions-heading"
          className="text-base font-bold text-forest"
        >
          Privacy, Permissions & Data Control
        </h2>
        <p className="text-xs text-forest-muted leading-relaxed">
          Permissions are requested strictly when you trigger a feature.
          Background GPS tracking and passive microphone listening are disabled
          by design.
        </p>
      </div>

      {/* Permission Rows */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/85 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-forest">
              <LocateFixed className="h-4 w-4 text-muted-green" aria-hidden="true" />
              <span>Location Access</span>
            </div>
            <span
              className={cn(
                'inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                geoBadge.badgeClass,
              )}
            >
              {geoBadge.label}
            </span>
          </div>
          <p className="text-[11px] text-forest-muted leading-relaxed">
            Used only when you click Locate on Home/Explore, attach an SOS
            snapshot, or enable foreground Journey updates.
          </p>
          <button
            type="button"
            onClick={geolocation.requestLocation}
            disabled={geolocation.status === 'requesting'}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {geolocation.status === 'requesting'
                ? 'Requesting...'
                : 'Check Location Permission'}
            </span>
          </button>
          {geolocation.status === 'granted' && geolocation.coords && (
            <p className="text-[11px] text-forest flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-muted-green shrink-0" aria-hidden="true" />
              <span>
                Foreground GPS available (±
                {Math.round(geolocation.accuracy || 0)} m)
              </span>
            </p>
          )}
          {geolocation.error && (
            <p className="text-[11px] text-danger-soft leading-snug">
              {geolocation.error}
            </p>
          )}
        </div>

        <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/85 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-forest">
              <Mic className="h-4 w-4 text-muted-green" aria-hidden="true" />
              <span>Microphone Access</span>
            </div>
            <span
              className={cn(
                'inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                micBadge.badgeClass,
              )}
            >
              {micBadge.label}
            </span>
          </div>
          <p className="text-[11px] text-forest-muted leading-relaxed">
            Requested solely when you press the microphone button in AI
            Companion for single-utterance dictation. Audio is never saved or
            uploaded by SafePath AI.
          </p>
        </div>
      </div>

      {/* Retention summary */}
      <div className="rounded-[var(--radius-md)] border border-border-subtle bg-lavender/35 p-3.5 space-y-1.5 text-xs">
        <div className="flex items-center gap-2 font-bold text-forest">
          <Database className="h-4 w-4 text-forest" aria-hidden="true" />
          <span>Data Retention & Minimization</span>
        </div>
        <ul className="list-disc pl-4 space-y-1 text-[11px] text-forest-muted leading-relaxed">
          <li>
            SOS events and optional GPS snapshots auto-expire after{' '}
            {retentionHours} hours.
          </li>
          <li>
            Journey Guardian check-in summaries auto-expire after 72 hours;
            continuous GPS trails are never persisted.
          </li>
          <li>
            Community hazard reports generalize locations (~350 m area) without
            exposing reporter names or email addresses.
          </li>
          <li>
            Companion chat messages stay session-only inside your current
            browser tab.
          </li>
        </ul>
      </div>

      {/* Account Data Deletion Request */}
      <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-xs sm:text-sm font-bold text-forest">
              Account Data Deletion Request
            </h3>
            <p className="text-[11px] text-forest-muted leading-relaxed">
              Submit or withdraw an authenticated request to delete your
              SafePath AI profile, preferences, and saved trusted contacts.
            </p>
          </div>
          {deletionRequest?.status === 'REQUESTED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-peach/70 border border-danger-soft/35 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
              <ShieldAlert className="h-3.5 w-3.5 text-danger-soft" aria-hidden="true" />
              Request recorded
            </span>
          )}
        </div>

        {deletionFeedback && (
          <p
            role="status"
            className={cn(
              'rounded-[var(--radius-sm)] border px-3 py-2 text-[11px] flex items-center gap-1.5',
              deletionFeedback.type === 'error'
                ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
                : 'bg-sage/40 border-[#B6D0BE] text-forest',
            )}
          >
            {deletionFeedback.type === 'error' ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
            )}
            <span>{deletionFeedback.message}</span>
          </p>
        )}

        {deletionRequest?.status === 'REQUESTED' ? (
          <div className="space-y-2.5 text-xs">
            <div className="rounded-[var(--radius-sm)] bg-surface border border-border-subtle p-3 space-y-1 text-[11px]">
              <p className="font-semibold text-forest">
                Deletion request active
                {deletionRequest.requestedAt
                  ? ` since ${formatDateTime(deletionRequest.requestedAt)}`
                  : ''}
              </p>
              {deletionRequest.reason && (
                <p className="text-forest-muted">
                  Note: &ldquo;{deletionRequest.reason}&rdquo;
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={deletionBusy}
              onClick={() => void onCancelDeletionRequest?.()}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/35 transition-colors cursor-pointer disabled:opacity-50"
            >
              {deletionBusy ? 'Updating...' : 'Cancel Deletion Request'}
            </button>
          </div>
        ) : confirmOpen ? (
          <form onSubmit={handleConfirmDeletion} className="space-y-3">
            <div>
              <label
                htmlFor="deletion-reason-input"
                className="block text-[11px] font-semibold text-forest mb-1"
              >
                Optional reason (max 240 characters)
              </label>
              <textarea
                id="deletion-reason-input"
                rows={2}
                maxLength={240}
                value={deletionReason}
                onChange={(e) => setDeletionReason(e.target.value)}
                placeholder="Optional feedback before requesting deletion"
                className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 text-xs text-forest focus:border-muted-green focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={deletionBusy}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-danger-soft px-3.5 py-2 text-xs font-semibold text-surface hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {deletionBusy ? 'Recording...' : 'Confirm Deletion Request'}
                </span>
              </button>
              <button
                type="button"
                disabled={deletionBusy}
                onClick={() => setConfirmOpen(false)}
                className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-forest cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-danger-soft/45 bg-surface px-3.5 py-2 text-xs font-semibold text-danger-soft hover:bg-peach/45 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Request Account Data Deletion</span>
          </button>
        )}
      </div>
    </section>
  )
}
