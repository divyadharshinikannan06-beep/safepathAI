import { useId } from 'react'
import { cn } from '../utils/cn'

/**
 * Reusable accessible form input built on the SafePath AI design system.
 */
export function Input({
  label,
  hint,
  error,
  leftIcon = null,
  rightElement = null,
  id,
  className,
  containerClassName,
  ...props
}) {
  const generatedId = useId()
  const inputId = id || generatedId
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-1.5 text-left', containerClassName)}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-forest tracking-[-0.01em]"
        >
          {label}
        </label>
      )}

      <div
        className={cn(
          'flex items-center h-12 px-3.5 rounded-[var(--radius-md)] bg-surface border transition-colors duration-150',
          'focus-within:border-muted-green focus-within:ring-2 focus-within:ring-sage',
          error ? 'border-danger-soft' : 'border-border-subtle',
        )}
      >
        {leftIcon && (
          <span className="mr-2.5 text-forest-muted shrink-0" aria-hidden="true">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={cn(
            'w-full bg-transparent text-[15px] text-forest placeholder:text-forest-muted/70 focus:outline-none',
            className,
          )}
          {...props}
        />
        {rightElement && (
          <span className="ml-2 shrink-0">{rightElement}</span>
        )}
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-soft">
          {error}
        </p>
      )}

      {!error && hint && (
        <p id={hintId} className="text-xs text-forest-muted">
          {hint}
        </p>
      )}
    </div>
  )
}
