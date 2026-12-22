import { haversineMeters, pointToSegmentMeters } from './geoGeometry.js'

const TO_RAD = Math.PI / 180

function getSegmentMinDistanceMeters(point, segment) {
  const pts = segment?.points
  if (!Array.isArray(pts) || pts.length === 0) return Infinity
  if (pts.length === 1) return haversineMeters(point, pts[0])

  let best = Infinity
  for (let i = 1; i < pts.length; i += 1) {
    const d = pointToSegmentMeters(point, pts[i - 1], pts[i])
    if (d < best) {
      best = d
    }
  }
  return best
}

function buildSegmentBounds(segment, padMeters) {
  const pts = segment?.points || []
  let south = Infinity
  let west = Infinity
  let north = -Infinity
  let east = -Infinity
  for (const pt of pts) {
    south = Math.min(south, pt.lat)
    west = Math.min(west, pt.lng)
    north = Math.max(north, pt.lat)
    east = Math.max(east, pt.lng)
  }
  const midLat = (south + north) * 0.5
  const latPad = padMeters / 111320
  const cosLat = Math.max(0.1, Math.cos(midLat * TO_RAD))
  const lngPad = padMeters / (111320 * cosLat)
  return {
    south: south - latPad,
    west: west - lngPad,
    north: north + latPad,
    east: east + lngPad,
  }
}

/**
 * Matches corridor amenities against a route's segments without duplicating
 * amenities that fall near multiple overlapping segments. Each matched amenity
 * is assigned once to its closest route segment for pass-through ETA calculation.
 */
export function matchAmenitiesToRouteCorridor({
  segments,
  amenities,
  corridorRadiusMeters = 250,
}) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return {
      matchedAmenities: [],
      coveredSegmentCount: 0,
      totalSegmentCount: 0,
      segmentCoverageRatio: 0,
    }
  }

  const segmentBoxes = segments.map((seg) =>
    buildSegmentBounds(seg, corridorRadiusMeters + 50),
  )

  // De-duplicated map keyed by amenity ID -> keeps closest segment match only
  const bestMatchByAmenityId = new Map()

  for (const amenity of amenities || []) {
    const pt = amenity?.location
    if (
      !pt ||
      typeof pt.lat !== 'number' ||
      typeof pt.lng !== 'number'
    ) {
      continue
    }

    let bestSegIdx = -1
    let bestDistance = Infinity

    for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
      const box = segmentBoxes[sIdx]
      if (
        pt.lat < box.south ||
        pt.lat > box.north ||
        pt.lng < box.west ||
        pt.lng > box.east
      ) {
        continue
      }

      const dist = getSegmentMinDistanceMeters(pt, segments[sIdx])
      if (dist <= corridorRadiusMeters && dist < bestDistance) {
        bestDistance = dist
        bestSegIdx = sIdx
      }
    }

    if (bestSegIdx >= 0) {
      const existing = bestMatchByAmenityId.get(amenity.id)
      if (!existing || bestDistance < existing.distanceToRouteMeters) {
        bestMatchByAmenityId.set(amenity.id, {
          amenity,
          matchedSegmentIndex: bestSegIdx,
          distanceToRouteMeters: Math.round(bestDistance),
        })
      }
    }
  }

  const coveredSegmentIndices = new Set()
  const matchedAmenities = []
  for (const match of bestMatchByAmenityId.values()) {
    coveredSegmentIndices.add(match.matchedSegmentIndex)
    matchedAmenities.push(match)
  }

  matchedAmenities.sort((a, b) => {
    if (a.matchedSegmentIndex !== b.matchedSegmentIndex) {
      return a.matchedSegmentIndex - b.matchedSegmentIndex
    }
    return a.distanceToRouteMeters - b.distanceToRouteMeters
  })

  const totalSegmentCount = segments.length
  const coveredSegmentCount = coveredSegmentIndices.size
  const segmentCoverageRatio =
    totalSegmentCount > 0 ? coveredSegmentCount / totalSegmentCount : 0

  return {
    matchedAmenities,
    coveredSegmentCount,
    totalSegmentCount,
    segmentCoverageRatio,
  }
}
