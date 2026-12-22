import { badRequest } from '../../utils/errors.js'
import { createTtlCache } from '../osmHttpClient.js'
import { resolveCoordinateTimeZone } from '../overpassService.js'
import { estimateSegmentArrivals } from './arrivalTimeEstimator.js'
import { matchAmenitiesToRouteCorridor } from './corridorMatcher.js'
import { computeCombinedCorridorBounds } from './geoGeometry.js'
import { buildRecommendationExplanations } from './recommendationExplainer.js'
import {
  DEFAULT_RANKING_WEIGHTS,
  normalizeRankingWeights,
  rankCandidateRoutes,
} from './routeRanker.js'
import { segmentRoute } from './routeSegmentation.js'
import { evaluateCorridorAmenitiesAtArrival } from './timeAwareEvaluator.js'

const MAX_CORRIDOR_DIAGONAL_METERS = 35_000
const MAX_ROUTE_DISTANCE_METERS = 40_000
const MAX_DEPARTURE_OFFSET_DAYS = 365

function parseDepartureDate(rawDepartureTime, nowProvider) {
  if (
    rawDepartureTime === undefined ||
    rawDepartureTime === null ||
    rawDepartureTime === ''
  ) {
    return {
      departureDate: nowProvider(),
      departureMode: 'NOW',
    }
  }

  const parsed = new Date(rawDepartureTime)
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest(
      'INVALID_DEPARTURE_TIME',
      'Departure time must be a valid ISO date/time string.',
    )
  }

  const nowMs = nowProvider().getTime()
  const maxOffsetMs = MAX_DEPARTURE_OFFSET_DAYS * 24 * 60 * 60 * 1000
  if (Math.abs(parsed.getTime() - nowMs) > maxOffsetMs) {
    throw badRequest(
      'INVALID_DEPARTURE_TIME',
      `Departure time must be within ${MAX_DEPARTURE_OFFSET_DAYS} days of the current date.`,
    )
  }

  return {
    departureDate: parsed,
    departureMode: 'SCHEDULED',
  }
}

