/**
 * Pure presentation-state helpers for the Explore nearby essential services panel.
 * Ensures upstream failures and loading states never mask errors as zero places.
 */
export function getNearbyServicesViewState({
  isSearchingPlaces = false,
  placesError = '',
  nearbyPlaces = [],
  selectedCategories = [],
  placesSummary = null,
}) {
  const count = Array.isArray(nearbyPlaces) ? nearbyPlaces.length : 0
  const hasCategories =
    Array.isArray(selectedCategories) && selectedCategories.length > 0

  if (isSearchingPlaces) {
    return {
      sectionHeading: 'Checking nearby services...',
      summaryTitle: 'Checking nearby services...',
      mode: 'loading',
      showRetry: false,
      availabilitySummary: null,
    }
  }

  if (placesError) {
    return {
      sectionHeading: 'Nearby services unavailable',
      summaryTitle: 'Nearby services unavailable',
      mode: 'error',
      showRetry: true,
      availabilitySummary: null,
    }
  }

  if (count === 0) {
    return {
      sectionHeading: 'Nearby services (0)',
      summaryTitle: hasCategories
        ? 'No nearby places found'
        : 'Route comparison',
      mode: hasCategories ? 'empty' : 'idle',
      showRetry: false,
      availabilitySummary: null,
    }
  }

  const availabilitySummary = placesSummary
    ? `${placesSummary.withOpeningHoursCount} of ${placesSummary.totalReturned} list opening_hours${
        placesSummary.timezone
          ? ` (evaluated in ${placesSummary.timezone})`
          : ''
      }.`
    : null

  return {
    sectionHeading: `Nearby services (${count})`,
    summaryTitle: `${count} nearby places`,
    mode: 'results',
    showRetry: false,
    availabilitySummary,
  }
}

export function getOpeningDetailsText(place) {
  if (!place || place.openingReason === 'MISSING_TAG' || !place.openingHoursTag) {
    return 'Opening hours not recorded in OpenStreetMap'
  }
  if (place.openingReason === 'CONDITIONAL') {
    return `Conditional schedule (${place.openingHoursTag}) — verify locally`
  }
  if (place.openingReason === 'UNPARSEABLE') {
    return 'Schedule tag unavailable in standard format'
  }
  return `Hours: ${place.openingHoursTag}`
}
