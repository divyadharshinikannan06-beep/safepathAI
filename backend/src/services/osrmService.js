import { AppError, badGateway, badRequest } from '../utils/errors.js'
import { createRateLimitedQueue, createTtlCache } from './osmHttpClient.js'

const BETA_NOTICE_MODES = new Set(['WALK', 'BICYCLE'])

function validateCoordinatePair(latitude, longitude, fieldLabel) {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw badRequest(
      'INVALID_COORDINATES',
      `${fieldLabel} coordinates must be valid latitude (-90..90) and longitude (-180..180) numbers.`,
    )
  }
}

function haversineMeters(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

function extractRouteSteps(rawRoute) {
  const legs = Array.isArray(rawRoute?.legs) ? rawRoute.legs : []
  const steps = []
  for (const leg of legs) {
    const legSteps = Array.isArray(leg?.steps) ? leg.steps : []
    for (const step of legSteps) {
      const distanceMeters =
        typeof step?.distance === 'number' && Number.isFinite(step.distance)
          ? step.distance
          : null
      const durationSeconds =
        typeof step?.duration === 'number' && Number.isFinite(step.duration)
          ? step.duration
          : null
      if (distanceMeters === null && durationSeconds === null) continue
      steps.push({
        distanceMeters: distanceMeters ?? 0,
        durationSeconds: durationSeconds ?? 0,
        name: typeof step?.name === 'string' ? step.name.trim() : '',
        geometry: typeof step?.geometry === 'string' ? step.geometry : '',
      })
    }
  }
  return steps
}

function buildRouteDescription(route, index) {
  const legSummary = route?.legs
    ?.map((leg) => (typeof leg?.summary === 'string' ? leg.summary.trim() : ''))
    .filter(Boolean)
    .join(', ')

  if (legSummary) {
    return `Via ${legSummary}`
  }
  return `Route option ${index + 1}`
}

/**
 * Reusable OSRM route calculation service.
 * Only enables travel modes that have a genuinely configured OSRM routing endpoint
 * and never fabricates live traffic or safety metrics.
 */
export function createOsrmService({
  httpClient,
  geocodingService = null,
  nominatimService = null,
  endpoints = {},
  minIntervalMs = 250,
  cacheTtlMs = 5 * 60 * 1000,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const resolvedGeocodingService = geocodingService || nominatimService
  const modeDescriptors = [
    {
      id: 'DRIVE',
      label: 'Drive',
      baseUrl: String(endpoints.DRIVE || '').trim().replace(/\/+$/, ''),
    },
    {
      id: 'WALK',
      label: 'Walk',
      baseUrl: String(endpoints.WALK || '').trim().replace(/\/+$/, ''),
    },
    {
      id: 'BICYCLE',
      label: 'Cycle',
      baseUrl: String(endpoints.BICYCLE || '').trim().replace(/\/+$/, ''),
    },
  ].filter((item) => Boolean(item.baseUrl))

  const modeMap = new Map(modeDescriptors.map((item) => [item.id, item]))
  const supportedModeList = modeDescriptors.map(({ id, label }) => ({
    id,
    label,
  }))
  const supportedModeIds = supportedModeList.map((item) => item.id)

  const cache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 200,
    nowProvider,
  })
  const queue = createRateLimitedQueue({
    minIntervalMs,
    maxPending: 8,
    nowProvider,
    sleepFn,
  })

  async function resolveWaypoint(waypoint, fieldLabel, signal) {
    if (!waypoint || typeof waypoint !== 'object') {
      throw badRequest(
        'INVALID_WAYPOINT',
        `Please provide a valid ${fieldLabel}.`,
      )
    }

    if (waypoint.type === 'coordinates') {
      validateCoordinatePair(waypoint.latitude, waypoint.longitude, fieldLabel)
      return {
        lat: waypoint.latitude,
        lng: waypoint.longitude,
        label:
          typeof waypoint.label === 'string' && waypoint.label.trim()
            ? waypoint.label.trim()
            : null,
      }
    }

    if (waypoint.type === 'address') {
      const address = String(waypoint.address || '').trim()
      if (address.length < 2 || address.length > 300) {
        throw badRequest(
          'INVALID_WAYPOINT',
          `${fieldLabel} query must be between 2 and 300 characters.`,
        )
      }
      if (!resolvedGeocodingService) {
        throw badGateway(
          'GEOCODER_UNAVAILABLE',
          'Address geocoding service is not available.',
        )
      }

      const searchResponse = await resolvedGeocodingService.search({
        query: address,
        limit: 1,
        signal,
      })
      const topMatch = searchResponse?.results?.[0]
      if (!topMatch) {
        throw new AppError(
          404,
          'LOCATION_NOT_FOUND',
          `Could not find "${address}" on OpenStreetMap. Try a clearer location name and search again.`,
        )
      }

      return {
        lat: topMatch.location.lat,
        lng: topMatch.location.lng,
        label: topMatch.shortLabel || topMatch.displayName || address,
      }
    }

    throw badRequest(
      'INVALID_WAYPOINT',
      `${fieldLabel} must provide valid coordinates or an address query.`,
    )
  }

  return {
    getSupportedTravelModes() {
      return supportedModeList
    },

    async computeRoutes({
      origin,
      destination,
      travelMode = 'DRIVE',
      includeSteps = false,
      signal,
    }) {
      const normalizedMode = String(travelMode || '')
        .trim()
        .toUpperCase()
      const modeConfig = modeMap.get(normalizedMode)

      if (!modeConfig) {
        throw badRequest(
          'UNSUPPORTED_TRAVEL_MODE',
          `Travel mode "${travelMode}" is not supported by the active OSRM routing backend. Supported modes: ${supportedModeIds.join(', ') || 'none'}.`,
        )
      }

      const originPoint = await resolveWaypoint(origin, 'starting point', signal)
      const destinationPoint = await resolveWaypoint(
        destination,
        'destination',
        signal,
      )

      if (haversineMeters(originPoint, destinationPoint) < 10) {
        throw badRequest(
          'SAME_ORIGIN_DESTINATION',
          'Starting point and destination are at the same location. Choose two distinct places.',
        )
      }

      const cacheKey = [
        normalizedMode,
        includeSteps ? 'steps' : 'basic',
        `${originPoint.lat.toFixed(5)},${originPoint.lng.toFixed(5)}`,
        `${destinationPoint.lat.toFixed(5)},${destinationPoint.lng.toFixed(5)}`,
      ].join('::')

      const cached = cache.get(cacheKey)
      if (cached) {
        return {
          ...cached,
          resolvedOrigin: originPoint,
          resolvedDestination: destinationPoint,
          cached: true,
        }
      }

      const coordPair = `${originPoint.lng},${originPoint.lat};${destinationPoint.lng},${destinationPoint.lat}`
      const params = new URLSearchParams({
        alternatives: 'true',
        overview: 'full',
        geometries: 'polyline',
        steps: includeSteps ? 'true' : 'false',
      })
      const url = `${modeConfig.baseUrl}/route/v1/driving/${coordPair}?${params.toString()}`

      const data = await queue.schedule(() =>
        httpClient.requestJson({
          serviceName: 'OSRM routing service',
          url,
          method: 'GET',
          signal,
        }),
      )

      const code = String(data?.code || '')
      const rawRoutes = Array.isArray(data?.routes) ? data.routes : []
      if (
        code === 'NoRoute' ||
        code === 'NoSegment' ||
        (code === 'Ok' && rawRoutes.length === 0)
      ) {
        throw new AppError(
          404,
          'NO_ROUTE_FOUND',
          'No routes were found between the selected origin and destination for this travel mode.',
        )
      }

      if (code !== 'Ok' || rawRoutes.length === 0) {
        throw badGateway(
          'MAPS_UPSTREAM_ERROR',
          data?.message || 'OSRM returned an unexpected routing response.',
        )
      }

      const normalized = rawRoutes.map((route, index) => {
        const item = {
          id: `route-${index + 1}`,
          description: buildRouteDescription(route, index),
          distanceMeters:
            typeof route.distance === 'number' && Number.isFinite(route.distance)
              ? Math.round(route.distance)
              : null,
          durationSeconds:
            typeof route.duration === 'number' && Number.isFinite(route.duration)
              ? Math.round(route.duration)
              : null,
          encodedPolyline:
            typeof route.geometry === 'string' ? route.geometry : '',
          trafficAware: false,
          warnings: [],
          isFastest: false,
        }
        if (includeSteps) {
          item.steps = extractRouteSteps(route)
        }
        return item
      })

      let fastestIndex = -1
      let minDuration = Infinity
      normalized.forEach((route, idx) => {
        if (
          typeof route.durationSeconds === 'number' &&
          route.durationSeconds < minDuration
        ) {
          minDuration = route.durationSeconds
          fastestIndex = idx
        }
      })
      if (fastestIndex >= 0) {
        normalized[fastestIndex].isFastest = true
      }

      const response = {
        provider: 'osrm',
        attribution: 'Routing via OSRM · Map data © OpenStreetMap contributors',
        travelMode: normalizedMode,
        supportedTravelModes: supportedModeList,
        resolvedOrigin: originPoint,
        resolvedDestination: destinationPoint,
        routes: normalized,
        trafficNotice:
          'Travel times are OSRM estimates from OpenStreetMap road data and do not include live traffic.',
        betaNotice: BETA_NOTICE_MODES.has(normalizedMode)
          ? 'Walking and cycling estimates use OpenStreetMap paths; always verify local sidewalks, crossings, and bike lanes.'
          : null,
        cached: false,
      }

      cache.set(cacheKey, response)
      return response
    },
  }
}
