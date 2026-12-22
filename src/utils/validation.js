const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeEmail(email) {
  return String(email || '')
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

export function validateName(rawName) {
  const trimmed = String(rawName || '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!trimmed) {
    return { valid: false, error: 'Please enter your full name.', value: '' }
  }
  if (trimmed.length < 2) {
    return {
      valid: false,
      error: 'Name must be at least 2 characters.',
      value: trimmed,
    }
  }
  if (trimmed.length > 80) {
    return {
      valid: false,
      error: 'Name cannot exceed 80 characters.',
      value: trimmed,
    }
  }
  return { valid: true, error: '', value: trimmed }
}

export function validateEmail(rawEmail) {
  const normalized = normalizeEmail(rawEmail)
  if (!normalized) {
    return {
      valid: false,
      error: 'Please enter your email address.',
      value: '',
    }
  }
  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      error: 'Please enter a valid email address.',
      value: normalized,
    }
  }
  return { valid: true, error: '', value: normalized }
}

export function getPasswordChecks(password = '') {
  const value = String(password)
  const byteLength = new TextEncoder().encode(value).length
  return [
    {
      id: 'length',
      label: '8–72 characters',
      met: value.length >= 8 && byteLength <= 72,
    },
    {
      id: 'uppercase',
      label: 'One uppercase letter',
      met: /[A-Z]/.test(value),
    },
    {
      id: 'lowercase',
      label: 'One lowercase letter',
      met: /[a-z]/.test(value),
    },
    {
      id: 'number',
      label: 'One number',
      met: /\d/.test(value),
    },
  ]
}

export function validatePassword(rawPassword) {
  const value = String(rawPassword || '')
  if (!value) {
    return { valid: false, error: 'Please enter a password.' }
  }
  if (value.length < 8) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    }
  }
  if (new TextEncoder().encode(value).length > 72) {
    return {
      valid: false,
      error: 'Password must be 72 characters or fewer.',
    }
  }
  if (!/[a-z]/.test(value)) {
    return {
      valid: false,
      error: 'Password must include at least one lowercase letter.',
    }
  }
  if (!/[A-Z]/.test(value)) {
    return {
      valid: false,
      error: 'Password must include at least one uppercase letter.',
    }
  }
  if (!/\d/.test(value)) {
    return {
      valid: false,
      error: 'Password must include at least one number.',
    }
  }
  return { valid: true, error: '' }
}

export function validateConfirmPassword(password, confirmPassword) {
  if (!confirmPassword) {
    return { valid: false, error: 'Please confirm your password.' }
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' }
  }
  return { valid: true, error: '' }
}
