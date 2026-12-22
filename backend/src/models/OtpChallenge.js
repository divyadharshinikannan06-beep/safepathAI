import mongoose from 'mongoose'
import { OTP_PURPOSES } from '../utils/crypto.js'

const otpChallengeSchema = new mongoose.Schema(
  {
    emailNormalized: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    purpose: {
      type: String,
      required: true,
      enum: Object.values(OTP_PURPOSES),
    },
    otpHash: {
      type: String,
      required: true,
    },
    otpSalt: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      required: true,
      default: 5,
      min: 1,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    resendAvailableAt: {
      type: Date,
      required: true,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    cleanupAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
)

otpChallengeSchema.index({ emailNormalized: 1, purpose: 1 }, { unique: true })
otpChallengeSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 })

export const OtpChallenge =
  mongoose.models.OtpChallenge ||
  mongoose.model('OtpChallenge', otpChallengeSchema)
