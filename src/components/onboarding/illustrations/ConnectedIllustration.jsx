/**
 * Screen 3 custom illustration: Location pin, shield emblem, and connected
 * trusted-contact nodes in the soft pastel peach theme.
 */
export function ConnectedIllustration({ className = 'w-full h-auto' }) {
  return (
    <svg
      viewBox="0 0 320 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Organic pastel peach backdrop */}
      <rect x="24" y="20" width="272" height="200" rx="32" fill="#F6DDD2" />

      {/* Gentle orbital connection ring */}
      <circle
        cx="160"
        cy="120"
        r="74"
        stroke="#FAF9F6"
        strokeWidth="2.5"
        opacity="0.8"
      />

      {/* Dashed connection lines between central shield-pin and trusted contacts */}
      <path
        d="M160 120L82 78M160 120L242 82M160 120L234 176"
        stroke="#719782"
        strokeWidth="2"
        strokeDasharray="4 5"
        strokeLinecap="round"
      />

      {/* Central shield with location pin */}
      <g>
        <path
          d="M160 72C172.5 72 183.4 76.2 191 81C192.4 81.9 193.2 83.4 193.2 85.1V106.5C193.2 128.4 178.9 145.6 161.6 155C160.6 155.55 159.4 155.55 158.4 155C141.1 145.6 126.8 128.4 126.8 106.5V85.1C126.8 83.4 127.6 81.9 129 81C136.6 76.2 147.5 72 160 72Z"
          fill="#FFFFFF"
          stroke="#263B35"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Inner location pin */}
        <path
          d="M160 91C152.54 91 146.5 97.04 146.5 104.5C146.5 113.95 157.2 124.02 159.2 125.81C159.65 126.21 160.35 126.21 160.8 125.81C162.8 124.02 173.5 113.95 173.5 104.5C173.5 97.04 167.46 91 160 91Z"
          fill="#263B35"
        />
        <circle cx="160" cy="104.5" r="4.5" fill="#FAF9F6" />
      </g>

      {/* Trusted contact 1 (top-left) */}
      <g>
        <circle
          cx="80"
          cy="76"
          r="24"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.6"
        />
        <circle cx="80" cy="69" r="5.5" fill="#F6DDD2" stroke="#263B35" strokeWidth="1.5" />
        <path
          d="M69 86C70.5 80.5 74.8 78 80 78C85.2 78 89.5 80.5 91 86"
          stroke="#263B35"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="98" cy="59" r="5" fill="#719782" stroke="#FFFFFF" strokeWidth="1.5" />
      </g>

      {/* Trusted contact 2 (top-right) */}
      <g>
        <circle
          cx="244"
          cy="80"
          r="22"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.6"
        />
        <circle cx="244" cy="73.5" r="5" fill="#DCE9DF" stroke="#263B35" strokeWidth="1.5" />
        <path
          d="M234 89C235.4 84 239.3 81.8 244 81.8C248.7 81.8 252.6 84 254 89"
          stroke="#263B35"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="261" cy="65" r="4.5" fill="#719782" stroke="#FFFFFF" strokeWidth="1.5" />
      </g>

      {/* Trusted contact 3 (bottom-right) */}
      <g>
        <circle
          cx="234"
          cy="176"
          r="22"
          fill="#FFFFFF"
          stroke="#719782"
          strokeWidth="1.6"
        />
        <circle cx="234" cy="169.5" r="5" fill="#E8E1F4" stroke="#263B35" strokeWidth="1.5" />
        <path
          d="M224 185C225.4 180 229.3 177.8 234 177.8C238.7 177.8 242.6 180 244 185"
          stroke="#263B35"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="251" cy="161" r="4.5" fill="#719782" stroke="#FFFFFF" strokeWidth="1.5" />
      </g>
    </svg>
  )
}
