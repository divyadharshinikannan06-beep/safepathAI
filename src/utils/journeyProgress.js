export const MAX_RELIABLE_GPS_ACCURACY_METERS = 150
export const ROUTE_DEVIATION_THRESHOLD_METERS = 180
export const DELAY_BUFFER_SECONDS = 300

const EARTH_RADIUS_METERS = 6371000

export function haversineDistanceMeters(a, b) {
  if (!a || !b) return 0
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180

  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

function projectOntoSegment(pt, a, b) {
  const refLatRad = (pt.lat * Math.PI) / 180
  const metersPerDegLat = 111320
  const metersPerDegLng = Math.max(111320 * Math.cos(refLatRad), 20000)

  const ax = (a.lng - pt.lng) * metersPerDegLng
  const ay = (a.lat - pt.lat) * metersPerDegLat
  const bx = (b.lng - pt.lng) * metersPerDegLng
  const by = (b.lat - pt.lat) * metersPerDegLat

  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 0.0001) {
    return { t: 0, distanceMeters: Math.hypot(ax, ay) }
  }
  const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lenSq))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return { t, distanceMeters: Math.hypot(cx, cy) }
}

/**
 * Evaluates foreground progress along an active route polyline, plus neutral
 * route-deviation and delay indicators that ignore low-accuracy GPS jumps.
 */
export function calculateRouteProgress({
  pathPoints = [],
  totalDistanceMeters = 1000,
  totalDurationSeconds = 600,
  currentCoords = null,
  accuracyMeters = null,
  startedAtMs = Date.now(),
  nowMs = Date.now(),
}) {
  const safeDist = Math.max(1, Number(totalDistanceMeters) || 1)
  const safeDur = Math.max(60, Number(totalDurationSeconds) || 60)
  const elapsedSeconds = Math.max(0, (nowMs - startedAtMs) / 1000)

  const inaccurateGps =
    typeof accuracyMeters === 'number' &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters > MAX_RELIABLE_GPS_ACCURACY_METERS

  if (!currentCoords || pathPoints.length < 2) {
    const remainingDurationSeconds = Math.max(
      0,
      Math.round(safeDur - elapsedSeconds),
    )
    const isDelayed = elapsedSeconds > safeDur + 180
    return {
      progressPercent: 0,
      remainingDistanceMeters: Math.round(safeDist),
      remainingDurationSeconds,
      estimatedArrivalIso: new Date(
        nowMs + remainingDurationSeconds * 1000,
      ).toISOString(),
      deviationMeters: null,
      isDeviated: false,
      isDelayed,
      inaccurateGps,
    }
  }

  let totalPathLen = 0
  const segLengths = []
  for (let i = 0; i < pathPoints.length - 1; i += 1) {
    const segLen = haversineDistanceMeters(pathPoints[i], pathPoints[i + 1])
    segLengths.push(segLen)
    totalPathLen += segLen
  }

  let bestDistance = Infinity
  let bestCoveredLen = 0
  let cumulative = 0

  for (let i = 0; i < pathPoints.length - 1; i += 1) {
    const segLen = segLengths[i]
    const proj = projectOntoSegment(
      currentCoords,
      pathPoints[i],
      pathPoints[i + 1],
    )
    if (proj.distanceMeters < bestDistance) {
      bestDistance = proj.distanceMeters
      bestCoveredLen = cumulative + segLen * proj.t
    }
    cumulative += segLen
  }

  const ratio =
    totalPathLen > 0 ? Math.min(1, Math.max(0, bestCoveredLen / totalPathLen)) : 0
  const progressPercent = Math.round(ratio * 100)
  const remainingDistanceMeters = Math.round(safeDist * (1 - ratio))
  const remainingDurationSeconds = Math.round(safeDur * (1 - ratio))
  const deviationMeters = Math.round(bestDistance)

  // Suppress false deviation advisories when GPS accuracy circle is too coarse
  const isDeviated =
    !inaccurateGps && deviationMeters > ROUTE_DEVIATION_THRESHOLD_METERS

  const expectedElapsedAtPoint = safeDur * ratio
  const isDelayed =
    ratio < 0.92 &&
    (elapsedSeconds > expectedElapsedAtPoint + DELAY_BUFFER_SECONDS ||
      elapsedSeconds > safeDur + 180)

  return {
    progressPercent,
    remainingDistanceMeters,
    remainingDurationSeconds,
    estimatedArrivalIso: new Date(
      nowMs + remainingDurationSeconds * 1000,
    ).toISOString(),
    deviationMeters,
    isDeviated,
    isDelayed,
    inaccurateGps,
  }
}

export function getJourneyStatusMeta(status) {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'Active Journey',
        badgeClass: 'border-[#B6D0BE] bg-[#DCE9DF] text-[#263B35]',
        tone: 'active',
      }
    case 'CHECK_IN_DUE':
      return {
        label: 'Check-in Due',
        badgeClass: 'border-[#D9CCE8] bg-[#E8E1F4] text-[#45345B]',
        tone: 'due',
      }
    case 'CHECK_IN_MISSED':
      return {
        label: 'Check-in Missed (Reminder)',
        badgeClass: 'border-[#E6C7BA] bg-[#F6DDD2] text-[#6B3F30]',
        tone: 'missed',
      }
    case 'COMPLETED':
      return {
        label: 'Completed',
        badgeClass: 'border-[#B6D0BE] bg-[#EDF5EF] text-[#2B473C]',
        tone: 'done',
      }
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        badgeClass: 'border-[#D8D6D0] bg-[#EFECE6] text-[#5D6661]',
        tone: 'cancelled',
      }
    case 'NOT_STARTED':
    default:
      return {
        label: 'Not Started',
        badgeClass: 'border-[#D5D8D3] bg-[#FAF9F6] text-[#35443E]',
        tone: 'idle',
      }
  }
}

export function formatCheckInCountdown(nextCheckInIso, nowMs = Date.now()) {
  if (!nextCheckInIso) return 'Unavailable'
  const diffSec = Math.round((new Date(nextCheckInIso).getTime() - nowMs) / 1000)
  if (!Number.isFinite(diffSec)) return 'Unavailable'
  if (diffSec <= 0) {
    const overdueMin = Math.floor(Math.abs(diffSec) / 60)
    return overdueMin > 0 ? `Overdue by ${overdueMin} min` : 'Due now'
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return mins > 0
    ? `${mins}m ${String(secs).padStart(2, '0')}s`
    : `${secs}s`
}
