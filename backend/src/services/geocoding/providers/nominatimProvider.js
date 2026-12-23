import { createRateLimitedQueue } from '../../osmHttpClient.js'
import { normalizeNominatimStyleItem } from '../osmAddressFormatter.js'

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org'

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
      return items
        .map((item) => normalizeNominatimStyleItem(item, 'nominatim'))
        .filter(Boolean)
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

      return normalizeNominatimStyleItem(payload, 'nominatim')
    },
  }
}
