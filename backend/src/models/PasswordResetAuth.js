import mongoose from 'mongoose'

const passwordResetAuthSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    emailNormalized: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
)

passwordResetAuthSchema.index({ tokenHash: 1 }, { unique: true })
passwordResetAuthSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const PasswordResetAuth =
  mongoose.models.PasswordResetAuth ||
  mongoose.model('PasswordResetAuth', passwordResetAuthSchema)