function formatCorridorTimeLabel(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timeZone || 'UTC',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

/**
 * Orchestrates Phase 6 Time-Aware & Explainable Route Recommendation:
 * OSRM routes (with step durations) -> bounded single Overpass corridor query ->
 * spatial segmentation -> ETA calculation -> de-duplicated matching ->
 * timezone-aware opening_hours evaluation -> TAMORSI v1 ranking -> explanation.
 */
export function createRouteAnalysisService({
  osrmService,
  overpassService,
  defaultWeights = DEFAULT_RANKING_WEIGHTS,
  cacheTtlMs = 3 * 60 * 1000,
  nowProvider = () => new Date(),
}) {
  const analysisCache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 100,
    nowProvider: () => nowProvider().getTime(),
  })

  return {
    async analyzeRoutes({
      origin,
      destination,
      travelMode = 'DRIVE',
      departureTime,
      corridorRadiusMeters = 250,
      weights,
      signal,
    }) {
      const { departureDate, departureMode } = parseDepartureDate(
        departureTime,
        nowProvider,
      )

      const radius = Number(corridorRadiusMeters)
      if (!Number.isFinite(radius) || radius < 100 || radius > 500) {
        throw badRequest(
          'INVALID_CORRIDOR_RADIUS',
          'Route corridor radius must be between 100 and 500 meters.',
        )
      }

      const resolvedWeights = normalizeRankingWeights(weights || defaultWeights)

      const routeResult = await osrmService.computeRoutes({
        origin,
        destination,
        travelMode,
        includeSteps: true,
        signal,
      })

      if (signal?.aborted) {
        throw badRequest('REQUEST_CANCELLED', 'Route analysis request was cancelled.')
      }

      const originCoord = routeResult.resolvedOrigin
      const destCoord = routeResult.resolvedDestination
      const departureMinuteBucket = Math.floor(departureDate.getTime() / 60000)

      const cacheKey = [
        routeResult.travelMode,
        originCoord.lat.toFixed(5),
        originCoord.lng.toFixed(5),
        destCoord.lat.toFixed(5),
        destCoord.lng.toFixed(5),
        departureMinuteBucket,
        Math.round(radius),
        Object.values(resolvedWeights)
          .map((w) => w.toFixed(2))
          .join(','),
      ].join('::')

      const cachedAnalysis = analysisCache.get(cacheKey)
      if (cachedAnalysis) {
        return {
          ...cachedAnalysis,
          departureMode,
          cached: true,
        }
      }

      const corridorTimeZone =
        resolveCoordinateTimeZone(originCoord.lat, originCoord.lng) ||
        resolveCoordinateTimeZone(destCoord.lat, destCoord.lng) ||
        'UTC'

      // 1. Decode OSRM geometry & partition each route into segments
      const segmentedList = routeResult.routes.map((route) => {
        const segInfo = segmentRoute({
          encodedPolyline: route.encodedPolyline,
          targetSegmentLengthMeters: 500,
        })
        const arrivalInfo = estimateSegmentArrivals({
          segments: segInfo.segments,
          polylineDistanceMeters: segInfo.polylineDistanceMeters,
          totalDistanceMeters: route.distanceMeters,
          totalDurationSeconds: route.durationSeconds,
          steps: route.steps || [],
          departureTime: departureDate,
          timeZone: corridorTimeZone,
        })
        return {
          route,
          decodedPoints: segInfo.decodedPoints,
          arrivalInfo,
        }
      })

      // 2. Single bounded corridor Overpass query across all candidate routes
      const combinedBounds = computeCombinedCorridorBounds(
        segmentedList.map((entry) => entry.decodedPoints),
        radius + 50,
      )
      const longestRouteMeters = Math.max(
        0,
        ...routeResult.routes.map((r) => Number(r.distanceMeters) || 0),
      )

      let amenityDataStatus = 'OK'
      let amenityError = null
      let corridorSkippedReason = null
      let amenityProviderHost = null
      let amenities = []

      if (
        !combinedBounds ||
        combinedBounds.diagonalMeters > MAX_CORRIDOR_DIAGONAL_METERS ||
        longestRouteMeters > MAX_ROUTE_DISTANCE_METERS
      ) {
        amenityDataStatus = 'SKIPPED_TOO_LONG'
        corridorSkippedReason =
          'Route corridor exceeds 35 km; bounded OpenStreetMap amenity scoring is limited to urban/regional corridors to protect public Overpass servers.'
      } else {
        try {
          const bboxRes = await overpassService.searchBoundingBoxAmenities({
            bbox: combinedBounds,
            maxPerBlock: 150,
            signal,
          })
          amenities = bboxRes.items || []
          amenityProviderHost = bboxRes.providerHost || null
        } catch (error) {
          if (error?.code === 'REQUEST_CANCELLED') {
            throw error
          }
          amenityDataStatus = 'UNAVAILABLE'
          amenityError =
            error?.message ||
            'Overpass API could not be reached for corridor amenity analysis.'
        }
      }

      // 3. Match amenities per route corridor without duplicate segment double-counting
      //    and evaluate each matched shop's opening_hours at estimated pass-through time
      const analyzedRoutes = segmentedList.map(({ route, arrivalInfo }) => {
        const corridorMatch = matchAmenitiesToRouteCorridor({
          segments: arrivalInfo.segments,
          amenities,
          corridorRadiusMeters: radius,
        })

        const evaluated = evaluateCorridorAmenitiesAtArrival({
          matchedAmenities: corridorMatch.matchedAmenities,
          segments: arrivalInfo.segments,
          corridorTimeZone,
        })

        return {
          id: route.id,
          description: route.description,
          distanceMeters: route.distanceMeters,
          durationSeconds: route.durationSeconds,
          encodedPolyline: route.encodedPolyline,
          trafficAware: false,
          warnings: route.warnings || [],
          isFastest: route.isFastest,
          durationSource: arrivalInfo.durationSource,
          durationSourceLabel: arrivalInfo.durationSourceLabel,
          isApproximation: arrivalInfo.isApproximation,
          timing: {
            timeZone: corridorTimeZone,
            departureTimeIso: arrivalInfo.departureTimeIso,
            departureLocalLabel: formatCorridorTimeLabel(
              departureDate,
              corridorTimeZone,
            ),
            arrivalTimeIso: arrivalInfo.arrivalTimeIso,
            arrivalLocalLabel: arrivalInfo.arrivalLocalLabel,
          },
          segmentSummary: {
            totalSegments: corridorMatch.totalSegmentCount,
            coveredSegments: corridorMatch.coveredSegmentCount,
            targetSegmentLengthMeters: 500,
          },
          corridorCoverage: {
            corridorRadiusMeters: Math.round(radius),
            coveredSegmentCount: corridorMatch.coveredSegmentCount,
            totalSegmentCount: corridorMatch.totalSegmentCount,
            segmentCoverageRatio: Number(
              corridorMatch.segmentCoverageRatio.toFixed(3),
            ),
          },
          counts: evaluated.counts,
          corridorAmenities: evaluated.evaluatedAmenities,
          segments: arrivalInfo.segments.map((seg) => ({
            index: seg.index,
            distanceMeters: seg.distanceMeters,
            midpointElapsedSeconds: seg.midpointElapsedSeconds,
            estimatedMidpointIso: seg.estimatedMidpointIso,
            estimatedMidpointLocalLabel: seg.estimatedMidpointLocalLabel,
          })),
        }
      })

      // 4. Multi-objective TAMORSI v1 ranking + deterministic explanation
      const rankingResult = rankCandidateRoutes({
        analyzedRoutes,
        amenityDataStatus,
        weights: resolvedWeights,
      })

      const explainedResult = buildRecommendationExplanations({
        rankingResult,
        amenityDataStatus,
        amenityError,
        corridorSkippedReason,
      })

      const response = {
        provider: 'openstreetmap',
        attribution:
          'Routing via OSRM · Amenities via Overpass API · Map data © OpenStreetMap contributors',
        travelMode: routeResult.travelMode,
        supportedTravelModes: routeResult.supportedTravelModes,
        resolvedOrigin: originCoord,
        resolvedDestination: destCoord,
        departureMode,
        departureTimeIso: departureDate.toISOString(),
        departureLocalLabel: formatCorridorTimeLabel(
          departureDate,
          corridorTimeZone,
        ),
        timeZone: corridorTimeZone,
        corridorRadiusMeters: Math.round(radius),
        amenityDataStatus,
        amenityProviderHost,
        amenityError,
        trafficNotice: routeResult.trafficNotice,
        betaNotice: routeResult.betaNotice,
        ...explainedResult,
        cached: false,
      }

      analysisCache.set(cacheKey, response)
      return response
    },
  }
}
