import { cn } from '../../utils/cn'

/**
 * Animated page indicator pills for multi-step onboarding.
 * Respects reduced-motion preferences and supports direct keyboard/pointer selection.
 */
export function PageIndicators({
  total,
  activeIndex,
  onSelect,
  stepLabels = [],
  className,
}) {
  return (
    <nav
      aria-label="Onboarding progress"
      className={cn('inline-flex items-center gap-2', className)}
    >
      {Array.from({ length: total }).map((_, index) => {
        const isActive = index === activeIndex
        const stepLabel = stepLabels[index]
          ? `Go to step ${index + 1} of ${total}: ${stepLabels[index]}`
          : `Go to step ${index + 1} of ${total}`

        return (
          <button
            key={index}
            type="button"
            onClick={() => onSelect(index)}
            aria-label={stepLabel}
            aria-current={isActive ? 'step' : undefined}
            className={cn(
              'h-2.5 rounded-full transition-all duration-300 ease-[var(--sp-ease-calm)] cursor-pointer',
              'motion-reduce:transition-none',
              isActive
                ? 'w-7 bg-muted-green'
                : 'w-2.5 bg-forest/20 hover:bg-forest/35',
            )}
          />
        )
      })}
    </nav>
  )
}
