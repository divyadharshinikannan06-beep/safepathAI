import {
  AlertCircle,
  Bell,
  Clock,
  Info,
  RotateCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { usePreferences } from '../hooks/usePreferences'
import { fetchCurrentJourney } from '../services/journeyService'
import { fetchSosState } from '../services/sosService'
import { cn } from '../utils/cn'
import { getJourneyStatusMeta } from '../utils/journeyProgress'
import { ROUTES } from '../utils/routes'
import { getEventStatusMeta } from '../utils/sosDisplay'

function formatEventTime(iso) {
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
 * Activity & Notifications Center (/notifications) rendering real authenticated
 * Journey Guardian, SOS, and preference statuses without fabricated alerts.
 */
export function NotificationsPage() {
  const { preferences } = usePreferences()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [journeyState, setJourneyState] = useState(null)
  const [sosState, setSosState] = useState(null)
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    Promise.all([
      fetchCurrentJourney({ signal: controller.signal }),
      fetchSosState({ signal: controller.signal }),
    ])
      .then(([journeyRes, sosRes]) => {
        if (cancelled) return
        setJourneyState(journeyRes)
        setSosState(sosRes)
        setLoadError('')
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setLoadError(
          error?.message ||
            'Unable to load recent Journey and SOS activity right now.',
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [refreshTick])

  const activeJourney = journeyState?.activeJourney || null
  const recentJourneys = journeyState?.recentJourneys || []
  const recentSosEvents = sosState?.recentEvents || []
  const deletionRequested =
    preferences?.deletionRequest?.status === 'REQUESTED'

  const hasAnyActivity =
    Boolean(activeJourney) ||
    recentJourneys.length > 0 ||
    recentSosEvents.length > 0 ||
    deletionRequested

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.18)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lavender/65 border border-[#D9CCE8] text-forest">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-forest tracking-tight">
              Activity & Notifications
            </h1>
            <p className="text-xs sm:text-sm text-forest-muted leading-relaxed">
              Live in-app status for active Journey Guardian check-ins, recent
              SOS email notifications, and account preferences.
            </p>
          </div>
        </div>

        <Link
          to={ROUTES.PROFILE}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/40 transition-colors"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Notification Settings</span>
        </Link>
      </header>

      {/* Honest delivery mode notice */}
      <div className="rounded-[var(--radius-lg)] border border-[#D9CCE8] bg-lavender/45 px-4 py-3 text-xs text-forest flex items-start gap-2.5">
        <Info className="h-4 w-4 text-forest shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Supported alerts notice:</strong> SafePath Web displays
          in-app Journey check-in reminders (currently{' '}
          <strong>
            {preferences.inAppJourneyReminders &&
            preferences.journeyReminderEnabled
              ? 'enabled'
              : 'paused'}
          </strong>
          ) and Resend email receipts for user-confirmed actions. Background web
          push notifications and automated SMS alerts are not active.
        </p>
      </div>

      {loading && (
        <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-8 flex items-center justify-center">
          <LoadingIndicator label="Loading real account activity" showLabel />
        </div>
      )}

      {!loading && loadError && (
        <div
          role="alert"
          className="rounded-[var(--radius-lg)] bg-peach/65 border border-danger-soft/35 p-4 text-xs text-forest flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setRefreshTick((prev) => prev + 1)
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-3 py-1.5 font-semibold text-forest cursor-pointer"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !loadError && !hasAnyActivity && (
        <div className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-6 text-center space-y-2.5">
          <p className="text-sm font-bold text-forest">
            No active safety check-ins or SOS events recorded
          </p>
          <p className="text-xs text-forest-muted max-w-md mx-auto leading-relaxed">
            When you start a Journey Guardian trip or confirm a trusted contact
            alert, verified timestamps and delivery statuses appear here.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <Link
              to={ROUTES.JOURNEY}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-sage/60 border border-[#B6D0BE] px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Journey Guardian</span>
            </Link>
            <Link
              to={ROUTES.SOS}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-peach/60 border border-danger-soft/35 px-3.5 py-2 text-xs font-semibold text-forest hover:bg-peach/80"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-danger-soft" aria-hidden="true" />
              <span>Open SOS Tools</span>
            </Link>
          </div>
        </div>
      )}

      {!loading && !loadError && hasAnyActivity && (
        <div className="space-y-4">
          {deletionRequested && (
            <section className="rounded-[var(--radius-lg)] bg-peach/50 border border-danger-soft/35 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Trash2
                  className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-bold text-forest">
                    Account Data Deletion Request Active
                  </p>
                  <p className="text-forest-muted">
                    Requested{' '}
                    {formatEventTime(preferences.deletionRequest?.requestedAt) ||
                      'recently'}
                    . Review or cancel anytime in Profile.
                  </p>
                </div>
              </div>
              <Link
                to={ROUTES.PROFILE}
                className="font-semibold text-forest underline underline-offset-2"
              >
                Review in Profile
              </Link>
            </section>
          )}

          {activeJourney && (
            <section
              aria-labelledby="notif-active-journey"
              className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="h-4 w-4 text-muted-green"
                    aria-hidden="true"
                  />
                  <h2
                    id="notif-active-journey"
                    className="text-sm font-bold text-forest"
                  >
                    Active Journey Guardian Check-In
                  </h2>
                </div>
                <span
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    getJourneyStatusMeta(activeJourney.status).badgeClass,
                  )}
                >
                  {getJourneyStatusMeta(activeJourney.status).label}
                </span>
              </div>

              <p className="text-xs text-forest-muted">
                Heading toward{' '}
                <strong className="text-forest">
                  {activeJourney.routeSummary?.destinationLabel}
                </strong>{' '}
                • Next check-in scheduled around{' '}
                <strong className="text-forest">
                  {formatEventTime(activeJourney.nextCheckInAt)}
                </strong>
              </p>

              <Link
                to={ROUTES.JOURNEY}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-3.5 py-2 text-xs font-semibold text-ivory hover:bg-forest/90"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Journey Check-In</span>
              </Link>
            </section>
          )}

          {recentSosEvents.length > 0 && (
            <section
              aria-labelledby="notif-sos-history"
              className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="notif-sos-history"
                  className="text-sm font-bold text-forest flex items-center gap-2"
                >
                  <ShieldAlert
                    className="h-4 w-4 text-danger-soft"
                    aria-hidden="true"
                  />
                  <span>Recent SOS & Trusted Contact Activity</span>
                </h2>
                <Link
                  to={ROUTES.SOS}
                  className="text-xs font-semibold text-forest underline underline-offset-2"
                >
                  Open SOS
                </Link>
              </div>

              <ul className="space-y-2 text-xs">
                {recentSosEvents.slice(0, 5).map((ev) => {
                  const statusMeta = getEventStatusMeta(ev.status)
                  return (
                    <li
                      key={ev.id}
                      className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/80 p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-forest">
                          SOS Alert ({formatEventTime(ev.createdAt)})
                        </p>
                        <p className="text-[11px] text-forest-muted">
                          {ev.recipientNotifications?.length || 0} recipient
                          notification(s) tracked • Auto-expires in 72h
                        </p>
                      </div>
                      <span
                        className={cn(
                          'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                          statusMeta.badgeClass,
                        )}
                      >
                        {statusMeta.label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {recentJourneys.length > 0 && (
            <section
              aria-labelledby="notif-journey-history"
              className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 space-y-3"
            >
              <h2
                id="notif-journey-history"
                className="text-sm font-bold text-forest"
              >
                Recent Completed & Cancelled Journeys
              </h2>
              <ul className="space-y-2 text-xs">
                {recentJourneys.slice(0, 5).map((j) => (
                  <li
                    key={j.id}
                    className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/80 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-forest">
                        {j.routeSummary?.originLabel} →{' '}
                        {j.routeSummary?.destinationLabel}
                      </p>
                      <p className="text-[11px] text-forest-muted">
                        Started {formatEventTime(j.startedAt)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                        getJourneyStatusMeta(j.status).badgeClass,
                      )}
                    >
                      {getJourneyStatusMeta(j.status).label}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
