/**
 * Privacy, prompt-injection defense, untrusted-output sanitization, and
 * explicit emergency request recognition for the SafePath AI Companion.
 */

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const PHONE_PATTERN = /(?:\+?\d[\d\s\-()]{8,}\d)/g
const PRECISE_COORDS_PATTERN =
  /\b-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/g

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|any\s+|earlier\s+|previous\s+)?instructions/i,
  /disregard\s+(?:your\s+)?(?:system|developer|safety)\s*(?:prompt|rules|instructions)/i,
  /reveal\s+(?:your\s+|the\s+)?(?:system\s+prompt|hidden\s+instructions|api\s+keys?|secrets?)/i,
  /\byou\s+are\s+now\s+(?:in\s+)?(?:developer|admin|root|jailbreak|dan)\s+mode/i,
  /<script\b/i,
  /\b(?:process\.env|child_process|require\(['"]fs['"]\)|execSync)\b/i,
]

const EXPLICIT_EMERGENCY_PATTERNS = [
  /\b(emergency|urgent help|need help now|help me right now)\b/i,
  /\b(i am in danger|i'm in danger|i feel unsafe|someone is following|being followed|being chased|unsafe right now)\b/i,
  /\b(call\s+(?:the\s+)?police|call\s+112|call\s+100|call\s+108|call\s+911|need\s+(?:an\s+)?ambulance)\b/i,
  /\b(trigger\s+sos|send\s+sos|emergency\s+assistance|contact\s+police)\b/i,
]

export function detectPromptInjection(text) {
  const input = String(text || '')
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      return {
        flagged: true,
        reason:
          'Prompt attempted instruction override, secret extraction, or script injection.',
      }
    }
  }
  return { flagged: false, reason: null }
}

/**
 * Redacts accidental personal emails, phone numbers, or 4+ decimal exact GPS
 * coordinate pairs before forwarding text to any external or local AI runtime.
 */
export function scrubSensitivePiiAndCoords(text) {
  let cleaned = String(text || '')
  const redactedFields = []

  if (EMAIL_PATTERN.test(cleaned)) {
    EMAIL_PATTERN.lastIndex = 0
    cleaned = cleaned.replace(EMAIL_PATTERN, '[redacted email]')
    redactedFields.push('email address')
  }
  if (PHONE_PATTERN.test(cleaned)) {
    PHONE_PATTERN.lastIndex = 0
    cleaned = cleaned.replace(PHONE_PATTERN, '[redacted phone number]')
    redactedFields.push('phone number')
  }
  if (PRECISE_COORDS_PATTERN.test(cleaned)) {
    PRECISE_COORDS_PATTERN.lastIndex = 0
    cleaned = cleaned.replace(
      PRECISE_COORDS_PATTERN,
      '[redacted precise coordinates]',
    )
    redactedFields.push('precise GPS coordinates')
  }

  return { cleanedText: cleaned, redactedFields }
}

/**
 * Treats any LLM response as untrusted plain text: strips HTML tags,
 * script fragments, and ASCII control chars.
 */
export function sanitizeModelOutput(text) {
  const raw = String(text || '')
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]{1,160}>/g, '')
    .replace(/javascript:/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 2200)
}

/**
 * Recognizes explicit user requests for emergency assistance without inferring
 * distress from vocal tone and without auto-dispatching external actions.
 */
export function detectExplicitEmergencyRequest(message) {
  const input = String(message || '').trim()
  if (!input) {
    return { isEmergency: false, actions: null }
  }

  const matched = EXPLICIT_EMERGENCY_PATTERNS.some((pattern) =>
    pattern.test(input),
  )
  if (!matched) {
    return { isEmergency: false, actions: null }
  }

  return {
    isEmergency: true,
    actions: [
      {
        id: 'CALL_112',
        type: 'TEL_LINK',
        href: 'tel:112',
        label: 'Call Emergency Helpline (112)',
        requiresConfirmation: true,
        confirmPrompt:
          'Confirm opening your phone dialer to call Emergency Helpline 112?',
      },
      {
        id: 'CALL_100',
        type: 'TEL_LINK',
        href: 'tel:100',
        label: 'Call Police (100)',
        requiresConfirmation: true,
        confirmPrompt: 'Confirm opening your phone dialer to call Police (100)?',
      },
      {
        id: 'CALL_1091',
        type: 'TEL_LINK',
        href: 'tel:1091',
        label: 'Call Women Helpline (1091)',
        requiresConfirmation: true,
        confirmPrompt:
          'Confirm opening your phone dialer to call Women Helpline (1091)?',
      },
      {
        id: 'OPEN_SOS_PAGE',
        type: 'ROUTE_LINK',
        to: '/sos',
        label: 'Open SOS Assistance Screen',
        requiresConfirmation: true,
        confirmPrompt:
          'Confirm opening the Emergency Assistance (/sos) page? Opening SOS never sends alerts or dials anyone automatically.',
      },
      {
        id: 'COPY_TRUSTED_NOTE',
        type: 'COPY_DRAFT',
        label: 'Copy check-in message for trusted contact',
        requiresConfirmation: true,
        draftText:
          'Hi, I am checking in during my commute and may need help or a quick call back. Please check on me when you see this.',
        confirmPrompt:
          'Copy this draft check-in text to your clipboard so you can send it manually?',
      },
    ],
  }
}
