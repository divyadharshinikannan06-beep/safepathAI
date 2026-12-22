/**
 * Minimalist editorial SVG map graphic for the Home dashboard.
 * Visually communicates route awareness using SafePath AI pastel tokens
 * without simulating real map tiles, addresses, or safety metrics.
 */
export function IllustrativeRoutePreview({
  hasDeviceLocation = false,
  className = 'w-full h-auto',
}) {
  return (
    <div className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle overflow-hidden">
      <div className="relative">
        <svg
          viewBox="0 0 360 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          {/* Base warm ivory canvas & soft sage zone */}
          <rect width="360" height="200" fill="#FAF9F6" />
          <rect
            x="16"
            y="16"
            width="138"
            height="86"
            rx="18"
            fill="#DCE9DF"
            opacity="0.6"
          />
          <rect
            x="220"
            y="108"
            width="124"
            height="76"
            rx="18"
            fill="#E8E1F4"
            opacity="0.6"
          />
          <circle cx="294" cy="52" r="34" fill="#F6DDD2" opacity="0.55" />

          {/* Abstract street grid */}
          <path
            d="M0 64H360M0 132H360M88 0V200M188 0V200M276 0V200"
            stroke="#FFFFFF"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M0 64H360M0 132H360M88 0V200M188 0V200M276 0V200"
            stroke="#E3EAE5"
            strokeWidth="1.2"
          />

          {/* Alternative route comparison curve */}
          <path
            d="M72 154C102 154 114 96 154 88C194 80 218 118 258 98C276 89 286 72 292 56"
            stroke="#719782"
            strokeWidth="2.5"
            strokeDasharray="6 6"
            strokeLinecap="round"
            opacity="0.7"
          />

          {/* Primary calm route halo & path */}
          <path
            d="M72 154C116 154 130 128 178 124C224 120 236 68 292 56"
            stroke="#DCE9DF"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M72 154C116 154 130 128 178 124C224 120 236 68 292 56"
            stroke="#263B35"
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* Origin marker */}
          <circle
            cx="72"
            cy="154"
            r="15"
            fill="#719782"
            opacity={hasDeviceLocation ? '0.24' : '0.14'}
          />
          <circle
            cx="72"
            cy="154"
            r="8"
            fill="#FFFFFF"
            stroke="#719782"
            strokeWidth="2.2"
          />
          <circle cx="72" cy="154" r="3.5" fill="#719782" />

          {/* Calm midpoint shield */}
          <path
            d="M180 105C185.6 105 190.4 106.9 193.8 109.1C194.4 109.5 194.8 110.2 194.8 110.9V119.8C194.8 129.1 188.7 136.4 180.7 140.4C180.25 140.62 179.75 140.62 179.3 140.4C171.3 136.4 165.2 129.1 165.2 119.8V110.9C165.2 110.2 165.6 109.5 166.2 109.1C169.6 106.9 174.4 105 180 105Z"
            fill="#FFFFFF"
            stroke="#263B35"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M175.2 122.4L178.6 125.8L185.2 119.2"
            stroke="#719782"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Destination waypoint pin */}
          <ellipse
            cx="292"
            cy="72"
            rx="10"
            ry="3.5"
            fill="#719782"
            opacity="0.25"
          />
          <path
            d="M292 34C284.27 34 278 40.27 278 48C278 57.6 289.24 68.12 291.22 69.9C291.66 70.3 292.34 70.3 292.78 69.9C294.76 68.12 306 57.6 306 48C306 40.27 299.73 34 292 34Z"
            fill="#263B35"
          />
          <circle cx="292" cy="48" r="5" fill="#FAF9F6" />
          <circle cx="292" cy="48" r="2.2" fill="#719782" />
        </svg>

        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface/92 border border-border-subtle text-[11px] font-semibold text-forest shadow-[var(--sp-shadow-soft)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-muted-green"
          />
          Illustrative preview
        </span>
      </div>

      <div className="px-3.5 py-2 bg-surface border-t border-border-subtle flex items-center justify-between gap-2">
        <p className="text-[11px] leading-snug text-forest-muted">
          Visual route graphic only. Select Explore Routes for interactive
          OpenStreetMap routing.
        </p>
        {hasDeviceLocation && (
          <span className="shrink-0 text-[11px] font-semibold text-muted-green">
            GPS ready
          </span>
        )}
      </div>
    </div>
  )
}
