import { createRateLimitedQueue } from '../../osmHttpClient.js'
import {
  buildGeneralizedAreaLabel,
  buildShortLabelFromParts,
} from '../osmAddressFormatter.js'

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org'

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
  const addr = item.address || {}
  const locality =
    addr.suburb ||
    addr.neighbourhood ||
    addr.town ||
    addr.village ||
    addr.county ||
    ''
  const city = addr.city || addr.town || addr.state_district || ''

  const shortLabel = buildShortLabelFromParts({
    name: typeof item.name === 'string' ? item.name : '',
    road: addr.road || '',
    houseNumber: addr.house_number || '',
    locality,
    city,
    country: addr.country || '',
    fallback: item.display_name || 'Selected location',
  })

  const areaLabel = buildGeneralizedAreaLabel({
    locality: addr.suburb || addr.neighbourhood || addr.town || addr.village || '',
    city: addr.city || addr.state_district || addr.county || '',
    state: addr.state || '',
    fallback: shortLabel.split(',')[0] || 'Public corridor',
  })

  return {
    id: `nominatim-${osmType}-${osmId}`,
    placeId: item.place_id ? String(item.place_id) : `${osmType}-${osmId}`,
    provider: 'nominatim',
    osmType,
    osmId: item.osm_id || null,
    name:
      (typeof item.name === 'string' && item.name.trim()) ||
      shortLabel.split(',')[0] ||
      'Selected location',
    displayName: item.display_name || shortLabel,
    shortLabel,
    areaLabel,
    category: item.category || item.class || null,
    type: item.type || null,
    countryCode: addr.country_code || null,
    location: { lat, lng },
    boundingBox: normalizeBoundingBox(item.boundingbox),
  }
}

/**
 * Nominatim OSM-compatible geocoding adapter.
 * Strictly obeys Nominatim Usage Policy:
 * - Explicit submitted searches only (never keystroke autocomplete)
 * - Serialized >= 1 request/second spacing
 * - Descriptive User-Agent and optional contact email
 */
export function createNominatimProvider({
  httpClient,
  baseUrl = DEFAULT_NOMINATIM_URL,
  contactEmail = '',
  minIntervalMs = 1100,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedBaseUrl = String(baseUrl || DEFAULT_NOMINATIM_URL).replace(
    /\/+$/,
    '',
  )
  const queue = createRateLimitedQueue({
    minIntervalMs,
    maxPending: 6,
    nowProvider,
    sleepFn,
  })

  return {
    id: 'nominatim',
    label: 'Nominatim (OpenStreetMap)',
    attribution: '© OpenStreetMap contributors',
    baseUrl: resolvedBaseUrl,

    async search({ query, limit = 5, bias = null, signal }) {
      const params = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        addressdetails: '1',
        limit: String(limit),
      })

      if (contactEmail) {
        params.set('email', contactEmail)
      }

      if (bias) {
        const deltaLat = 0.25
        const deltaLng = 0.35
        const west = Math.max(-180, bias.lng - deltaLng).toFixed(4)
        const east = Math.min(180, bias.lng + deltaLng).toFixed(4)
        const south = Math.max(-90, bias.lat - deltaLat).toFixed(4)
        const north = Math.min(90, bias.lat + deltaLat).toFixed(4)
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
      return items.map(normalizeNominatimItem).filter(Boolean)
    },

    async reverse({ lat, lng, signal }) {
      const params = new URLSearchParams({
        lat: lat.toFixed(6),
        lon: lng.toFixed(6),
        format: 'jsonv2',
        addressdetails: '1',
        zoom: '16',
      })

      if (contactEmail) {
        params.set('email', contactEmail)
      }

      const url = `${resolvedBaseUrl}/reverse?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Nominatim reverse geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      if (!payload || payload.error || typeof payload !== 'object') {
        return null
      }

      return normalizeNominatimItem(payload)
    },
  }
}
