import { cn } from '../utils/cn'

/**
 * Mobile-first viewport container with Capacitor safe-area inset support.
 * Full-bleed on mobile devices and centered cleanly on desktop screens.
 */
export function MobileShellLayout({ children, className, contentClassName }) {
  return (
    <div
      className={cn(
        'relative min-h-dvh w-full bg-ivory text-forest flex flex-col items-center justify-center overflow-hidden',
        'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        className,
      )}
    >
      <main
        className={cn(
          'relative z-10 w-full max-w-[440px] min-h-dvh flex flex-col px-6',
          'sm:min-h-[min(860px,94dvh)] sm:rounded-[28px] sm:border sm:border-border-subtle/80 sm:bg-ivory sm:shadow-[var(--sp-shadow-card)]',
          contentClassName,
        )}
      >
        {children}
      </main>
    </div>
  )
}
