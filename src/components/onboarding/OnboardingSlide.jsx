import { cn } from '../../utils/cn'

/**
 * Reusable onboarding slide layout combining a custom SVG illustration
 * with clean, high-contrast editorial typography.
 */
export function OnboardingSlide({
  heading,
  description,
  illustration,
  direction = 'next',
  className,
}) {
  const animationClass =
    direction === 'prev' ? 'sp-animate-slide-prev' : 'sp-animate-slide-next'

  return (
    <article
      className={cn(
        'w-full flex flex-col items-center lg:grid lg:grid-cols-12 lg:items-center lg:gap-12',
        animationClass,
        className,
      )}
    >
      <div className="w-full max-w-[300px] sm:max-w-[340px] lg:max-w-[420px] lg:col-span-6 lg:justify-self-center">
        {illustration}
      </div>

      <div className="mt-6 sm:mt-8 lg:mt-0 lg:col-span-6 text-center lg:text-left max-w-[340px] sm:max-w-[400px] lg:max-w-[460px]">
        <h1 className="text-[24px] sm:text-[28px] lg:text-[34px] leading-[1.2] font-bold tracking-[-0.02em] text-forest">
          {heading}
        </h1>

        <p className="mt-3 text-[15px] sm:text-base leading-relaxed text-forest-muted">
          {description}
        </p>
      </div>
    </article>
  )
}
