/**
 * Custom pastel illustration for the Verify OTP screen featuring a smartphone
 * and a verification shield in the SafePath AI color palette.
 */
export function OtpVerificationIllustration({ className = 'w-full h-auto' }) {
  return (
    <svg
      viewBox="0 0 280 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Soft pastel sage & lavender ambient backdrop */}
      <rect x="24" y="16" width="232" height="168" rx="28" fill="#DCE9DF" opacity="0.65" />
      <circle cx="88" cy="108" r="56" fill="#E8E1F4" opacity="0.7" />

      {/* Minimalist smartphone frame */}
      <g>
        <rect
          x="86"
          y="26"
          width="88"
          height="148"
          rx="18"
          fill="#FFFFFF"
          stroke="#263B35"
          strokeWidth="1.8"
        />
        {/* Top speaker notch */}
        <rect x="118" y="34" width="24" height="3.5" rx="1.75" fill="#DCE9DF" />

        {/* Message notification card inside phone screen */}
        <rect
          x="98"
          y="50"
          width="64"
          height="32"
          rx="8"
          fill="#FAF9F6"
          stroke="#719782"
          strokeWidth="1.25"
        />
        <path
          d="M107 62H139M107 70H129"
          stroke="#719782"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* 6-digit OTP dots inside screen */}
        <g>
          <rect x="98" y="96" width="8" height="10" rx="2.5" fill="#DCE9DF" />
          <rect x="109" y="96" width="8" height="10" rx="2.5" fill="#DCE9DF" />
          <rect x="120" y="96" width="8" height="10" rx="2.5" fill="#DCE9DF" />
          <rect x="131" y="96" width="8" height="10" rx="2.5" fill="#E8E1F4" />
          <rect x="142" y="96" width="8" height="10" rx="2.5" fill="#E8E1F4" />
          <rect x="153" y="96" width="8" height="10" rx="2.5" fill="#F6DDD2" />
        </g>

        {/* Bottom CTA bar inside phone */}
        <rect x="102" y="122" width="56" height="14" rx="7" fill="#719782" />
        <rect x="118" y="162" width="24" height="3" rx="1.5" fill="#263B35" opacity="0.22" />
      </g>

      {/* Overlapping verification shield badge */}
      <g>
        <path
          d="M188 76C198.2 76 207.1 79.4 213.3 83.4C214.4 84.1 215.1 85.4 215.1 86.7V104.2C215.1 122.2 203.4 136.2 189.3 143.9C188.5 144.35 187.5 144.35 186.7 143.9C172.6 136.2 160.9 122.2 160.9 104.2V86.7C160.9 85.4 161.6 84.1 162.7 83.4C168.9 79.4 177.8 76 188 76Z"
          fill="#F6DDD2"
          stroke="#263B35"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="188" cy="108" r="14" fill="#FFFFFF" />
        <path
          d="M182 108.5L186.2 112.5L194.5 104"
          stroke="#719782"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}
