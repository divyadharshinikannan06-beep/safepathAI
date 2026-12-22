import { BrandLogo } from '../components'
import { cn } from '../utils/cn'

/**
 * Shared mobile-first and desktop-responsive layout for authentication screens.
 * Full-bleed warm ivory canvas on mobile with a balanced two-column grid on desktop.
 */
export function AuthLayout({
  children,
  aside = null,
  showAsideOnMobile = false,
  headerAction = null,
  className,
}) {
  return (
    <div
      className={cn(
        'min-h-dvh w-full bg-ivory text-forest flex flex-col overflow-x-hidden',
        'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        className,
      )}
    >
      <div className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col">
        <header className="w-full flex items-center justify-between min-h-11">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={30} decorative />
            <span className="text-[15px] font-bold tracking-[-0.015em] text-forest">
              SafePath AI
            </span>
          </div>

          {headerAction && <div>{headerAction}</div>}
        </header>

        <main className="flex-1 flex items-center justify-center py-4 sm:py-8">
          <div
            className={cn(
              'w-full flex flex-col items-center',
              aside && 'lg:grid lg:grid-cols-12 lg:items-center lg:gap-12',
            )}
          >
            {aside && (
              <div
                className={cn(
                  'w-full lg:col-span-6 lg:flex lg:flex-col lg:items-center',
                  showAsideOnMobile ? 'mb-6 lg:mb-0 flex flex-col items-center' : 'hidden',
                )}
              >
                {aside}
              </div>
            )}

            <div
              className={cn(
                'w-full max-w-[420px] mx-auto',
                aside && 'lg:col-span-6',
              )}
            >
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
