/**
 * SafePath Time-Aware Multi-Objective Route Suitability Index (TAMORSI v1).
 *
 * Ranks candidate routes transparently using weighted normalized travel and
 * time-aware corridor service criteria, while keeping Data Confidence separate
 * and triggering INSUFFICIENT_DATA whenever OSM evidence is too sparse.
 */

export const ALGORITHM_NAME =
  'SafePath Time-Aware Multi-Objective Route Suitability Index (TAMORSI v1)'

export const DEFAULT_RANKING_WEIGHTS = Object.freeze({
  duration: 0.30,
  distance: 0.15,
  serviceDensity: 0.20,
  openAmenities: 0.25,
  dataCompleteness: 0.10,
})

function clamp01(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

export function normalizeRankingWeights(customWeights = {}) {
  const merged = {
    duration: Number(customWeights.duration ?? DEFAULT_RANKING_WEIGHTS.duration),
    distance: Number(customWeights.distance ?? DEFAULT_RANKING_WEIGHTS.distance),
    serviceDensity: Number(
      customWeights.serviceDensity ?? DEFAULT_RANKING_WEIGHTS.serviceDensity,
    ),
    openAmenities: Number(
      customWeights.openAmenities ?? DEFAULT_RANKING_WEIGHTS.openAmenities,
    ),
    dataCompleteness: Number(
      customWeights.dataCompleteness ?? DEFAULT_RANKING_WEIGHTS.dataCompleteness,
    ),
  }

  for (const key of Object.keys(merged)) {
    if (!Number.isFinite(merged[key]) || merged[key] < 0) {
      merged[key] = DEFAULT_RANKING_WEIGHTS[key]
    }
  }

  const sum = Object.values(merged).reduce((acc, w) => acc + w, 0)
  if (sum <= 0) {
    return { ...DEFAULT_RANKING_WEIGHTS }
  }

  return Object.fromEntries(
    Object.entries(merged).map(([key, val]) => [key, val / sum]),
  )
}

function classifyConfidenceLevel(confidenceScore) {
  if (confidenceScore >= 70) return 'HIGH'
  if (confidenceScore >= 45) return 'MODERATE'
  if (confidenceScore >= 25) return 'LOW'
  return 'INSUFFICIENT'
}

/**
 * Computes transparent multi-objective scores and separate data confidence
 * for all candidate routes. Returns recommendation eligibility status honestly.
 */
export function rankCandidateRoutes({
  analyzedRoutes,
  amenityDataStatus = 'OK',
  weights: customWeights,
}) {
  const weights = normalizeRankingWeights(customWeights)

  const durations = analyzedRoutes
    .map((r) => r.durationSeconds)
    .filter((v) => typeof v === 'number' && v > 0)
  const distances = analyzedRoutes
    .map((r) => r.distanceMeters)
    .filter((v) => typeof v === 'number' && v > 0)

  const minDurationSeconds =
    durations.length > 0 ? Math.min(...durations) : 0
  const minDistanceMeters =
    distances.length > 0 ? Math.min(...distances) : 0

  const routeDerived = analyzedRoutes.map((route) => {
    const lengthKm = Math.max(0.5, (Number(route.distanceMeters) || 0) / 1000)
    const recordedPerKm = route.counts.recordedCount / lengthKm
    const openPerKm = route.counts.openCount / lengthKm
    return {
      route,
      lengthKm,
      recordedPerKm,
      openPerKm,
    }
  })

  const maxRecordedDensity = Math.max(
    4,
    ...routeDerived.map((d) => d.recordedPerKm),
  )
  const maxOpenDensity = Math.max(2, ...routeDerived.map((d) => d.openPerKm))

  let totalRecordedAllRoutes = 0
  let totalKnownHoursAllRoutes = 0
  let maxConfidenceAllRoutes = 0

  const scoredRoutes = routeDerived.map(
    ({ route, lengthKm, recordedPerKm, openPerKm }) => {
      totalRecordedAllRoutes += route.counts.recordedCount
      totalKnownHoursAllRoutes += route.counts.knownHoursCount

      const durationScore =
        minDurationSeconds > 0 && route.durationSeconds > 0
          ? clamp01(minDurationSeconds / route.durationSeconds)
          : 1

      const distanceScore =
        minDistanceMeters > 0 && route.distanceMeters > 0
          ? clamp01(minDistanceMeters / route.distanceMeters)
          : 1

      const serviceDensityScore = clamp01(recordedPerKm / maxRecordedDensity)

      // Never treat Unknown opening hours as closed:
      // - If known hours exist, open share uses known denominator (open + closed).
      // - If 0 known hours exist, share defaults to neutral 0.5 while openPerKm stays 0.
      const openShareAmongKnown =
        route.counts.knownHoursCount > 0
          ? route.counts.openCount / route.counts.knownHoursCount
          : 0.5

      const openAmenityScore = clamp01(
        0.6 * clamp01(openPerKm / maxOpenDensity) + 0.4 * openShareAmongKnown,
      )

      const hoursCoverage = route.counts.hoursCoverageRatio
      const segmentCoverage = route.corridorCoverage.segmentCoverageRatio
      const completenessScore = clamp01(
        0.5 * hoursCoverage + 0.5 * segmentCoverage,
      )

      const durationFidelity =
        route.durationSource === 'OSRM_STEPS' ? 1.0 : 0.7

      const weightedSuitability =
        weights.duration * durationScore +
        weights.distance * distanceScore +
        weights.serviceDensity * serviceDensityScore +
        weights.openAmenities * openAmenityScore +
        weights.dataCompleteness * completenessScore

      const suitabilityScore =
        amenityDataStatus === 'OK' ? Math.round(weightedSuitability * 100) : null

      const confidenceScore =
        amenityDataStatus === 'OK'
          ? Math.round(
              (0.45 * hoursCoverage +
                0.35 * segmentCoverage +
                0.20 * durationFidelity) *
                100,
            )
          : 0

      if (confidenceScore > maxConfidenceAllRoutes) {
        maxConfidenceAllRoutes = confidenceScore
      }

      const extraDurationSeconds =
        minDurationSeconds > 0 && typeof route.durationSeconds === 'number'
          ? Math.max(0, route.durationSeconds - minDurationSeconds)
          : 0

      const extraDistanceMeters =
        minDistanceMeters > 0 && typeof route.distanceMeters === 'number'
          ? Math.max(0, route.distanceMeters - minDistanceMeters)
          : 0

      return {
        ...route,
        metrics: {
          lengthKm: Number(lengthKm.toFixed(2)),
          recordedPerKm: Number(recordedPerKm.toFixed(2)),
          openPerKm: Number(openPerKm.toFixed(2)),
          extraDurationSeconds,
          extraDistanceMeters,
        },
        scores: {
          suitabilityScore,
          confidenceScore,
          confidenceLevel: classifyConfidenceLevel(confidenceScore),
          breakdown: {
            durationScore: Math.round(durationScore * 100),
            distanceScore: Math.round(distanceScore * 100),
            serviceDensityScore: Math.round(serviceDensityScore * 100),
            openAmenityScore: Math.round(openAmenityScore * 100),
            completenessScore: Math.round(completenessScore * 100),
          },
        },
        isRecommended: false,
      }
    },
  )

  const insufficientEvidence =
    amenityDataStatus !== 'OK' ||
    totalRecordedAllRoutes === 0 ||
    (totalRecordedAllRoutes < 2 && totalKnownHoursAllRoutes === 0) ||
    maxConfidenceAllRoutes < 25

  if (insufficientEvidence) {
    return {
      algorithmName: ALGORITHM_NAME,
      weights,
      recommendationStatus: 'INSUFFICIENT_DATA',
      recommendedRouteId: null,
      fastestRouteId:
        scoredRoutes.find((r) => r.isFastest)?.id || scoredRoutes[0]?.id || null,
      routes: scoredRoutes,
    }
  }

  // Sort copy to identify top-ranked multi-objective suitability route cleanly
  const rankedOrder = [...scoredRoutes].sort((a, b) => {
    if ((b.scores.suitabilityScore ?? 0) !== (a.scores.suitabilityScore ?? 0)) {
      return (b.scores.suitabilityScore ?? 0) - (a.scores.suitabilityScore ?? 0)
    }
    if ((a.durationSeconds ?? Infinity) !== (b.durationSeconds ?? Infinity)) {
      return (a.durationSeconds ?? Infinity) - (b.durationSeconds ?? Infinity)
    }
    return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
  })

  const recommendedId = rankedOrder[0]?.id || null
  const fastestRoute = scoredRoutes.find((r) => r.isFastest) || scoredRoutes[0]

  const finalRoutes = scoredRoutes.map((route) => ({
    ...route,
    isRecommended: route.id === recommendedId,
  }))

  return {
    algorithmName: ALGORITHM_NAME,
    weights,
    recommendationStatus: 'RECOMMENDED',
    recommendedRouteId: recommendedId,
    fastestRouteId: fastestRoute?.id || null,
    routes: finalRoutes,
  }
}
