import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    isEmailVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    sessionVersion: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    role: {
      type: String,
      enum: ['user', 'moderator'],
      required: true,
      default: 'user',
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
)

userSchema.index({ email: 1 }, { unique: true })

export const User = mongoose.models.User || mongoose.model('User', userSchema)
