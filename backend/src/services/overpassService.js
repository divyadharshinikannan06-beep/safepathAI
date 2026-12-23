import { createRequire } from 'module'
import { badGateway, badRequest } from '../utils/errors.js'
import { createRateLimitedQueue, createTtlCache } from './osmHttpClient.js'

const require = createRequire(import.meta.url)
const OpeningHours = require('opening_hours')
const tzLookup = require('@photostructure/tz-lookup')

const DEFAULT_OVERPASS_URL = 'https://lz4.overpass-api.de/api/interpreter'
const PUBLIC_OVERPASS_MIRRORS = Object.freeze([
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
])

function getRateLimitDomainKey(rawUrl) {
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase()
    if (hostname === 'overpass-api.de' || hostname.endsWith('.overpass-api.de')) {
      return 'overpass-api.de'
    }
    return hostname
  } catch {
    return rawUrl
  }
}

export const ESSENTIAL_SERVICE_CATEGORIES = Object.freeze({
  hospital: {
    id: 'hospital',
    label: 'Hospitals',
    singularLabel: 'Hospital',
  },
  pharmacy: {
    id: 'pharmacy',
    label: 'Pharmacies',
    singularLabel: 'Pharmacy',
  },
  police: {
    id: 'police',
    label: 'Police stations',
    singularLabel: 'Police station',
  },
  petrol_station: {
    id: 'petrol_station',
    label: 'Petrol stations',
    singularLabel: 'Petrol station',
  },
  shop: {
    id: 'shop',
    label: 'Shops',
    singularLabel: 'Shop',
  },
})

function validateCoordinates(latitude, longitude) {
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
      'Valid latitude (-90..90) and longitude (-180..180) are required.',
    )
  }
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

function formatOsmShopSubtype(rawShopTag) {
  const cleaned = String(rawShopTag || '')
    .trim()
    .replace(/_/g, ' ')
  if (!cleaned || cleaned === 'yes') return 'Shop'
  return `${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)} shop`
}

function formatOsmAddress(tags = {}) {
  if (typeof tags['addr:full'] === 'string' && tags['addr:full'].trim()) {
    return tags['addr:full'].trim()
  }

  const streetLine = [tags['addr:housenumber'], tags['addr:street']]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .join(' ')

  const locality =
    (typeof tags['addr:suburb'] === 'string' && tags['addr:suburb'].trim()) ||
    (typeof tags['addr:city'] === 'string' && tags['addr:city'].trim()) ||
    (typeof tags['addr:town'] === 'string' && tags['addr:town'].trim()) ||
    (typeof tags['addr:village'] === 'string' && tags['addr:village'].trim()) ||
    ''

  const postcode =
    typeof tags['addr:postcode'] === 'string' ? tags['addr:postcode'].trim() : ''

  const parts = [streetLine, locality, postcode].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'Address unavailable'
}

/**
 * Resolves the IANA timezone identifier offline from coordinates.
 */
export function resolveCoordinateTimeZone(lat, lng) {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null
  }
  try {
    return tzLookup(lat, lng) || null
  } catch {
    return null
  }
}

/**
 * Converts a UTC/system Date instant into a Date whose process-local getters
 * (year, month, day, hour, minute, second, weekday) match the target IANA timezone,
 * ensuring opening_hours.js evaluates schedules accurately regardless of server TZ.
 */
export function toWallClockDate(instant, timeZone) {
  const base = instant instanceof Date ? instant : new Date(instant)
  if (!timeZone) return base

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    const parts = formatter.formatToParts(base)
    const values = Object.fromEntries(parts.map((p) => [p.type, p.value]))
    const year = Number.parseInt(values.year, 10)
    const month = Number.parseInt(values.month, 10) - 1
    const day = Number.parseInt(values.day, 10)
    const hour = Number.parseInt(values.hour, 10) % 24
    const minute = Number.parseInt(values.minute, 10)
    const second = Number.parseInt(values.second, 10)
    if ([year, month, day, hour, minute, second].some((v) => Number.isNaN(v))) {
      return base
    }
    return new Date(year, month, day, hour, minute, second)
  } catch {
    return base
  }
}

