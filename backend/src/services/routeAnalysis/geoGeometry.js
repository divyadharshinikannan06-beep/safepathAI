/**
 * Pure geographic & polyline geometry utilities for backend route segmentation
 * and route-corridor amenity distance matching.
 */

const EARTH_RADIUS_METERS = 6371000
const TO_RAD = Math.PI / 180

/**
 * Decodes an encoded polyline string (precision 1e5, used by OSRM geometries=polyline).
 */
export function decodeEncodedPolyline(encoded) {
  if (typeof encoded !== 'string' || !encoded) {
    return []
  }

  const points = []
  let index = 0
  let lat = 0
  let lng = 0

  while (index < encoded.length) {
    let shift = 0
    let result = 0
    let byte

    do {
      byte = encoded.charCodeAt(index) - 63
      index += 1
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20 && index < encoded.length)

    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1
    lat += deltaLat

    shift = 0
    result = 0

    do {
      byte = encoded.charCodeAt(index) - 63
      index += 1
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20 && index < encoded.length)

    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1
    lng += deltaLng

    points.push({
      lat: lat / 1e5,
      lng: lng / 1e5,
    })
  }

  return points
}

export function haversineMeters(a, b) {
  const dLat = (b.lat - a.lat) * TO_RAD
  const dLng = (b.lng - a.lng) * TO_RAD
  const lat1 = a.lat * TO_RAD
  const lat2 = b.lat * TO_RAD
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Shortest distance in meters from `point` to straight line segment [a, b].
 * Uses local equirectangular tangent projection to find the clamped nearest point t in [0, 1],
 * then computes exact Haversine distance to that point.
 */
export function pointToSegmentMeters(point, a, b) {
  const midLatRad = ((a.lat + b.lat) * 0.5) * TO_RAD
  const cosLat = Math.max(0.1, Math.cos(midLatRad))

  const ax = a.lng * cosLat
  const ay = a.lat
  const bx = b.lng * cosLat
  const by = b.lat
  const px = point.lng * cosLat
  const py = point.lat

  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) {
    return haversineMeters(point, a)
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  const nearest = {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
  }
  return haversineMeters(point, nearest)
}

/**
 * Computes combined axis-aligned bounding box buffered by `bufferMeters` across route coordinate arrays.
 */
export function computeCombinedCorridorBounds(
  coordinateLists = [],
  bufferMeters = 300,
) {
  let south = Infinity
  let west = Infinity
  let north = -Infinity
  let east = -Infinity
  let hasPoint = false

  for (const list of coordinateLists) {
    if (!Array.isArray(list)) continue
    for (const pt of list) {
      if (
        pt &&
        typeof pt.lat === 'number' &&
        typeof pt.lng === 'number' &&
        Number.isFinite(pt.lat) &&
        Number.isFinite(pt.lng)
      ) {
        south = Math.min(south, pt.lat)
        west = Math.min(west, pt.lng)
        north = Math.max(north, pt.lat)
        east = Math.max(east, pt.lng)
        hasPoint = true
      }
    }
  }

  if (!hasPoint) return null

  const centerLat = (south + north) * 0.5
  const latPad = bufferMeters / 111320
  const cosLat = Math.max(0.1, Math.cos(centerLat * TO_RAD))
  const lngPad = bufferMeters / (111320 * cosLat)

  const paddedSouth = Math.max(-90, south - latPad)
  const paddedNorth = Math.min(90, north + latPad)
  const paddedWest = Math.max(-180, west - lngPad)
  const paddedEast = Math.min(180, east + lngPad)

  const diagonalMeters = Math.round(
    haversineMeters(
      { lat: paddedSouth, lng: paddedWest },
      { lat: paddedNorth, lng: paddedEast },
    ),
  )

  return {
    south: paddedSouth,
    west: paddedWest,
    north: paddedNorth,
    east: paddedEast,
    diagonalMeters,
    center: { lat: centerLat, lng: (west + east) * 0.5 },
  }
}
