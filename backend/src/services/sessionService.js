import { generateRandomToken, hashSecretToken } from '../utils/crypto.js'

export const SESSION_COOKIE_NAME = 'sp_session'
export const RESET_AUTH_COOKIE_NAME = 'sp_reset_auth'
export const CSRF_COOKIE_NAME = 'sp_csrf'

export function resolveEffectiveRole(user, config) {
  if (!user) return 'user'
  if (user.role === 'moderator') return 'moderator'
  const email = String(user.email || '').trim().toLowerCase()
  if (email && Array.isArray(config?.moderatorEmails)) {
    if (config.moderatorEmails.includes(email)) {
      return 'moderator'
    }
  }
  return 'user'
}

export function toSafeUser(user, config) {
  if (!user) return null
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    isEmailVerified: Boolean(user.isEmailVerified),
    role: resolveEffectiveRole(user, config),
  }
}

/**
 * Manages server-persisted HttpOnly session cookies, reset authorization
 * cookies, and bulk session invalidation after password resets.
 */
export function createSessionService({
  store,
  config,
  nowProvider = () => new Date(),
}) {
  const sessionTtlMs = config.sessionTtlDays * 24 * 60 * 60 * 1000
  const resetAuthTtlMs = config.resetAuthExpiryMinutes * 60 * 1000

  function baseCookieOptions() {
    return {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: config.cookieSameSite,
    }
  }

  return {
    async createUserSession({ user, userAgent, res }) {
      const now = nowProvider()
      const rawToken = generateRandomToken(32)
      const tokenHash = hashSecretToken({
        token: rawToken,
        context: 'session',
        secret: config.sessionSecret,
      })
      const expiresAt = new Date(now.getTime() + sessionTtlMs)

      await store.createSession({
        userId: user.id,
        tokenHash,
        sessionVersion: user.sessionVersion,
        userAgent,
        expiresAt,
      })

      res.cookie(SESSION_COOKIE_NAME, rawToken, {
        ...baseCookieOptions(),
        path: '/',
        maxAge: sessionTtlMs,
      })
    },

    async getAuthenticatedSession(req) {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
      if (!rawToken || typeof rawToken !== 'string') {
        return null
      }

      const tokenHash = hashSecretToken({
        token: rawToken,
        context: 'session',
        secret: config.sessionSecret,
      })

      return store.findActiveSessionWithUser({
        tokenHash,
        now: nowProvider(),
      })
    },

    async revokeCurrentSession(req, res) {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
      if (rawToken && typeof rawToken === 'string') {
        const tokenHash = hashSecretToken({
          token: rawToken,
          context: 'session',
          secret: config.sessionSecret,
        })
        await store.revokeSessionByTokenHash({
          tokenHash,
          now: nowProvider(),
        })
      }
      this.clearSessionCookie(res)
    },

    async revokeAllUserSessions(userId, res) {
      await store.revokeAllSessionsForUser({
        userId,
        now: nowProvider(),
      })
      if (res) {
        this.clearSessionCookie(res)
      }
    },

    clearSessionCookie(res) {
      res.clearCookie(SESSION_COOKIE_NAME, {
        ...baseCookieOptions(),
        path: '/',
      })
    },

    async issueResetAuthorization({ user, res }) {
      const now = nowProvider()
      await store.invalidateUserResetAuthorizations(user.id)

      const rawResetToken = generateRandomToken(32)
      const tokenHash = hashSecretToken({
        token: rawResetToken,
        context: 'password_reset_auth',
        secret: config.resetTokenSecret,
      })
      const expiresAt = new Date(now.getTime() + resetAuthTtlMs)

      await store.createResetAuthorization({
        userId: user.id,
        emailNormalized: user.email,
        tokenHash,
        expiresAt,
      })

      res.cookie(RESET_AUTH_COOKIE_NAME, rawResetToken, {
        ...baseCookieOptions(),
        path: '/api/auth',
        maxAge: resetAuthTtlMs,
      })

      return { expiresInSeconds: config.resetAuthExpiryMinutes * 60 }
    },

    async findActiveResetAuthorization(req) {
      const rawToken = req.cookies?.[RESET_AUTH_COOKIE_NAME]
      if (!rawToken || typeof rawToken !== 'string') {
        return null
      }

      const tokenHash = hashSecretToken({
        token: rawToken,
        context: 'password_reset_auth',
        secret: config.resetTokenSecret,
      })

      return store.findActiveResetAuthorization({
        tokenHash,
        now: nowProvider(),
      })
    },

    async consumeResetAuthorization(req) {
      const rawToken = req.cookies?.[RESET_AUTH_COOKIE_NAME]
      if (!rawToken || typeof rawToken !== 'string') {
        return null
      }

      const tokenHash = hashSecretToken({
        token: rawToken,
        context: 'password_reset_auth',
        secret: config.resetTokenSecret,
      })

      return store.consumeResetAuthorizationIfValid({
        tokenHash,
        now: nowProvider(),
      })
    },

    clearResetAuthorizationCookie(res) {
      res.clearCookie(RESET_AUTH_COOKIE_NAME, {
        ...baseCookieOptions(),
        path: '/api/auth',
      })
    },
  }
}
