import { createRateLimitedQueue } from '../../osmHttpClient.js'
import { normalizeNominatimStyleItem } from '../osmAddressFormatter.js'

const DEFAULT_LOCATIONIQ_URL = 'https://us1.locationiq.com/v1'

/**
 * LocationIQ OSM-based geocoding adapter (permits hosted cloud applications with attribution).
 * Respects free-tier rate limits (<= 2 req/s) and requires LOCATIONIQ_API_KEY in backend env.
 */
export function createLocationIqProvider({
  httpClient,
  apiKey,
  baseUrl = DEFAULT_LOCATIONIQ_URL,
  minIntervalMs = 550,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedBaseUrl = String(baseUrl || DEFAULT_LOCATIONIQ_URL).replace(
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
    id: 'locationiq',
    label: 'LocationIQ (OpenStreetMap)',
    attribution: 'Search by LocationIQ.com · © OpenStreetMap contributors',
    baseUrl: resolvedBaseUrl,

    async search({ query, limit = 5, bias = null, signal }) {
      const params = new URLSearchParams({
        key: trimmedKey,
        q: query,
        format: 'json',
        addressdetails: '1',
        normalizeaddress: '1',
        limit: String(limit),
      })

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
          serviceName: 'LocationIQ geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const items = Array.isArray(payload) ? payload : []
      return items
        .map((item) => normalizeNominatimStyleItem(item, 'locationiq'))
        .filter(Boolean)
    },

    async reverse({ lat, lng, signal }) {
      const params = new URLSearchParams({
        key: trimmedKey,
        lat: lat.toFixed(6),
        lon: lng.toFixed(6),
        format: 'json',
        addressdetails: '1',
        zoom: '16',
      })

      const url = `${resolvedBaseUrl}/reverse?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'LocationIQ reverse geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      if (!payload || payload.error || typeof payload !== 'object') {
        return null
      }

      return normalizeNominatimStyleItem(payload, 'locationiq')
    },
  }
}
