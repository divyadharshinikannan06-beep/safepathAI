export const TRAVEL_STORAGE_KEY = 'safepath_active_travel_context_v1'
export const COMPANION_STORAGE_KEY = 'safepath_companion_chat_v1'

export const EMPTY_TRAVEL_SNAPSHOT = {
  originLabel: '',
  originIsCurrentLocation: false,
  destinationLabel: '',
  travelMode: 'DRIVE',
  departureMode: 'NOW',
  routes: [],
  selectedRouteId: null,
  routeAnalysisMeta: null,
  trafficNotice: '',
  nearbyPlaces: [],
  placesSummary: null,
  selectedCategories: [],
  exploreAdvisories: null,
  updatedAt: null,
}

/**
 * Privacy-scrubbed travel summary sent to Companion API only when the user opts in.
 * Masks GPS indicators and omits raw personal coordinates.
 */
export function buildSafeCompanionContext(snapshot = EMPTY_TRAVEL_SNAPSHOT) {
  const routes = Array.isArray(snapshot?.routes) ? snapshot.routes : []
  const selectedRoute =
    routes.find((r) => r.id === snapshot.selectedRouteId) || routes[0] || null

  const safeOriginLabel = snapshot?.originIsCurrentLocation
    ? 'User GPS starting location (exact coordinates withheld for privacy)'
    : String(snapshot?.originLabel || '').slice(0, 120)

  const summarizeRoute = (route) => {
    if (!route) return null
    const metrics = route.metrics || {}
    const counts = route.counts || {}
    const scores = route.scores || {}
    const explanation = route.explanation || {}
    const amenities = Array.isArray(route.corridorAmenities)
      ? route.corridorAmenities
      : []

    return {
      id: route.id,
      label: route.description || route.label || route.summary || 'Route option',
      distanceMeters: route.distanceMeters ?? metrics.distanceMeters ?? null,
      durationSeconds: route.durationSeconds ?? metrics.durationSeconds ?? null,
      extraDurationSeconds:
        route.extraDurationSeconds ?? metrics.extraDurationSeconds ?? 0,
      durationSourceLabel: route.durationSourceLabel || null,
      isFastest: Boolean(route.isFastest),
      isRecommended: Boolean(route.isRecommended),
      suitabilityScore: scores.suitabilityScore ?? null,
      confidenceLevel: scores.confidenceLevel || null,
      counts: {
        totalAmenities:
          counts.recordedCount ?? counts.totalAmenities ?? amenities.length,
        expectedOpen: counts.openCount ?? counts.expectedOpen ?? 0,
        expectedClosed: counts.closedCount ?? counts.expectedClosed ?? 0,
        unknownHours: counts.unknownCount ?? counts.unknownHours ?? 0,
        hoursCoverageRatio: counts.hoursCoverageRatio ?? 0,
      },
      reasons: Array.isArray(explanation.reasons)
        ? explanation.reasons.slice(0, 5)
        : [],
      limitations: Array.isArray(explanation.limitations)
        ? explanation.limitations.slice(0, 5)
        : [],
      corridorAmenitiesSample: amenities.slice(0, 12).map((item) => ({
        name: item.name,
        categoryLabel: item.categoryLabel,
        openingStatus: item.openingStatus,
        openingLabel: item.openingLabel,
        estimatedPassLocalLabel: item.estimatedPassLocalLabel || null,
        distanceToRouteMeters: item.distanceToRouteMeters ?? null,
      })),
    }
  }

  const nearbyList = Array.isArray(snapshot?.nearbyPlaces)
    ? snapshot.nearbyPlaces
    : []
  const advisories = snapshot?.exploreAdvisories || null
  const j = snapshot?.activeJourneySummary || null

  return {
    hasRouteData: Boolean(selectedRoute),
    originLabel: safeOriginLabel,
    destinationLabel: String(snapshot?.destinationLabel || '').slice(0, 120),
    travelMode: snapshot?.travelMode || 'DRIVE',
    departureLocalLabel:
      snapshot?.routeAnalysisMeta?.departureLocalLabel || null,
    timeZone: snapshot?.routeAnalysisMeta?.timeZone || 'Asia/Kolkata',
    recommendationStatus:
      snapshot?.routeAnalysisMeta?.recommendationStatus || null,
    recommendationHeadline:
      snapshot?.routeAnalysisMeta?.recommendationSummary?.headline || null,
    recommendationDetail:
      snapshot?.routeAnalysisMeta?.recommendationSummary?.detail || null,
    trafficNotice: snapshot?.trafficNotice || null,
    selectedRoute: summarizeRoute(selectedRoute),
    alternativeRoutesCount: routes.length,
    alternativeRoutes: routes.slice(0, 3).map(summarizeRoute),
    activeJourneySummary: j
      ? {
          status: j.status,
          destinationLabel: String(j.destinationLabel || '').slice(0, 120),
          originLabel: String(j.originLabel || '').slice(0, 120),
          checkInIntervalMinutes: j.checkInIntervalMinutes,
          nextCheckInAt: j.nextCheckInAt || null,
          progressPercent: j.progressPercent ?? 0,
          remainingDistanceMeters: j.remainingDistanceMeters ?? null,
          remainingDurationSeconds: j.remainingDurationSeconds ?? null,
          estimatedArrivalAt: j.estimatedArrivalAt || null,
          isDeviated: Boolean(j.isDeviated),
          isDelayed: Boolean(j.isDelayed),
          inaccurateGps: Boolean(j.inaccurateGps),
          gpsStatus: j.gpsStatus || 'idle',
        }
      : null,
    nearbyServices: {
      selectedCategories: Array.isArray(snapshot?.selectedCategories)
        ? snapshot.selectedCategories
        : [],
      totalCount: nearbyList.length,
      openCount: nearbyList.filter((p) => p.openingStatus === 'OPEN').length,
      closedCount: nearbyList.filter((p) => p.openingStatus === 'CLOSED')
        .length,
      unknownCount: nearbyList.filter(
        (p) => !p.openingStatus || p.openingStatus === 'UNKNOWN',
      ).length,
      sampleNames: nearbyList.slice(0, 8).map((p) => ({
        name: p.name,
        categoryLabel: p.categoryLabel,
        openingStatus: p.openingStatus,
        openingLabel: p.openingLabel,
      })),
    },
    advisories: advisories
      ? {
          verifiedActive: (advisories.verifiedActive || [])
            .slice(0, 8)
            .map((a) => ({
              categoryLabel: a.categoryLabel,
              areaLabel: a.areaLabel,
              freshnessLabel: a.freshnessLabel,
              description: a.description,
              generalizationRadiusMeters:
                a.generalizationRadiusMeters || 350,
            })),
          unverifiedPendingCount: advisories.unverifiedActive?.length || 0,
          outdatedOrExpiredCount: advisories.outdatedOrExpiredCount || 0,
        }
      : null,
    updatedAt: snapshot?.updatedAt || null,
  }
}
