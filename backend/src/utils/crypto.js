import crypto from 'node:crypto'

export const OTP_PURPOSES = Object.freeze({
  REGISTER: 'register',
  PASSWORD_RESET: 'password_reset',
})

const VALID_PURPOSES = new Set(Object.values(OTP_PURPOSES))
const CSRF_TOKEN_PATTERN = /^[0-9a-f]{64}\.[0-9a-f]{64}$/

/**
 * Generates a cryptographically uniform 6-digit numeric OTP string.
 */
export function generateSixDigitOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
}

/**
 * Generates a high-entropy random hexadecimal token.
 */
export function generateRandomToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex')
}

/**
 * Computes a domain-separated keyed HMAC-SHA256 hash for an OTP code.
 */
export function hashOtp({ otp, emailNormalized, purpose, salt, secret }) {
  if (!VALID_PURPOSES.has(purpose)) {
    throw new Error(`Unsupported OTP purpose: "${purpose}"`)
  }
  if (!secret || secret.length < 32) {
    throw new Error('OTP_HMAC_SECRET must be at least 32 characters.')
  }

  return crypto
    .createHmac('sha256', secret)
    .update(`${purpose}:${emailNormalized}:${salt}:${otp}`)
    .digest('hex')
}

/**
 * Computes a domain-separated keyed HMAC-SHA256 hash for bearer/cookie tokens.
 */
export function hashSecretToken({ token, context, secret }) {
  if (!secret || secret.length < 32) {
    throw new Error(`Missing or weak secret for token context "${context}"`)
  }

  return crypto
    .createHmac('sha256', secret)
    .update(`${context}:${token}`)
    .digest('hex')
}

/**
 * Constant-time equality check for equal-length hex digests.
 */
export function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') {
    return false
  }
  if (hexA.length !== hexB.length || hexA.length === 0 || hexA.length % 2 !== 0) {
    return false
  }

  const bufA = Buffer.from(hexA, 'hex')
  const bufB = Buffer.from(hexB, 'hex')
  if (bufA.length !== bufB.length) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Constant-time equality check for fixed-format UTF-8 strings.
 */
export function timingSafeStringEqual(strA, strB) {
  if (typeof strA !== 'string' || typeof strB !== 'string') {
    return false
  }
  const bufA = Buffer.from(strA, 'utf8')
  const bufB = Buffer.from(strB, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Creates an HMAC-signed CSRF token (`<nonce>.<hmac>`).
 */
export function createSignedCsrfToken(csrfSecret) {
  if (!csrfSecret || csrfSecret.length < 32) {
    throw new Error('CSRF_SECRET must be at least 32 characters.')
  }
  const nonce = generateRandomToken(32)
  const signature = crypto
    .createHmac('sha256', csrfSecret)
    .update(`csrf:${nonce}`)
    .digest('hex')
  return `${nonce}.${signature}`
}

/**
 * Verifies that the header CSRF token matches the HttpOnly CSRF cookie and
 * carries a valid HMAC signature produced with CSRF_SECRET.
 */
export function verifySignedCsrfToken(headerToken, cookieToken, csrfSecret) {
  if (
    typeof headerToken !== 'string' ||
    typeof cookieToken !== 'string' ||
    !CSRF_TOKEN_PATTERN.test(headerToken) ||
    !CSRF_TOKEN_PATTERN.test(cookieToken)
  ) {
    return false
  }

  if (!timingSafeStringEqual(headerToken, cookieToken)) {
    return false
  }

  const [nonce, signature] = headerToken.split('.')
  const expectedSignature = crypto
    .createHmac('sha256', csrfSecret)
    .update(`csrf:${nonce}`)
    .digest('hex')

  return timingSafeHexEqual(signature, expectedSignature)
}
