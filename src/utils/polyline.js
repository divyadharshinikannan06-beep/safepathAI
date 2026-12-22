/**
 * Decodes a Google Encoded Polyline string into `{ lat, lng }` coordinates
 * using the standard Polyline Encoding Algorithm (1e5 precision).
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

export function formatDistance(distanceMeters) {
  if (typeof distanceMeters !== 'number' || !Number.isFinite(distanceMeters)) {
    return 'Distance unavailable'
  }
  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`
  }
  const km = distanceMeters / 1000
  return `${km >= 100 ? Math.round(km) : km.toFixed(1)} km`
}

export function formatDuration(durationSeconds) {
  if (
    typeof durationSeconds !== 'number' ||
    !Number.isFinite(durationSeconds)
  ) {
    return 'Duration unavailable'
  }
  const totalMinutes = Math.max(1, Math.round(durationSeconds / 60))
  if (totalMinutes < 60) {
    return `${totalMinutes} min`
  }
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`
}

export function computeCombinedBounds(routes = [], extraPoints = []) {
  let south = Infinity
  let west = Infinity
  let north = -Infinity
  let east = -Infinity
  let hasPoint = false

  for (const route of routes) {
    if (route?.viewport) {
      const { south: s, west: w, north: n, east: e } = route.viewport
      if (
        Number.isFinite(s) &&
        Number.isFinite(w) &&
        Number.isFinite(n) &&
        Number.isFinite(e)
      ) {
        south = Math.min(south, s)
        west = Math.min(west, w)
        north = Math.max(north, n)
        east = Math.max(east, e)
        hasPoint = true
      }
    }

    const path = route?.decodedPath || decodeEncodedPolyline(route?.encodedPolyline)
    for (const pt of path) {
      if (Number.isFinite(pt.lat) && Number.isFinite(pt.lng)) {
        south = Math.min(south, pt.lat)
        west = Math.min(west, pt.lng)
        north = Math.max(north, pt.lat)
        east = Math.max(east, pt.lng)
        hasPoint = true
      }
    }
  }

  for (const pt of extraPoints) {
    if (pt && Number.isFinite(pt.lat) && Number.isFinite(pt.lng)) {
      south = Math.min(south, pt.lat)
      west = Math.min(west, pt.lng)
      north = Math.max(north, pt.lat)
      east = Math.max(east, pt.lng)
      hasPoint = true
    }
  }

  return hasPoint ? { south, west, north, east } : null
}
