import mongoose from 'mongoose'

export const SOS_EVENT_STATUSES = Object.freeze([
  'PREPARED',
  'ACTIVE',
  'CANCELLED',
  'ACKNOWLEDGED',
])

export const RECIPIENT_NOTIFICATION_STATUSES = Object.freeze([
  'PREPARED',
  'SUBMITTED',
  'PROVIDER_ACCEPTED',
  'FAILED',
  'ACKNOWLEDGED',
  'SKIPPED_NO_EMAIL',
])

const recipientNotificationSchema = new mongoose.Schema(
  {
    contactId: {
      type: String,
      required: true,
    },
    contactName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    relationship: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    phoneMasked: {
      type: String,
      trim: true,
      maxlength: 32,
      default: '',
    },
    emailMasked: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    channel: {
      type: String,
      enum: ['EMAIL', 'MANUAL_SMS_INTENT', 'MANUAL_DIAL_INTENT'],
      required: true,
      default: 'EMAIL',
    },
    status: {
      type: String,
      enum: RECIPIENT_NOTIFICATION_STATUSES,
      required: true,
      default: 'PREPARED',
    },
    statusDetail: {
      type: String,
      trim: true,
      maxlength: 280,
      default: '',
    },
    providerMessageId: {
      type: String,
      default: null,
    },
    updatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false },
)

const locationSnapshotSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    accuracyMeters: { type: Number, default: null },
    areaLabel: { type: String, trim: true, maxlength: 120, default: '' },
    mapsUrl: { type: String, trim: true, maxlength: 200, default: '' },
    capturedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
)

const sosEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: SOS_EVENT_STATUSES,
      required: true,
      default: 'PREPARED',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 80,
      default: null,
    },
    emergencyMessage: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    locationShared: {
      type: Boolean,
      required: true,
      default: false,
    },
    locationSnapshot: {
      type: locationSnapshotSchema,
      default: null,
    },
    recipientNotifications: {
      type: [recipientNotificationSchema],
      default: [],
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    acknowledgedAt: {
      type: Date,
      default: null,
    },
    acknowledgementNote: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    retentionExpiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
)

sosEventSchema.index({ userId: 1, createdAt: -1 })
sosEventSchema.index({ userId: 1, idempotencyKey: 1 }, { sparse: true })
// Automatically removes old SOS events & any location snapshot after retention limit
sosEventSchema.index({ retentionExpiresAt: 1 }, { expireAfterSeconds: 0 })

export const SosEvent =
  mongoose.models.SosEvent || mongoose.model('SosEvent', sosEventSchema)
