/**
 * Subtle editorial SVG illustration for the desktop login column,
 * highlighting calm route readiness and protection without visual clutter.
 */
export function LoginCalmIllustration({ className = 'w-full h-auto' }) {
  return (
    <svg
      viewBox="0 0 320 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="16" y="16" width="288" height="188" rx="28" fill="#DCE9DF" opacity="0.55" />
      <circle cx="232" cy="84" r="52" fill="#E8E1F4" opacity="0.7" />
      <circle cx="94" cy="148" r="42" fill="#F6DDD2" opacity="0.7" />

      {/* Curved safe path */}
      <path
        d="M66 154C102 154 114 114 152 110C188 106 198 76 236 74"
        stroke="#719782"
        strokeWidth="9"
        strokeLinecap="round"
        opacity="0.28"
      />
      <path
        d="M66 154C102 154 114 114 152 110C188 106 198 76 236 74"
        stroke="#263B35"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Start marker */}
      <circle cx="66" cy="154" r="8" fill="#FFFFFF" stroke="#719782" strokeWidth="2" />
      <circle cx="66" cy="154" r="3.5" fill="#719782" />

      {/* Center shield waypoint */}
      <path
        d="M158 78C166.2 78 173.4 80.8 178.4 84C179.3 84.6 179.9 85.6 179.9 86.7V99.8C179.9 113.5 170.9 124.2 159.1 130.1C158.4 130.45 157.6 130.45 156.9 130.1C145.1 124.2 136.1 113.5 136.1 99.8V86.7C136.1 85.6 136.7 84.6 137.6 84C142.6 80.8 149.8 78 158 78Z"
        fill="#FFFFFF"
        stroke="#263B35"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M151 103.5L156 108.5L165.5 99"
        stroke="#719782"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Destination pin */}
      <path
        d="M236 50C228.27 50 222 56.27 222 64C222 74.05 233.56 84.95 235.33 86.56C235.71 86.91 236.29 86.91 236.67 86.56C238.44 84.95 250 74.05 250 64C250 56.27 243.73 50 236 50Z"
        fill="#263B35"
      />
      <circle cx="236" cy="64" r="4.5" fill="#FAF9F6" />
    </svg>
  )
}
