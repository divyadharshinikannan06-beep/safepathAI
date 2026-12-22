import {
  ESSENTIAL_SERVICE_CATEGORIES,
  evaluateOsmOpeningHours,
  resolveCoordinateTimeZone,
} from '../overpassService.js'

/**
 * Evaluates matched corridor amenities using each amenity's estimated
 * pass-through timestamp along the route segment in local timezone.
 * Never treats Unknown opening hours as Closed and never invents missing tags.
 */
export function evaluateCorridorAmenitiesAtArrival({
  matchedAmenities,
  segments,
  corridorTimeZone,
}) {
  const categoryStats = Object.fromEntries(
    Object.keys(ESSENTIAL_SERVICE_CATEGORIES).map((cat) => [
      cat,
      { total: 0, open: 0, closed: 0, unknown: 0 },
    ]),
  )

  let openCount = 0
  let closedCount = 0
  let unknownCount = 0
  let missingTagCount = 0
  let conditionalOrUnparseableCount = 0

  const evaluatedItems = []

  for (const match of matchedAmenities || []) {
    const { amenity, matchedSegmentIndex, distanceToRouteMeters } = match
    const segment = segments?.[matchedSegmentIndex]
    const estimatedPassDate = segment?.estimatedMidpointIso
      ? new Date(segment.estimatedMidpointIso)
      : new Date()

    const itemTimeZone =
      corridorTimeZone ||
      resolveCoordinateTimeZone(amenity.location.lat, amenity.location.lng)

    const opening = evaluateOsmOpeningHours(amenity.openingHoursTag, {
      lat: amenity.location.lat,
      lng: amenity.location.lng,
      countryCode: amenity.countryCode,
      timeZone: itemTimeZone,
      now: estimatedPassDate,
    })

    if (opening.status === 'OPEN') {
      openCount += 1
    } else if (opening.status === 'CLOSED') {
      closedCount += 1
    } else {
      unknownCount += 1
      if (opening.reason === 'MISSING_TAG') {
        missingTagCount += 1
      } else {
        conditionalOrUnparseableCount += 1
      }
    }

    const catEntry = categoryStats[amenity.category]
    if (catEntry) {
      catEntry.total += 1
      if (opening.status === 'OPEN') catEntry.open += 1
      else if (opening.status === 'CLOSED') catEntry.closed += 1
      else catEntry.unknown += 1
    }

    evaluatedItems.push({
      id: amenity.id,
      name: amenity.name,
      category: amenity.category,
      categoryLabel: amenity.categoryLabel,
      address: amenity.address,
      location: amenity.location,
      distanceToRouteMeters,
      matchedSegmentIndex,
      estimatedPassTimeIso: segment?.estimatedMidpointIso || null,
      estimatedPassLocalLabel: segment?.estimatedMidpointLocalLabel || null,
      openingStatus: opening.status,
      openingLabel: opening.label,
      openingReason: opening.reason,
      openingHoursTag: opening.openingHoursTag,
      timeZone: opening.timeZone,
    })
  }

  const recordedCount = evaluatedItems.length
  const knownHoursCount = openCount + closedCount

  return {
    evaluatedAmenities: evaluatedItems,
    counts: {
      recordedCount,
      openCount,
      closedCount,
      unknownCount,
      knownHoursCount,
      missingTagCount,
      conditionalOrUnparseableCount,
      hoursCoverageRatio:
        recordedCount > 0 ? knownHoursCount / recordedCount : 0,
      byCategory: categoryStats,
    },
  }
}
