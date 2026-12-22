import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Compass,
  MapPin,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandLogo, Button } from '../components'
import { IllustrativeRoutePreview } from '../components/home/IllustrativeRoutePreview'
import { useAuth } from '../hooks/useAuth'
import { useGeolocation } from '../hooks/useGeolocation'
import { cn } from '../utils/cn'
import { ROUTES } from '../utils/routes'
import {
  formatCoordinates,
  getGreetingPrefix,
  getUserInitials,
} from '../utils/userDisplay'

const QUICK_ACCESS_FEATURES = [
  {
    to: ROUTES.EXPLORE,
    title: 'Safe Routes',
    description: 'Compare alternative routes',
    icon: Route,
    cardClass: 'bg-sage/45 border-sage hover:border-muted-green/50',
    iconClass: 'bg-surface text-muted-green',
  },
  {
    to: ROUTES.DANGER_ZONES,
    title: 'Danger Zones',
    description: 'Explore reported safety concerns',
    icon: AlertTriangle,
    cardClass: 'bg-peach/55 border-peach hover:border-danger-soft/40',
    iconClass: 'bg-surface text-danger-soft',
  },
  {
    to: ROUTES.COMPANION,
    title: 'AI Companion',
    description: 'Conversational travel assistance',
    icon: Sparkles,
    cardClass: 'bg-lavender/60 border-lavender hover:border-forest/25',
    iconClass: 'bg-surface text-forest',
  },
  {
    to: ROUTES.JOURNEY,
    title: 'Journey Guardian',
    description: 'Journey progress and trusted contact sharing',
    icon: Users,
    cardClass: 'bg-surface border-border-subtle hover:border-muted-green/50',
    iconClass: 'bg-sage/55 text-forest',
  },
]

/**
 * Phase 4 SafePath AI Home Dashboard (/home).
 */
