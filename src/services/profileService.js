import { apiRequest } from './apiClient.js'

export async function fetchProfileAndPreferences({ signal } = {}) {
  return apiRequest('/api/profile', {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function updateProfileName({ name }, { signal } = {}) {
  return apiRequest('/api/profile', {
    method: 'PUT',
    body: { name },
    signal,
  })
}

export async function updateUserPreferences(preferences, { signal } = {}) {
  return apiRequest('/api/profile/preferences', {
    method: 'PUT',
    body: { preferences },
    signal,
  })
}

export async function changeAccountPassword(
  { currentPassword, password, confirmPassword },
  { signal } = {},
) {
  return apiRequest('/api/profile/change-password', {
    method: 'POST',
    body: { currentPassword, password, confirmPassword },
    signal,
  })
}

export async function submitAccountDeletionRequest(
  { action = 'request', reason = '' } = {},
  { signal } = {},
) {
  return apiRequest('/api/profile/deletion-request', {
    method: 'POST',
    body: { action, reason },
    signal,
  })
}
