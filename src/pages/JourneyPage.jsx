import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Clock,
  Compass,
  Info,
  Loader2,
  MapPin,
  Navigation,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { JourneyRouteMap } from '../components/journey/JourneyRouteMap'
import { TrustedCheckInModal } from '../components/journey/TrustedCheckInModal'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { useJourneyLocationWatcher } from '../hooks/useJourneyLocationWatcher'
import { usePreferences } from '../hooks/usePreferences'
import { useTravelContext } from '../hooks/useTravelContext'
import {
  cancelJourneySession,
  completeJourneySession,
  fetchCurrentJourney,
  startJourneySession,
  submitJourneyCheckIn,
  syncJourneyProgress,
} from '../services/journeyService'
import { cn } from '../utils/cn'
import {
  calculateRouteProgress,
  formatCheckInCountdown,
  getJourneyStatusMeta,
} from '../utils/journeyProgress'
import {
  decodeEncodedPolyline,
  formatDistance,
  formatDuration,
} from '../utils/polyline'
import { ROUTES } from '../utils/routes'

const CHECK_IN_INTERVAL_OPTIONS = [5, 10, 15]
const OPEN_STATUSES = new Set(['ACTIVE', 'CHECK_IN_DUE', 'CHECK_IN_MISSED'])

function computeEffectiveStatus(journey, nowMs) {
  if (!journey || !OPEN_STATUSES.has(journey.status)) {
    return journey?.status || 'NOT_STARTED'
  }
  const dueMs = new Date(journey.nextCheckInAt).getTime()
  const graceMs = 120 * 1000
  if (Number.isFinite(dueMs) && nowMs >= dueMs + graceMs) {
    return 'CHECK_IN_MISSED'
  }
  if (Number.isFinite(dueMs) && nowMs >= dueMs) {
    return 'CHECK_IN_DUE'
  }
  return 'ACTIVE'
}

