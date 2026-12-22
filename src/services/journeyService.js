import { apiRequest } from './apiClient.js'

export async function fetchCurrentJourney({ signal } = {}) {
  return apiRequest('/api/journey/current', {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function startJourneySession(
  { routeSummary, checkInIntervalMinutes = 10 },
  { signal } = {},
) {
  return apiRequest('/api/journey', {
    method: 'POST',
    body: { routeSummary, checkInIntervalMinutes },
    signal,
  })
}

export async function syncJourneyProgress(
  journeyId,
  progress,
  { signal } = {},
) {
  return apiRequest(
    `/api/journey/${encodeURIComponent(String(journeyId || '').trim())}/progress`,
    {
      method: 'POST',
      body: { progress },
      signal,
    },
  )
}

export async function submitJourneyCheckIn(
  journeyId,
  { action = 'IM_SAFE', snoozeMinutes = 5, note = '' },
  { signal } = {},
) {
  return apiRequest(
    `/api/journey/${encodeURIComponent(String(journeyId || '').trim())}/checkin`,
    {
      method: 'POST',
      body: { action, snoozeMinutes, note },
      signal,
    },
  )
}

export async function requestTrustedContactCheckIn(
  journeyId,
  {
    contactId,
    mode = 'prepare',
    includeLocation = false,
    locationSnapshot = null,
    customMessage = '',
  },
  { signal } = {},
) {
  return apiRequest(
    `/api/journey/${encodeURIComponent(String(journeyId || '').trim())}/check-in-contact`,
    {
      method: 'POST',
      body: {
        contactId,
        mode,
        includeLocation: Boolean(includeLocation),
        locationSnapshot: includeLocation ? locationSnapshot : null,
        customMessage,
      },
      signal,
    },
  )
}

export async function completeJourneySession(journeyId, { signal } = {}) {
  return apiRequest(
    `/api/journey/${encodeURIComponent(String(journeyId || '').trim())}/complete`,
    {
      method: 'POST',
      body: {},
      signal,
    },
  )
}

export async function cancelJourneySession(journeyId, { signal } = {}) {
  return apiRequest(
    `/api/journey/${encodeURIComponent(String(journeyId || '').trim())}/cancel`,
    {
      method: 'POST',
      body: {},
      signal,
    },
  )
}
