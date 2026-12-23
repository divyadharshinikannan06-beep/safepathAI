import { badRequest } from '../../utils/errors.js'

/**
 * Shared validation and normalization utilities across OSM-compatible geocoding providers.
 */

export function validateSearchParams({ query, limit = 5, bias } = {}) {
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

  let validatedBias = null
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
    validatedBias = { lat: bias.lat, lng: bias.lng }
  }

  return { normalizedQuery, clampedLimit, bias: validatedBias }
}

export function validateReverseCoordinates({ latitude, longitude } = {}) {
  const lat = Number(latitude)
  const lng = Number(longitude)
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw badRequest(
      'INVALID_COORDINATES',
      'Valid latitude (-90..90) and longitude (-180..180) are required for reverse geocoding.',
    )
  }
  return { lat, lng }
}

export function buildShortLabelFromParts({
  name = '',
  road = '',
  houseNumber = '',
  locality = '',
  city = '',
  country = '',
  fallback = 'Selected location',
}) {
  const parts = []
  const trimmedName = String(name || '').trim()
  const trimmedRoad = String(road || '').trim()
  const trimmedHouse = String(houseNumber || '').trim()
  const trimmedLocality = String(locality || '').trim()
  const trimmedCity = String(city || '').trim()
  const trimmedCountry = String(country || '').trim()

  if (trimmedName) {
    parts.push(trimmedName)
  } else if (trimmedRoad) {
    parts.push(trimmedHouse ? `${trimmedHouse} ${trimmedRoad}` : trimmedRoad)
  }

  const isAdministrativeWard = /^(ward|zone)\s+\d+/i.test(trimmedLocality)
  if (
    trimmedLocality &&
    !isAdministrativeWard &&
    !parts.includes(trimmedLocality)
  ) {
    parts.push(trimmedLocality)
  }
  if (trimmedCity && !parts.includes(trimmedCity)) {
    parts.push(trimmedCity)
  } else if (
    isAdministrativeWard &&
    trimmedLocality &&
    !parts.includes(trimmedLocality)
  ) {
    parts.push(trimmedLocality)
  }
  if (trimmedCountry && !parts.includes(trimmedCountry)) {
    parts.push(trimmedCountry)
  }

  if (parts.length > 0) {
    return parts.slice(0, 3).join(', ')
  }

  return String(fallback || 'Selected location')
    .split(',')
    .slice(0, 3)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ')
}

/**
 * Expands canonical local OSM abbreviations (e.g. T. Nagar -> Thyagaraya Nagar)
 * cleanly without inventing fixed coordinates.
 */
export function canonicalizeOsmSearchQuery(rawQuery) {
  const trimmed = String(rawQuery || '').trim()
  const parts = trimmed.split(',')
  const primary = String(parts[0] || '').trim()
  const rest = parts.slice(1).join(',').trim()

  if (/^t\.?\s*nagar$/i.test(primary)) {
    const expandedPrimary = 'Thyagaraya Nagar'
    return {
      queryForUpstream: rest
        ? `${expandedPrimary}, ${rest}`
        : `${expandedPrimary}, Chennai`,
      expandedPrimary,
    }
  }

  return {
    queryForUpstream: trimmed,
    expandedPrimary: '',
  }
}

function normalizeNominatimBounds(rawBox) {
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

/**
 * Normalizes Nominatim / LocationIQ jsonv2 location items into SafePath's unified schema.
 */
export function normalizeNominatimStyleItem(item, providerId = 'nominatim') {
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
    id: `${providerId}-${osmType}-${osmId}`,
    placeId: item.place_id ? String(item.place_id) : `${osmType}-${osmId}`,
    provider: providerId,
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
    boundingBox: normalizeNominatimBounds(item.boundingbox),
  }
}

export function buildGeneralizedAreaLabel({
  locality = '',
  city = '',
  state = '',
  fallback = 'Public corridor',
}) {
  const parts = [locality, city, state]
    .map((part) => String(part || '').trim())
    .filter((part, index, list) => part && list.indexOf(part) === index)

  if (parts.length === 0) {
    return fallback
  }
  return parts.slice(0, 2).join(', ')
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function scoreCandidateRelevance(item, primaryTerms, queryTokens) {
  let score = 0
  const normName = normalizeMatchText(item.name)
  const normDisplay = normalizeMatchText(item.displayName)
  const normCategory = String(item.category || '').toLowerCase()
  const normType = String(item.type || '').toLowerCase()

  for (const primary of primaryTerms) {
    if (!primary) continue
    if (normName === primary) {
      score += 120
    } else if (normName.startsWith(`${primary} `) || normName.includes(primary)) {
      score += 65
    } else if (normDisplay.includes(primary)) {
      score += 25
    }
  }

  for (const token of queryTokens) {
    if (token.length < 2) continue
    if (normName.includes(token)) {
      score += 18
    } else if (normDisplay.includes(token)) {
      score += 6
    }
  }

  if (
    normCategory === 'place' ||
    normCategory === 'administrative' ||
    ['suburb', 'neighbourhood', 'quarter', 'city', 'town', 'village', 'locality'].includes(normType)
  ) {
    score += 55
  } else if (normCategory === 'boundary' && normType === 'administrative') {
    score += 48
  } else if (
    normCategory === 'railway' ||
    normCategory === 'public_transport' ||
    (normCategory === 'highway' && normType === 'bus_stop')
  ) {
    score += 20
  } else if (
    normCategory === 'office' ||
    normCategory === 'building' ||
    normCategory === 'highway' ||
    normType === 'street'
  ) {
    score -= 10
  }

  return score
}

/**
 * Deterministically promotes exact locality/suburb/landmark matches ahead of noisy
 * generic city-name matches when multiple candidates are returned by an upstream engine.
 */
export function rankNormalizedGeocodeResults(
  results,
  { originalQuery, expandedPrimary = '' } = {},
) {
  if (!Array.isArray(results) || results.length <= 1) {
    return Array.isArray(results) ? results : []
  }

  const primaryRaw = String(originalQuery || '').split(',')[0]
  const primaryNormalized = normalizeMatchText(primaryRaw)
  const expandedNormalized = normalizeMatchText(expandedPrimary)
  const primaryTerms = [primaryNormalized, expandedNormalized].filter(Boolean)

  const tokenSource = [primaryNormalized, expandedNormalized]
    .filter(Boolean)
    .join(' ')
  const queryTokens = [...new Set(tokenSource.split(' ').filter(Boolean))]

  return results
    .map((item, idx) => ({
      item,
      idx,
      score: scoreCandidateRelevance(item, primaryTerms, queryTokens),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return a.idx - b.idx
    })
    .map((entry) => entry.item)
}
