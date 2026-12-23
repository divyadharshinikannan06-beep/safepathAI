import { createRateLimitedQueue } from '../../osmHttpClient.js'
import {
  buildGeneralizedAreaLabel,
  buildShortLabelFromParts,
  rankNormalizedGeocodeResults,
} from '../osmAddressFormatter.js'

const DEFAULT_PHOTON_URL = 'https://photon.komoot.io'

const OSM_TYPE_MAP = Object.freeze({
  N: 'node',
  W: 'way',
  R: 'relation',
})

// Light city-center ranking hint (bias only, never hardcoded result coordinates)
// so Photon OpenSearch scores neighborhood names accurately even when browser GPS is off.
const REGIONAL_SEARCH_BIAS_HINTS = Object.freeze([
  { pattern: /\bchennai\b/i, lat: 13.0827, lng: 80.2707 },
])

function buildPhotonQueryConfig(rawQuery) {
  const parts = String(rawQuery || '').split(',')
  const primary = String(parts[0] || '').trim()
  const rest = parts.slice(1).join(',').trim()

  let queryForPhoton = String(rawQuery || '').trim()
  let expandedPrimary = ''

  if (/^t\.?\s*nagar$/i.test(primary)) {
    expandedPrimary = 'Thyagaraya Nagar'
    queryForPhoton = rest
      ? `${expandedPrimary}, ${rest}`
      : `${expandedPrimary}, Chennai`
  }

  let inferredBias = null
  for (const hint of REGIONAL_SEARCH_BIAS_HINTS) {
    if (hint.pattern.test(queryForPhoton)) {
      inferredBias = { lat: hint.lat, lng: hint.lng }
      break
    }
  }

  return { queryForPhoton, expandedPrimary, inferredBias }
}

function normalizePhotonExtent(extent) {
  if (!Array.isArray(extent) || extent.length !== 4) return null
  const west = Number(extent[0])
  const north = Number(extent[1])
  const east = Number(extent[2])
  const south = Number(extent[3])
  if (
    !Number.isFinite(south) ||
    !Number.isFinite(west) ||
    !Number.isFinite(north) ||
    !Number.isFinite(east)
  ) {
    return null
  }
  return { south, west, north, east }
}

function cleanPhotonCity(city) {
  const raw = String(city || '').trim()
  if (!raw) return ''
  // Normalize multilingual Photon labels like "சென்னை - Chennai" cleanly to readable city text if ASCII token follows
  const dashSplit = raw.split(/\s+-\s+/)
  if (dashSplit.length === 2 && /[A-Za-z]/.test(dashSplit[1])) {
    return dashSplit[1].trim()
  }
  return raw
}

function normalizePhotonFeature(feature) {
  const coords = feature?.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  const lng = Number(coords[0])
  const lat = Number(coords[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const props = feature.properties || {}
  const osmType =
    OSM_TYPE_MAP[String(props.osm_type || '').toUpperCase()] || 'node'
  const osmId = props.osm_id || `${lat.toFixed(5)}-${lng.toFixed(5)}`

  const rawName = typeof props.name === 'string' ? props.name.trim() : ''
  const road = typeof props.street === 'string' ? props.street.trim() : ''
  const houseNumber =
    typeof props.housenumber === 'string' ? props.housenumber.trim() : ''
  const locality =
    (typeof props.district === 'string' && props.district.trim()) ||
    (typeof props.locality === 'string' && props.locality.trim()) ||
    ''
  const city = cleanPhotonCity(props.city || props.county || '')
  const state = typeof props.state === 'string' ? props.state.trim() : ''
  const country = typeof props.country === 'string' ? props.country.trim() : ''

  const shortLabel = buildShortLabelFromParts({
    name: rawName,
    road,
    houseNumber,
    locality,
    city,
    country,
    fallback: 'Selected location',
  })

  const displayName = [
    rawName || (road ? `${houseNumber ? `${houseNumber} ` : ''}${road}` : ''),
    locality,
    city,
    state,
    country,
  ]
    .filter((part, index, list) => part && list.indexOf(part) === index)
    .join(', ')

  const areaLabel = buildGeneralizedAreaLabel({
    locality,
    city,
    state,
    fallback: shortLabel.split(',')[0] || 'Public corridor',
  })

  return {
    id: `photon-${osmType}-${osmId}`,
    placeId: `${osmType}-${osmId}`,
    provider: 'photon',
    osmType,
    osmId: props.osm_id ?? null,
    name: rawName || shortLabel.split(',')[0] || 'Selected location',
    displayName: displayName || shortLabel,
    shortLabel,
    areaLabel,
    category: props.osm_key || null,
    type: props.osm_value || props.type || null,
    countryCode:
      typeof props.countrycode === 'string'
        ? props.countrycode.toLowerCase()
        : null,
    location: { lat, lng },
    boundingBox: normalizePhotonExtent(props.extent),
  }
}

/**
 * Photon OSM-compatible geocoding adapter (https://photon.komoot.io or self-hosted Photon).
 * Obeys Komoot fair-use guidelines: explicit user searches only, polite <= 1 req/s rate queue,
 * descriptive User-Agent, bounded candidate limit, and OSM attribution.
 */
export function createPhotonProvider({
  httpClient,
  baseUrl = DEFAULT_PHOTON_URL,
  minIntervalMs = 1000,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedBaseUrl = String(baseUrl || DEFAULT_PHOTON_URL).replace(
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
    id: 'photon',
    label: 'Photon (OpenStreetMap)',
    attribution: 'Search via Photon · Map data © OpenStreetMap contributors',
    baseUrl: resolvedBaseUrl,

    async search({ query, limit = 5, bias = null, signal }) {
      const { queryForPhoton, expandedPrimary, inferredBias } =
        buildPhotonQueryConfig(query)
      const effectiveBias = bias || inferredBias
      const upstreamLimit = Math.min(12, Math.max(limit * 2, 8))

      const params = new URLSearchParams({
        q: queryForPhoton,
        limit: String(upstreamLimit),
        lang: 'en',
      })

      if (effectiveBias) {
        params.set('lat', effectiveBias.lat.toFixed(4))
        params.set('lon', effectiveBias.lng.toFixed(4))
      }

      const url = `${resolvedBaseUrl}/api?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Photon geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const features = Array.isArray(payload?.features) ? payload.features : []
      const normalized = features.map(normalizePhotonFeature).filter(Boolean)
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
        lang: 'en',
      })

      const url = `${resolvedBaseUrl}/reverse?${params.toString()}`
      const payload = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'Photon reverse geocoding service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const features = Array.isArray(payload?.features) ? payload.features : []
      if (features.length === 0) {
        return null
      }
      return normalizePhotonFeature(features[0])
    },
  }
}
