import crypto from 'node:crypto'
import { conflict } from '../utils/errors.js'

/**
 * In-memory AuthStore matching the MongooseAuthStore contract for isolated unit
 * and HTTP integration testing without external database dependencies.
 */
export function createMemoryAuthStore() {
  const usersById = new Map()
  const usersByEmail = new Map()
  const otpByKey = new Map()
  const resetAuthByTokenHash = new Map()
  const sessionsByTokenHash = new Map()

  const otpKey = (emailNormalized, purpose) => `${purpose}:${emailNormalized}`

  return {
    async findUserByEmail(emailNormalized) {
      const user = usersByEmail.get(emailNormalized)
      return user ? { ...user } : null
    },

    async findUserById(userId) {
      const user = usersById.get(String(userId))
      if (!user) return null
      const clone = { ...user }
      delete clone.passwordHash
      return clone
    },

    async upsertPendingUser({ name, emailNormalized, passwordHash }) {
      const existing = usersByEmail.get(emailNormalized)
      if (existing) {
        if (existing.isEmailVerified) {
          throw conflict(
            'EMAIL_ALREADY_REGISTERED',
            'An account with this email already exists. Please sign in instead.',
          )
        }
        existing.name = name
        existing.passwordHash = passwordHash
        return { ...existing }
      }

      const user = {
        id: crypto.randomUUID(),
        name,
        email: emailNormalized,
        passwordHash,
        isEmailVerified: false,
        emailVerifiedAt: null,
        sessionVersion: 1,
        role: 'user',
        passwordChangedAt: null,
        createdAt: new Date(),
      }
      usersById.set(user.id, user)
      usersByEmail.set(emailNormalized, user)
      return { ...user }
    },

    async markUserEmailVerified(userId, now = new Date()) {
      const user = usersById.get(String(userId))
      if (!user) return null
      user.isEmailVerified = true
      user.emailVerifiedAt = now
      return { ...user }
    },

    async setUserRole(userId, role) {
      const user = usersById.get(String(userId))
      if (!user) return null
      user.role = role === 'moderator' ? 'moderator' : 'user'
      return { ...user }
    },

    async updateUserName({ userId, name }) {
      const user = usersById.get(String(userId))
      if (!user) return null
      user.name = name
      return { ...user }
    },

    async updateUserPasswordAndBumpSessionVersion({
      userId,
      passwordHash,
      changedAt = new Date(),
    }) {
      const user = usersById.get(String(userId))
      if (!user) return null
      user.passwordHash = passwordHash
      user.passwordChangedAt = changedAt
      user.sessionVersion += 1
      return { ...user }
    },

    async getOtpChallenge({ emailNormalized, purpose }) {
      const record = otpByKey.get(otpKey(emailNormalized, purpose))
      return record ? { ...record } : null
    },

    async upsertOtpChallenge({
      emailNormalized,
      purpose,
      otpHash,
      otpSalt,
      maxAttempts,
      expiresAt,
      resendAvailableAt,
      cleanupAt,
    }) {
      const key = otpKey(emailNormalized, purpose)
      const existing = otpByKey.get(key)
      const record = {
        id: existing?.id || crypto.randomUUID(),
        emailNormalized,
        purpose,
        otpHash,
        otpSalt,
        attempts: 0,
        maxAttempts,
        expiresAt,
        resendAvailableAt,
        consumedAt: null,
        cleanupAt,
      }
      otpByKey.set(key, record)
      return { ...record }
    },

    async deleteOtpChallenge({ emailNormalized, purpose }) {
      otpByKey.delete(otpKey(emailNormalized, purpose))
    },

    async incrementOtpAttemptsIfMatch({ challengeId, expectedHash }) {
      for (const record of otpByKey.values()) {
        if (
          record.id === challengeId &&
          record.otpHash === expectedHash &&
          record.consumedAt === null
        ) {
          record.attempts += 1
          return { ...record }
        }
      }
      return null
    },

    async consumeOtpChallengeIfValid({
      challengeId,
      expectedHash,
      now = new Date(),
      maxAttempts,
    }) {
      for (const record of otpByKey.values()) {
        if (
          record.id === challengeId &&
          record.otpHash === expectedHash &&
          record.consumedAt === null &&
          record.attempts < maxAttempts &&
          record.expiresAt > now
        ) {
          record.consumedAt = now
          return { ...record }
        }
      }
      return null
    },

    async invalidateUserResetAuthorizations(userId) {
      const uid = String(userId)
      for (const [hash, record] of resetAuthByTokenHash.entries()) {
        if (record.userId === uid) {
          resetAuthByTokenHash.delete(hash)
        }
      }
    },

    async createResetAuthorization({
      userId,
      emailNormalized,
      tokenHash,
      expiresAt,
    }) {
      const record = {
        id: crypto.randomUUID(),
        userId: String(userId),
        emailNormalized,
        tokenHash,
        expiresAt,
        usedAt: null,
      }
      resetAuthByTokenHash.set(tokenHash, record)
      return { ...record }
    },

    async findActiveResetAuthorization({ tokenHash, now = new Date() }) {
      const record = resetAuthByTokenHash.get(tokenHash)
      if (!record || record.usedAt !== null || record.expiresAt <= now) {
        return null
      }
      return { ...record }
    },

    async consumeResetAuthorizationIfValid({ tokenHash, now = new Date() }) {
      const record = resetAuthByTokenHash.get(tokenHash)
      if (!record || record.usedAt !== null || record.expiresAt <= now) {
        return null
      }
      record.usedAt = now
      return { ...record }
    },

    async createSession({
      userId,
      tokenHash,
      sessionVersion,
      userAgent = '',
      expiresAt,
    }) {
      const session = {
        id: crypto.randomUUID(),
        userId: String(userId),
        tokenHash,
        sessionVersion,
        userAgent: String(userAgent || '').slice(0, 256),
        expiresAt,
        revokedAt: null,
      }
      sessionsByTokenHash.set(tokenHash, session)
      return { ...session }
    },

    async findActiveSessionWithUser({ tokenHash, now = new Date() }) {
      const session = sessionsByTokenHash.get(tokenHash)
      if (!session || session.revokedAt !== null || session.expiresAt <= now) {
        return null
      }
      const user = usersById.get(session.userId)
      if (
        !user ||
        !user.isEmailVerified ||
        user.sessionVersion !== session.sessionVersion
      ) {
        return null
      }
      return {
        session: { ...session },
        user: { ...user },
      }
    },

    async revokeSessionByTokenHash({ tokenHash, now = new Date() }) {
      const session = sessionsByTokenHash.get(tokenHash)
      if (session && session.revokedAt === null) {
        session.revokedAt = now
      }
    },

    async revokeAllSessionsForUser({ userId, now = new Date() }) {
      const uid = String(userId)
      for (const session of sessionsByTokenHash.values()) {
        if (session.userId === uid && session.revokedAt === null) {
          session.revokedAt = now
        }
      }
    },
  }
}
