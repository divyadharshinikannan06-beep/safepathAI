import { forbidden, unauthorized } from '../utils/errors.js'
import { resolveEffectiveRole } from '../services/sessionService.js'

/**
 * Protects endpoints requiring an authenticated, verified, non-revoked session.
 */
export function createRequireAuthMiddleware(sessionService) {
  return async (req, res, next) => {
    try {
      const result = await sessionService.getAuthenticatedSession(req)
      if (!result) {
        sessionService.clearSessionCookie(res)
        next(
          unauthorized(
            'UNAUTHENTICATED',
            'Your session has expired or is invalid. Please sign in.',
          ),
        )
        return
      }

      req.auth = result
      next()
    } catch (error) {
      next(error)
    }
  }
}

/**
 * Enforces moderator RBAC authorization for report verification and moderation controls.
 */
export function createRequireModeratorMiddleware(config) {
  return (req, _res, next) => {
    const role = resolveEffectiveRole(req.auth?.user, config)
    if (role !== 'moderator') {
      next(
        forbidden(
          'MODERATOR_REQUIRED',
          'Moderator permissions are required to review or change report verification status.',
        ),
      )
      return
    }
    next()
  }
}
