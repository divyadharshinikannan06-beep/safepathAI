import { BrandLogo, LoadingIndicator } from '../components'
import { useAutoRedirect } from '../hooks/useAutoRedirect'
import { MobileShellLayout } from '../layouts/MobileShellLayout'
import { isOnboardingCompleted } from '../services/onboardingStorage'
import { designSystem } from '../styles/designSystem'
import { ROUTES } from '../utils/routes'

/**
 * Phase 1 Splash Screen
 * Displays the SafePath AI emblem, brand title, tagline, and minimal loading
 * indicator on a warm ivory surface before transitioning to onboarding or login.
 */
export function SplashPage() {
  const nextRoute = isOnboardingCompleted() ? ROUTES.LOGIN : ROUTES.ONBOARDING
  useAutoRedirect(nextRoute, designSystem.motion.splashDurationMs)

  return (
    <MobileShellLayout contentClassName="justify-between py-12 overflow-hidden">
      {/* Subtle pastel sage geometric accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-sage/55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-sage/40"
      />

      {/* Top spacer to keep brand composition optically centered */}
      <div className="h-6" aria-hidden="true" />

      {/* Center brand lockup */}
      <section
        aria-label="SafePath AI"
        className="relative z-10 flex flex-col items-center text-center sp-animate-fade-up"
      >
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-[24px] bg-sage/45 border border-sage">
          <BrandLogo size={64} />
        </div>

        <h1 className="text-[26px] leading-tight font-bold tracking-[-0.02em] text-forest">
          SafePath AI
        </h1>

        <p className="mt-2 text-[15px] font-medium text-forest-muted tracking-[-0.005em]">
          Every journey matters.
        </p>
      </section>

      {/* Bottom loading indicator */}
      <footer className="relative z-10 flex flex-col items-center pb-2 sp-animate-fade-in">
        <LoadingIndicator size="sm" label="Preparing SafePath AI" />
      </footer>
    </MobileShellLayout>
  )
}
