import {
  AlertTriangle,
  Bell,
  Compass,
  Home,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { BrandLogo } from '../components'
import { useAuth } from '../hooks/useAuth'
import { cn } from '../utils/cn'
import { ROUTES } from '../utils/routes'
import { getUserInitials } from '../utils/userDisplay'

const PRIMARY_NAV_ITEMS = [
  {
    to: ROUTES.HOME,
    label: 'Home',
    icon: Home,
    isEmergency: false,
  },
  {
    to: ROUTES.EXPLORE,
    label: 'Explore',
    icon: Compass,
    isEmergency: false,
  },
  {
    to: ROUTES.COMPANION,
    label: 'Companion',
    icon: Sparkles,
    isEmergency: false,
  },
  {
    to: ROUTES.SOS,
    label: 'SOS',
    icon: ShieldAlert,
    isEmergency: true,
  },
  {
    to: ROUTES.PROFILE,
    label: 'Profile',
    icon: User,
    isEmergency: false,
  },
]

const SECONDARY_NAV_ITEMS = [
  {
    to: ROUTES.JOURNEY,
    label: 'Journey Guardian',
    icon: ShieldCheck,
  },
  {
    to: ROUTES.DANGER_ZONES,
    label: 'Danger Zones',
    icon: AlertTriangle,
  },
  {
    to: ROUTES.NOTIFICATIONS,
    label: 'Notifications',
    icon: Bell,
  },
]

/**
 * Authenticated application shell providing a responsive sidebar on desktop
 * and a persistent safe-area-aware bottom navigation bar on mobile & tablet.
 */
export function AppLayout({ children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const initials = getUserInitials(user?.name, user?.email)
  const isFullBleed =
    pathname === ROUTES.EXPLORE || pathname === ROUTES.COMPANION

  return (
    <div
      className={cn(
        'w-full bg-ivory text-forest flex flex-col lg:flex-row overflow-x-hidden pt-[env(safe-area-inset-top)]',
        isFullBleed ? 'h-dvh overflow-hidden' : 'min-h-dvh',
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[var(--radius-sm)] focus:bg-forest focus:text-surface focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Desktop persistent sidebar */}
      <aside
        aria-label="Application navigation"
        className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col lg:justify-between lg:sticky lg:top-0 lg:h-dvh bg-surface border-r border-border-subtle px-4 py-6"
      >
        <div className="space-y-7">
          <Link
            to={ROUTES.HOME}
            className="flex items-center gap-3 px-2 py-1 rounded-[var(--radius-md)] hover:bg-sage/30 transition-colors"
          >
            <BrandLogo size={34} decorative />
            <div className="min-w-0">
              <span className="block text-[15px] font-bold tracking-[-0.015em] text-forest">
                SafePath AI
              </span>
              <span className="block text-[11px] font-medium text-forest-muted truncate">
                Personal Safety Navigation
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="space-y-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-md)] text-sm font-semibold transition-colors duration-150',
                      item.isEmergency
                        ? isActive
                          ? 'bg-emergency-tint text-forest border border-emergency/35'
                          : 'text-forest hover:bg-emergency-tint/70 border border-transparent'
                        : isActive
                          ? 'bg-sage/70 text-forest border border-muted-green/25'
                          : 'text-forest-muted hover:text-forest hover:bg-sage/35 border border-transparent',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cn(
                          'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors',
                          item.isEmergency
                            ? isActive
                              ? 'bg-emergency text-surface'
                              : 'bg-emergency-tint text-emergency group-hover:bg-emergency/15'
                            : isActive
                              ? 'bg-surface text-forest shadow-[var(--sp-shadow-soft)]'
                              : 'bg-ivory text-forest-muted group-hover:text-forest',
                        )}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate">{item.label}</span>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'ml-auto h-2 w-2 rounded-full shrink-0',
                            item.isEmergency ? 'bg-emergency' : 'bg-muted-green',
                          )}
                        />
                      )}
                    </>
                  )}
                </NavLink>
              )
            })}
          </nav>

          <div className="pt-2 border-t border-border-subtle">
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-forest-muted">
              Safety modules
            </p>
            <nav aria-label="Safety module shortcuts" className="space-y-1">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3 py-2 rounded-[var(--radius-sm)] text-[13px] font-medium transition-colors duration-150',
                        isActive
                          ? 'bg-sage/55 text-forest font-semibold'
                          : 'text-forest-muted hover:text-forest hover:bg-sage/30',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                )
              })}
            </nav>
          </div>
        </div>

        <Link
          to={ROUTES.PROFILE}
          className="flex items-center gap-3 p-2.5 rounded-[var(--radius-md)] bg-ivory border border-border-subtle hover:border-muted-green/45 transition-colors"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage text-xs font-bold text-forest"
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-forest truncate">
              {user?.name || 'Verified account'}
            </p>
            <p className="text-[11px] text-forest-muted truncate">
              {user?.email || ''}
            </p>
          </div>
        </Link>
      </aside>

      {/* Main content area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <main
          id="main-content"
          className={cn(
            'flex-1 min-h-0 w-full',
            isFullBleed
              ? 'flex flex-col overflow-hidden pb-[calc(67px+env(safe-area-inset-bottom))] lg:pb-0'
              : 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 pt-4 sm:pt-6 pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pb-10',
          )}
        >
          {children ?? <Outlet />}
        </main>
      </div>

      {/* Mobile & tablet persistent bottom navigation */}
      <nav
        aria-label="Mobile primary navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-border-subtle pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(38,59,53,0.05)]"
      >
        <div className="grid grid-cols-5 max-w-xl mx-auto px-1.5 py-1.5">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end
                aria-label={item.label}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 min-h-[54px] px-1 py-1 rounded-[var(--radius-sm)] transition-colors duration-150',
                    item.isEmergency
                      ? isActive
                        ? 'text-forest'
                        : 'text-forest-muted hover:text-forest'
                      : isActive
                        ? 'text-forest'
                        : 'text-forest-muted hover:text-forest',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'relative inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150',
                        item.isEmergency
                          ? isActive
                            ? 'bg-emergency text-surface'
                            : 'bg-emergency-tint text-emergency'
                          : isActive
                            ? 'bg-sage text-forest'
                            : 'bg-transparent text-forest-muted',
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.85} />
                    </span>
                    <span
                      className={cn(
                        'text-[11px] leading-none tracking-[-0.01em] whitespace-nowrap truncate max-w-full',
                        isActive ? 'font-bold text-forest' : 'font-medium',
                      )}
                    >
                      {item.label}
                    </span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
