import mongoose from 'mongoose'

const trustedContactSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    relationship: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 40,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 24,
    },
    phoneNormalized: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: '',
    },
  },
  {
    timestamps: true,
  },
)

trustedContactSchema.index({ userId: 1, createdAt: 1 })
trustedContactSchema.index({ userId: 1, phoneNormalized: 1 }, { unique: true })

export const TrustedContact =
  mongoose.models.TrustedContact ||
  mongoose.model('TrustedContact', trustedContactSchema)
