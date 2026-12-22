const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const OTP_REGEX = /^\d{6}$/

export function normalizeEmail(email) {
  return String(email ?? '')
    .trim()
    .toLowerCase()
}

export function maskEmail(email) {
  const normalized = normalizeEmail(email)
  const [local, domain] = normalized.split('@')
  if (!local || !domain) return '***'
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`
  }
  return `${local[0]}${'*'.repeat(Math.min(5, local.length - 2))}${local[local.length - 1]}@${domain}`
}

function hasControlCharacters(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if ((code >= 0 && code <= 31) || code === 127) {
      return true
    }
  }
  return false
}

export function validateName(rawName) {
  if (typeof rawName !== 'string') {
    return { valid: false, error: 'Please enter your full name.' }
  }
  const trimmed = rawName.trim().replace(/\s+/g, ' ')
  if (trimmed.length < 2) {
    return { valid: false, error: 'Name must be at least 2 characters.' }
  }
  if (trimmed.length > 80) {
    return { valid: false, error: 'Name cannot exceed 80 characters.' }
  }
  if (hasControlCharacters(trimmed)) {
    return { valid: false, error: 'Name contains invalid characters.' }
  }
  return { valid: true, value: trimmed }
}

export function validateEmail(rawEmail) {
  if (typeof rawEmail !== 'string') {
    return { valid: false, error: 'Please enter your email address.' }
  }
  const normalized = normalizeEmail(rawEmail)
  if (!normalized) {
    return { valid: false, error: 'Please enter your email address.' }
  }
  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return { valid: false, error: 'Please enter a valid email address.' }
  }
  return { valid: true, value: normalized }
}

export function validatePassword(rawPassword) {
  if (typeof rawPassword !== 'string' || !rawPassword) {
    return { valid: false, error: 'Please enter a password.' }
  }
  if (rawPassword.length < 8) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    }
  }
  if (Buffer.byteLength(rawPassword, 'utf8') > 72) {
    return {
      valid: false,
      error: 'Password must be 72 characters or fewer.',
    }
  }
  if (!/[a-z]/.test(rawPassword)) {
    return {
      valid: false,
      error: 'Password must include at least one lowercase letter.',
    }
  }
  if (!/[A-Z]/.test(rawPassword)) {
    return {
      valid: false,
      error: 'Password must include at least one uppercase letter.',
    }
  }
  if (!/\d/.test(rawPassword)) {
    return {
      valid: false,
      error: 'Password must include at least one number.',
    }
  }
  return { valid: true, value: rawPassword }
}

export function validateLoginPassword(rawPassword) {
  if (typeof rawPassword !== 'string' || !rawPassword) {
    return { valid: false, error: 'Please enter your password.' }
  }
  if (Buffer.byteLength(rawPassword, 'utf8') > 72) {
    return { valid: false, error: 'Invalid email or password.' }
  }
  return { valid: true, value: rawPassword }
}

export function validateOtpCode(rawOtp) {
  if (typeof rawOtp !== 'string') {
    return { valid: false, error: 'Please enter the 6-digit verification code.' }
  }
  const cleaned = rawOtp.trim()
  if (!OTP_REGEX.test(cleaned)) {
    return {
      valid: false,
      error: 'Please enter a valid 6-digit numeric verification code.',
    }
  }
  return { valid: true, value: cleaned }
}
