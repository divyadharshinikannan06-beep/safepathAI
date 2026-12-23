export const DEFAULT_USER_PREFERENCES = {
  defaultCheckInIntervalMinutes: 10,
  preferredTravelMode: 'DRIVE',
  defaultShareLocationSnapshot: false,
  journeyReminderEnabled: true,
  companionVoiceEnabled: false,
  companionSpeechRate: 1.0,
  companionSpeechLang: 'en-IN',
  inAppJourneyReminders: true,
  trustedContactCheckInPrompt: true,
  showCommunityAdvisoriesOnExplore: true,
  deletionRequest: {
    status: 'NONE',
    reason: '',
    requestedAt: null,
  },
}

export const SPEECH_LANGUAGE_OPTIONS = [
  { id: 'en-IN', label: 'English (India)' },
  { id: 'en-US', label: 'English (United States)' },
  { id: 'en-GB', label: 'English (United Kingdom)' },
  { id: 'hi-IN', label: 'Hindi (India)' },
  { id: 'ta-IN', label: 'Tamil (India)' },
]

export const SPEECH_RATE_OPTIONS = [
  { value: 0.85, label: '0.85x Slower' },
  { value: 1.0, label: '1.0x Normal' },
  { value: 1.15, label: '1.15x Brisk' },
]

export const TRAVEL_MODE_OPTIONS = [
  { id: 'DRIVE', label: 'Drive' },
  { id: 'WALK', label: 'Walk' },
  { id: 'BICYCLE', label: 'Cycle' },
]

export const SAFEPATH_HELP_TOPICS = [
  {
    id: 'disclaimer',
    title: 'Important: SafePath AI Assistance Notice',
    body:
      'SafePath AI is an informational travel-planning and personal preparedness tool. It is NOT a guaranteed personal safety predictor, autonomous alarm system, or government emergency response agency. Always use direct emergency calling (112 in India) when you are in immediate danger.',
  },
  {
    id: 'tamorsi',
    title: 'TAMORSI v1 Route Recommendation Algorithm',
    body:
      'Time-Aware Multi-Objective Route Suitability Index (TAMORSI v1) evaluates alternative OpenStreetMap routes across estimated travel duration, distance, density of recorded essential services along the corridor, and expected open amenities at estimated segment arrival times. Suitability scores and data-coverage confidence are displayed separately.',
  },
  {
    id: 'route-limitations',
    title: 'Route Recommendation & Traffic Limitations',
    body:
      'Routes and durations come from OpenStreetMap OSRM servers, which estimate road speeds without live road traffic congestion, temporary police checkpoints, or dynamic diversions.',
  },
  {
    id: 'opening-hours',
    title: 'Opening-Hours Uncertainty (Unknown vs Closed)',
    body:
      'Overpass essential services (hospitals, pharmacies, police stations, petrol stations, shops) rely on volunteer OpenStreetMap opening_hours tags evaluated in Asia/Kolkata time. Missing tags are labeled "Unknown" and are never treated as closed or guaranteed open. Business availability never predicts pedestrian crowd safety or crime risk.',
  },
  {
    id: 'gps-limitations',
    title: 'Browser Foreground GPS & Timer Limitations',
    body:
      'Browser geolocation and check-in timers only run reliably while SafePath AI stays open in the foreground. Locking your phone, closing the tab, or OS battery suspension pauses GPS progress and check-in reminders.',
  },
  {
    id: 'emergency-limits',
    title: 'Emergency Notification & Resend Limitations',
    body:
      'SOS and Journey check-in email alerts use the Resend API after explicit user confirmation. In Resend’s unverified sandbox mode, emails can only reach your own registered Resend test email unless a verified sender domain is configured. Provider acceptance does not confirm a contact read the alert. Automated SMS sending is not supported; SMS links open your device messaging app manually.',
  },
  {
    id: 'attribution',
    title: 'Map Data & Open-Source Attributions',
    body:
      'Map data © OpenStreetMap contributors. Vector basemaps rendered via MapLibre GL JS and OpenFreeMap. Geocoding via Geoapify, LocationIQ, Photon, and Nominatim, routing by OSRM, POI queries via Overpass API, opening-hours parsing via opening_hours.js, icons by Lucide React, and email delivery via Resend.',
  },
]

export function validateChangePasswordForm({
  currentPassword,
  password,
  confirmPassword,
}) {
  if (!String(currentPassword || '')) {
    return 'Enter your current password.'
  }
  const next = String(password || '')
  if (next.length < 8 || next.length > 72) {
    return 'New password must be between 8 and 72 characters.'
  }
  if (!/[a-z]/.test(next) || !/[A-Z]/.test(next) || !/\d/.test(next)) {
    return 'New password must include uppercase, lowercase, and at least one number.'
  }
  if (next === currentPassword) {
    return 'New password must differ from your current password.'
  }
  if (confirmPassword !== next) {
    return 'New password and confirmation do not match.'
  }
  return ''
}
