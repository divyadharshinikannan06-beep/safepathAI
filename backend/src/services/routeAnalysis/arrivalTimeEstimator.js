/**
 * Calculates estimated segment arrival / pass-through times along a route
 * using OSRM step-level durations when available, or an explicitly labelled
 * distance-proportional approximation when step durations are unavailable.
 */

function formatLocalTimestamp(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timeZone || 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date)
  } catch {
    return date.toISOString().slice(11, 16) + ' UTC'
  }
}

function buildStepCumulativeTable(steps, targetTotalDistance, fallbackTotalDuration) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return null
  }

  let rawTotalStepDist = 0
  let rawTotalStepDur = 0
  for (const step of steps) {
    rawTotalStepDist += Math.max(0, Number(step?.distanceMeters) || 0)
    rawTotalStepDur += Math.max(0, Number(step?.durationSeconds) || 0)
  }

  if (rawTotalStepDist <= 0 || rawTotalStepDur <= 0) {
    return null
  }

  const distanceScale =
    targetTotalDistance > 0 ? targetTotalDistance / rawTotalStepDist : 1
  const durationScale =
    fallbackTotalDuration > 0 ? fallbackTotalDuration / rawTotalStepDur : 1

  const intervals = []
  let cumDist = 0
  let cumDur = 0

  for (const step of steps) {
    const stepDist = Math.max(0, Number(step?.distanceMeters) || 0) * distanceScale
    const stepDur = Math.max(0, Number(step?.durationSeconds) || 0) * durationScale
    intervals.push({
      startDist: cumDist,
      endDist: cumDist + stepDist,
      startDur: cumDur,
      endDur: cumDur + stepDur,
    })
    cumDist += stepDist
    cumDur += stepDur
  }

  return {
    intervals,
    totalDistance: cumDist,
    totalDuration: cumDur,
  }
}

function interpolateStepDuration(stepTable, targetDistance) {
  if (!stepTable || stepTable.intervals.length === 0) return 0
  if (targetDistance <= 0) return 0

  for (const iv of stepTable.intervals) {
    if (targetDistance <= iv.endDist || iv === stepTable.intervals[stepTable.intervals.length - 1]) {
      const span = iv.endDist - iv.startDist
      if (span <= 0) return iv.endDur
      const ratio = Math.max(0, Math.min(1, (targetDistance - iv.startDist) / span))
      return iv.startDur + (iv.endDur - iv.startDur) * ratio
    }
  }
  return stepTable.totalDuration
}

/**
 * Attaches estimated elapsed seconds and timezone-formatted arrival timestamps
 * to every segment in a segmented route.
 */
export function estimateSegmentArrivals({
  segments,
  polylineDistanceMeters,
  totalDistanceMeters,
  totalDurationSeconds,
  steps = [],
  departureTime = new Date(),
  timeZone = 'UTC',
}) {
  const departureMs = departureTime.getTime()
  const safeDuration =
    typeof totalDurationSeconds === 'number' &&
    Number.isFinite(totalDurationSeconds) &&
    totalDurationSeconds > 0
      ? totalDurationSeconds
      : 0

  const effectiveTotalDistance =
    polylineDistanceMeters > 0
      ? polylineDistanceMeters
      : Number(totalDistanceMeters) || 0

  const stepTable = buildStepCumulativeTable(
    steps,
    effectiveTotalDistance,
    safeDuration,
  )

  const durationSource = stepTable
    ? 'OSRM_STEPS'
    : 'DISTANCE_PROPORTIONAL_APPROXIMATION'

  const durationSourceLabel = stepTable
    ? 'Estimated using OSRM turn-step durations (static road speeds, no live traffic)'
    : 'Approximated proportionally from total OSRM route duration and distance (step-level durations unavailable)'

  const enrichedSegments = segments.map((seg) => {
    const startSec = stepTable
      ? interpolateStepDuration(stepTable, seg.startDistanceMeters)
      : effectiveTotalDistance > 0
        ? (seg.startDistanceMeters / effectiveTotalDistance) * safeDuration
        : 0

    const endSec = stepTable
      ? interpolateStepDuration(stepTable, seg.endDistanceMeters)
      : effectiveTotalDistance > 0
        ? (seg.endDistanceMeters / effectiveTotalDistance) * safeDuration
        : safeDuration

    const midSec = stepTable
      ? interpolateStepDuration(stepTable, seg.midpointDistanceMeters)
      : effectiveTotalDistance > 0
        ? (seg.midpointDistanceMeters / effectiveTotalDistance) * safeDuration
        : safeDuration * 0.5

    const midpointDate = new Date(departureMs + Math.round(midSec) * 1000)
    const endDate = new Date(departureMs + Math.round(endSec) * 1000)

    return {
      ...seg,
      startElapsedSeconds: Math.round(startSec),
      endElapsedSeconds: Math.round(endSec),
      midpointElapsedSeconds: Math.round(midSec),
      estimatedMidpointIso: midpointDate.toISOString(),
      estimatedMidpointLocalLabel: formatLocalTimestamp(midpointDate, timeZone),
      estimatedEndIso: endDate.toISOString(),
    }
  })

  const arrivalTime = new Date(departureMs + Math.round(safeDuration) * 1000)

  return {
    segments: enrichedSegments,
    durationSource,
    durationSourceLabel,
    isApproximation: !stepTable,
    departureTimeIso: departureTime.toISOString(),
    departureLocalLabel: formatLocalTimestamp(departureTime, timeZone),
    arrivalTimeIso: arrivalTime.toISOString(),
    arrivalLocalLabel: formatLocalTimestamp(arrivalTime, timeZone),
  }
}
