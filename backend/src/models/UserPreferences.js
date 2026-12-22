import mongoose from 'mongoose'

export const PREFERENCE_INTERVALS = Object.freeze([5, 10, 15])
export const PREFERENCE_TRAVEL_MODES = Object.freeze([
  'DRIVE',
  'WALK',
  'BICYCLE',
])
export const PREFERENCE_SPEECH_LANGUAGES = Object.freeze([
  'en-IN',
  'en-US',
  'en-GB',
  'hi-IN',
  'ta-IN',
])

const userPreferencesSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    defaultCheckInIntervalMinutes: {
      type: Number,
      enum: PREFERENCE_INTERVALS,
      required: true,
      default: 10,
    },
    preferredTravelMode: {
      type: String,
      enum: PREFERENCE_TRAVEL_MODES,
      required: true,
      default: 'DRIVE',
    },
    defaultShareLocationSnapshot: {
      type: Boolean,
      required: true,
      default: false,
    },
    journeyReminderEnabled: {
      type: Boolean,
      required: true,
      default: true,
    },
    companionVoiceEnabled: {
      type: Boolean,
      required: true,
      default: false,
    },
    companionSpeechRate: {
      type: Number,
      min: 0.7,
      max: 1.4,
      required: true,
      default: 1.0,
    },
    companionSpeechLang: {
      type: String,
      enum: PREFERENCE_SPEECH_LANGUAGES,
      required: true,
      default: 'en-IN',
    },
    inAppJourneyReminders: {
      type: Boolean,
      required: true,
      default: true,
    },
    trustedContactCheckInPrompt: {
      type: Boolean,
      required: true,
      default: true,
    },
    showCommunityAdvisoriesOnExplore: {
      type: Boolean,
      required: true,
      default: true,
    },
    deletionRequest: {
      status: {
        type: String,
        enum: ['NONE', 'REQUESTED'],
        default: 'NONE',
      },
      reason: {
        type: String,
        trim: true,
        maxlength: 240,
        default: '',
      },
      requestedAt: {
        type: Date,
        default: null,
      },
    },
  },
  {
    timestamps: true,
  },
)

export const UserPreferences =
  mongoose.models.UserPreferences ||
  mongoose.model('UserPreferences', userPreferencesSchema)