/**
 * Evaluates OSM `opening_hours` tag with opening_hours.js in the coordinate's local timezone.
 * Distinguishes missing tags, conditional schedules, and unparseable values honestly.
 */
export function evaluateOsmOpeningHours(
  rawOpeningHours,
  { lat, lng, countryCode, timeZone, now = new Date() } = {},
) {
  const resolvedTz = timeZone || resolveCoordinateTimeZone(lat, lng)

  if (typeof rawOpeningHours !== 'string' || !rawOpeningHours.trim()) {
    return {
      status: 'UNKNOWN',
      label: 'Unknown',
      reason: 'MISSING_TAG',
      openingHoursTag: null,
      timeZone: resolvedTz,
    }
  }

  const normalizedTag = rawOpeningHours.trim()
  const evaluationDate = toWallClockDate(now, resolvedTz)

  try {
    const nominatimMeta =
      typeof lat === 'number' && typeof lng === 'number'
        ? {
            lat,
            lon: lng,
            address: countryCode
              ? { country_code: String(countryCode).toLowerCase() }
              : undefined,
          }
        : undefined

    const parser = new OpeningHours(normalizedTag, nominatimMeta)
    if (parser.getUnknown(evaluationDate)) {
      return {
        status: 'UNKNOWN',
        label: 'Unknown',
        reason: 'CONDITIONAL',
        openingHoursTag: normalizedTag,
        timeZone: resolvedTz,
      }
    }

    const isOpen = parser.getState(evaluationDate)
    return {
      status: isOpen ? 'OPEN' : 'CLOSED',
      label: isOpen ? 'Expected open' : 'Expected closed',
      reason: 'PARSED',
      openingHoursTag: normalizedTag,
      timeZone: resolvedTz,
    }
  } catch {
    return {
      status: 'UNKNOWN',
      label: 'Unknown',
      reason: 'UNPARSEABLE',
      openingHoursTag: normalizedTag,
      timeZone: resolvedTz,
    }
  }
}

function formatOsmCategoryDisplay(tags) {
  if (!tags || typeof tags !== 'object') return null
  if (tags.amenity === 'hospital' || tags.healthcare === 'hospital') {
    return ESSENTIAL_SERVICE_CATEGORIES.hospital
  }
  if (tags.amenity === 'pharmacy') {
    return ESSENTIAL_SERVICE_CATEGORIES.pharmacy
  }
  if (tags.amenity === 'police') {
    return ESSENTIAL_SERVICE_CATEGORIES.police
  }
  if (tags.amenity === 'fuel') {
    return ESSENTIAL_SERVICE_CATEGORIES.petrol_station
  }
  if (typeof tags.shop === 'string' && tags.shop) {
    return {
      ...ESSENTIAL_SERVICE_CATEGORIES.shop,
      singularLabel: formatOsmShopSubtype(tags.shop),
    }
  }
  return null
}

function normalizeCategoriesInput(categories) {
  const requestedCategories =
    Array.isArray(categories) && categories.length > 0
      ? categories
      : Object.keys(ESSENTIAL_SERVICE_CATEGORIES)

  const invalidCategories = requestedCategories.filter(
    (cat) => !ESSENTIAL_SERVICE_CATEGORIES[cat],
  )
  if (invalidCategories.length > 0) {
    throw badRequest(
      'INVALID_CATEGORY',
      `Unsupported service category: ${invalidCategories.join(', ')}.`,
    )
  }

  return [...new Set(requestedCategories)]
}

