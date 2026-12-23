import { apiRequest } from './apiClient.js'

export const DEFAULT_TRAVEL_MODES = [
  { id: 'DRIVE', label: 'Drive' },
  { id: 'WALK', label: 'Walk' },
  { id: 'BICYCLE', label: 'Cycle' },
]

export const SERVICE_CATEGORY_FILTERS = [
  { id: 'hospital', label: 'Hospitals' },
  { id: 'pharmacy', label: 'Pharmacies' },
  { id: 'police', label: 'Police stations' },
  { id: 'petrol_station', label: 'Petrol stations' },
  { id: 'shop', label: 'Shops' },
]

export async function fetchMapsCapabilities() {
  return apiRequest('/api/maps/capabilities', {
    method: 'GET',
    requiresCsrf: false,
  })
}

export async function searchOsmLocations({ query, limit = 5, bias }) {
  return apiRequest('/api/maps/search', {
    method: 'POST',
    body: { query, limit, bias },
  })
}

export async function reverseGeocodeCoordinates({ latitude, longitude, signal }) {
  return apiRequest('/api/maps/reverse', {
    method: 'POST',
    body: { latitude, longitude },
    signal,
  })
}

export async function fetchComputedRoutes({
  origin,
  destination,
  travelMode,
  signal,
}) {
  return apiRequest('/api/maps/routes', {
    method: 'POST',
    body: { origin, destination, travelMode },
    signal,
  })
}

export async function analyzeTimeAwareRoutes({
  origin,
  destination,
  travelMode,
  departureTime,
  corridorRadiusMeters = 250,
  signal,
}) {
  return apiRequest('/api/maps/routes/analyze', {
    method: 'POST',
    body: {
      origin,
      destination,
      travelMode,
      departureTime: departureTime || undefined,
      corridorRadiusMeters,
    },
    signal,
  })
}

export async function fetchNearbyEssentialServices({
  latitude,
  longitude,
  radiusMeters = 2000,
  categories,
}) {
  return apiRequest('/api/maps/places/nearby', {
    method: 'POST',
    body: { latitude, longitude, radiusMeters, categories },
  })
}
