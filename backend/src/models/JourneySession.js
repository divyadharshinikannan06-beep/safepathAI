import mongoose from 'mongoose'

export const JOURNEY_STATUSES = Object.freeze([
  'ACTIVE',
  'CHECK_IN_DUE',
  'CHECK_IN_MISSED',
  'COMPLETED',
  'CANCELLED',
])

export const JOURNEY_INTERVAL_MINUTES = Object.freeze([5, 10, 15])

const lastKnownProgressSchema = new mongoose.Schema(
  {
    progressPercent: { type: Number, min: 0, max: 100, default: 0 },
    remainingDistanceMeters: { type: Number, min: 0, default: null },
    remainingDurationSeconds: { type: Number, min: 0, default: null },
    estimatedArrivalAt: { type: Date, default: null },
    deviationMeters: { type: Number, min: 0, default: null },
    isDeviated: { type: Boolean, default: false },
    isDelayed: { type: Boolean, default: false },
    inaccurateGps: { type: Boolean, default: false },
    gpsStatus: {
      type: String,
      enum: [
        'IDLE',
        'WATCHING',
        'DENIED',
        'UNAVAILABLE',
        'INACCURATE',
        'STOPPED',
      ],
      default: 'IDLE',
    },
    lastLocationRounded: {
      type: {
        lat: { type: Number, min: -90, max: 90 },
        lng: { type: Number, min: -180, max: 180 },
        accuracyMeters: { type: Number, default: null },
      },
      default: null,
      _id: false,
    },
    advisoryDismissedAt: { type: Date, default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
)

const journeyCheckInEntrySchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      enum: ['CONFIRMED_SAFE', 'SNOOZED', 'TRUSTED_CHECKIN_SENT'],
      required: true,
    },
    note: { type: String, trim: true, maxlength: 200, default: '' },
    recordedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
)

const journeyTrustedNotificationSchema = new mongoose.Schema(
  {
    contactId: { type: String, required: true },
    contactName: { type: String, required: true, trim: true, maxlength: 80 },
    relationship: { type: String, trim: true, maxlength: 40, default: '' },
    channel: {
      type: String,
      enum: ['EMAIL', 'MANUAL_SMS_INTENT'],
      required: true,
      default: 'EMAIL',
    },
    status: {
      type: String,
      enum: [
        'PREPARED',
        'SUBMITTED',
        'PROVIDER_ACCEPTED',
        'FAILED',
        'SKIPPED_NO_EMAIL',
      ],
      required: true,
      default: 'PREPARED',
    },
    statusDetail: { type: String, trim: true, maxlength: 260, default: '' },
    messagePreview: { type: String, trim: true, maxlength: 500, default: '' },
    sentAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
)

const journeySessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: JOURNEY_STATUSES,
      required: true,
      default: 'ACTIVE',
    },
    routeSummary: {
      routeId: { type: String, trim: true, maxlength: 80, default: '' },
      description: { type: String, trim: true, maxlength: 180, default: '' },
      originLabel: {
        type: String,
        required: true,
        trim: true,
        maxlength: 140,
      },
      destinationLabel: {
        type: String,
        required: true,
        trim: true,
        maxlength: 140,
      },
      travelMode: { type: String, trim: true, maxlength: 24, default: 'DRIVE' },
      distanceMeters: { type: Number, required: true, min: 1 },
      durationSeconds: { type: Number, required: true, min: 1 },
      encodedPolyline: { type: String, maxlength: 25000, default: '' },
    },
    startedAt: { type: Date, required: true, default: Date.now },
    expectedArrivalAt: { type: Date, required: true },
    checkInIntervalMinutes: {
      type: Number,
      enum: JOURNEY_INTERVAL_MINUTES,
      required: true,
      default: 10,
    },
    nextCheckInAt: { type: Date, required: true },
    lastCheckInConfirmedAt: { type: Date, default: null },
    lastKnownProgress: {
      type: lastKnownProgressSchema,
      default: () => ({}),
    },
    checkInHistory: {
      type: [journeyCheckInEntrySchema],
      default: [],
    },
    trustedNotifications: {
      type: [journeyTrustedNotificationSchema],
      default: [],
    },
    endedAt: { type: Date, default: null },
    retentionExpiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
  },
)

journeySessionSchema.index({ userId: 1, status: 1 })
journeySessionSchema.index({ userId: 1, createdAt: -1 })
journeySessionSchema.index({ retentionExpiresAt: 1 }, { expireAfterSeconds: 0 })

export const JourneySession =
  mongoose.models.JourneySession ||
  mongoose.model('JourneySession', journeySessionSchema)