export function HomePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const geolocation = useGeolocation()
  const [destination, setDestination] = useState('')

  const greetingPrefix = getGreetingPrefix()
  const displayName = user?.name?.trim() || user?.email || 'Traveler'
  const initials = getUserInitials(user?.name, user?.email)

  const handleExploreSubmit = (event) => {
    event.preventDefault()
    navigate(ROUTES.EXPLORE, {
      state: {
        query: destination.trim(),
        hasLocation: geolocation.status === 'granted',
      },
    })
  }

  const formattedCoords =
    geolocation.status === 'granted' && geolocation.coords
      ? formatCoordinates(
          geolocation.coords.latitude,
          geolocation.coords.longitude,
        )
      : ''

  return (
    <div className="space-y-6 sp-animate-fade-up">
      {/* Top application header */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 lg:hidden mb-2">
            <BrandLogo size={26} decorative />
            <span className="text-sm font-bold tracking-[-0.015em] text-forest">
              SafePath AI
            </span>
          </div>

          <p className="text-xs sm:text-sm font-medium text-forest-muted">
            {greetingPrefix}
          </p>
          <h1 className="text-[22px] sm:text-[26px] leading-tight font-bold tracking-[-0.02em] text-forest truncate">
            {displayName}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to={ROUTES.NOTIFICATIONS}
            aria-label="Notifications"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface border border-border-subtle text-forest hover:bg-sage/40 transition-colors shadow-[var(--sp-shadow-soft)]"
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>

          <Link
            to={ROUTES.PROFILE}
            aria-label="Open profile"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-sage border border-muted-green/35 text-sm font-bold text-forest hover:bg-[#CEE0D2] transition-colors shadow-[var(--sp-shadow-soft)]"
          >
            {initials}
          </Link>
        </div>
      </header>

      {/* Primary route planning & location permission hero */}
      <section
        aria-label="Route planning and location"
        className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-4 sm:p-6 shadow-[var(--sp-shadow-card)]"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-6 items-center">
          <div className="md:col-span-6 space-y-4">
            {/* Explicit opt-in current location control */}
            <div
              aria-live="polite"
              className={cn(
                'rounded-[var(--radius-md)] border px-3.5 py-3 transition-colors',
                geolocation.status === 'denied' ||
                  geolocation.status === 'unavailable' ||
                  geolocation.status === 'timeout' ||
                  geolocation.status === 'unsupported'
                  ? 'bg-peach/45 border-danger-soft/30'
                  : geolocation.status === 'granted'
                    ? 'bg-sage/40 border-muted-green/35'
                    : 'bg-ivory border-border-subtle',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                      geolocation.status === 'granted'
                        ? 'bg-surface text-muted-green'
                        : 'bg-surface text-forest-muted',
                    )}
                  >
                    <MapPin className="h-4 w-4" />
                  </span>

                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-forest">
                      Current location
                    </p>

                    {geolocation.status === 'idle' && (
                      <p className="text-xs text-forest-muted leading-snug">
                        Location is off until you choose to enable it.
                      </p>
                    )}

                    {geolocation.status === 'requesting' && (
                      <p className="text-xs text-forest-muted leading-snug">
                        Requesting device location permission...
                      </p>
                    )}

                    {geolocation.status === 'granted' && (
                      <p className="text-xs font-medium text-forest leading-snug break-words">
                        {formattedCoords}
                        {geolocation.accuracy !== null
                          ? ` (±${geolocation.accuracy} m)`
                          : ''}
                      </p>
                    )}

                    {(geolocation.status === 'denied' ||
                      geolocation.status === 'unavailable' ||
                      geolocation.status === 'timeout' ||
                      geolocation.status === 'unsupported') && (
                      <p className="text-xs text-forest leading-snug">
                        {geolocation.errorMessage}
                      </p>
                    )}
                  </div>
                </div>

                {geolocation.status !== 'unsupported' && (
                  <Button
                    type="button"
                    variant={
                      geolocation.status === 'granted' ? 'surface' : 'secondary'
                    }
                    size="sm"
                    loading={geolocation.status === 'requesting'}
                    onClick={geolocation.requestLocation}
                    leftIcon={
                      geolocation.status === 'granted' ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5" />
                      )
                    }
                    className="shrink-0"
                  >
                    {geolocation.status === 'granted'
                      ? 'Refresh'
                      : geolocation.status === 'idle'
                        ? 'Enable Location'
                        : 'Try again'}
                  </Button>
                )}
              </div>
            </div>

            {/* Destination search interface */}
            <form onSubmit={handleExploreSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="home-destination-search"
                  className="block text-sm font-semibold text-forest mb-1.5"
                >
                  Plan your route
                </label>

                <div className="flex items-center h-12 px-3.5 rounded-[var(--radius-md)] bg-ivory border border-border-subtle focus-within:bg-surface focus-within:border-muted-green focus-within:ring-2 focus-within:ring-sage transition-colors">
                  <Search
                    className="h-4 w-4 text-forest-muted mr-2.5 shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    id="home-destination-search"
                    type="search"
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                    placeholder="Where are you heading?"
                    className="w-full min-w-0 bg-transparent text-[15px] text-forest placeholder:text-forest-muted/75 focus:outline-none"
                  />
                  {destination && (
                    <button
                      type="button"
                      onClick={() => setDestination('')}
                      aria-label="Clear destination"
                      className="ml-2 p-1 rounded text-forest-muted hover:text-forest cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<Compass className="h-4 w-4" />}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Explore Routes
              </Button>
            </form>
          </div>

          <div className="md:col-span-6">
            <IllustrativeRoutePreview
              hasDeviceLocation={geolocation.status === 'granted'}
            />
          </div>
        </div>
      </section>

      {/* Quick access features */}
      <section aria-labelledby="quick-access-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="quick-access-heading"
            className="text-base font-bold tracking-[-0.01em] text-forest"
          >
            Quick access
          </h2>
          <span className="text-xs font-medium text-forest-muted">
            Choose a safety tool
          </span>
        </div>

        <div className="grid grid-cols-1 min-[340px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {QUICK_ACCESS_FEATURES.map((feature) => {
            const Icon = feature.icon
            return (
              <Link
                key={feature.to}
                to={feature.to}
                className={cn(
                  'group flex flex-col justify-between rounded-[var(--radius-lg)] border p-3.5 sm:p-4 transition-all duration-150 shadow-[var(--sp-shadow-soft)] hover:shadow-[var(--sp-shadow-card)]',
                  feature.cardClass,
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-black/5',
                      feature.iconClass,
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-forest-muted group-hover:text-forest group-hover:translate-x-0.5 transition-all"
                    aria-hidden="true"
                  />
                </div>

                <div>
                  <h3 className="text-[15px] font-bold tracking-[-0.01em] text-forest">
                    {feature.title}
                  </h3>
                  <p className="mt-1 text-xs leading-snug text-forest-muted">
                    {feature.description}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      {/* Emergency Assistance & Journey Guardian sections */}
      <section
        aria-label="Safety readiness"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        <div className="rounded-[var(--radius-lg)] bg-surface border border-emergency/35 p-4 sm:p-5 shadow-[var(--sp-shadow-soft)] flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-emergency-tint text-emergency border border-emergency/20"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-bold tracking-[-0.01em] text-forest">
                  Emergency Assistance
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emergency-tint text-[11px] font-semibold text-forest border border-emergency/25">
                  Standby
                </span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-forest-muted">
                Review SOS tools and emergency preparedness. Opening SOS does
                not trigger alerts or contact anyone automatically.
              </p>
            </div>
          </div>

          <Link
            to={ROUTES.SOS}
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[var(--radius-md)] bg-emergency-tint text-forest font-semibold text-sm border border-emergency/35 hover:bg-peach/70 transition-colors"
          >
            <ShieldAlert className="h-4 w-4 text-emergency" aria-hidden="true" />
            <span>Open SOS Tools</span>
            <ArrowRight className="h-4 w-4 ml-auto" aria-hidden="true" />
          </Link>
        </div>

        <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[var(--sp-shadow-soft)] flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-sage/55 text-forest border border-sage"
            >
              <ShieldCheck className="h-5 w-5 text-muted-green" />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-bold tracking-[-0.01em] text-forest">
                  Journey Guardian
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sage/55 text-[11px] font-semibold text-forest">
                  Not started
                </span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-forest-muted">
                Start foreground trip tracking, safety check-in timers, and
                trusted contact status updates.
              </p>
            </div>
          </div>

          <Link
            to={ROUTES.JOURNEY}
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[var(--radius-md)] bg-sage/55 text-forest font-semibold text-sm border border-muted-green/25 hover:bg-sage transition-colors"
          >
            <Users className="h-4 w-4 text-forest" aria-hidden="true" />
            <span>Open Journey Guardian</span>
            <ArrowRight className="h-4 w-4 ml-auto" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  )
}