function buildOverpassQueryFromBbox({
  bbox,
  categories,
  maxPerBlock = 45,
}) {
  const bboxAttr = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`

  const essentialStatements = []
  for (const cat of categories) {
    if (cat === 'hospital') {
      essentialStatements.push('nw["amenity"="hospital"];')
      essentialStatements.push('nw["healthcare"="hospital"];')
    } else if (cat === 'pharmacy') {
      essentialStatements.push('nw["amenity"="pharmacy"];')
    } else if (cat === 'police') {
      essentialStatements.push('nw["amenity"="police"];')
    } else if (cat === 'petrol_station') {
      essentialStatements.push('nw["amenity"="fuel"];')
    }
  }

  const blocks = []
  if (essentialStatements.length > 0) {
    blocks.push(
      `(${essentialStatements.join('')});out center tags ${maxPerBlock};`,
    )
  }
  if (categories.includes('shop')) {
    blocks.push(`nw["shop"];out center tags ${maxPerBlock};`)
  }

  return `[out:json][timeout:12][bbox:${bboxAttr}];${blocks.join('')}`
}

function resolveMatchingCategory(tags, requestedSet) {
  const cat = formatOsmCategoryDisplay(tags)
  if (!cat || !requestedSet.has(cat.id)) return null
  return cat
}

function computeBoundingBox(latitude, longitude, radiusMeters) {
  const latDelta = radiusMeters / 111320
  const cosLat = Math.max(0.1, Math.cos((latitude * Math.PI) / 180))
  const lngDelta = radiusMeters / (111320 * cosLat)
  return {
    south: Math.max(-90, latitude - latDelta).toFixed(5),
    west: Math.max(-180, longitude - lngDelta).toFixed(5),
    north: Math.min(90, latitude + latDelta).toFixed(5),
    east: Math.min(180, longitude + lngDelta).toFixed(5),
  }
}

/**
 * Reusable Overpass API service for nearby essential services & shops,
 * enriched with timezone-accurate opening_hours.js analysis and controlled mirror fallback.
 */
export function createOverpassService({
  httpClient,
  apiUrl = DEFAULT_OVERPASS_URL,
  fallbackUrls,
  minIntervalMs = 1200,
  cacheTtlMs = 15 * 60 * 1000,
  nowProvider = () => new Date(),
  sleepFn,
}) {
  const resolvedUrl = String(apiUrl || DEFAULT_OVERPASS_URL).trim()

  let defaultFallbacks = []
  if (Array.isArray(fallbackUrls)) {
    defaultFallbacks = fallbackUrls
  } else if (PUBLIC_OVERPASS_MIRRORS.includes(resolvedUrl)) {
    defaultFallbacks = PUBLIC_OVERPASS_MIRRORS.filter((u) => u !== resolvedUrl)
  }

  const candidateUrls = [...new Set([resolvedUrl, ...defaultFallbacks])].filter(
    Boolean,
  )

  const mirrorCooldownUntil = new Map()
  let lastHealthyMirrorUrl = null

  function getNowMs() {
    return nowProvider().getTime()
  }

  function isMirrorCoolingDown(url) {
    const nowMs = getNowMs()
    const directUntil = mirrorCooldownUntil.get(url) || 0
    const domainUntil =
      mirrorCooldownUntil.get(`domain:${getRateLimitDomainKey(url)}`) || 0
    return directUntil > nowMs || domainUntil > nowMs
  }

  function markMirrorFailure(url, error) {
    const nowMs = getNowMs()
    if (error?.code === 'MAPS_RATE_LIMITED') {
      mirrorCooldownUntil.set(
        `domain:${getRateLimitDomainKey(url)}`,
        nowMs + 90 * 1000,
      )
    } else if (error?.code === 'MAPS_POLICY_ERROR') {
      mirrorCooldownUntil.set(url, nowMs + 10 * 60 * 1000)
    } else {
      mirrorCooldownUntil.set(url, nowMs + 45 * 1000)
    }
  }

  function getOrderedCandidateUrls() {
    const available = []
    const cooling = []

    const prioritized = lastHealthyMirrorUrl
      ? [
          lastHealthyMirrorUrl,
          ...candidateUrls.filter((u) => u !== lastHealthyMirrorUrl),
        ]
      : [...candidateUrls]

    for (const url of prioritized) {
      if (isMirrorCoolingDown(url)) {
        cooling.push(url)
      } else {
        available.push(url)
      }
    }

    // Prefer non-cooled mirrors; only revisit cooled non-policy mirrors as last resort
    return available.length > 0 ? available : cooling
  }

  const cache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 200,
    nowProvider: () => nowProvider().getTime(),
  })
  const queue = createRateLimitedQueue({
    minIntervalMs,
    maxPending: 4,
    nowProvider: () => nowProvider().getTime(),
    sleepFn,
  })

  async function fetchOverpassElements({
    bbox,
    uniqueCategories,
    maxPerBlock = 45,
    signal,
  }) {
    const sortedKeyCategories = [...uniqueCategories].sort().join(',')
    const cacheKey = [
      'bbox',
      Number(bbox.south).toFixed(3),
      Number(bbox.west).toFixed(3),
      Number(bbox.north).toFixed(3),
      Number(bbox.east).toFixed(3),
      maxPerBlock,
      sortedKeyCategories,
    ].join('::')

    const cachedRaw = cache.get(cacheKey)
    if (cachedRaw) {
      return { ...cachedRaw, cached: true }
    }

    const overpassQuery = buildOverpassQueryFromBbox({
      bbox,
      categories: uniqueCategories,
      maxPerBlock,
    })

    const { payload, resolvedMirrorUrl } = await queue.schedule(async () => {
      const attemptUrls = getOrderedCandidateUrls()
      const triedRateLimitDomains = new Set()
      let lastError

      for (let idx = 0; idx < attemptUrls.length; idx += 1) {
        const targetUrl = attemptUrls[idx]
        const domainKey = getRateLimitDomainKey(targetUrl)

        // Do not hit a second alias of the same Overpass operator after a 429 rate-limit response
        if (triedRateLimitDomains.has(domainKey)) {
          continue
        }

        try {
          const jsonPayload = await httpClient.requestJson({
            serviceName: 'Overpass API',
            url: targetUrl,
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            },
            body: `data=${encodeURIComponent(overpassQuery)}`,
            requestTimeoutMs: attemptUrls.length > 1 ? 8000 : undefined,
            signal,
          })

          if (
            typeof jsonPayload?.remark === 'string' &&
            jsonPayload.remark.trim()
          ) {
            throw badGateway(
              'MAPS_UPSTREAM_ERROR',
              'Overpass API reported an upstream query error and could not complete this area search.',
            )
          }

          if (!Array.isArray(jsonPayload?.elements)) {
            throw badGateway(
              'MAPS_INVALID_RESPONSE',
              'Overpass API response did not contain an elements array.',
            )
          }

          lastHealthyMirrorUrl = targetUrl
          return { payload: jsonPayload, resolvedMirrorUrl: targetUrl }
        } catch (error) {
          lastError = error
          if (error?.code === 'REQUEST_CANCELLED' || signal?.aborted) {
            throw error
          }
          markMirrorFailure(targetUrl, error)
          if (error?.code === 'MAPS_RATE_LIMITED') {
            triedRateLimitDomains.add(domainKey)
          }
          const retryable =
            error?.code === 'MAPS_UPSTREAM_ERROR' ||
            error?.code === 'MAPS_NETWORK_ERROR' ||
            error?.code === 'MAPS_INVALID_RESPONSE' ||
            error?.code === 'MAPS_TIMEOUT' ||
            error?.code === 'MAPS_RATE_LIMITED'
          if (!retryable || idx === attemptUrls.length - 1) {
            throw error
          }
        }
      }
      throw lastError
    })

    let resolvedHost = null
    try {
      resolvedHost = new URL(resolvedMirrorUrl).hostname
    } catch {
      resolvedHost = null
    }

    const requestedSet = new Set(uniqueCategories)
    const seenIds = new Set()
    const items = []

    for (const el of payload.elements) {
      const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat
      const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        continue
      }

      const uniqueKey = `${el.type || 'node'}-${el.id || `${lat}-${lng}`}`
      if (seenIds.has(uniqueKey)) {
        continue
      }
      seenIds.add(uniqueKey)

      const tags = el.tags || {}
      const categoryMeta = resolveMatchingCategory(tags, requestedSet)
      if (!categoryMeta) {
        continue
      }

      items.push({
        id: `osm-${uniqueKey}`,
        name:
          (typeof tags.name === 'string' && tags.name.trim()) ||
          categoryMeta.singularLabel,
        category: categoryMeta.id,
        categoryLabel: categoryMeta.singularLabel,
        address: formatOsmAddress(tags),
        openingHoursTag:
          typeof tags.opening_hours === 'string' && tags.opening_hours.trim()
            ? tags.opening_hours.trim()
            : null,
        countryCode: tags['addr:country'] || null,
        location: { lat, lng },
      })
    }

    const record = {
      items,
      providerHost: resolvedHost,
      cached: false,
    }
    cache.set(cacheKey, record)
    return record
  }

  return {
    async searchBoundingBoxAmenities({ bbox, categories, maxPerBlock = 150, signal }) {
      const south = Number(bbox?.south)
      const west = Number(bbox?.west)
      const north = Number(bbox?.north)
      const east = Number(bbox?.east)
      validateCoordinates(south, west)
      validateCoordinates(north, east)

      const uniqueCategories = normalizeCategoriesInput(categories)
      const formattedBbox = {
        south: south.toFixed(5),
        west: west.toFixed(5),
        north: north.toFixed(5),
        east: east.toFixed(5),
      }
      return fetchOverpassElements({
        bbox: formattedBbox,
        uniqueCategories,
        maxPerBlock,
        signal,
      })
    },

    async searchNearbyEssentialServices({
      latitude,
      longitude,
      radiusMeters = 1500,
      categories,
      signal,
    }) {
      validateCoordinates(latitude, longitude)

      const radius = Number(radiusMeters)
      if (!Number.isFinite(radius) || radius < 100 || radius > 10000) {
        throw badRequest(
          'INVALID_RADIUS',
          'Search radius must be between 100 and 10,000 meters.',
        )
      }

      const uniqueCategories = normalizeCategoriesInput(categories)
      const bbox = computeBoundingBox(latitude, longitude, radius)
      const { items, providerHost, cached } = await fetchOverpassElements({
        bbox,
        uniqueCategories,
        maxPerBlock: 45,
        signal,
      })

      const now = nowProvider()
      const centerTimeZone = resolveCoordinateTimeZone(latitude, longitude)
      const normalizedByCategory = new Map(
        uniqueCategories.map((cat) => [cat, []]),
      )

      for (const item of items) {
        const distanceMeters = Math.round(
          haversineMeters(latitude, longitude, item.location.lat, item.location.lng),
        )
        if (distanceMeters > radius) {
          continue
        }

        const opening = evaluateOsmOpeningHours(item.openingHoursTag, {
          lat: item.location.lat,
          lng: item.location.lng,
          countryCode: item.countryCode,
          timeZone:
            centerTimeZone ||
            resolveCoordinateTimeZone(item.location.lat, item.location.lng),
          now,
        })

        normalizedByCategory.get(item.category).push({
          id: item.id,
          name: item.name,
          category: item.category,
          categoryLabel: item.categoryLabel,
          address: item.address,
          openingStatus: opening.status,
          openingLabel: opening.label,
          openingReason: opening.reason,
          openingHoursTag: opening.openingHoursTag,
          timeZone: opening.timeZone,
          distanceMeters,
          location: item.location,
        })
      }

      const maxPerCategory = uniqueCategories.length === 1 ? 25 : 10
      const merged = []
      for (const catId of uniqueCategories) {
        const list = normalizedByCategory.get(catId) || []
        list.sort((a, b) => a.distanceMeters - b.distanceMeters)
        merged.push(...list.slice(0, maxPerCategory))
      }
      merged.sort((a, b) => a.distanceMeters - b.distanceMeters)

      const places = merged.slice(0, 40)
      let withOpeningHoursCount = 0
      let missingOpeningHoursCount = 0
      let conditionalOrUnparseableCount = 0

      for (const place of places) {
        if (place.openingReason === 'MISSING_TAG') {
          missingOpeningHoursCount += 1
        } else {
          withOpeningHoursCount += 1
          if (place.openingReason !== 'PARSED') {
            conditionalOrUnparseableCount += 1
          }
        }
      }

      return {
        source: 'overpass',
        providerHost,
        attribution: 'POIs © OpenStreetMap contributors via Overpass API',
        center: { lat: latitude, lng: longitude },
        radiusMeters: Math.round(radius),
        categories: uniqueCategories,
        places,
        summary: {
          totalReturned: places.length,
          withOpeningHoursCount,
          missingOpeningHoursCount,
          conditionalOrUnparseableCount,
          timezone: centerTimeZone,
        },
        cached,
      }
    },
  }
}
