import { createRateLimitedQueue } from '../../osmHttpClient.js'
import {
  buildGeneralizedAreaLabel,
  buildShortLabelFromParts,
  canonicalizeOsmSearchQuery,
  rankNormalizedGeocodeResults,
} from '../osmAddressFormatter.js'

const DEFAULT_GEOAPIFY_URL = 'https://api.geoapify.com/v1/geocode'

function normalizeGeoapifyBbox(bbox) {
  if (!bbox) return null
  if (Array.isArray(bbox) && bbox.length === 4) {
    const west = Number(bbox[0])
    const south = Number(bbox[1])
    const east = Number(bbox[2])
    const north = Number(bbox[3])
    if ([south, west, north, east].every(Number.isFinite)) {
      return { south, west, north, east }
    }
    return null
  }
  if (
    typeof bbox === 'object' &&
    [bbox.lat1, bbox.lon1, bbox.lat2, bbox.lon2].every(
      (v) => typeof v === 'number' && Number.isFinite(v),
    )
  ) {
    return {
      south: Math.min(bbox.lat1, bbox.lat2),
      north: Math.max(bbox.lat1, bbox.lat2),
      west: Math.min(bbox.lon1, bbox.lon2),
      east: Math.max(bbox.lon1, bbox.lon2),
    }
  }
  return null
}

function normalizeGeoapifyItem(item) {
  const lat = Number(item?.lat)
  const lng = Number(item?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const placeId = item.place_id
    ? String(item.place_id)
    : `${lat.toFixed(5)}-${lng.toFixed(5)}`

  const locality = item.suburb || item.district || item.county || ''
  const city = item.city || item.county || ''

  const shortLabel = buildShortLabelFromParts({
    name: item.name || item.address_line1 || '',
    road: item.street || '',
    houseNumber: item.housenumber || '',
    locality,
    city,
    country: item.country || '',
    fallback: item.formatted || 'Selected location',
  })

  const areaLabel = buildGeneralizedAreaLabel({
    locality: item.suburb || item.district || '',
    city: item.city || item.county || '',
    state: item.state || '',
    fallback: shortLabel.split(',')[0] || 'Public corridor',
  })

  return {
    id: `geoapify-${placeId}`,
    placeId,
    provider: 'geoapify',
    osmType: 'node',
    osmId: null,
    name:
      (typeof item.name === 'string' && item.name.trim()) ||
      shortLabel.split(',')[0] ||
      'Selected location',
    displayName: item.formatted || shortLabel,
    shortLabel,
    areaLabel,
    category: item.category || null,
    type: item.result_type || null,
    countryCode:
      typeof item.country_code === 'string'
        ? item.country_code.toLowerCase()
        : null,
    location: { lat, lng },
    boundingBox: normalizeGeoapifyBbox(item.bbox),
  }
}

/**
 * Geoapify OSM-based geocoding adapter (explicitly permits cloud-hosted web apps).
 * Requires GEOAPIFY_API_KEY in backend env and displays Geoapify + OSM attribution.
 */
export function createGeoapifyProvider({
  httpClient,
  apiKey,
  baseUrl = DEFAULT_GEOAPIFY_URL,
  minIntervalMs = 250,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedBaseUrl = String(baseUrl || DEFAULT_GEOAPIFY_URL).replace(
    /\/+$/,
    '',
  )
  const trimmedKey = String(apiKey || '').trim()
  const queue = createRateLimitedQueue({
    minIntervalMs,
    maxPending: 6,
    nowProvider,
    sleepFn,
  })

  return {
    id: 'geoapify',
    label: 'Geoapify (OpenStreetMap)',
    attribution: 'Powered by Geoapify · © OpenStreetMap contributors',
    baseUrl: resolvedBaseUrl,

    async search({ query, limit = 5, bias = null, signal }) {
      const { queryForUpstream, expandedPrimary } =
        canonicalizeOsmSearchQuery(query)
      const upstreamLimit = Math.min(10, Math.max(limit * 2, 6))

      const params = new URLSearchParams({
        text: queryForUpstream,
        limit: String(upstreamLimit),
        format: 'json',
        lang: 'en',
        apiKey: trimmedKey,
      })

      if (bias) {
        params.set('bias', `proximity:${bias.lng.toFixed(4)},${bias.lat.toFixed(4)}`)
      }

      const url = `${resolvedBaseUrl}/search?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Geoapify geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const items = Array.isArray(payload?.results) ? payload.results : []
      const normalized = items.map(normalizeGeoapifyItem).filter(Boolean)
      const ranked = rankNormalizedGeocodeResults(normalized, {
        originalQuery: query,
        expandedPrimary,
      })
      return ranked.slice(0, limit)
    },

    async reverse({ lat, lng, signal }) {
      const params = new URLSearchParams({
        lat: lat.toFixed(6),
        lon: lng.toFixed(6),
        format: 'json',
        lang: 'en',
        apiKey: trimmedKey,
      })

      const url = `${resolvedBaseUrl}/reverse?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Geoapify reverse geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const items = Array.isArray(payload?.results) ? payload.results : []
      if (items.length === 0) return null
      return normalizeGeoapifyItem(items[0])
    },
  }
}
