import { apiRequest } from './apiClient.js'

function buildQueryString(params = {}) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const encoded = search.toString()
  return encoded ? `?${encoded}` : ''
}

export async function fetchSafetyCategories({ signal } = {}) {
  return apiRequest('/api/safety-reports/categories', {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function fetchSafetyReports({
  category,
  verificationStatus,
  resolutionStatus,
  includeExpired = true,
  bounds,
  limit = 60,
  signal,
} = {}) {
  const query = buildQueryString({
    category,
    verificationStatus,
    resolutionStatus,
    includeExpired: includeExpired ? 'true' : 'false',
    south: bounds?.south,
    west: bounds?.west,
    north: bounds?.north,
    east: bounds?.east,
    limit,
  })

  return apiRequest(`/api/safety-reports${query}`, {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function fetchExploreAdvisories({
  bounds,
  center,
  radiusMeters,
  limit = 40,
  signal,
} = {}) {
  const query = buildQueryString({
    south: bounds?.south,
    west: bounds?.west,
    north: bounds?.north,
    east: bounds?.east,
    lat: center?.lat,
    lng: center?.lng,
    radiusMeters,
    limit,
  })

  return apiRequest(`/api/safety-reports/advisories${query}`, {
    method: 'GET',
    requiresCsrf: false,
    signal,
  })
}

export async function submitSafetyReport(
  {
    category,
    areaLabel,
    description,
    latitude,
    longitude,
    recordInfrastructureComplaint = false,
  },
  { signal } = {},
) {
  return apiRequest('/api/safety-reports', {
    method: 'POST',
    body: {
      category,
      areaLabel,
      description,
      latitude,
      longitude,
      recordInfrastructureComplaint: Boolean(recordInfrastructureComplaint),
    },
    signal,
  })
}

export async function fetchModerationHistory(reportId, { signal } = {}) {
  return apiRequest(
    `/api/safety-reports/${encodeURIComponent(String(reportId || '').trim())}/history`,
    {
      method: 'GET',
      requiresCsrf: false,
      signal,
    },
  )
}

export async function moderateSafetyReport(
  reportId,
  { action, note = '' },
  { signal } = {},
) {
  return apiRequest(
    `/api/safety-reports/${encodeURIComponent(String(reportId || '').trim())}/moderate`,
    {
      method: 'POST',
      body: {
        action,
        note,
      },
      signal,
    },
  )
}
