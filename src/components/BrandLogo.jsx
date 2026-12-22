import { cn } from '../utils/cn'

/**
 * Original minimalist SafePath AI emblem combining a protective shield
 * silhouette with an inner navigation location pin.
 */
export function BrandLogo({
  size = 64,
  decorative = false,
  className,
  label = 'SafePath AI logo',
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0 select-none', className)}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
    >
      {/* Protective shield outer boundary */}
      <path
        d="M24 5C30.2 5 35.6 7.1 39.4 9.5C40.1 9.9 40.5 10.7 40.5 11.5V21.2C40.5 31.1 33.4 38.8 24.8 43.1C24.3 43.35 23.7 43.35 23.2 43.1C14.6 38.8 7.5 31.1 7.5 21.2V11.5C7.5 10.7 7.9 9.9 8.6 9.5C12.4 7.1 17.8 5 24 5Z"
        className="fill-sage stroke-muted-green"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {/* Subtle inner shield contour */}
      <path
        d="M24 8.2C29.1 8.2 33.5 9.9 36.6 11.8C37 12.05 37.3 12.5 37.3 13V21.1C37.3 29.2 31.4 35.6 24.4 39.3C24.15 39.43 23.85 39.43 23.6 39.3C16.6 35.6 10.7 29.2 10.7 21.1V13C10.7 12.5 11 12.05 11.4 11.8C14.5 9.9 18.9 8.2 24 8.2Z"
        className="stroke-surface/70"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Navigation location pin */}
      <path
        d="M24 13.5C19.86 13.5 16.5 16.86 16.5 21C16.5 26.25 22.45 31.85 23.56 32.84C23.81 33.06 24.19 33.06 24.44 32.84C25.55 31.85 31.5 26.25 31.5 21C31.5 16.86 28.14 13.5 24 13.5Z"
        className="fill-forest"
      />
      {/* Center waypoint dot */}
      <circle cx="24" cy="21" r="2.55" className="fill-ivory" />
    </svg>
  )
}
