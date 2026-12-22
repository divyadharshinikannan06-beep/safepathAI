import { OtpChallenge } from '../models/OtpChallenge.js'
import { PasswordResetAuth } from '../models/PasswordResetAuth.js'
import { Session } from '../models/Session.js'
import { User } from '../models/User.js'
import { conflict } from '../utils/errors.js'

function toPlainUser(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    passwordHash: doc.passwordHash,
    isEmailVerified: Boolean(doc.isEmailVerified),
    emailVerifiedAt: doc.emailVerifiedAt || null,
    sessionVersion: doc.sessionVersion ?? 1,
    role: doc.role || 'user',
    passwordChangedAt: doc.passwordChangedAt || null,
    createdAt: doc.createdAt || null,
  }
}

function toPlainOtp(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    emailNormalized: doc.emailNormalized,
    purpose: doc.purpose,
    otpHash: doc.otpHash,
    otpSalt: doc.otpSalt,
    attempts: doc.attempts,
    maxAttempts: doc.maxAttempts,
    expiresAt: doc.expiresAt,
    resendAvailableAt: doc.resendAvailableAt,
    consumedAt: doc.consumedAt || null,
    cleanupAt: doc.cleanupAt,
  }
}

function toPlainResetAuth(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    emailNormalized: doc.emailNormalized,
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt || null,
  }
}

function toPlainSession(doc) {
  if (!doc) return null
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    tokenHash: doc.tokenHash,
    sessionVersion: doc.sessionVersion,
    userAgent: doc.userAgent || '',
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt || null,
  }
}

/**
 * Production Mongoose-backed persistence store for MongoDB Atlas.
 */
export function createMongooseAuthStore() {
  return {
    async findUserByEmail(emailNormalized) {
      const doc = await User.findOne({ email: emailNormalized })
        .select('+passwordHash')
        .lean()
      return toPlainUser(doc)
    },

    async findUserById(userId) {
      const doc = await User.findById(userId).lean()
      return toPlainUser(doc)
    },

    async upsertPendingUser({ name, emailNormalized, passwordHash }) {
      const updatedUnverified = await User.findOneAndUpdate(
        { email: emailNormalized, isEmailVerified: false },
        { $set: { name, passwordHash } },
        { returnDocument: 'after' },
      )
        .select('+passwordHash')
        .lean()

      if (updatedUnverified) {
        return toPlainUser(updatedUnverified)
      }

      try {
        const created = await User.create({
          name,
          email: emailNormalized,
          passwordHash,
          isEmailVerified: false,
        })
        return toPlainUser(created.toObject())
      } catch (error) {
        if (error?.code === 11000) {
          throw conflict(
            'EMAIL_ALREADY_REGISTERED',
            'An account with this email already exists. Please sign in instead.',
          )
        }
        throw error
      }
    },

    async markUserEmailVerified(userId, now = new Date()) {
      const doc = await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            isEmailVerified: true,
            emailVerifiedAt: now,
          },
        },
        { returnDocument: 'after' },
      ).lean()
      return toPlainUser(doc)
    },

    async updateUserName({ userId, name }) {
      const doc = await User.findByIdAndUpdate(
        userId,
        { $set: { name } },
        { returnDocument: 'after' },
      ).lean()
      return toPlainUser(doc)
    },

    async updateUserPasswordAndBumpSessionVersion({
      userId,
      passwordHash,
      changedAt = new Date(),
    }) {
      const doc = await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            passwordHash,
            passwordChangedAt: changedAt,
          },
          $inc: { sessionVersion: 1 },
        },
        { returnDocument: 'after' },
      ).lean()
      return toPlainUser(doc)
    },

    async getOtpChallenge({ emailNormalized, purpose }) {
      const doc = await OtpChallenge.findOne({ emailNormalized, purpose }).lean()
      return toPlainOtp(doc)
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
      const doc = await OtpChallenge.findOneAndUpdate(
        { emailNormalized, purpose },
        {
          $set: {
            otpHash,
            otpSalt,
            attempts: 0,
            maxAttempts,
            expiresAt,
            resendAvailableAt,
            consumedAt: null,
            cleanupAt,
          },
        },
        { upsert: true, returnDocument: 'after' },
      ).lean()
      return toPlainOtp(doc)
    },

    async deleteOtpChallenge({ emailNormalized, purpose }) {
      await OtpChallenge.deleteOne({ emailNormalized, purpose })
    },

    async incrementOtpAttemptsIfMatch({ challengeId, expectedHash }) {
      const doc = await OtpChallenge.findOneAndUpdate(
        {
          _id: challengeId,
          otpHash: expectedHash,
          consumedAt: null,
        },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      ).lean()
      return toPlainOtp(doc)
    },

    async consumeOtpChallengeIfValid({
      challengeId,
      expectedHash,
      now = new Date(),
      maxAttempts,
    }) {
      const doc = await OtpChallenge.findOneAndUpdate(
        {
          _id: challengeId,
          otpHash: expectedHash,
          consumedAt: null,
          attempts: { $lt: maxAttempts },
          expiresAt: { $gt: now },
        },
        { $set: { consumedAt: now } },
        { returnDocument: 'after' },
      ).lean()
      return toPlainOtp(doc)
    },

    async invalidateUserResetAuthorizations(userId) {
      await PasswordResetAuth.deleteMany({ userId })
    },

    async createResetAuthorization({
      userId,
      emailNormalized,
      tokenHash,
      expiresAt,
    }) {
      const doc = await PasswordResetAuth.create({
        userId,
        emailNormalized,
        tokenHash,
        expiresAt,
        usedAt: null,
      })
      return toPlainResetAuth(doc.toObject())
    },

    async findActiveResetAuthorization({ tokenHash, now = new Date() }) {
      const doc = await PasswordResetAuth.findOne({
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: now },
      }).lean()
      return toPlainResetAuth(doc)
    },

    async consumeResetAuthorizationIfValid({ tokenHash, now = new Date() }) {
      const doc = await PasswordResetAuth.findOneAndUpdate(
        {
          tokenHash,
          usedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { usedAt: now } },
        { returnDocument: 'after' },
      ).lean()
      return toPlainResetAuth(doc)
    },

    async createSession({
      userId,
      tokenHash,
      sessionVersion,
      userAgent = '',
      expiresAt,
    }) {
      const doc = await Session.create({
        userId,
        tokenHash,
        sessionVersion,
        userAgent: String(userAgent || '').slice(0, 256),
        expiresAt,
        revokedAt: null,
      })
      return toPlainSession(doc.toObject())
    },

    async findActiveSessionWithUser({ tokenHash, now = new Date() }) {
      const session = await Session.findOne({
        tokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      }).lean()

      if (!session) return null

      const user = await User.findById(session.userId).lean()
      if (
        !user ||
        !user.isEmailVerified ||
        user.sessionVersion !== session.sessionVersion
      ) {
        return null
      }

      return {
        session: toPlainSession(session),
        user: toPlainUser(user),
      }
    },

    async revokeSessionByTokenHash({ tokenHash, now = new Date() }) {
      await Session.updateOne(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: now } },
      )
    },

    async revokeAllSessionsForUser({ userId, now = new Date() }) {
      await Session.updateMany(
        { userId, revokedAt: null },
        { $set: { revokedAt: now } },
      )
    },
  }
}
