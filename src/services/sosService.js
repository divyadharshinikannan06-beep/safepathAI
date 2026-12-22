import { apiRequest } from './apiClient.js'

export async function fetchSosState({ signal } = {}) {
  return apiRequest('/api/sos/state', {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function createTrustedContact(
  { name, relationship, phone, email = '' },
  { signal } = {},
) {
  return apiRequest('/api/sos/contacts', {
    method: 'POST',
    body: { name, relationship, phone, email },
    signal,
  })
}

export async function updateTrustedContact(
  contactId,
  { name, relationship, phone, email = '' },
  { signal } = {},
) {
  return apiRequest(
    `/api/sos/contacts/${encodeURIComponent(String(contactId || '').trim())}`,
    {
      method: 'PUT',
      body: { name, relationship, phone, email },
      signal,
    },
  )
}

export async function deleteTrustedContact(contactId, { signal } = {}) {
  return apiRequest(
    `/api/sos/contacts/${encodeURIComponent(String(contactId || '').trim())}`,
    {
      method: 'DELETE',
      signal,
    },
  )
}

export async function prepareSosEvent(
  {
    customMessage,
    locationShared = false,
    locationSnapshot = null,
    selectedContactIds = [],
    idempotencyKey = null,
  },
  { signal } = {},
) {
  return apiRequest('/api/sos/events', {
    method: 'POST',
    body: {
      customMessage,
      locationShared: Boolean(locationShared),
      locationSnapshot: locationShared ? locationSnapshot : null,
      selectedContactIds,
      idempotencyKey,
    },
    signal,
  })
}

export async function confirmSosEvent(eventId, { signal } = {}) {
  return apiRequest(
    `/api/sos/events/${encodeURIComponent(String(eventId || '').trim())}/confirm`,
    {
      method: 'POST',
      body: {},
      signal,
    },
  )
}

export async function cancelSosEvent(eventId, { signal } = {}) {
  return apiRequest(
    `/api/sos/events/${encodeURIComponent(String(eventId || '').trim())}/cancel`,
    {
      method: 'POST',
      body: {},
      signal,
    },
  )
}

export async function acknowledgeSosEvent(
  eventId,
  { note = '' } = {},
  { signal } = {},
) {
  return apiRequest(
    `/api/sos/events/${encodeURIComponent(String(eventId || '').trim())}/acknowledge`,
    {
      method: 'POST',
      body: { note },
      signal,
    },
  )
}
