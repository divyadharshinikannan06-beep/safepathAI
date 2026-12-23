/**
 * Generates transparent, deterministic explanations and data-limitation disclosures
 * directly from computed route timing, corridor amenities, and TAMORSI scores.
 */

function formatMinutesLabel(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '0 min'
  const mins = Math.max(1, Math.round(seconds / 60))
  return `${mins} min`
}

function formatKmLabel(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return '0 km'
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

function buildRouteReasons(
  route,
  fastestRoute,
  isSingleRoute,
  amenityDataStatus = 'OK',
) {
  const reasons = []
  const { counts, metrics, scores, isFastest, isRecommended, timing } = route

  if (isFastest) {
    reasons.push(
      `Fastest estimated OSRM route (${formatMinutesLabel(route.durationSeconds)}, ${formatKmLabel(route.distanceMeters)}).`,
    )
  } else if (metrics.extraDurationSeconds > 0) {
    reasons.push(
      `Adds +${formatMinutesLabel(metrics.extraDurationSeconds)} (+${formatKmLabel(metrics.extraDistanceMeters)}) compared with the fastest route.`,
    )
  } else {
    reasons.push(
      `Matches the fastest travel duration (${formatMinutesLabel(route.durationSeconds)}).`,
    )
  }

  if (amenityDataStatus === 'UNAVAILABLE') {
    reasons.push(
      'Corridor amenity availability is unavailable because Overpass could not be reached; missing data is not treated as zero amenities.',
    )
  } else if (amenityDataStatus === 'SKIPPED_TOO_LONG') {
    reasons.push(
      'Corridor amenity lookup was skipped because this route corridor exceeds 35 km; missing data is not treated as zero amenities.',
    )
  } else if (counts.recordedCount > 0) {
    reasons.push(
      `Passes ${counts.recordedCount} recorded OSM corridor amenities (${metrics.recordedPerKm}/km) departing ${timing.departureLocalLabel}: ${counts.openCount} expected open, ${counts.closedCount} expected closed, ${counts.unknownCount} unknown.`,
    )
  } else {
    reasons.push(
      'No mapped shops, pharmacies, hospitals, police stations, or petrol stations found within the route corridor.',
    )
  }

  if (
    isRecommended &&
    !isFastest &&
    fastestRoute &&
    fastestRoute.id !== route.id
  ) {
    const openDiff = counts.openCount - fastestRoute.counts.openCount
    const recordedDiff = counts.recordedCount - fastestRoute.counts.recordedCount
    if (openDiff > 0) {
      reasons.push(
        `Ranked #1 over fastest option: provides +${openDiff} more expected-open amenities at pass-through time for +${formatMinutesLabel(metrics.extraDurationSeconds)}.`,
      )
    } else if (recordedDiff > 0) {
      reasons.push(
        `Ranked #1 over fastest option: passes +${recordedDiff} more recorded services along the corridor with balanced distance/duration.`,
      )
    }
  } else if (isRecommended && isFastest && !isSingleRoute) {
    reasons.push(
      `Ranked #1 overall (suitability ${scores.suitabilityScore}/100) — best balance of shortest travel time and corridor amenity availability.`,
    )
  } else if (isRecommended && isSingleRoute) {
    reasons.push(
      `Only one route option returned by OSRM; corridor suitability is ${scores.suitabilityScore}/100 with ${scores.confidenceLevel.toLowerCase()} data confidence.`,
    )
  }

  return reasons
}

function buildRouteLimitations(route, amenityDataStatus) {
  const limitations = []

  if (amenityDataStatus !== 'OK') {
    limitations.push(
      'Corridor amenity data could not be retrieved from Overpass API; time-aware amenity ranking is unavailable.',
    )
  } else {
    const hoursPct = Math.round(route.counts.hoursCoverageRatio * 100)
    if (route.counts.recordedCount === 0) {
      limitations.push(
        'Zero amenities mapped inside the route corridor buffer in OpenStreetMap.',
      )
    } else if (route.counts.unknownCount > 0) {
      limitations.push(
        `${hoursPct}% of corridor amenities list valid opening_hours; ${route.counts.unknownCount} with missing or conditional schedules are shown as Unknown (not treated as closed).`,
      )
    }
  }

  if (route.isApproximation) {
    limitations.push(
      'Segment arrival times were approximated proportionally from total OSRM duration and distance because turn-step durations were unavailable.',
    )
  }

  limitations.push(
    'OSRM durations are based on OpenStreetMap road speeds and do not reflect live traffic congestion.',
  )
  limitations.push(
    'Suitability reflects mapped amenity presence and opening schedules only — not crime rates, lighting, or personal safety probability.',
  )

  return limitations
}

/**
 * Attaches deterministic `explanation` details to each route and builds a top-level
 * recommendation summary across all candidate routes.
 */
export function buildRecommendationExplanations({
  rankingResult,
  amenityDataStatus = 'OK',
  amenityError = null,
  corridorSkippedReason = null,
}) {
  const { routes, recommendationStatus, recommendedRouteId, fastestRouteId } =
    rankingResult

  const fastestRoute = routes.find((r) => r.id === fastestRouteId) || routes[0]
  const recommendedRoute =
    routes.find((r) => r.id === recommendedRouteId) || null
  const isSingleRoute = routes.length === 1

  const explainedRoutes = routes.map((route) => ({
    ...route,
    explanation: {
      reasons: buildRouteReasons(
        route,
        fastestRoute,
        isSingleRoute,
        amenityDataStatus,
      ),
      limitations: buildRouteLimitations(route, amenityDataStatus),
    },
  }))

  let headline
  let detail
  if (recommendationStatus === 'INSUFFICIENT_DATA') {
    headline = 'Insufficient corridor data for time-aware ranking'
    if (corridorSkippedReason) {
      detail = corridorSkippedReason
    } else if (amenityError) {
      detail = `${amenityError} Fastest OSRM route is highlighted for navigation only.`
    } else {
      detail =
        'Too few corridor amenities or opening_hours tags are recorded in OpenStreetMap to compare routes reliably. Showing OSRM duration and distance comparison only.'
    }
  } else if (
    recommendedRoute &&
    fastestRoute &&
    recommendedRoute.id !== fastestRoute.id
  ) {
    headline = `${recommendedRoute.description} recommended (${recommendedRoute.scores.suitabilityScore}/100 suitability)`
    detail = `Alternative to the fastest route (${fastestRoute.description}): adds +${formatMinutesLabel(recommendedRoute.metrics.extraDurationSeconds)} while covering ${recommendedRoute.counts.openCount} expected-open and ${recommendedRoute.counts.recordedCount} recorded corridor services.`
  } else if (recommendedRoute) {
    headline = `${recommendedRoute.description} is both fastest and highest ranked (${recommendedRoute.scores.suitabilityScore}/100)`
    detail = isSingleRoute
      ? `Single OSRM route evaluated with ${recommendedRoute.counts.recordedCount} corridor amenities (${recommendedRoute.counts.openCount} expected open).`
      : `Combines the fastest estimated time (${formatMinutesLabel(recommendedRoute.durationSeconds)}) with ${recommendedRoute.counts.openCount} expected-open and ${recommendedRoute.counts.recordedCount} recorded corridor services.`
  } else {
    headline = 'Route comparison ready'
    detail = 'Select a route to inspect travel metrics and corridor amenities.'
  }

  return {
    ...rankingResult,
    routes: explainedRoutes,
    recommendationSummary: {
      status: recommendationStatus,
      headline,
      detail,
      differsFromFastest:
        Boolean(recommendedRoute && fastestRoute) &&
        recommendedRoute.id !== fastestRoute.id,
    },
  }
}
