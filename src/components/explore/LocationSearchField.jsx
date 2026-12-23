import { Loader2, LocateFixed, MapPin, MapPinned, Search, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { searchOsmLocations } from '../../services/mapsService'
import { cn } from '../../utils/cn'

/**
 * Accessible explicit location search field backed by Nominatim via SafePath API.
 * Strictly avoids keystroke/as-you-type autocomplete per Nominatim Usage Policy:
 * users submit an explicit search via button click (or let Find Routes resolve text).
 */
export function LocationSearchField({
  label,
  placeholder,
  value,
  onTextChange,
  onSelectPlace,
  onClear,
  locationBias = null,
  leftIcon = null,
  allowCurrentLocation = false,
  onUseCurrentLocation,
  isCurrentLocationSelected = false,
  allowPickOnMap = false,
  isPickingOnMap = false,
  onPickOnMap,
  requestingLocation = false,
  disabled = false,
  errorText = '',
}) {
  const inputId = useId()
  const listboxId = `${inputId}-results`
  const containerRef = useRef(null)

  const [focused, setFocused] = useState(false)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState([])
  const [hasSearched, setHasSearched] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchAttribution, setSearchAttribution] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)

  const runExplicitSearch = async () => {
    if (disabled || searching) return
    const trimmed = String(value || '').trim()
    if (trimmed.length < 2) {
      setSearchError('Enter at least 2 characters, then select Search.')
      setResults([])
      setHasSearched(false)
      setFocused(true)
      return
    }

    setSearching(true)
    setSearchError('')
    setFocused(true)
    setActiveIndex(-1)

    try {
      const response = await searchOsmLocations({
        query: trimmed,
        limit: 5,
        bias: locationBias,
      })
      const items = Array.isArray(response?.results) ? response.results : []
      setResults(items)
      setSearchAttribution(
        typeof response?.attribution === 'string' ? response.attribution : '',
      )
      setHasSearched(true)
    } catch (error) {
      setResults([])
      setHasSearched(true)
      setSearchError(
        error?.message || 'Unable to search OpenStreetMap right now.',
      )
    } finally {
      setSearching(false)
    }
  }

  const handleSelectCandidate = (item) => {
    if (!item?.location) return
    onSelectPlace({
      type: 'coordinates',
      latitude: item.location.lat,
      longitude: item.location.lng,
      label: item.shortLabel || item.displayName,
      location: item.location,
      isCurrentLocation: false,
    })
    setResults([])
    setHasSearched(false)
    setSearchError('')
    setFocused(false)
    setActiveIndex(-1)
  }

  const showResultsPanel =
    focused &&
    !disabled &&
    (searching ||
      Boolean(searchError) ||
      results.length > 0 ||
      hasSearched ||
      ((allowCurrentLocation || allowPickOnMap) &&
        !isCurrentLocationSelected &&
        value.trim().length < 2))

  const handleKeyDown = (event) => {
    if (!showResultsPanel || results.length === 0) {
      if (event.key === 'Escape') {
        setFocused(false)
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) =>
        prev <= 0 ? results.length - 1 : prev - 1,
      )
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      const picked = results[activeIndex]
      if (picked) {
        handleSelectCandidate(picked)
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setFocused(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget)) {
          setFocused(false)
          setActiveIndex(-1)
        }
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>

      <div
        className={cn(
          'flex items-center h-11 px-3 rounded-[var(--radius-md)] bg-ivory border transition-colors',
          'focus-within:bg-surface focus-within:border-muted-green focus-within:ring-2 focus-within:ring-sage',
          isPickingOnMap
            ? 'border-forest ring-2 ring-sage bg-surface'
            : errorText
              ? 'border-danger-soft'
              : 'border-border-subtle',
          disabled && 'opacity-65',
        )}
      >
        <span className="mr-2.5 shrink-0 text-forest-muted" aria-hidden="true">
          {leftIcon || <MapPin className="h-4 w-4" />}
        </span>

        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showResultsPanel}
          aria-controls={showResultsPanel ? listboxId : undefined}
          aria-autocomplete="none"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            setSearchError('')
            setResults([])
            setHasSearched(false)
            setActiveIndex(-1)
            onTextChange(event.target.value)
          }}
          className={cn(
            'w-full min-w-0 bg-transparent text-sm text-forest placeholder:text-forest-muted/75 focus:outline-none',
            isCurrentLocationSelected && 'font-semibold text-forest',
          )}
        />

        {(searching || requestingLocation) && (
          <Loader2
            className="h-4 w-4 ml-1 text-muted-green animate-spin shrink-0"
            aria-hidden="true"
          />
        )}

        {!isCurrentLocationSelected && value.trim().length >= 2 && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void runExplicitSearch()}
            disabled={disabled}
            aria-busy={searching}
            title={`Search OpenStreetMap for ${label.toLowerCase()}`}
            aria-label={`Search ${label.toLowerCase()}`}
            className="ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-forest hover:bg-sage/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {allowCurrentLocation && !isCurrentLocationSelected && (
          <button
            type="button"
            onClick={() => {
              setResults([])
              setHasSearched(false)
              setSearchError('')
              setFocused(false)
              onUseCurrentLocation?.()
            }}
            disabled={disabled || requestingLocation}
            title="Use current location"
            aria-label="Use current location"
            className="ml-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-muted-green hover:text-forest hover:bg-sage/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {value && (
          <button
            type="button"
            onClick={() => {
              setResults([])
              setHasSearched(false)
              setSearchError('')
              onClear()
            }}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="ml-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-forest-muted hover:text-forest hover:bg-sage/45 transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {errorText && (
        <p role="alert" className="mt-1 text-xs font-medium text-danger-soft">
          {errorText}
        </p>
      )}

      {showResultsPanel && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`${label} search results`}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-[var(--radius-md)] bg-surface border border-border-subtle shadow-[var(--sp-shadow-elevated)] overflow-hidden max-h-60 overflow-y-auto"
        >
          {allowCurrentLocation &&
            !isCurrentLocationSelected &&
            value.trim().length < 2 && (
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setFocused(false)
                  onUseCurrentLocation?.()
                }}
                className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-forest hover:bg-sage/40 transition-colors cursor-pointer border-b border-border-subtle/70"
              >
                <LocateFixed
                  className="h-4 w-4 text-muted-green shrink-0"
                  aria-hidden="true"
                />
                <span>Use current GPS location</span>
              </button>
            )}

          {allowPickOnMap && !isCurrentLocationSelected && (
            <button
              type="button"
              role="option"
              aria-selected={isPickingOnMap}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFocused(false)
                onPickOnMap?.()
              }}
              className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-forest hover:bg-sage/40 transition-colors cursor-pointer border-b border-border-subtle/70"
            >
              <MapPinned
                className="h-4 w-4 text-forest shrink-0"
                aria-hidden="true"
              />
              <span>Pick location on map</span>
            </button>
          )}

          {searching && (
            <div className="px-3.5 py-3 text-xs text-forest-muted flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-green" />
              <span>Searching OpenStreetMap...</span>
            </div>
          )}

          {searchError && (
            <div className="px-3.5 py-2.5 text-xs text-danger-soft">
              {searchError}
            </div>
          )}

          {!searching &&
            !searchError &&
            hasSearched &&
            results.length === 0 && (
              <div className="px-3.5 py-2.5 text-xs text-forest-muted">
                No OpenStreetMap matches found. Try adding city or street details.
              </div>
            )}

          {!searching &&
            results.map((item, idx) => {
              const isActive = idx === activeIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectCandidate(item)}
                  className={cn(
                    'w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition-colors cursor-pointer border-b last:border-b-0 border-border-subtle/60',
                    isActive ? 'bg-sage/45' : 'hover:bg-ivory',
                  )}
                >
                  <MapPin
                    className="h-4 w-4 text-muted-green shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-forest truncate">
                      {item.shortLabel || item.name}
                    </span>
                    {item.displayName && (
                      <span className="block text-[11px] text-forest-muted truncate">
                        {item.displayName}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}

          {!searching && results.length > 0 && searchAttribution && (
            <div className="px-3.5 py-1.5 text-[10px] text-forest-muted bg-ivory/80 border-t border-border-subtle/70">
              {searchAttribution}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
