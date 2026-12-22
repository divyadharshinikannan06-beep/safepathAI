import mongoose from 'mongoose'

export const MODERATION_ACTIONS = Object.freeze([
  'CREATED',
  'CORROBORATED',
  'VERIFIED',
  'REJECTED',
  'MARKED_IN_PROGRESS',
  'RESOLVED',
  'EXPIRED',
])

const reportModerationLogSchema = new mongoose.Schema(
  {
    reportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SafetyReport',
      required: true,
    },
    moderatorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      default: null,
      select: false,
    },
    actorType: {
      type: String,
      enum: ['USER', 'MODERATOR', 'SYSTEM'],
      required: true,
      default: 'USER',
    },
    action: {
      type: String,
      enum: MODERATION_ACTIONS,
      required: true,
    },
    previousVerificationStatus: {
      type: String,
      default: null,
    },
    newVerificationStatus: {
      type: String,
      default: null,
    },
    previousResolutionStatus: {
      type: String,
      default: null,
    },
    newResolutionStatus: {
      type: String,
      default: null,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    actedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
)

reportModerationLogSchema.index({ reportId: 1, actedAt: -1 })

export const ReportModerationLog =
  mongoose.models.ReportModerationLog ||
  mongoose.model('ReportModerationLog', reportModerationLogSchema)
