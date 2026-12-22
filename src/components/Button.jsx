import { Loader2 } from 'lucide-react'
import { cn } from '../utils/cn'

const VARIANT_CLASSES = {
  primary:
    'bg-muted-green text-surface hover:bg-[#618772] active:bg-[#547664] border border-transparent',
  forest:
    'bg-forest text-surface hover:bg-[#314A43] active:bg-[#1E2F2A] border border-transparent',
  secondary:
    'bg-sage text-forest hover:bg-[#CEE0D2] active:bg-[#C1D7C6] border border-muted-green/25',
  lavender:
    'bg-lavender text-forest hover:bg-[#DDD4EE] active:bg-[#D2C7E7] border border-forest/10',
  peach:
    'bg-peach text-forest hover:bg-[#F0CFC1] active:bg-[#E9C1B0] border border-forest/10',
  surface:
    'bg-surface text-forest hover:bg-sage/40 active:bg-sage/60 border border-border-subtle',
  ghost:
    'bg-transparent text-forest hover:bg-sage/45 active:bg-sage/70 border border-transparent',
}

const SIZE_CLASSES = {
  sm: 'h-10 px-4 text-sm rounded-[var(--radius-sm)] gap-1.5',
  md: 'h-12 px-5 text-[15px] rounded-[var(--radius-md)] gap-2',
  lg: 'h-[52px] px-6 text-base rounded-[var(--radius-md)] gap-2.5',
}

/**
 * Reusable SafePath AI button with accessible touch targets (44px+ on mobile),
 * calm pastel variants, and high-contrast typography.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled = false,
  leftIcon = null,
  rightIcon = null,
  type = 'button',
  className,
  ...props
}) {
  const isDisabled = disabled || loading

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={cn(
        'inline-flex items-center justify-center font-semibold tracking-[-0.01em] transition-colors duration-150 cursor-pointer select-none',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && (
          <span className="inline-flex shrink-0" aria-hidden="true">
            {leftIcon}
          </span>
        )
      )}
      <span>{children}</span>
      {!loading && rightIcon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  )
}
