export const INDIA_EMERGENCY_HELPLINES = [
  {
    id: '112',
    number: '112',
    label: 'Emergency Helpline 112',
    shortLabel: 'Call 112',
    description: 'India integrated Police, Ambulance & Fire emergency helpline',
  },
  {
    id: '100',
    number: '100',
    label: 'Police 100',
    shortLabel: 'Police 100',
    description: 'Local police emergency control room',
  },
  {
    id: '108',
    number: '108',
    label: 'Ambulance 108',
    shortLabel: 'Medical 108',
    description: 'Emergency medical ambulance response',
  },
  {
    id: '1091',
    number: '1091',
    label: 'Women Helpline 1091',
    shortLabel: 'Helpline 1091',
    description: 'Women distress and safety support helpline',
  },
]

export const RELATIONSHIP_SUGGESTIONS = [
  'Family',
  'Friend',
  'Partner',
  'Colleague',
  'Caregiver',
]

export function buildTelHref(phoneOrHelpline) {
  const cleaned = String(phoneOrHelpline || '')
    .trim()
    .replace(/[\s\-()]/g, '')
  if (!cleaned) return 'tel:112'
  return `tel:${cleaned}`
}

export function buildSmsHref(phone, message = '') {
  const cleanedPhone = String(phone || '')
    .trim()
    .replace(/[\s\-()]/g, '')
  const body = String(message || '').trim()
  if (!cleanedPhone) return ''
  return body
    ? `sms:${cleanedPhone}?body=${encodeURIComponent(body)}`
    : `sms:${cleanedPhone}`
}

export function getDeliveryStatusMeta(status) {
  switch (status) {
    case 'ACKNOWLEDGED':
      return {
        label: 'Acknowledged',
        badgeClass: 'border-[#B6D0BE] bg-[#DCE9DF] text-[#263B35]',
        tone: 'success',
      }
    case 'PROVIDER_ACCEPTED':
      return {
        label: 'Provider accepted (unverified read)',
        badgeClass: 'border-[#C5D8E5] bg-[#E4EEF5] text-[#2B4B61]',
        tone: 'accepted',
      }
    case 'SUBMITTED':
      return {
        label: 'Submitted',
        badgeClass: 'border-[#D9CCE8] bg-[#E8E1F4] text-[#45345B]',
        tone: 'pending',
      }
    case 'FAILED':
      return {
        label: 'Failed',
        badgeClass: 'border-danger-soft/45 bg-[#F6DDD2] text-[#8E3535]',
        tone: 'error',
      }
    case 'SKIPPED_NO_EMAIL':
      return {
        label: 'Manual SMS / Call only',
        badgeClass: 'border-[#E2D5BE] bg-[#FAF5EA] text-[#5C472A]',
        tone: 'manual',
      }
    case 'PREPARED':
    default:
      return {
        label: 'Prepared',
        badgeClass: 'border-[#D5D8D3] bg-[#FAF9F6] text-[#35443E]',
        tone: 'prepared',
      }
  }
}

export function getEventStatusMeta(status) {
  switch (status) {
    case 'ACKNOWLEDGED':
      return {
        label: 'Acknowledged',
        badgeClass: 'border-[#B6D0BE] bg-[#DCE9DF] text-[#263B35]',
      }
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        badgeClass: 'border-[#D8D6D0] bg-[#EFECE6] text-[#5D6661]',
      }
    case 'ACTIVE':
      return {
        label: 'Active SOS',
        badgeClass: 'border-danger-soft/45 bg-[#F6DDD2] text-[#8E3535]',
      }
    case 'PREPARED':
    default:
      return {
        label: 'Prepared draft',
        badgeClass: 'border-[#D9CCE8] bg-[#E8E1F4] text-[#45345B]',
      }
  }
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateTrustedContactForm({
  name,
  relationship,
  phone,
  email = '',
}) {
  const cleanName = String(name || '').trim()
  if (cleanName.length < 2 || cleanName.length > 80) {
    return 'Name must be between 2 and 80 characters.'
  }

  const cleanRel = String(relationship || '').trim()
  if (cleanRel.length < 2 || cleanRel.length > 40) {
    return 'Relationship must be between 2 and 40 characters.'
  }

  const compactPhone = String(phone || '')
    .trim()
    .replace(/[\s\-()]/g, '')
  if (!/^\+?\d{10,15}$/.test(compactPhone)) {
    return 'Phone number must contain 10 to 15 digits (optional leading +).'
  }

  const cleanEmail = String(email || '').trim()
  if (cleanEmail && !SIMPLE_EMAIL_REGEX.test(cleanEmail)) {
    return 'Enter a valid email address or leave email blank.'
  }

  return ''
}
