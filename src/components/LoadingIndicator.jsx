import { cn } from '../utils/cn'

const DOT_SIZES = {
  sm: 'h-1.5 w-1.5',
  md: 'h-2 w-2',
}

/**
 * Minimal, calm loading indicator aligned with the SafePath AI pastel aesthetic.
 */
export function LoadingIndicator({
  label = 'Loading SafePath AI',
  size = 'sm',
  showLabel = false,
  className,
}) {
  const dotClass = DOT_SIZES[size] || DOT_SIZES.sm

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('inline-flex flex-col items-center gap-2', className)}
    >
      <div className="inline-flex items-center gap-1.5" aria-hidden="true">
        <span className={cn('rounded-full bg-muted-green sp-loading-dot', dotClass)} />
        <span
          className={cn(
            'rounded-full bg-muted-green sp-loading-dot sp-loading-dot-2',
            dotClass,
          )}
        />
        <span
          className={cn(
            'rounded-full bg-muted-green sp-loading-dot sp-loading-dot-3',
            dotClass,
          )}
        />
      </div>
      {showLabel ? (
        <span className="text-xs font-medium text-forest-muted">{label}</span>
      ) : (
        <span className="sr-only">{label}</span>
      )}
    </div>
  )
}
