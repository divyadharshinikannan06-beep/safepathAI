import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  MapPin,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadingIndicator } from '../LoadingIndicator'
import { cn } from '../../utils/cn'
import {
  getNearbyServicesViewState,
  getOpeningDetailsText,
} from '../../utils/nearbyState'
import { formatDistance, formatDuration } from '../../utils/polyline'
import { ROUTES } from '../../utils/routes'

const OPENING_BADGE_STYLE = {
  OPEN: 'bg-sage/65 text-forest',
  CLOSED: 'bg-peach/75 text-forest',
  UNKNOWN: 'bg-ivory text-forest-muted border border-border-subtle',
}

const CONFIDENCE_LABEL_MAP = {
  HIGH: 'High confidence',
  MODERATE: 'Moderate confidence',
  LOW: 'Low confidence',
  INSUFFICIENT: 'Insufficient data',
}

function RouteComparisonCard({
  route,
  index,
  isSelected,
  amenityDataStatus = 'OK',
  onSelectRoute,
  onSelectCorridorAmenity,
  selectedPlaceId,
}) {
  const [detailsOpen, setDetailsOpen] = useState(
    Boolean(route.isRecommended || (route.isFastest && index === 0)),
  )

  const counts = route.counts || {}
  const metrics = route.metrics || {}
  const scores = route.scores || {}
  const explanation = route.explanation || { reasons: [], limitations: [] }
  const corridorAmenities = route.corridorAmenities || []
  const extraMin =
    typeof metrics.extraDurationSeconds === 'number' &&
    metrics.extraDurationSeconds > 0
      ? Math.max(1, Math.round(metrics.extraDurationSeconds / 60))
      : 0

  return (
    <div
      className={cn(
        'rounded-[var(--radius-md)] border transition-all overflow-hidden',
        isSelected
          ? 'bg-surface border-forest shadow-[var(--sp-shadow-card)] ring-1 ring-forest/15'
          : 'bg-surface/85 border-border-subtle hover:border-muted-green/60 hover:bg-surface',
      )}
    >
      <button
        type="button"
        onClick={() => onSelectRoute(route.id)}
        aria-pressed={isSelected}
        className="w-full text-left p-3.5 cursor-pointer space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-forest">
                {formatDuration(route.durationSeconds)}
              </span>
              <span className="text-xs font-medium text-forest-muted">
                • {formatDistance(route.distanceMeters)}
              </span>
              {!route.isFastest && extraMin > 0 && (
                <span className="text-[11px] font-medium text-forest-muted">
                  (+{extraMin} min vs fastest)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-forest-muted truncate">
              {route.description || `Route option ${index + 1}`}
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-1 shrink-0">
            {route.isRecommended && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-lavender text-[11px] font-semibold text-forest">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Recommended</span>
              </span>
            )}
            {route.isFastest && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sage text-[11px] font-semibold text-forest">
                Fastest
              </span>
            )}
          </div>
        </div>

        {/* Scores row: suitability kept explicitly separate from data confidence */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {typeof scores.suitabilityScore === 'number' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] bg-ivory border border-border-subtle font-semibold text-forest">
              Suitability: {scores.suitabilityScore}/100
            </span>
          )}
          {typeof scores.confidenceScore === 'number' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] bg-ivory border border-border-subtle text-forest-muted">
              {CONFIDENCE_LABEL_MAP[scores.confidenceLevel] || 'Confidence'}:{' '}
              {scores.confidenceScore}/100
            </span>
          )}
        </div>

        {/* Time-aware corridor service summary chips */}
        {amenityDataStatus === 'UNAVAILABLE' ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-peach/55 border border-danger-soft/30 text-forest font-medium">
              Corridor amenities unavailable (Overpass outage — not zero amenities)
            </span>
          </div>
        ) : amenityDataStatus === 'SKIPPED_TOO_LONG' ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-ivory border border-border-subtle text-forest-muted font-medium">
              Corridor amenity check skipped (&gt;35 km corridor)
            </span>
          </div>
        ) : (
          counts.recordedCount !== undefined && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="px-2 py-0.5 rounded-full bg-ivory border border-border-subtle text-forest font-medium">
                {counts.recordedCount} amenities
                {typeof metrics.recordedPerKm === 'number'
                  ? ` (${metrics.recordedPerKm}/km)`
                  : ''}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-sage/55 text-forest font-semibold">
                {counts.openCount} Expected open
              </span>
              <span className="px-2 py-0.5 rounded-full bg-peach/65 text-forest font-medium">
                {counts.closedCount} Expected closed
              </span>
              <span className="px-2 py-0.5 rounded-full bg-ivory border border-border-subtle text-forest-muted">
                {counts.unknownCount} Unknown
              </span>
            </div>
          )
        )}

        <p className="text-[10px] text-forest-muted">
          {route.timing?.departureLocalLabel
            ? `Departing ${route.timing.departureLocalLabel} • Est. arrival ${route.timing.arrivalLocalLabel} (${route.timing.timeZone})`
            : 'Estimated OSRM duration (no live traffic)'}
        </p>
      </button>

      {/* Expandable explanation, data coverage, limitations & corridor timeline */}
      <div className="border-t border-border-subtle/75 bg-ivory/60">
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          aria-expanded={detailsOpen}
          className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-semibold text-forest-muted hover:text-forest cursor-pointer"
        >
          <span>
            {detailsOpen
              ? 'Hide explanation & corridor amenities'
              : `Explanation & corridor details (${corridorAmenities.length})`}
          </span>
          {detailsOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {detailsOpen && (
          <div className="px-3.5 pb-3 pt-1 space-y-2.5 text-[11px]">
            {explanation.reasons?.length > 0 && (
              <div className="space-y-1">
                <p className="font-bold text-forest">Why this rank</p>
                <ul className="list-disc pl-4 space-y-0.5 text-forest-muted leading-snug">
                  {explanation.reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            {scores.breakdown && (
              <div className="rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-2.5 py-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-forest-muted">
                <span>Duration score: {scores.breakdown.durationScore}/100</span>
                <span>Distance score: {scores.breakdown.distanceScore}/100</span>
                <span>
                  Service density: {scores.breakdown.serviceDensityScore}/100
                </span>
                <span>Open at ETA: {scores.breakdown.openAmenityScore}/100</span>
                <span>
                  Hours coverage:{' '}
                  {Math.round((counts.hoursCoverageRatio || 0) * 100)}%
                </span>
                <span>
                  Segments covered:{' '}
                  {route.segmentSummary?.coveredSegments || 0}/
                  {route.segmentSummary?.totalSegments || 0}
                </span>
              </div>
            )}

            {corridorAmenities.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-bold text-forest">
                  Corridor services at pass-through time ({corridorAmenities.length})
                </p>
                <ul className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                  {corridorAmenities.slice(0, 20).map((item) => {
                    const active = item.id === selectedPlaceId
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelectCorridorAmenity?.(item)}
                          className={cn(
                            'w-full text-left rounded-[var(--radius-sm)] border px-2.5 py-1.5 transition-colors cursor-pointer space-y-0.5',
                            active
                              ? 'bg-surface border-muted-green'
                              : 'bg-surface/90 border-border-subtle hover:bg-surface',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-forest truncate">
                              {item.name}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-semibold',
                                OPENING_BADGE_STYLE[item.openingStatus] ||
                                  OPENING_BADGE_STYLE.UNKNOWN,
                              )}
                            >
                              {item.openingLabel}
                            </span>
                          </div>
                          <p className="text-[10px] text-forest-muted truncate">
                            {item.categoryLabel} • {item.distanceToRouteMeters} m
                            off route
                            {item.estimatedPassLocalLabel
                              ? ` • Est. ${item.estimatedPassLocalLabel}`
                              : ''}
                          </p>
                          <p className="text-[9px] text-forest-muted truncate">
                            {getOpeningDetailsText(item)}
                          </p>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <div className="space-y-1">
              <p className="font-bold text-forest">Method & limitations</p>
              <p className="text-[10px] text-forest-muted leading-snug">
                {route.durationSourceLabel}
              </p>
              {explanation.limitations?.length > 0 && (
                <ul className="list-disc pl-4 space-y-0.5 text-[10px] text-forest-muted leading-snug">
                  {explanation.limitations.map((limit, idx) => (
                    <li key={idx}>{limit}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RouteComparisonContent({
  routes,
  selectedRouteId,
  onSelectRoute,
  routeAnalysisMeta,
  trafficNotice,
  betaNotice,
  isComputingRoutes,
  routeError,
  exploreAdvisories = null,
  advisoriesHiddenByPreference = false,
  advisoriesError = '',
  nearbyPlaces,
  placesSummary,
  selectedCategories,
  selectedPlaceId,
  onSelectPlace,
  onSelectCorridorAmenity,
  isSearchingPlaces,
  placesError,
  onRetryNearbySearch,
}) {
  const nearbyView = getNearbyServicesViewState({
    isSearchingPlaces,
    placesError,
    nearbyPlaces,
    selectedCategories,
    placesSummary,
  })

  const recSummary = routeAnalysisMeta?.recommendationSummary

  return (
    <div className="space-y-4">
      {routeError && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/35 p-3 text-xs leading-relaxed text-forest flex items-start gap-2.5"
        >
          <AlertCircle
            className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{routeError}</span>
        </div>
      )}

      {isComputingRoutes && (
        <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-4 flex items-center justify-center">
          <LoadingIndicator
            label="Analyzing routes and corridor opening hours"
            showLabel
          />
        </div>
      )}

      {!isComputingRoutes && routes.length > 0 && (
        <div className="space-y-2.5">
          {recSummary && (
            <div
              role="note"
              className={cn(
                'rounded-[var(--radius-md)] border px-3 py-2.5 text-[11px] leading-relaxed space-y-1',
                recSummary.status === 'INSUFFICIENT_DATA'
                  ? 'bg-ivory border-danger-soft/35 text-forest'
                  : 'bg-lavender/45 border-lavender text-forest',
              )}
            >
              <p className="font-bold text-forest">{recSummary.headline}</p>
              <p className="text-forest-muted">{recSummary.detail}</p>
            </div>
          )}

          {trafficNotice && (
            <div
              role="note"
              className="rounded-[var(--radius-md)] bg-ivory border border-border-subtle px-3 py-2 text-[11px] leading-relaxed text-forest-muted flex items-start gap-2"
            >
              <Clock
                className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-green"
                aria-hidden="true"
              />
              <span>{trafficNotice}</span>
            </div>
          )}

          {betaNotice && (
            <div
              role="note"
              className="rounded-[var(--radius-md)] bg-lavender/45 border border-lavender px-3 py-2 text-[11px] leading-relaxed text-forest flex items-start gap-2"
            >
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{betaNotice}</span>
            </div>
          )}

          {routes.map((route, index) => (
            <RouteComparisonCard
              key={route.id}
              route={route}
              index={index}
              isSelected={route.id === selectedRouteId}
              amenityDataStatus={routeAnalysisMeta?.amenityDataStatus || 'OK'}
              onSelectRoute={onSelectRoute}
              onSelectCorridorAmenity={onSelectCorridorAmenity}
              selectedPlaceId={selectedPlaceId}
            />
          ))}

          <Link
            to={ROUTES.JOURNEY}
            className="mt-1 w-full inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-forest px-4 py-2.5 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Start Journey Guardian on Selected Route</span>
          </Link>
        </div>
      )}

      {!isComputingRoutes && !routeError && routes.length === 0 && (
        <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-4 text-xs leading-relaxed text-forest-muted">
          Choose a starting point, destination, and departure time, then select{' '}
          <strong className="text-forest">Find Routes</strong> to inspect
          time-aware OpenStreetMap routes and explainable service comparisons.
        </div>
      )}

      {/* Community & Road Advisories (strictly separate from TAMORSI v1 scores) */}
      {(advisoriesHiddenByPreference || exploreAdvisories || advisoriesError) && (
        <section
          aria-label="Community and road advisories"
          className="pt-3 border-t border-border-subtle space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.05em] text-forest-muted flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
              <span>Road & Civic Advisories</span>
            </h3>
            <Link
              to={ROUTES.DANGER_ZONES}
              className="text-[11px] font-semibold text-forest underline underline-offset-2 hover:text-muted-green"
            >
              Manage reports
            </Link>
          </div>

          {advisoriesHiddenByPreference ? (
            <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle px-3 py-2.5 text-[11px] text-forest-muted leading-relaxed">
              Community advisories on Explore are currently turned off in your{' '}
              <Link
                to={ROUTES.PROFILE}
                className="font-semibold text-forest underline underline-offset-2"
              >
                Profile settings
              </Link>
              . Reports remain available under Danger Zones.
            </div>
          ) : (
            <>
              <p className="text-[11px] text-forest-muted leading-snug">
                {exploreAdvisories?.separateFromTamorsiNotice ||
                  'Advisories use ~350 m generalized corridors and remain separate from TAMORSI v1 scoring. Unmapped areas do not imply zero hazard risk.'}
              </p>

              {advisoriesError && (
                <p className="rounded-[var(--radius-sm)] bg-peach/65 border border-danger-soft/30 px-2.5 py-2 text-[11px] text-danger-soft">
                  {advisoriesError}
                </p>
              )}

              {exploreAdvisories &&
                !advisoriesError &&
                exploreAdvisories.verifiedActive?.length === 0 &&
                exploreAdvisories.unverifiedActive?.length === 0 && (
                  <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle px-3 py-2.5 text-[11px] text-forest-muted leading-relaxed">
                    No active community road advisories are currently recorded in
                    this view. Absent reports do not guarantee hazard-free roads.
                  </div>
                )}

              {exploreAdvisories?.verifiedActive?.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-forest flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-muted-green" aria-hidden="true" />
                    Moderator verified ({exploreAdvisories.verifiedActive.length})
                  </p>
                  <ul className="space-y-1.5">
                    {exploreAdvisories.verifiedActive.slice(0, 5).map((item) => (
                      <li
                        key={item.id}
                        className="rounded-[var(--radius-md)] bg-sage/30 border border-[#B6D0BE] px-3 py-2 space-y-0.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-forest">
                            {item.categoryLabel}
                          </span>
                          <span className="text-[10px] font-semibold text-forest rounded-full bg-surface px-2 py-0.5 border border-[#B6D0BE]">
                            Verified • ~{item.generalizationRadiusMeters || 350} m
                          </span>
                        </div>
                        <p className="font-medium text-forest">{item.areaLabel}</p>
                        <p className="text-forest-muted line-clamp-2">
                          {item.description}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {exploreAdvisories?.unverifiedActive?.length > 0 && (
                <div className="rounded-[var(--radius-md)] bg-lavender/40 border border-lavender px-3 py-2 text-[11px] text-forest space-y-1">
                  <p className="font-semibold">
                    Unverified pending review (
                    {exploreAdvisories.unverifiedActive.length})
                  </p>
                  <p className="text-forest-muted leading-snug">
                    Community submissions awaiting moderator verification in nearby
                    ~350 m corridors. Treat as unverified until reviewed.
                  </p>
                </div>
              )}

              {exploreAdvisories?.outdatedOrExpiredCount > 0 && (
                <p className="text-[10px] text-forest-muted">
                  {exploreAdvisories.outdatedOrExpiredCount} resolved or expired
                  report(s) excluded from active advisories.
                </p>
              )}
            </>
          )}
        </section>
      )}

      {/* Nearby Essential Services results */}
      {(selectedCategories.length > 0 || placesError || isSearchingPlaces) && (
        <div className="pt-3 border-t border-border-subtle space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.05em] text-forest-muted">
              {nearbyView.sectionHeading}
            </h3>
            {isSearchingPlaces && (
              <span className="text-[11px] text-muted-green font-medium">
                Updating...
              </span>
            )}
          </div>

          <p className="text-[11px] text-forest-muted leading-snug">
            Listings from OpenStreetMap via Overpass API with expected{' '}
            <code className="font-mono text-[10px]">opening_hours</code> status
            (shown as Unknown if unmapped). Availability does not indicate
            pedestrian density or personal safety.
          </p>

          {isSearchingPlaces && (
            <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-3.5 flex items-center justify-center">
              <LoadingIndicator
                label="Querying OpenStreetMap amenities"
                showLabel
              />
            </div>
          )}

          {!isSearchingPlaces && placesError && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/30 px-3 py-2.5 text-xs text-forest space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{placesError}</span>
              </div>
              {onRetryNearbySearch && (
                <button
                  type="button"
                  onClick={onRetryNearbySearch}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/40 transition-colors cursor-pointer"
                >
                  <RotateCw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry nearby search</span>
                </button>
              )}
            </div>
          )}

          {!isSearchingPlaces &&
            !placesError &&
            nearbyPlaces.length === 0 &&
            selectedCategories.length > 0 && (
              <p className="rounded-[var(--radius-md)] bg-surface border border-border-subtle px-3 py-2.5 text-xs text-forest-muted leading-relaxed">
                No matching OpenStreetMap services were found within 1.5 km for
                the selected filters. Coverage depends on local OpenStreetMap
                mapping.
              </p>
            )}

          {!isSearchingPlaces && !placesError && nearbyPlaces.length > 0 && (
            <>
              {nearbyView.availabilitySummary && (
                <p className="text-[11px] text-forest-muted">
                  {nearbyView.availabilitySummary}
                </p>
              )}

              <ul className="space-y-2">
                {nearbyPlaces.map((place) => {
                  const isSelected = place.id === selectedPlaceId
                  return (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => onSelectPlace(place.id)}
                        className={cn(
                          'w-full text-left rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors cursor-pointer space-y-1',
                          isSelected
                            ? 'bg-surface border-muted-green'
                            : 'bg-surface/85 border-border-subtle hover:bg-surface',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-forest leading-snug">
                            {place.name}
                          </span>
                          <span
                            className={cn(
                              'shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold',
                              OPENING_BADGE_STYLE[place.openingStatus] ||
                                OPENING_BADGE_STYLE.UNKNOWN,
                            )}
                          >
                            {place.openingLabel}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-muted-green">
                          {place.categoryLabel}
                          {typeof place.distanceMeters === 'number'
                            ? ` • ${formatDistance(place.distanceMeters)}`
                            : ''}
                        </p>
                        <p className="text-[11px] text-forest-muted flex items-start gap-1">
                          <MapPin
                            className="h-3 w-3 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span className="line-clamp-2">{place.address}</span>
                        </p>
                        <p className="text-[10px] text-forest-muted truncate">
                          {getOpeningDetailsText(place)}
                        </p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Responsive route comparison & nearby services presenter:
 * - Desktop (`lg+`): dedicated right-hand side panel
 * - Mobile & Tablet (`< lg`): collapsible bottom sheet above persistent navigation
 */
export function RouteComparisonPanel(props) {
  const [sheetExpanded, setSheetExpanded] = useState(true)

  const verifiedCount = props.exploreAdvisories?.verifiedActive?.length || 0
  const unverifiedCount = props.exploreAdvisories?.unverifiedActive?.length || 0
  const hasAdvisoryItems = verifiedCount > 0 || unverifiedCount > 0

  const hasContent =
    props.routes.length > 0 ||
    props.isComputingRoutes ||
    Boolean(props.routeError) ||
    props.selectedCategories.length > 0 ||
    Boolean(props.placesError) ||
    props.isSearchingPlaces ||
    hasAdvisoryItems

  const nearbyView = getNearbyServicesViewState({
    isSearchingPlaces: props.isSearchingPlaces,
    placesError: props.placesError,
    nearbyPlaces: props.nearbyPlaces,
    selectedCategories: props.selectedCategories,
    placesSummary: props.placesSummary,
  })

  const summaryTitle = props.isComputingRoutes
    ? 'Analyzing routes...'
    : props.routes.length > 0
      ? `${props.routes.length} route${props.routes.length === 1 ? '' : 's'} analyzed`
      : props.selectedCategories.length > 0 || props.placesError || props.isSearchingPlaces
        ? nearbyView.summaryTitle
        : hasAdvisoryItems
          ? `${verifiedCount} verified, ${unverifiedCount} pending advisories`
          : nearbyView.summaryTitle

  return (
    <>
      {/* Desktop side panel */}
      <aside
        aria-label="Route comparison and nearby services"
        className="hidden lg:flex lg:w-[376px] xl:w-[410px] shrink-0 h-full bg-ivory border-l border-border-subtle flex-col"
      >
        <div className="px-5 py-4 border-b border-border-subtle bg-surface">
          <h2 className="text-sm font-bold text-forest">{summaryTitle}</h2>
          <p className="text-xs text-forest-muted mt-0.5">
            {props.routeAnalysisMeta?.departureLocalLabel
              ? `Departure: ${props.routeAnalysisMeta.departureLocalLabel} (${props.routeAnalysisMeta.timeZone})`
              : 'Compare OpenStreetMap durations, amenities, and arrival hours.'}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <RouteComparisonContent {...props} />
        </div>
      </aside>

      {/* Mobile & tablet bottom sheet */}
      {hasContent && (
        <section
          aria-label="Route comparison sheet"
          className="lg:hidden bg-ivory border-t border-border-subtle rounded-t-[20px] shadow-[0_-6px_22px_rgba(38,59,53,0.09)] flex flex-col shrink-0"
        >
          <button
            type="button"
            onClick={() => setSheetExpanded((prev) => !prev)}
            aria-expanded={sheetExpanded}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="h-1.5 w-8 rounded-full bg-border-subtle shrink-0"
              />
              <span className="text-xs font-bold text-forest truncate">
                {summaryTitle}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-forest-muted">
              <span>{sheetExpanded ? 'Hide' : 'Details'}</span>
              {sheetExpanded ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {sheetExpanded && (
            <div className="max-h-[38dvh] overflow-y-auto px-4 pb-4">
              <RouteComparisonContent {...props} />
            </div>
          )}
        </section>
      )}
    </>
  )
}