export function JourneyPage() {
  const navigate = useNavigate()
  const { preferences } = usePreferences()
  const { travelSnapshot, updateTravelSnapshot } = useTravelContext()

  const [journeyData, setJourneyData] = useState({
    status: 'NOT_STARTED',
    activeJourney: null,
    recentJourneys: [],
    notices: {
      browserLimitation:
        'Foreground browser timers and GPS updates pause or stop if you close the tab, lock your device, or suspend the browser.',
      retentionPolicy:
        'Journey checkpoints expire automatically after 72 hours. Detailed GPS histories are not saved.',
    },
  })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyAction, setBusyAction] = useState('')

  const [selectedIntervalOverride, setSelectedIntervalOverride] = useState(null)
  const [enableForegroundGpsOverride, setEnableForegroundGpsOverride] =
    useState(null)
  const selectedInterval =
    selectedIntervalOverride ??
    (CHECK_IN_INTERVAL_OPTIONS.includes(
      preferences.defaultCheckInIntervalMinutes,
    )
      ? preferences.defaultCheckInIntervalMinutes
      : 10)
  const enableForegroundGps =
    enableForegroundGpsOverride !== null
      ? enableForegroundGpsOverride
      : Boolean(preferences.defaultShareLocationSnapshot)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [advisoryDismissed, setAdvisoryDismissed] = useState(false)
  const [trustedModalOpen, setTrustedModalOpen] = useState(false)
  const [showSosConfirm, setShowSosConfirm] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const lastProgressSyncMsRef = useRef(0)

  const activeJourney = journeyData.activeJourney
  const isOpenJourney = Boolean(
    activeJourney && OPEN_STATUSES.has(activeJourney.status),
  )

  const effectiveStatus = useMemo(
    () =>
      activeJourney
        ? computeEffectiveStatus(activeJourney, nowMs)
        : journeyData.status || 'NOT_STARTED',
    [activeJourney, journeyData.status, nowMs],
  )

  const selectedExploreRoute = useMemo(() => {
    const routes = travelSnapshot?.routes || []
    if (routes.length === 0) return null
    return (
      routes.find((r) => r.id === travelSnapshot.selectedRouteId) || routes[0]
    )
  }, [travelSnapshot])

  const activeRouteSummary = activeJourney?.routeSummary || null
  const decodedActivePath = useMemo(
    () =>
      decodeEncodedPolyline(
        activeRouteSummary?.encodedPolyline ||
          selectedExploreRoute?.encodedPolyline ||
          '',
      ),
    [activeRouteSummary?.encodedPolyline, selectedExploreRoute?.encodedPolyline],
  )

  const triggerReload = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  // Fetch initial journey status
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetchCurrentJourney({ signal: controller.signal })
      .then((res) => {
        if (cancelled) return
        setJourneyData(res)
        setLoadError('')
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setLoadError(
          error?.message || 'Unable to load Journey Guardian state right now.',
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [refreshTick])

  // Real-time countdown & check-in due/missed evaluator while journey is active
  useEffect(() => {
    if (!isOpenJourney) return undefined
    const intervalId = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now())
        triggerReload()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isOpenJourney, triggerReload])

  const handlePositionUpdate = useCallback(
    ({ coords: nextCoords, accuracy: nextAcc, timestamp }) => {
      if (!activeJourney || !isOpenJourney) return
      const nowTime = new Date(timestamp).getTime() || Date.now()
      if (nowTime - lastProgressSyncMsRef.current < 15000) {
        return
      }
      lastProgressSyncMsRef.current = nowTime

      const computed = calculateRouteProgress({
        pathPoints: decodedActivePath,
        totalDistanceMeters: activeJourney.routeSummary?.distanceMeters,
        totalDurationSeconds: activeJourney.routeSummary?.durationSeconds,
        currentCoords: nextCoords,
        accuracyMeters: nextAcc,
        startedAtMs: new Date(activeJourney.startedAt).getTime(),
        nowMs: nowTime,
      })

      syncJourneyProgress(activeJourney.id, {
        ...computed,
        gpsStatus:
          nextAcc && nextAcc > 150 ? 'INACCURATE' : 'WATCHING',
        lastLocation: {
          lat: nextCoords.lat,
          lng: nextCoords.lng,
          accuracyMeters: nextAcc,
        },
      })
        .then((res) => {
          if (res?.journey) {
            setJourneyData((prev) => ({
              ...prev,
              activeJourney: res.journey,
              status: res.journey.status,
            }))
          }
        })
        .catch(() => {
          // Foreground UI continues smoothly even if network sync skips one beat
        })
    },
    [activeJourney, decodedActivePath, isOpenJourney],
  )

  const watcher = useJourneyLocationWatcher({
    enabled: isOpenJourney && enableForegroundGps,
    onPositionUpdate: handlePositionUpdate,
  })

  // Compute live display metrics seamlessly from foreground fix + time
  const liveProgress = useMemo(() => {
    if (!activeJourney) return null
    const stored = activeJourney.lastKnownProgress || {}

    if (watcher.coords) {
      const calc = calculateRouteProgress({
        pathPoints: decodedActivePath,
        totalDistanceMeters: activeJourney.routeSummary?.distanceMeters,
        totalDurationSeconds: activeJourney.routeSummary?.durationSeconds,
        currentCoords: watcher.coords,
        accuracyMeters: watcher.accuracy,
        startedAtMs: new Date(activeJourney.startedAt).getTime(),
        nowMs,
      })
      return {
        ...calc,
        updatedAt: watcher.lastFixAt || stored.updatedAt,
      }
    }

    const totalDur = activeJourney.routeSummary?.durationSeconds || 600
    const elapsedSec = Math.max(
      0,
      (nowMs - new Date(activeJourney.startedAt).getTime()) / 1000,
    )
    const fallbackRemDur =
      stored.remainingDurationSeconds ?? Math.max(0, Math.round(totalDur - elapsedSec))

    return {
      progressPercent: stored.progressPercent ?? 0,
      remainingDistanceMeters:
        stored.remainingDistanceMeters ??
        activeJourney.routeSummary?.distanceMeters ??
        0,
      remainingDurationSeconds: fallbackRemDur,
      estimatedArrivalIso:
        stored.estimatedArrivalAt || activeJourney.expectedArrivalAt,
      deviationMeters: stored.deviationMeters ?? null,
      isDeviated: Boolean(stored.isDeviated),
      isDelayed:
        Boolean(stored.isDelayed) || elapsedSec > totalDur + 180,
      inaccurateGps: watcher.gpsStatus === 'inaccurate' || Boolean(stored.inaccurateGps),
      updatedAt: stored.updatedAt || activeJourney.startedAt,
    }
  }, [activeJourney, decodedActivePath, nowMs, watcher.accuracy, watcher.coords, watcher.gpsStatus, watcher.lastFixAt])

  // Publish sanitized active journey snapshot into TravelContext for Companion queries
  useEffect(() => {
    updateTravelSnapshot((prev) => ({
      ...prev,
      activeJourneySummary: activeJourney
        ? {
            id: activeJourney.id,
            status: effectiveStatus,
            destinationLabel: activeJourney.routeSummary?.destinationLabel,
            originLabel: activeJourney.routeSummary?.originLabel,
            checkInIntervalMinutes: activeJourney.checkInIntervalMinutes,
            nextCheckInAt: activeJourney.nextCheckInAt,
            progressPercent: liveProgress?.progressPercent ?? 0,
            remainingDistanceMeters: liveProgress?.remainingDistanceMeters ?? null,
            remainingDurationSeconds:
              liveProgress?.remainingDurationSeconds ?? null,
            estimatedArrivalAt: liveProgress?.estimatedArrivalIso || null,
            isDeviated: Boolean(liveProgress?.isDeviated),
            isDelayed: Boolean(liveProgress?.isDelayed),
            inaccurateGps: Boolean(liveProgress?.inaccurateGps),
            gpsStatus: watcher.gpsStatus,
          }
        : null,
    }))
  }, [
    activeJourney,
    effectiveStatus,
    liveProgress?.estimatedArrivalIso,
    liveProgress?.inaccurateGps,
    liveProgress?.isDelayed,
    liveProgress?.isDeviated,
    liveProgress?.progressPercent,
    liveProgress?.remainingDistanceMeters,
    liveProgress?.remainingDurationSeconds,
    updateTravelSnapshot,
    watcher.gpsStatus,
  ])

  const handleStartJourney = async () => {
    if (!selectedExploreRoute || busyAction) return
    setActionError('')
    setBusyAction('start')
    setAdvisoryDismissed(false)

    try {
      const originLabel = travelSnapshot?.originIsCurrentLocation
        ? 'Selected GPS starting area'
        : travelSnapshot?.originLabel || 'Starting point'
      const destinationLabel =
        travelSnapshot?.destinationLabel || 'Selected destination'

      const res = await startJourneySession({
        routeSummary: {
          routeId: selectedExploreRoute.id,
          description:
            selectedExploreRoute.description ||
            selectedExploreRoute.label ||
            'Selected route',
          originLabel,
          destinationLabel,
          travelMode: travelSnapshot?.travelMode || 'DRIVE',
          distanceMeters:
            selectedExploreRoute.distanceMeters ||
            selectedExploreRoute.metrics?.distanceMeters ||
            1000,
          durationSeconds:
            selectedExploreRoute.durationSeconds ||
            selectedExploreRoute.metrics?.durationSeconds ||
            600,
          encodedPolyline: selectedExploreRoute.encodedPolyline || '',
        },
        checkInIntervalMinutes: selectedInterval,
      })

      if (res?.journey) {
        setJourneyData((prev) => ({
          ...prev,
          status: res.journey.status,
          activeJourney: res.journey,
        }))
        setNowMs(Date.now())
      }
    } catch (error) {
      setActionError(error?.message || 'Unable to start Journey Guardian.')
    } finally {
      setBusyAction('')
    }
  }

  const handleCheckInAction = async (action, snoozeMinutes = 5) => {
    if (!activeJourney || busyAction) return
    setActionError('')
    setBusyAction(action)
    try {
      const res = await submitJourneyCheckIn(activeJourney.id, {
        action,
        snoozeMinutes,
      })
      if (res?.journey) {
        setJourneyData((prev) => ({
          ...prev,
          status: res.journey.status,
          activeJourney: res.journey,
        }))
        setNowMs(Date.now())
      }
    } catch (error) {
      setActionError(error?.message || 'Unable to record check-in right now.')
    } finally {
      setBusyAction('')
    }
  }

  const handleEndJourney = async (outcome) => {
    if (!activeJourney || busyAction) return
    setActionError('')
    setBusyAction(outcome)
    try {
      watcher.stopWatching()
      if (outcome === 'COMPLETED') {
        await completeJourneySession(activeJourney.id)
      } else {
        await cancelJourneySession(activeJourney.id)
      }
      setAdvisoryDismissed(false)
      setShowSosConfirm(false)
      triggerReload()
    } catch (error) {
      setActionError(error?.message || 'Unable to end journey right now.')
    } finally {
      setBusyAction('')
    }
  }

  const handleDismissAdvisory = async () => {
    setAdvisoryDismissed(true)
    if (activeJourney) {
      try {
        await syncJourneyProgress(activeJourney.id, { dismissAdvisory: true })
      } catch {
        // Local dismissal still holds cleanly
      }
    }
  }

  const statusMeta = getJourneyStatusMeta(effectiveStatus)
  const remindersAllowed =
    preferences.journeyReminderEnabled !== false &&
    preferences.inAppJourneyReminders !== false
  const checkInReminderVisible =
    remindersAllowed &&
    (effectiveStatus === 'CHECK_IN_DUE' || effectiveStatus === 'CHECK_IN_MISSED')

  const showRouteAdvisory =
    isOpenJourney &&
    !advisoryDismissed &&
    (liveProgress?.isDeviated ||
      liveProgress?.isDelayed ||
      liveProgress?.inaccurateGps)

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[0_10px_28px_-18px_rgba(38,59,53,0.18)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sage/60 border border-[#B6D0BE] px-2.5 py-0.5 text-[11px] font-semibold text-forest">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Journey Guardian
            </span>
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                statusMeta.badgeClass,
              )}
            >
              {statusMeta.label}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-forest tracking-tight">
            {isOpenJourney
              ? `Journey to ${activeJourney.routeSummary?.destinationLabel}`
              : 'Foreground Trip Monitoring & Check-Ins'}
          </h1>
          <p className="text-xs sm:text-sm text-forest-muted leading-relaxed max-w-2xl">
            Stay accompanied with scheduled safety check-in reminders,
            approximate progress, and user-confirmed trusted contact updates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSosConfirm((prev) => !prev)}
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-peach/75 border border-danger-soft/40 px-4 py-2.5 text-xs font-bold text-danger-soft hover:bg-peach transition-colors cursor-pointer"
        >
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <span>Emergency Assistance</span>
        </button>
      </header>

      {/* Emergency shortcut confirmation bar */}
      {showSosConfirm && (
        <div
          role="alertdialog"
          aria-label="Confirm opening Emergency Assistance"
          className="rounded-[var(--radius-lg)] border border-danger-soft/45 bg-peach/55 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
        >
          <div className="space-y-0.5">
            <p className="font-bold text-forest">
              Open Emergency Assistance (/sos)?
            </p>
            <p className="text-forest-muted">
              Nothing is sent or dialed automatically when opening SOS. You
              confirm all calls or alerts on the next screen.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                navigate(ROUTES.SOS, {
                  state: {
                    fromCompanion: false,
                    draftNote: isOpenJourney
                      ? `Emergency check-in during my trip toward ${activeJourney.routeSummary?.destinationLabel}. Please call me back or escalate to 112.`
                      : '',
                  },
                })
              }
              className="rounded-[var(--radius-sm)] bg-danger-soft px-3.5 py-2 font-bold text-surface cursor-pointer"
            >
              Confirm & Open SOS
            </button>
            <button
              type="button"
              onClick={() => setShowSosConfirm(false)}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-3 py-2 font-semibold text-forest cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Honest Browser & Background Tracking Limitations Notice */}
      <section
        aria-label="Foreground browser limitation notice"
        className="rounded-[var(--radius-lg)] border border-lavender bg-lavender/40 px-4 py-3 text-xs text-forest flex items-start gap-2.5"
      >
        <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Foreground monitoring notice:</strong>{' '}
          {journeyData.notices?.browserLimitation} Missed check-ins never
          automatically alert police or dispatch SOS.
        </p>
      </section>

      {loading && (
        <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-8 flex items-center justify-center">
          <LoadingIndicator label="Loading Journey Guardian" showLabel />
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

      {/* NOT STARTED STATE */}
      {!loading && !isOpenJourney && (
        <section
          aria-labelledby="start-journey-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-5"
        >
          <div className="space-y-1">
            <h2
              id="start-journey-heading"
              className="text-lg font-bold text-forest"
            >
              Prepare Your Active Trip
            </h2>
            <p className="text-xs sm:text-sm text-forest-muted leading-relaxed">
              Start Journey Guardian using your selected Explore route and choose
              how often you would like a gentle check-in reminder.
            </p>
          </div>

          {!selectedExploreRoute ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border-subtle bg-ivory p-6 text-center space-y-3">
              <div className="mx-auto h-11 w-11 rounded-full bg-sage/55 flex items-center justify-center text-forest">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-forest">
                  No Explore route selected yet
                </h3>
                <p className="text-xs text-forest-muted max-w-md mx-auto leading-relaxed">
                  Open Explore, enter your starting point and destination, and
                  select a route to monitor progress and arrival estimates here.
                </p>
              </div>
              <Link
                to={ROUTES.EXPLORE}
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-forest px-4 py-2.5 text-xs font-semibold text-ivory hover:bg-forest/90"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Find Route in Explore</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-[var(--radius-lg)] border border-[#B6D0BE] bg-sage/25 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-forest text-sm">
                    {travelSnapshot?.originLabel || 'Origin'} →{' '}
                    {travelSnapshot?.destinationLabel || 'Destination'}
                  </span>
                  <span className="rounded-full bg-surface border border-[#B6D0BE] px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                    {travelSnapshot?.travelMode || 'DRIVE'}
                  </span>
                </div>
                <p className="text-forest-muted">
                  {selectedExploreRoute.description || 'Selected Explore route'}{' '}
                  •{' '}
                  {formatDuration(
                    selectedExploreRoute.durationSeconds ||
                      selectedExploreRoute.metrics?.durationSeconds,
                  )}{' '}
                  •{' '}
                  {formatDistance(
                    selectedExploreRoute.distanceMeters ||
                      selectedExploreRoute.metrics?.distanceMeters,
                  )}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-forest">
                  Safety check-in reminder interval
                </p>
                <div className="flex flex-wrap gap-2">
                  {CHECK_IN_INTERVAL_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={selectedInterval === mins}
                      onClick={() => setSelectedIntervalOverride(mins)}
                      className={cn(
                        'rounded-[var(--radius-md)] border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer',
                        selectedInterval === mins
                          ? 'border-forest bg-forest text-ivory'
                          : 'border-border-subtle bg-ivory text-forest hover:bg-sage/40',
                      )}
                    >
                      Every {mins} min
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-3 text-xs text-forest cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableForegroundGps}
                  onChange={(e) => setEnableForegroundGpsOverride(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-forest shrink-0"
                />
                <span>
                  <strong>Enable foreground GPS progress updates</strong> while
                  Journey Guardian stays active (stops automatically when ended;
                  check-in timers still work if denied).
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Link
                  to={ROUTES.EXPLORE}
                  className="text-xs font-semibold text-forest-muted underline underline-offset-2 hover:text-forest"
                >
                  Change route in Explore
                </Link>

                <button
                  type="button"
                  disabled={busyAction === 'start'}
                  onClick={() => void handleStartJourney()}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-forest px-5 py-2.5 text-sm font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'start' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Navigation className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === 'start'
                      ? 'Starting...'
                      : 'Start Journey Guardian'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ACTIVE / CHECK_IN_DUE / CHECK_IN_MISSED STATE */}
      {!loading && isOpenJourney && (
        <div className="space-y-5">
          {/* Due or Missed Check-In Reminder Banner (Never auto-dispatches SOS) */}
          {checkInReminderVisible && (
            <section
              role="region"
              aria-label="Safety check-in reminder"
              className={cn(
                'rounded-[var(--radius-xl)] border p-4 sm:p-5 space-y-3 shadow-sm',
                effectiveStatus === 'CHECK_IN_MISSED'
                  ? 'border-danger-soft/45 bg-peach/65'
                  : 'border-[#D9CCE8] bg-lavender/60',
              )}
            >
              <div className="flex items-start gap-2.5">
                <BellRing
                  className="h-5 w-5 text-forest shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-forest">
                    {effectiveStatus === 'CHECK_IN_MISSED'
                      ? 'Check-In Missed — Please Confirm Status'
                      : 'Scheduled Safety Check-In Due'}
                  </h2>
                  <p className="text-xs text-forest leading-relaxed">
                    {effectiveStatus === 'CHECK_IN_MISSED'
                      ? 'Your check-in time passed. A missed check-in does NOT automatically imply danger or trigger SOS alerts. Let SafePath know you are safe or pick another option:'
                      : 'Take a moment to confirm your trip status or extend your check-in timer:'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleCheckInAction('IM_SAFE')}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-bold text-ivory hover:bg-forest/90 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>I&apos;m Safe</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleCheckInAction('REMIND_LATER', 5)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer disabled:opacity-50"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remind me later (+5 min)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTrustedModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Contact a trusted person</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSosConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-danger-soft px-3.5 py-2 text-xs font-bold text-surface hover:opacity-95 cursor-pointer"
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Request emergency assistance</span>
                </button>
              </div>
            </section>
          )}

          {/* Neutral Route Deviation / Delay / Coarse GPS Advisory */}
          {showRouteAdvisory && (
            <section
              role="note"
              aria-label="Route progress advisory"
              className="rounded-[var(--radius-lg)] border border-[#E2D5BE] bg-[#FAF5EA] p-4 space-y-2.5 text-xs text-forest"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-bold">
                    {liveProgress?.inaccurateGps
                      ? watcher.accuracy
                        ? `Low GPS Accuracy (±${watcher.accuracy} m)`
                        : 'Low GPS Accuracy Reported'
                      : liveProgress?.isDeviated
                        ? `Possible Route Deviation (~${liveProgress.deviationMeters} m off corridor)`
                        : 'Unexpected Travel Delay Noticed'}
                  </p>
                  <p className="text-forest-muted leading-relaxed">
                    {liveProgress?.inaccurateGps
                      ? 'GPS accuracy radius is currently wide, so deviation alerts are paused to avoid false alarms.'
                      : liveProgress?.isDeviated
                        ? 'Your approximate location differs from the planned Explore corridor. Detours are normal and never classified as an emergency.'
                        : 'Current elapsed time is longer than initially estimated for this route.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDismissAdvisory()}
                  aria-label="Dismiss advisory"
                  className="rounded p-1 text-forest-muted hover:text-forest cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(ROUTES.EXPLORE, {
                      state: {
                        query: activeJourney.routeSummary?.destinationLabel,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-3 py-1.5 font-semibold text-forest hover:bg-sage/40 cursor-pointer"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Recalculate directions in Explore</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDismissAdvisory()}
                  className="rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-1.5 font-medium text-forest-muted hover:text-forest cursor-pointer"
                >
                  Dismiss notice
                </button>
              </div>
            </section>
          )}

          {/* Split Dashboard: Progress Metrics + Map Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-4">
              {/* Metrics & Timer Card */}
              <div className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[0_8px_24px_-16px_rgba(38,59,53,0.16)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.05em] text-forest-muted">
                      Active Corridor
                    </p>
                    <p className="text-sm font-bold text-forest">
                      {activeJourney.routeSummary?.originLabel} →{' '}
                      {activeJourney.routeSummary?.destinationLabel}
                    </p>
                  </div>
                  <span className="rounded-full bg-ivory border border-border-subtle px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                    {activeJourney.routeSummary?.travelMode}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-forest">
                      Estimated route progress
                    </span>
                    <span className="font-bold text-forest">
                      {liveProgress?.progressPercent ?? 0}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={liveProgress?.progressPercent ?? 0}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2.5 w-full rounded-full bg-ivory border border-border-subtle overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full bg-muted-green transition-all duration-300"
                      style={{
                        width: `${liveProgress?.progressPercent ?? 0}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle p-2.5">
                    <p className="text-[10px] text-forest-muted">Remaining</p>
                    <p className="mt-0.5 font-bold text-forest">
                      {formatDistance(liveProgress?.remainingDistanceMeters)}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle p-2.5">
                    <p className="text-[10px] text-forest-muted">Est. time left</p>
                    <p className="mt-0.5 font-bold text-forest">
                      {formatDuration(liveProgress?.remainingDurationSeconds)}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle p-2.5">
                    <p className="text-[10px] text-forest-muted">Est. arrival</p>
                    <p className="mt-0.5 font-bold text-forest">
                      {liveProgress?.estimatedArrivalIso
                        ? new Date(
                            liveProgress.estimatedArrivalIso,
                          ).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })
                        : 'Unavailable'}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] bg-lavender/45 border border-lavender p-2.5">
                    <p className="text-[10px] text-forest-muted">Next check-in</p>
                    <p className="mt-0.5 font-bold text-forest">
                      {formatCheckInCountdown(
                        activeJourney.nextCheckInAt,
                        nowMs,
                      )}
                    </p>
                  </div>
                </div>

                {/* Foreground GPS status & last update */}
                <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-forest">
                    <MapPin className="h-3.5 w-3.5 text-muted-green shrink-0" aria-hidden="true" />
                    <span>
                      {enableForegroundGps
                        ? watcher.errorMessage ||
                          `Foreground GPS: ${watcher.gpsStatus}${watcher.accuracy ? ` (±${watcher.accuracy} m)` : ''}`
                        : 'Foreground GPS paused by user (check-in timer still active)'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEnableForegroundGpsOverride(!enableForegroundGps)
                      }
                      className="font-semibold text-forest underline underline-offset-2 cursor-pointer"
                    >
                      {enableForegroundGps ? 'Pause GPS' : 'Resume GPS'}
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-forest-muted">
                  Last successful update:{' '}
                  {liveProgress?.updatedAt
                    ? new Date(liveProgress.updatedAt).toLocaleTimeString()
                    : 'Not updated yet'}
                </p>

                {/* Primary Controls */}
                <div className="flex flex-wrap gap-2 pt-1 border-t border-border-subtle/75">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleCheckInAction('IM_SAFE')}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-4 py-2.5 text-xs font-bold text-ivory hover:bg-forest/90 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>I&apos;m Safe</span>
                  </button>

                  {preferences.trustedContactCheckInPrompt !== false && (
                    <button
                      type="button"
                      onClick={() => setTrustedModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-sage/65 border border-[#B6D0BE] px-3.5 py-2.5 text-xs font-semibold text-forest hover:bg-sage cursor-pointer"
                    >
                      <Users className="h-4 w-4" aria-hidden="true" />
                      <span>Send Check-In</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleEndJourney('COMPLETED')}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2.5 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer disabled:opacity-50"
                  >
                    <span>End Journey</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleEndJourney('CANCELLED')}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-surface px-3 py-2.5 text-xs font-medium text-forest-muted hover:text-forest cursor-pointer disabled:opacity-50"
                  >
                    <span>Cancel</span>
                  </button>
                </div>
              </div>

              {/* Check-in History Log */}
              {(activeJourney.checkInHistory?.length > 0 ||
                activeJourney.trustedNotifications?.length > 0) && (
                <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-4 space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-[0.05em] text-forest-muted">
                    Session Check-In Activity
                  </h2>
                  <ul className="space-y-1.5 text-xs">
                    {[
                      ...(activeJourney.checkInHistory || []).map((c) => ({
                        id: `${c.recordedAt}-${c.eventType}`,
                        label: c.note,
                        time: c.recordedAt,
                      })),
                    ]
                      .reverse()
                      .slice(0, 6)
                      .map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center justify-between gap-2 text-forest border-b border-border-subtle/60 last:border-b-0 pb-1 last:pb-0"
                        >
                          <span>{entry.label}</span>
                          <span className="text-[11px] text-forest-muted shrink-0">
                            {new Date(entry.time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <JourneyRouteMap
                encodedPolyline={activeJourney.routeSummary?.encodedPolyline}
                currentCoords={watcher.coords}
                isTrackingForeground={
                  enableForegroundGps && watcher.gpsStatus === 'watching'
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Recent Completed / Cancelled Journeys (Retention Transparency) */}
      {!loading && journeyData.recentJourneys?.length > 0 && (
        <section
          aria-label="Recent journeys"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-forest">
              Recent Sessions (Auto-Expire in 72h)
            </h2>
            <span className="text-[11px] text-forest-muted">
              Coordinates cleared when ended
            </span>
          </div>
          <ul className="space-y-2 text-xs">
            {journeyData.recentJourneys.map((item) => {
              const meta = getJourneyStatusMeta(item.status)
              return (
                <li
                  key={item.id}
                  className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/65 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-forest">
                      {item.routeSummary?.originLabel} →{' '}
                      {item.routeSummary?.destinationLabel}
                    </p>
                    <p className="text-[11px] text-forest-muted">
                      Started{' '}
                      {new Date(item.startedAt).toLocaleString()} •{' '}
                      {formatDistance(item.routeSummary?.distanceMeters)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                      meta.badgeClass,
                    )}
                  >
                    {meta.label}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <TrustedCheckInModal
        isOpen={trustedModalOpen}
        onClose={() => setTrustedModalOpen(false)}
        journeyId={activeJourney?.id}
        currentLocation={watcher.coords}
        onNotificationSent={(updatedJourney) => {
          if (updatedJourney) {
            setJourneyData((prev) => ({
              ...prev,
              activeJourney: updatedJourney,
              status: updatedJourney.status,
            }))
          }
        }}
      />
    </div>
  )
}
