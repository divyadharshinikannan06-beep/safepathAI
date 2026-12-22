import { CSRF_COOKIE_NAME } from '../services/sessionService.js'
import {
  createSignedCsrfToken,
  verifySignedCsrfToken,
} from '../utils/crypto.js'
import { forbidden } from '../utils/errors.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function extractOrigin(headerValue) {
  if (!headerValue) return null
  try {
    return new URL(headerValue).origin.replace(/\/+$/, '')
  } catch {
    return null
  }
}

function isAllowedRequestOrigin(req, allowedOrigins) {
  const originHeader = req.get('origin')
  const refererHeader = req.get('referer')
  const candidate = extractOrigin(originHeader) || extractOrigin(refererHeader)

  // Non-browser API clients (curl, server tests) omit Origin and Referer;
  // browsers always attach Origin on same-site and cross-origin mutating fetch calls.
  if (!originHeader && !refererHeader) {
    return true
  }

  if (!candidate) {
    return false
  }

  if (allowedOrigins.includes(candidate)) {
    return true
  }

  const host = req.get('host')
  if (host) {
    const sameOriginHttp = `http://${host}`
    const sameOriginHttps = `https://${host}`
    if (candidate === sameOriginHttp || candidate === sameOriginHttps) {
      return true
    }
  }

  return false
}

/**
 * Issues or reuses a valid HMAC-signed HttpOnly CSRF cookie and returns the
 * token to the caller for placement in the `X-CSRF-Token` request header.
 */
export function issueCsrfToken(req, res, config, { rotate = false } = {}) {
  const existingCookie = req.cookies?.[CSRF_COOKIE_NAME]
  if (
    !rotate &&
    existingCookie &&
    verifySignedCsrfToken(existingCookie, existingCookie, config.csrfSecret)
  ) {
    return existingCookie
  }

  const token = createSignedCsrfToken(config.csrfSecret)
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  })
  return token
}

/**
 * Validates Origin/Referer and signed double-submit CSRF token on mutating requests.
 */
export function createCsrfMiddleware(config) {
  const allowedOrigins = config.corsOrigins

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next()
      return
    }

    if (!isAllowedRequestOrigin(req, allowedOrigins)) {
      next(
        forbidden(
          'CSRF_ORIGIN_DENIED',
          'Request origin is not permitted for state-changing requests.',
        ),
      )
      return
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME]
    const headerToken = req.get('x-csrf-token')

    if (!verifySignedCsrfToken(headerToken, cookieToken, config.csrfSecret)) {
      next(
        forbidden(
          'CSRF_TOKEN_INVALID',
          'Missing or invalid CSRF security token. Please refresh and try again.',
        ),
      )
      return
    }

    next()
  }
}
