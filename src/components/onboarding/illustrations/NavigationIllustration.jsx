/**
 * Screen 1 custom illustration: City map, subtle buildings, curved navigation
 * route, and location markers in the pastel sage green theme.
 */
export function NavigationIllustration({ className = 'w-full h-auto' }) {
  return (
    <svg
      viewBox="0 0 320 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Organic pastel sage map backdrop */}
      <rect x="24" y="20" width="272" height="200" rx="32" fill="#DCE9DF" />

      {/* Subtle city street grid */}
      <path
        d="M24 84H296M24 148H296M96 20V220M184 20V220M244 20V220"
        stroke="#FAF9F6"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M48 52H164M122 116H272"
        stroke="#719782"
        strokeWidth="1.25"
        strokeDasharray="4 5"
        opacity="0.45"
      />

      {/* Subtle city blocks / minimalist buildings */}
      <g>
        {/* Top-left building cluster */}
        <rect
          x="44"
          y="40"
          width="34"
          height="32"
          rx="6"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.4"
        />
        <path
          d="M52 50H60M66 50H70M52 59H70"
          stroke="#DCE9DF"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Mid-left building */}
        <rect
          x="114"
          y="98"
          width="48"
          height="34"
          rx="7"
          fill="#FAF9F6"
          stroke="#719782"
          strokeWidth="1.4"
        />
        <rect x="122" y="107" width="12" height="10" rx="2" fill="#DCE9DF" />
        <rect x="140" y="107" width="14" height="10" rx="2" fill="#DCE9DF" />

        {/* Right building silhouette */}
        <rect
          x="202"
          y="42"
          width="28"
          height="30"
          rx="6"
          fill="#FAF9F6"
          stroke="#719782"
          strokeWidth="1.4"
        />
        <rect
          x="256"
          y="102"
          width="24"
          height="34"
          rx="6"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.4"
        />
        <path
          d="M263 112H273M263 120H273"
          stroke="#DCE9DF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Lower building */}
        <rect
          x="46"
          y="164"
          width="36"
          height="36"
          rx="7"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.4"
        />
        <circle cx="64" cy="182" r="5" fill="#DCE9DF" />
      </g>

      {/* Curved navigation route halo & active route path */}
      <path
        d="M78 184C102 184 114 156 144 152C176 148 184 118 206 96C222 80 236 76 244 74"
        stroke="#719782"
        strokeWidth="10"
        strokeLinecap="round"
        opacity="0.28"
      />
      <path
        d="M78 184C102 184 114 156 144 152C176 148 184 118 206 96C222 80 236 76 244 74"
        stroke="#263B35"
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      {/* Origin waypoint */}
      <circle cx="78" cy="184" r="9" fill="#FFFFFF" stroke="#719782" strokeWidth="2" />
      <circle cx="78" cy="184" r="4" fill="#719782" />

      {/* Nearby service marker 1 (top-center) */}
      <g>
        <circle cx="144" cy="62" r="11" fill="#FFFFFF" stroke="#719782" strokeWidth="1.5" />
        <path
          d="M144 57V67M139 62H149"
          stroke="#263B35"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>

      {/* Nearby service marker 2 (bottom-right) */}
      <g>
        <circle cx="218" cy="172" r="10" fill="#FFFFFF" stroke="#719782" strokeWidth="1.5" />
        <circle cx="218" cy="172" r="3.5" fill="#719782" />
      </g>

      {/* Destination location pin */}
      <g>
        <ellipse cx="244" cy="96" rx="10" ry="3.5" fill="#719782" opacity="0.25" />
        <path
          d="M244 48C234.61 48 227 55.61 227 65C227 77.2 241.04 90.44 243.18 92.4C243.65 92.82 244.35 92.82 244.82 92.4C246.96 90.44 261 77.2 261 65C261 55.61 253.39 48 244 48Z"
          fill="#263B35"
        />
        <circle cx="244" cy="65" r="6" fill="#FAF9F6" />
        <circle cx="244" cy="65" r="2.6" fill="#719782" />
      </g>
    </svg>
  )
}
