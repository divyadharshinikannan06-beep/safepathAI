import mongoose from 'mongoose'

export const HAZARD_CATEGORIES = Object.freeze([
  'broken_streetlight',
  'damaged_road',
  'road_obstruction',
  'flooding',
  'public_infrastructure',
  'general_travel_concern',
])

export const REPORT_SOURCE_TYPES = Object.freeze([
  'COMMUNITY_REPORT',
  'OFFICIAL_ADVISORY',
])

export const VERIFICATION_STATUSES = Object.freeze([
  'PENDING_VERIFICATION',
  'VERIFIED',
  'REJECTED',
])

export const RESOLUTION_STATUSES = Object.freeze([
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'EXPIRED',
])

export const COMPLAINT_STATUSES = Object.freeze([
  'NONE',
  'RECORDED_LOCALLY',
  'AWAITING_MODERATION',
  'ACKNOWLEDGED_BY_MODERATOR',
  'RESOLVED',
])

const complaintWorkflowSchema = new mongoose.Schema(
  {
    isComplaint: {
      type: Boolean,
      required: true,
      default: false,
    },
    complaintReferenceCode: {
      type: String,
      default: null,
      trim: true,
      maxlength: 48,
    },
    complaintStatus: {
      type: String,
      enum: COMPLAINT_STATUSES,
      required: true,
      default: 'NONE',
    },
    officialChannelGuidance: {
      type: String,
      default: '',
      trim: true,
      maxlength: 400,
    },
    dispatchedToAuthority: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  { _id: false },
)

const safetyReportSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: HAZARD_CATEGORIES,
      required: true,
    },
    areaLabel: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 500,
    },
    generalizedLocation: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude] quantized to neighborhood grid
        required: true,
      },
    },
    generalizationRadiusMeters: {
      type: Number,
      required: true,
      default: 350,
      min: 100,
      max: 2000,
    },
    locationBucket: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    sourceType: {
      type: String,
      enum: REPORT_SOURCE_TYPES,
      required: true,
      default: 'COMMUNITY_REPORT',
    },
    reporterUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      select: false,
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      required: true,
      default: 'PENDING_VERIFICATION',
    },
    resolutionStatus: {
      type: String,
      enum: RESOLUTION_STATUSES,
      required: true,
      default: 'OPEN',
    },
    corroborationCount: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    corroboratingUserIds: {
      type: [String],
      default: [],
      select: false,
    },
    complaintWorkflow: {
      type: complaintWorkflowSchema,
      required: true,
      default: () => ({}),
    },
    isSyntheticDemo: {
      type: Boolean,
      required: true,
      default: false,
    },
    reportedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
)

// Geospatial index for bounded viewport & route corridor advisory queries
safetyReportSchema.index({ generalizedLocation: '2dsphere' })
// Composite index for O(1) category + neighborhood bucket duplicate checks
safetyReportSchema.index({ category: 1, locationBucket: 1, reportedAt: -1 })
// Active advisory filtering index
safetyReportSchema.index({ verificationStatus: 1, resolutionStatus: 1, expiresAt: -1 })

export const SafetyReport =
  mongoose.models.SafetyReport ||
  mongoose.model('SafetyReport', safetyReportSchema)
