import mongoose from 'mongoose'

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    sessionVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 256,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
)

sessionSchema.index({ tokenHash: 1 }, { unique: true })
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const Session =
  mongoose.models.Session || mongoose.model('Session', sessionSchema)
