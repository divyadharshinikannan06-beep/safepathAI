import { decodeEncodedPolyline, haversineMeters } from './geoGeometry.js'

const DEFAULT_TARGET_SEGMENT_METERS = 500

function interpolatePoint(a, b, fraction) {
  return {
    lat: a.lat + (b.lat - a.lat) * fraction,
    lng: a.lng + (b.lng - a.lng) * fraction,
  }
}

function densifyPolyline(rawPoints, maxStepMeters) {
  if (rawPoints.length <= 1) return rawPoints
  const dense = [rawPoints[0]]

  for (let i = 1; i < rawPoints.length; i += 1) {
    const prev = rawPoints[i - 1]
    const next = rawPoints[i]
    const span = haversineMeters(prev, next)
    if (span > maxStepMeters && maxStepMeters > 0) {
      const subdivisions = Math.ceil(span / maxStepMeters)
      for (let step = 1; step < subdivisions; step += 1) {
        dense.push(interpolatePoint(prev, next, step / subdivisions))
      }
    }
    dense.push(next)
  }

  return dense
}

/**
 * Decodes an OSRM route polyline and partitions it into manageable spatial segments
 * (~targetSegmentLengthMeters each) with cumulative & midpoint distance metadata.
 */
export function segmentRoute({
  encodedPolyline,
  targetSegmentLengthMeters = DEFAULT_TARGET_SEGMENT_METERS,
} = {}) {
  const rawPoints = decodeEncodedPolyline(encodedPolyline)
  if (rawPoints.length < 2) {
    return {
      decodedPoints: rawPoints,
      segments: [],
      polylineDistanceMeters: 0,
    }
  }

  const maxStepMeters = Math.max(100, Math.min(250, targetSegmentLengthMeters * 0.5))
  const points = densifyPolyline(rawPoints, maxStepMeters)

  const segments = []
  let currentPoints = [points[0]]
  let currentLength = 0
  let cumulativeStart = 0

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]
    const next = points[i]
    const edgeMeters = haversineMeters(prev, next)
    currentPoints.push(next)
    currentLength += edgeMeters

    const isLastPoint = i === points.length - 1
    if (currentLength >= targetSegmentLengthMeters || isLastPoint) {
      // Merge tiny (<100m) final remainder into the preceding segment when available
      if (isLastPoint && currentLength < 100 && segments.length > 0) {
        const lastSeg = segments[segments.length - 1]
        const mergedPoints = [...lastSeg.points, ...currentPoints.slice(1)]
        const mergedDistance = lastSeg.distanceMeters + currentLength
        const mergedEnd = lastSeg.startDistanceMeters + mergedDistance
        const midCoord =
          mergedPoints[Math.floor((mergedPoints.length - 1) / 2)] || next

        segments[segments.length - 1] = {
          ...lastSeg,
          points: mergedPoints,
          endCoord: next,
          midpointCoord: midCoord,
          distanceMeters: Math.round(mergedDistance),
          endDistanceMeters: Math.round(mergedEnd),
          midpointDistanceMeters: Math.round(
            (lastSeg.startDistanceMeters + mergedEnd) * 0.5,
          ),
        }
      } else {
        const endDist = cumulativeStart + currentLength
        const midCoord =
          currentPoints[Math.floor((currentPoints.length - 1) / 2)] || next

        segments.push({
          index: segments.length,
          points: currentPoints,
          startCoord: currentPoints[0],
          endCoord: next,
          midpointCoord: midCoord,
          distanceMeters: Math.round(currentLength),
          startDistanceMeters: Math.round(cumulativeStart),
          endDistanceMeters: Math.round(endDist),
          midpointDistanceMeters: Math.round((cumulativeStart + endDist) * 0.5),
        })
      }

      cumulativeStart += currentLength
      currentPoints = [next]
      currentLength = 0
    }
  }

  return {
    decodedPoints: points,
    segments,
    polylineDistanceMeters: Math.round(cumulativeStart),
  }
}
