import { apiRequest } from './apiClient.js'

export async function fetchCompanionStatus({ signal } = {}) {
  return apiRequest('/api/companion/status', {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function sendCompanionMessage(
  { message, history = [], travelContext = null, shareTravelContext = false },
  { signal } = {},
) {
  return apiRequest('/api/companion/chat', {
    method: 'POST',
    body: {
      message,
      history,
      travelContext,
      shareTravelContext: Boolean(shareTravelContext),
    },
    signal,
  })
}
