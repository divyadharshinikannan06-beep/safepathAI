/**
 * Screen 2 custom illustration: Conversation bubbles, microphone emblem,
 * and a subtle navigation motif in the soft pastel lavender theme.
 */
export function CompanionIllustration({ className = 'w-full h-auto' }) {
  return (
    <svg
      viewBox="0 0 320 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Organic pastel lavender backdrop */}
      <rect x="24" y="20" width="272" height="200" rx="32" fill="#E8E1F4" />

      {/* Subtle navigation compass/route arc behind conversation */}
      <circle
        cx="166"
        cy="120"
        r="74"
        stroke="#FAF9F6"
        strokeWidth="2"
        strokeDasharray="6 6"
        opacity="0.85"
      />
      <path
        d="M52 178C86 164 114 148 148 148"
        stroke="#719782"
        strokeWidth="1.6"
        strokeDasharray="4 4"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Primary assistant conversation bubble (top-left) */}
      <g>
        <path
          d="M52 54C52 47.37 57.37 42 64 42H186C192.63 42 198 47.37 198 54V92C198 98.63 192.63 104 186 104H86L68 118V104H64C57.37 104 52 98.63 52 92V54Z"
          fill="#FFFFFF"
          stroke="#263B35"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Small navigation arrow motif inside assistant bubble */}
        <circle cx="74" cy="68" r="10" fill="#E8E1F4" />
        <path
          d="M71 71L78 64M78 64H72.5M78 64V69.5"
          stroke="#263B35"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Calm text lines */}
        <path
          d="M94 63H172M94 75H154M94 87H134"
          stroke="#719782"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>

      {/* User reply conversation bubble (middle-right) */}
      <g>
        <path
          d="M124 128C124 121.92 128.92 117 135 117H256C262.08 117 267 121.92 267 128V160C267 166.08 262.08 171 256 171H250V184L233 171H135C128.92 171 124 166.08 124 160V128Z"
          fill="#FAF9F6"
          stroke="#719782"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Subtle pin icon inside reply bubble */}
        <path
          d="M144 134C140.41 134 137.5 136.91 137.5 140.5C137.5 145.1 142.8 150.1 143.7 150.9C143.87 151.06 144.13 151.06 144.3 150.9C145.2 150.1 150.5 145.1 150.5 140.5C150.5 136.91 147.59 134 144 134Z"
          fill="#263B35"
        />
        <circle cx="144" cy="140.5" r="2.2" fill="#FAF9F6" />

        <path
          d="M162 138H244M162 150H218"
          stroke="#263B35"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity="0.78"
        />
      </g>

      {/* Voice microphone pill with subtle audio wave arcs */}
      <g>
        <circle
          cx="82"
          cy="170"
          r="28"
          fill="#FFFFFF"
          stroke="#263B35"
          strokeWidth="1.75"
        />
        {/* Sound wave arcs */}
        <path
          d="M46 160C42 166 42 174 46 180M118 160C122 166 122 174 118 180"
          stroke="#719782"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Minimalist microphone body */}
        <rect
          x="76.5"
          y="155"
          width="11"
          height="18"
          rx="5.5"
          fill="#E8E1F4"
          stroke="#263B35"
          strokeWidth="1.8"
        />
        <path
          d="M71 169C71 175.08 75.92 180 82 180C88.08 180 93 175.08 93 169M82 180V186M76 186H88"
          stroke="#263B35"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
