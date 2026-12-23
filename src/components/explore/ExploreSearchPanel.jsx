import {
  ArrowRight,
  ArrowUpDown,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock,
  MapPin,
  Search,
} from 'lucide-react'
import {
  DEFAULT_TRAVEL_MODES,
  SERVICE_CATEGORY_FILTERS,
} from '../../services/mapsService'
import { cn } from '../../utils/cn'
import { Button } from '../Button'
import { LocationSearchField } from './LocationSearchField'

/**
 * Compact floating route & nearby essential service search panel for OpenStreetMap exploration.
 */
export function ExploreSearchPanel({
  originText,
  destinationText,
  originIsCurrentLocation,
  travelMode,
  supportedTravelModes = DEFAULT_TRAVEL_MODES,
  departureMode = 'NOW',
  scheduledDepartureInput = '',
  departureError = '',
  selectedCategories,
  locationBias,
  requestingLocation,
  isComputingRoutes,
  isSearchingPlaces,
  originError,
  destinationError,
  locationNotice,
  onOriginTextChange,
  onDestinationTextChange,
  onSelectOriginPlace,
  onSelectDestinationPlace,
  onClearOrigin,
  onClearDestination,
  onUseCurrentLocation,
  mapPickTarget = null,
  onRequestMapPick,
  onCancelMapPick,
  onSwap,
  onTravelModeChange,
  onDepartureModeChange,
  onScheduledDepartureChange,
  onApplyScheduledDeparture,
  onToggleCategory,
  onSubmit,
  hasRoutes,
  collapsed,
  onToggleCollapsed,
}) {
  return (
    <section
      aria-label="Route search controls"
      className="rounded-[var(--radius-lg)] bg-surface/96 backdrop-blur-md border border-border-subtle shadow-[var(--sp-shadow-card)] p-3 sm:p-3.5 space-y-2.5"
    >
      {/* Mobile collapse header once routes are loaded */}
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-forest truncate">
            {collapsed && destinationText
              ? `${originText || 'Start'} → ${destinationText}`
              : 'Explore routes'}
          </p>
        </div>
        {hasRoutes && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] text-xs font-semibold text-forest-muted hover:text-forest hover:bg-sage/45 cursor-pointer"
          >
            <span>{collapsed ? 'Edit' : 'Collapse'}</span>
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <div className={cn(collapsed ? 'hidden lg:block' : 'block')}>
        <form onSubmit={onSubmit} noValidate className="space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 space-y-2">
              <LocationSearchField
                label="Starting point"
                placeholder="Starting place or use GPS"
                value={originText}
                onTextChange={onOriginTextChange}
                onSelectPlace={onSelectOriginPlace}
                onClear={onClearOrigin}
                locationBias={locationBias}
                leftIcon={<CircleDot className="h-4 w-4 text-muted-green" />}
                allowCurrentLocation
                onUseCurrentLocation={onUseCurrentLocation}
                isCurrentLocationSelected={originIsCurrentLocation}
                allowPickOnMap
                isPickingOnMap={mapPickTarget === 'origin'}
                onPickOnMap={() => onRequestMapPick?.('origin')}
                requestingLocation={requestingLocation}
                disabled={isComputingRoutes}
                errorText={originError}
              />

              <LocationSearchField
                label="Destination"
                placeholder="Destination address or landmark"
                value={destinationText}
                onTextChange={onDestinationTextChange}
                onSelectPlace={onSelectDestinationPlace}
                onClear={onClearDestination}
                locationBias={locationBias}
                leftIcon={<MapPin className="h-4 w-4 text-forest" />}
                allowPickOnMap
                isPickingOnMap={mapPickTarget === 'destination'}
                onPickOnMap={() => onRequestMapPick?.('destination')}
                disabled={isComputingRoutes}
                errorText={destinationError}
              />
            </div>

            <button
              type="button"
              onClick={onSwap}
              disabled={isComputingRoutes}
              aria-label="Swap starting point and destination"
              title="Swap starting point and destination"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-ivory border border-border-subtle text-forest-muted hover:text-forest hover:bg-sage/45 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-[11px] text-forest-muted leading-snug">
            Tap the search icon to pick from OpenStreetMap matches, or select{' '}
            <strong className="text-forest font-semibold">Find Routes</strong>.
          </p>

          {mapPickTarget && (
            <div
              role="status"
              className="rounded-[var(--radius-sm)] bg-sage/45 border border-muted-green/40 px-2.5 py-1.5 text-[11px] text-forest flex items-center justify-between gap-2"
            >
              <span>
                Tap anywhere on the map to choose{' '}
                <strong>
                  {mapPickTarget === 'origin' ? 'starting point' : 'destination'}
                </strong>
                .
              </span>
              <button
                type="button"
                onClick={() => onCancelMapPick?.()}
                className="font-semibold underline underline-offset-2 cursor-pointer shrink-0"
              >
                Cancel
              </button>
            </div>
          )}

          {locationNotice && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-[var(--radius-sm)] bg-peach/50 border border-danger-soft/25 px-2.5 py-1.5 text-[11px] leading-snug text-forest"
            >
              {locationNotice}
            </p>
          )}

          {/* Supported OSRM travel modes */}
          {supportedTravelModes.length > 0 && (
            <div
              role="radiogroup"
              aria-label="Travel mode"
              className="flex flex-wrap items-center gap-1.5"
            >
              {supportedTravelModes.map((mode) => {
                const active = travelMode === mode.id
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onTravelModeChange(mode.id)}
                    className={cn(
                      'h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 border',
                      active
                        ? 'bg-forest text-surface border-forest'
                        : 'bg-ivory text-forest-muted border-border-subtle hover:text-forest hover:bg-sage/40',
                    )}
                  >
                    {mode.label}
                  </button>
                )
              })}
            </div>
          )}

          {/* Departure time selector for time-aware corridor evaluation */}
          <div className="space-y-1.5">
            <div
              role="radiogroup"
              aria-label="Departure time option"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={departureMode === 'NOW'}
                onClick={() => onDepartureModeChange?.('NOW')}
                className={cn(
                  'h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer border',
                  departureMode === 'NOW'
                    ? 'bg-sage text-forest border-muted-green/45'
                    : 'bg-ivory text-forest-muted border-border-subtle hover:text-forest hover:bg-sage/35',
                )}
              >
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>Leave now</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={departureMode === 'SCHEDULED'}
                onClick={() => onDepartureModeChange?.('SCHEDULED')}
                className={cn(
                  'h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer border',
                  departureMode === 'SCHEDULED'
                    ? 'bg-lavender text-forest border-forest/25'
                    : 'bg-ivory text-forest-muted border-border-subtle hover:text-forest hover:bg-lavender/40',
                )}
              >
                <CalendarClock className="h-3 w-3" aria-hidden="true" />
                <span>Schedule departure</span>
              </button>
            </div>

            {departureMode === 'SCHEDULED' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label htmlFor="safepath-departure-input" className="sr-only">
                  Departure date and time
                </label>
                <input
                  id="safepath-departure-input"
                  type="datetime-local"
                  value={scheduledDepartureInput}
                  disabled={isComputingRoutes}
                  onChange={(event) =>
                    onScheduledDepartureChange?.(event.target.value)
                  }
                  className={cn(
                    'flex-1 min-w-[180px] h-9 px-2.5 rounded-[var(--radius-sm)] bg-ivory border text-xs text-forest focus:outline-none focus:bg-surface focus:border-muted-green',
                    departureError ? 'border-danger-soft' : 'border-border-subtle',
                  )}
                />
                {hasRoutes && (
                  <button
                    type="button"
                    disabled={isComputingRoutes}
                    onClick={() => onApplyScheduledDeparture?.()}
                    className="h-9 px-3 rounded-[var(--radius-sm)] bg-lavender/75 border border-forest/15 text-xs font-semibold text-forest hover:bg-lavender transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Compare time
                  </button>
                )}
              </div>
            )}

            {departureError && (
              <p role="alert" className="text-[11px] font-medium text-danger-soft">
                {departureError}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            fullWidth
            loading={isComputingRoutes}
            leftIcon={<Search className="h-4 w-4" />}
            rightIcon={<ArrowRight className="h-4 w-4" />}
          >
            {isComputingRoutes ? 'Calculating routes...' : 'Find Routes'}
          </Button>
        </form>
      </div>

      {/* Optional nearby essential services filter */}
      <div className="pt-1 border-t border-border-subtle/80">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[11px] font-semibold text-forest-muted">
            Nearby essential services
          </span>
          {isSearchingPlaces && (
            <span className="text-[11px] font-medium text-muted-green">
              Querying Overpass...
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter nearby essential services"
          className="flex flex-wrap items-center gap-1.5"
        >
          {SERVICE_CATEGORY_FILTERS.map((cat) => {
            const active = selectedCategories.includes(cat.id)
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleCategory(cat.id)}
                className={cn(
                  'h-7 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 border',
                  active
                    ? 'bg-sage text-forest border-muted-green/45'
                    : 'bg-surface text-forest-muted border-border-subtle hover:text-forest hover:bg-ivory',
                )}
              >
                {cat.label}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
