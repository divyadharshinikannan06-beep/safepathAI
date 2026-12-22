import { badRequest } from '../utils/errors.js'
import { createRateLimitedQueue, createTtlCache } from './osmHttpClient.js'

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org'

function buildShortLabel(item) {
  const name = typeof item.name === 'string' ? item.name.trim() : ''
  const addr = item.address || {}
  const locality =
    addr.suburb ||
    addr.neighbourhood ||
    addr.town ||
    addr.city ||
    addr.village ||
    addr.county ||
    ''
  const country = addr.country || ''

  const parts = []
  if (name) {
    parts.push(name)
  } else if (addr.road) {
    parts.push(
      addr.house_number ? `${addr.house_number} ${addr.road}` : addr.road,
    )
  }
  if (locality && locality !== name) {
    parts.push(locality)
  }
  if (country && !parts.includes(country)) {
    parts.push(country)
  }

  if (parts.length > 0) {
    return parts.join(', ')
  }

  return String(item.display_name || 'Selected location')
    .split(',')
    .slice(0, 3)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ')
}

function normalizeBoundingBox(rawBox) {
  if (!Array.isArray(rawBox) || rawBox.length !== 4) return null
  const south = Number.parseFloat(rawBox[0])
  const north = Number.parseFloat(rawBox[1])
  const west = Number.parseFloat(rawBox[2])
  const east = Number.parseFloat(rawBox[3])
  if (
    !Number.isFinite(south) ||
    !Number.isFinite(north) ||
    !Number.isFinite(west) ||
    !Number.isFinite(east)
  ) {
    return null
  }
  return { south, west, north, east }
}

function normalizeNominatimItem(item) {
  const lat = Number.parseFloat(item?.lat)
  const lng = Number.parseFloat(item?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }

  const osmType = item.osm_type || 'node'
  const osmId = item.osm_id || item.place_id || `${lat}-${lng}`
  const shortLabel = buildShortLabel(item)

  return {
    id: `nominatim-${osmType}-${osmId}`,
    placeId: item.place_id ? String(item.place_id) : `${osmType}-${osmId}`,
    osmType,
    osmId: item.osm_id || null,
    name:
      (typeof item.name === 'string' && item.name.trim()) ||
      shortLabel.split(',')[0] ||
      'Selected location',
    displayName: item.display_name || shortLabel,
    shortLabel,
    category: item.category || item.class || null,
    type: item.type || null,
    countryCode: item.address?.country_code || null,
    location: { lat, lng },
    boundingBox: normalizeBoundingBox(item.boundingbox),
  }
}

/**
 * Reusable Nominatim explicit location search service.
 * Strictly follows Nominatim Usage Policy:
 * - Designed ONLY for explicit submitted searches (never keystroke autocomplete).
 * - Enforces <= 1 request/second upstream queue.
 * - Caches identical search queries in memory with bounded TTL.
 */
export function createNominatimService({
  httpClient,
  baseUrl = DEFAULT_NOMINATIM_URL,
  contactEmail = '',
  minIntervalMs = 1100,
  cacheTtlMs = 15 * 60 * 1000,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedBaseUrl = String(baseUrl || DEFAULT_NOMINATIM_URL).replace(
    /\/+$/,
    '',
  )
  const cache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 250,
    nowProvider,
  })
  const queue = createRateLimitedQueue({
    minIntervalMs,
    maxPending: 5,
    nowProvider,
    sleepFn,
  })

  return {
    async search({ query, limit = 5, bias, signal }) {
      const normalizedQuery = String(query || '').trim()
      if (normalizedQuery.length < 2 || normalizedQuery.length > 200) {
        throw badRequest(
          'INVALID_QUERY',
          'Location search query must be between 2 and 200 characters.',
        )
      }

      const rawLimit = Number.parseInt(String(limit ?? 5), 10)
      const clampedLimit = Number.isFinite(rawLimit)
        ? Math.min(8, Math.max(1, rawLimit))
        : 5

      let biasLat = null
      let biasLng = null
      if (
        bias &&
        typeof bias.lat === 'number' &&
        typeof bias.lng === 'number' &&
        Number.isFinite(bias.lat) &&
        Number.isFinite(bias.lng) &&
        bias.lat >= -90 &&
        bias.lat <= 90 &&
        bias.lng >= -180 &&
        bias.lng <= 180
      ) {
        biasLat = bias.lat
        biasLng = bias.lng
      }

      const biasBucket =
        biasLat !== null ? `${biasLat.toFixed(1)},${biasLng.toFixed(1)}` : 'none'
      const cacheKey = `${normalizedQuery.toLowerCase()}::${clampedLimit}::${biasBucket}`

      const cached = cache.get(cacheKey)
      if (cached) {
        return { ...cached, cached: true }
      }

      const params = new URLSearchParams({
        q: normalizedQuery,
        format: 'jsonv2',
        addressdetails: '1',
        limit: String(clampedLimit),
      })

      if (contactEmail) {
        params.set('email', contactEmail)
      }

      if (biasLat !== null) {
        const deltaLat = 0.25
        const deltaLng = 0.35
        const west = Math.max(-180, biasLng - deltaLng).toFixed(4)
        const east = Math.min(180, biasLng + deltaLng).toFixed(4)
        const south = Math.max(-90, biasLat - deltaLat).toFixed(4)
        const north = Math.min(90, biasLat + deltaLat).toFixed(4)
        params.set('viewbox', `${west},${north},${east},${south}`)
      }

      const url = `${resolvedBaseUrl}/search?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Nominatim geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const items = Array.isArray(payload) ? payload : []
      const results = items.map(normalizeNominatimItem).filter(Boolean)

      const response = {
        query: normalizedQuery,
        source: 'nominatim',
        attribution: '© OpenStreetMap contributors',
        results,
        cached: false,
      }

      cache.set(cacheKey, response)
      return response
    },
  }
}
