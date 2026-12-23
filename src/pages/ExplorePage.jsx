import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ExploreMapCanvas } from '../components/explore/ExploreMapCanvas'
import { ExploreSearchPanel } from '../components/explore/ExploreSearchPanel'
import { RouteComparisonPanel } from '../components/explore/RouteComparisonPanel'
import { useGeolocation } from '../hooks/useGeolocation'
import { usePreferences } from '../hooks/usePreferences'
import { useTravelContext } from '../hooks/useTravelContext'
import {
  DEFAULT_TRAVEL_MODES,
  analyzeTimeAwareRoutes,
  fetchMapsCapabilities,
  fetchNearbyEssentialServices,
  reverseGeocodeCoordinates,
} from '../services/mapsService'
import { fetchExploreAdvisories } from '../services/safetyReportsService'
import {
  formatDateTimeLocalInput,
  parseLocalDepartureToIso,
} from '../utils/departureTime'
import { computeCombinedBounds, decodeEncodedPolyline } from '../utils/polyline'

function buildWaypointPayload(waypoint, rawText) {
  if (waypoint?.type === 'coordinates') {
    return {
      type: 'coordinates',
      latitude: waypoint.latitude,
      longitude: waypoint.longitude,
      label: waypoint.label || rawText || undefined,
    }
  }
  const address = String(rawText || '').trim()
  if (address.length >= 2) {
    return { type: 'address', address }
  }
  return null
}

function extractMarkerCoords(waypoint) {
  if (!waypoint) return null
  if (
    waypoint.type === 'coordinates' &&
    typeof waypoint.latitude === 'number' &&
    typeof waypoint.longitude === 'number'
  ) {
    return { lat: waypoint.latitude, lng: waypoint.longitude }
  }
  if (
    waypoint.location &&
    typeof waypoint.location.lat === 'number' &&
    typeof waypoint.location.lng === 'number'
  ) {
    return waypoint.location
  }
  return null
}

/**
 * Phase 6 Time-Aware & Explainable Map Route Exploration (/explore)
 * powered by MapLibre GL JS, Nominatim, OSRM, Overpass API, and TAMORSI v1.
 */
export function ExplorePage() {
  const location = useLocation()
  const initialQuery = String(location.state?.query || '').trim()

  const geolocation = useGeolocation()
  const { preferences } = usePreferences()
  const { updateTravelSnapshot } = useTravelContext()
  const hasComputedOnceRef = useRef(false)
  const routeAbortRef = useRef(null)

  const [supportedTravelModes, setSupportedTravelModes] =
    useState(DEFAULT_TRAVEL_MODES)
  const [originText, setOriginText] = useState('')
  const [originWaypoint, setOriginWaypoint] = useState(null)
  const [originError, setOriginError] = useState('')

  const [destinationText, setDestinationText] = useState(initialQuery)
  const [destinationWaypoint, setDestinationWaypoint] = useState(() =>
    initialQuery ? { type: 'address', address: initialQuery } : null,
  )
  const [destinationError, setDestinationError] = useState('')

  const [travelModeOverride, setTravelModeOverride] = useState(null)
  const preferredTravelMode = supportedTravelModes.some(
    (m) => m.id === preferences.preferredTravelMode,
  )
    ? preferences.preferredTravelMode
    : supportedTravelModes[0]?.id || 'DRIVE'
  const travelMode = travelModeOverride ?? preferredTravelMode
  const [departureMode, setDepartureMode] = useState('NOW')
  const [scheduledDepartureInput, setScheduledDepartureInput] = useState(() =>
    formatDateTimeLocalInput(new Date()),
  )
  const [departureError, setDepartureError] = useState('')

  const [routes, setRoutes] = useState([])
  const [routeAnalysisMeta, setRouteAnalysisMeta] = useState(null)
  const [selectedRouteId, setSelectedRouteId] = useState(null)
  const [trafficNotice, setTrafficNotice] = useState('')
  const [betaNotice, setBetaNotice] = useState(null)
  const [isComputingRoutes, setIsComputingRoutes] = useState(false)
  const [routeError, setRouteError] = useState('')
  const [locationNotice, setLocationNotice] = useState('')
  const [searchPanelCollapsed, setSearchPanelCollapsed] = useState(false)

  const [selectedCategories, setSelectedCategories] = useState([])
  const [nearbyPlaces, setNearbyPlaces] = useState([])
  const [placesSummary, setPlacesSummary] = useState(null)
  const [selectedPlaceId, setSelectedPlaceId] = useState(null)
  const [highlightedCorridorPlace, setHighlightedCorridorPlace] = useState(null)
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false)
  const [placesError, setPlacesError] = useState('')

  const [focusTarget, setFocusTarget] = useState(null)
  const [recenterSignal, setRecenterSignal] = useState(0)
  const [mapPickTarget, setMapPickTarget] = useState(null)
  const reverseReqIdRef = useRef({ origin: 0, destination: 0 })

  const [exploreAdvisories, setExploreAdvisories] = useState(null)
  const [advisoriesError, setAdvisoriesError] = useState('')

  useEffect(() => {
    let active = true
    fetchMapsCapabilities()
      .then((caps) => {
        if (!active) return
        if (
          Array.isArray(caps?.supportedTravelModes) &&
          caps.supportedTravelModes.length > 0
        ) {
          setSupportedTravelModes(caps.supportedTravelModes)
          setTravelModeOverride((current) =>
            current && !caps.supportedTravelModes.some((m) => m.id === current)
              ? caps.supportedTravelModes[0].id
              : current,
          )
        }
      })
      .catch(() => {
        // Keep default genuinely supported modes if capabilities check fails
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    return () => {
      routeAbortRef.current?.abort()
    }
  }, [])

  const deviceLocation = useMemo(() => {
    if (geolocation.status !== 'granted' || !geolocation.coords) {
      return null
    }
    return {
      lat: geolocation.coords.latitude,
      lng: geolocation.coords.longitude,
    }
  }, [geolocation.coords, geolocation.status])

  const selectedRoute = useMemo(
    () => routes.find((route) => route.id === selectedRouteId) || routes[0] || null,
    [routes, selectedRouteId],
  )

  const derivedRouteEndpoints = useMemo(() => {
    if (!selectedRoute?.encodedPolyline) {
      return { start: null, end: null }
    }
    const pts = decodeEncodedPolyline(selectedRoute.encodedPolyline)
    if (pts.length === 0) return { start: null, end: null }
    return {
      start: pts[0],
      end: pts[pts.length - 1],
    }
  }, [selectedRoute])

  const originCoords = useMemo(
    () => extractMarkerCoords(originWaypoint) || derivedRouteEndpoints.start,
    [derivedRouteEndpoints.start, originWaypoint],
  )
  const destinationCoords = useMemo(
    () =>
      extractMarkerCoords(destinationWaypoint) || derivedRouteEndpoints.end,
    [derivedRouteEndpoints.end, destinationWaypoint],
  )

  const activeNearbyCenter = useMemo(
    () => destinationCoords || deviceLocation || originCoords || null,
    [destinationCoords, deviceLocation, originCoords],
  )

  const advisoryQueryKey = useMemo(() => {
    let args = {}
    if (routes.length > 0) {
      const routeBounds = computeCombinedBounds(
        routes,
        [originCoords, destinationCoords].filter(Boolean),
      )
      if (routeBounds) {
        args = {
          bounds: {
            south: Math.max(-85, routeBounds.south - 0.015),
            west: Math.max(-180, routeBounds.west - 0.015),
            north: Math.min(85, routeBounds.north + 0.015),
            east: Math.min(180, routeBounds.east + 0.015),
          },
        }
      }
    } else if (activeNearbyCenter) {
      args = {
        center: {
          lat: Number(activeNearbyCenter.lat.toFixed(5)),
          lng: Number(activeNearbyCenter.lng.toFixed(5)),
        },
        radiusMeters: 3500,
      }
    }
    return JSON.stringify(args)
  }, [activeNearbyCenter, destinationCoords, originCoords, routes])

  useEffect(() => {
    if (!preferences.showCommunityAdvisoriesOnExplore) {
      queueMicrotask(() => {
        setExploreAdvisories(null)
        setAdvisoriesError('')
      })
      return undefined
    }

    let cancelled = false
    const controller = new AbortController()
    const queryArgs = JSON.parse(advisoryQueryKey)

    fetchExploreAdvisories({
      ...queryArgs,
      limit: 40,
      signal: controller.signal,
    })
      .then((res) => {
        if (cancelled) return
        setExploreAdvisories(res)
        setAdvisoriesError('')
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setAdvisoriesError(
          error?.message ||
            'Unable to check generalized road advisories right now.',
        )
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [advisoryQueryKey, preferences.showCommunityAdvisoriesOnExplore])

  // Sync non-sensitive route, service, and advisory summary into shared session TravelContext
  useEffect(() => {
    updateTravelSnapshot((prev) => {
      if (!hasComputedOnceRef.current && routes.length === 0) {
        return {
          ...prev,
          exploreAdvisories: exploreAdvisories ?? prev.exploreAdvisories,
          ...(selectedCategories.length > 0
            ? { nearbyPlaces, placesSummary, selectedCategories }
            : {}),
        }
      }
      return {
        originLabel: originText,
        originIsCurrentLocation: Boolean(originWaypoint?.isCurrentLocation),
        destinationLabel: destinationText,
        travelMode,
        departureMode,
        routes,
        selectedRouteId,
        routeAnalysisMeta,
        trafficNotice,
        nearbyPlaces,
        placesSummary,
        selectedCategories,
        exploreAdvisories,
      }
    })
  }, [
    departureMode,
    destinationText,
    exploreAdvisories,
    nearbyPlaces,
    originText,
    originWaypoint?.isCurrentLocation,
    placesSummary,
    routeAnalysisMeta,
    routes,
    selectedCategories,
    selectedRouteId,
    trafficNotice,
    travelMode,
    updateTravelSnapshot,
  ])

  const executeRouteLookup = useCallback(
    async ({
      modeOverride,
      departureModeOverride,
      scheduledInputOverride,
    } = {}) => {
      setRouteError('')
      setDepartureError('')

      const originPayload = buildWaypointPayload(originWaypoint, originText)
      const destinationPayload = buildWaypointPayload(
        destinationWaypoint,
        destinationText,
      )

      let hasValidationError = false
      if (!originPayload) {
        setOriginError('Enter a starting point or enable GPS location.')
        hasValidationError = true
      } else {
        setOriginError('')
      }

      if (!destinationPayload) {
        setDestinationError('Enter a destination to explore routes.')
        hasValidationError = true
      } else {
        setDestinationError('')
      }

      const activeDepartureMode = departureModeOverride ?? departureMode
      const activeScheduledInput =
        scheduledInputOverride ?? scheduledDepartureInput

      let departureTimeIso
      if (activeDepartureMode === 'SCHEDULED') {
        const parsed = parseLocalDepartureToIso(activeScheduledInput)
        if (!parsed) {
          setDepartureError('Select a valid scheduled departure date and time.')
          hasValidationError = true
        } else {
          departureTimeIso = parsed
        }
      }

      if (hasValidationError) return

      routeAbortRef.current?.abort()
      const controller = new AbortController()
      routeAbortRef.current = controller

      const targetMode = modeOverride || travelMode
      hasComputedOnceRef.current = true
      setIsComputingRoutes(true)
      setHighlightedCorridorPlace(null)

      try {
        const result = await analyzeTimeAwareRoutes({
          origin: originPayload,
          destination: destinationPayload,
          travelMode: targetMode,
          departureTime: departureTimeIso,
          corridorRadiusMeters: 250,
          signal: controller.signal,
        })

        const returnedRoutes = result?.routes || []
        setRoutes(returnedRoutes)
        setRouteAnalysisMeta({
          algorithmName: result?.algorithmName || null,
          recommendationStatus: result?.recommendationStatus || null,
          recommendationSummary: result?.recommendationSummary || null,
          departureLocalLabel: result?.departureLocalLabel || null,
          timeZone: result?.timeZone || null,
          amenityDataStatus: result?.amenityDataStatus || null,
        })
        setTrafficNotice(result?.trafficNotice || '')
        setBetaNotice(result?.betaNotice || null)

        if (result?.resolvedOrigin && originPayload.type === 'address') {
          setOriginWaypoint({
            type: 'coordinates',
            latitude: result.resolvedOrigin.lat,
            longitude: result.resolvedOrigin.lng,
            label: result.resolvedOrigin.label || originText,
          })
          if (result.resolvedOrigin.label) {
            setOriginText(result.resolvedOrigin.label)
          }
        }

        if (result?.resolvedDestination && destinationPayload.type === 'address') {
          setDestinationWaypoint({
            type: 'coordinates',
            latitude: result.resolvedDestination.lat,
            longitude: result.resolvedDestination.lng,
            label: result.resolvedDestination.label || destinationText,
          })
          if (result.resolvedDestination.label) {
            setDestinationText(result.resolvedDestination.label)
          }
        }

        const initialSelected =
          returnedRoutes.find((route) => route.isRecommended) ||
          returnedRoutes.find((route) => route.isFastest) ||
          returnedRoutes[0]
        setSelectedRouteId(initialSelected?.id || null)
        if (returnedRoutes.length > 0) {
          setSearchPanelCollapsed(true)
        }
      } catch (error) {
        if (error?.code === 'REQUEST_CANCELLED') {
          return
        }
        setRoutes([])
        setRouteAnalysisMeta(null)
        setSelectedRouteId(null)
        setTrafficNotice('')
        setBetaNotice(null)
        setRouteError(
          error?.message || 'Unable to retrieve OpenStreetMap routes right now.',
        )
      } finally {
        if (routeAbortRef.current === controller) {
          setIsComputingRoutes(false)
        }
      }
    },
    [
      departureMode,
      destinationText,
      destinationWaypoint,
      originText,
      originWaypoint,
      scheduledDepartureInput,
      travelMode,
    ],
  )

  const handleSearchSubmit = (event) => {
    event.preventDefault()
    void executeRouteLookup()
  }

  const handleTravelModeChange = (nextMode) => {
    if (nextMode === travelMode) return
    setTravelModeOverride(nextMode)

    const hasValidPair =
      Boolean(buildWaypointPayload(originWaypoint, originText)) &&
      Boolean(buildWaypointPayload(destinationWaypoint, destinationText))

    if (hasComputedOnceRef.current && hasValidPair) {
      void executeRouteLookup({ modeOverride: nextMode })
    }
  }

  const handleDepartureModeChange = (nextMode) => {
    setDepartureError('')
    setDepartureMode(nextMode)

    if (nextMode === 'SCHEDULED' && !scheduledDepartureInput) {
      setScheduledDepartureInput(formatDateTimeLocalInput(new Date()))
    }

    const hasValidPair =
      Boolean(buildWaypointPayload(originWaypoint, originText)) &&
      Boolean(buildWaypointPayload(destinationWaypoint, destinationText))

    if (hasComputedOnceRef.current && hasValidPair) {
      void executeRouteLookup({
        departureModeOverride: nextMode,
        scheduledInputOverride:
          scheduledDepartureInput || formatDateTimeLocalInput(new Date()),
      })
    }
  }

  const handleApplyScheduledDeparture = () => {
    const hasValidPair =
      Boolean(buildWaypointPayload(originWaypoint, originText)) &&
      Boolean(buildWaypointPayload(destinationWaypoint, destinationText))

    if (hasValidPair) {
      void executeRouteLookup({
        departureModeOverride: 'SCHEDULED',
        scheduledInputOverride: scheduledDepartureInput,
      })
    }
  }

  const enrichReverseLabel = useCallback((slot, lat, lng, isCurrentLocation = false) => {
    const reqId = (reverseReqIdRef.current[slot] || 0) + 1
    reverseReqIdRef.current[slot] = reqId

    reverseGeocodeCoordinates({ latitude: lat, longitude: lng })
      .then((res) => {
        if (reverseReqIdRef.current[slot] !== reqId) return
        const resolvedLabel = res?.result?.shortLabel || res?.result?.areaLabel
        if (!resolvedLabel) return
        const formatted = isCurrentLocation
          ? `GPS · ${resolvedLabel}`
          : resolvedLabel
        if (slot === 'origin') {
          setOriginText(formatted)
          setOriginWaypoint((prev) =>
            prev?.type === 'coordinates'
              ? { ...prev, label: formatted }
              : prev,
          )
        } else {
          setDestinationText(formatted)
          setDestinationWaypoint((prev) =>
            prev?.type === 'coordinates'
              ? { ...prev, label: formatted }
              : prev,
          )
        }
      })
      .catch(() => {
        // Keep coordinate / GPS label cleanly if reverse geocoding is unavailable
      })
  }, [])

  const handleUseCurrentLocation = () => {
    setLocationNotice('')
    setOriginError('')
    setMapPickTarget(null)

    if (geolocation.status === 'granted' && geolocation.coords) {
      setOriginText('Current location (GPS)')
      setOriginWaypoint({
        type: 'coordinates',
        latitude: geolocation.coords.latitude,
        longitude: geolocation.coords.longitude,
        isCurrentLocation: true,
      })
      enrichReverseLabel(
        'origin',
        geolocation.coords.latitude,
        geolocation.coords.longitude,
        true,
      )
      setRecenterSignal((signal) => signal + 1)
      return
    }

    geolocation.requestLocation({
      onSuccess: (coords) => {
        setLocationNotice('')
        setOriginText('Current location (GPS)')
        setOriginWaypoint({
          type: 'coordinates',
          latitude: coords.latitude,
          longitude: coords.longitude,
          isCurrentLocation: true,
        })
        enrichReverseLabel('origin', coords.latitude, coords.longitude, true)
        setOriginError('')
        setRecenterSignal((signal) => signal + 1)
      },
      onError: (errorMessage) => {
        setLocationNotice(
          `${errorMessage} You can search for a starting place manually.`,
        )
      },
    })
  }

  const handlePickLocationOnMap = ({ lat, lng }) => {
    const target = mapPickTarget
    if (!target) return
    setMapPickTarget(null)
    const coordLabel = `${lat.toFixed(4)}, ${lng.toFixed(4)}`
    const nextWaypoint = {
      type: 'coordinates',
      latitude: lat,
      longitude: lng,
      label: coordLabel,
      location: { lat, lng },
      isCurrentLocation: false,
    }
    if (target === 'origin') {
      setOriginText(coordLabel)
      setOriginWaypoint(nextWaypoint)
      setOriginError('')
    } else {
      setDestinationText(coordLabel)
      setDestinationWaypoint(nextWaypoint)
      setDestinationError('')
    }
    setFocusTarget({ lat, lng })
    enrichReverseLabel(target, lat, lng, false)
  }

  const handleRecenterClick = () => {
    setLocationNotice('')
    if (geolocation.status === 'granted' && geolocation.coords) {
      setRecenterSignal((signal) => signal + 1)
      return
    }
    geolocation.requestLocation({
      onSuccess: () => {
        setLocationNotice('')
        setRecenterSignal((signal) => signal + 1)
      },
      onError: (errorMessage) => {
        setLocationNotice(
          `${errorMessage} You can search for a starting place manually.`,
        )
      },
    })
  }

  const handleSwap = () => {
    setOriginError('')
    setDestinationError('')
    setOriginText(destinationText)
    setDestinationText(originText)
    setOriginWaypoint(destinationWaypoint)
    setDestinationWaypoint(originWaypoint)
  }

  const runNearbySearch = useCallback(async (categories, centerPoint) => {
    if (categories.length === 0) {
      setNearbyPlaces([])
      setPlacesSummary(null)
      setSelectedPlaceId(null)
      setPlacesError('')
      return
    }

    if (!centerPoint) {
      setNearbyPlaces([])
      setPlacesSummary(null)
      setPlacesError(
        'Choose a location, starting point, or destination first to query nearby OpenStreetMap services.',
      )
      return
    }

    setIsSearchingPlaces(true)
    setPlacesError('')
    setPlacesSummary(null)

    try {
      const result = await fetchNearbyEssentialServices({
        latitude: centerPoint.lat,
        longitude: centerPoint.lng,
        radiusMeters: 1500,
        categories,
      })
      setNearbyPlaces(result?.places || [])
      setPlacesSummary(result?.summary || null)
      setSelectedPlaceId(null)
    } catch (error) {
      setNearbyPlaces([])
      setPlacesSummary(null)
      setPlacesError(
        error?.message ||
          'Unable to fetch nearby essential services from Overpass API right now.',
      )
    } finally {
      setIsSearchingPlaces(false)
    }
  }, [])

  const handleToggleCategory = (categoryId) => {
    const nextCategories = selectedCategories.includes(categoryId)
      ? selectedCategories.filter((item) => item !== categoryId)
      : [...selectedCategories, categoryId]

    setSelectedCategories(nextCategories)
    void runNearbySearch(nextCategories, activeNearbyCenter)
  }

  const handleSelectPlace = (placeId) => {
    setSelectedPlaceId(placeId)
    if (!placeId) {
      setHighlightedCorridorPlace(null)
      return
    }
    const match = nearbyPlaces.find((item) => item.id === placeId)
    if (match?.location) {
      setHighlightedCorridorPlace(null)
      setFocusTarget({ ...match.location })
    }
  }

  const handleSelectCorridorAmenity = (amenity) => {
    if (!amenity?.location) return
    setHighlightedCorridorPlace(amenity)
    setSelectedPlaceId(amenity.id)
    setFocusTarget({ ...amenity.location })
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
      {/* Map + floating search column */}
      <div className="relative flex-1 min-h-[260px] flex flex-col overflow-hidden">
        <div className="absolute top-3 left-3 right-3 z-30 max-h-[calc(100%-1.5rem)] overflow-y-auto lg:right-auto lg:w-[396px] lg:max-w-[calc(100%-1.5rem)] lg:max-h-none lg:overflow-visible">
          <ExploreSearchPanel
            originText={originText}
            destinationText={destinationText}
            originIsCurrentLocation={Boolean(originWaypoint?.isCurrentLocation)}
            travelMode={travelMode}
            supportedTravelModes={supportedTravelModes}
            departureMode={departureMode}
            scheduledDepartureInput={scheduledDepartureInput}
            departureError={departureError}
            selectedCategories={selectedCategories}
            locationBias={deviceLocation}
            requestingLocation={geolocation.status === 'requesting'}
            isComputingRoutes={isComputingRoutes}
            isSearchingPlaces={isSearchingPlaces}
            originError={originError}
            destinationError={destinationError}
            locationNotice={locationNotice}
            hasRoutes={routes.length > 0}
            collapsed={searchPanelCollapsed}
            onToggleCollapsed={() => setSearchPanelCollapsed((prev) => !prev)}
            onOriginTextChange={(text) => {
              setOriginText(text)
              setOriginError('')
              setOriginWaypoint(
                text.trim().length >= 2
                  ? { type: 'address', address: text.trim() }
                  : null,
              )
            }}
            onDestinationTextChange={(text) => {
              setDestinationText(text)
              setDestinationError('')
              setDestinationWaypoint(
                text.trim().length >= 2
                  ? { type: 'address', address: text.trim() }
                  : null,
              )
            }}
            onSelectOriginPlace={(place) => {
              setOriginText(place.label)
              setOriginWaypoint(place)
              setOriginError('')
              if (place.location) {
                setFocusTarget({ ...place.location })
              }
            }}
            onSelectDestinationPlace={(place) => {
              setDestinationText(place.label)
              setDestinationWaypoint(place)
              setDestinationError('')
              if (place.location) {
                setFocusTarget({ ...place.location })
              }
            }}
            onClearOrigin={() => {
              setOriginText('')
              setOriginWaypoint(null)
              setOriginError('')
            }}
            onClearDestination={() => {
              setDestinationText('')
              setDestinationWaypoint(null)
              setDestinationError('')
            }}
            onUseCurrentLocation={handleUseCurrentLocation}
            mapPickTarget={mapPickTarget}
            onRequestMapPick={(slot) => {
              setLocationNotice('')
              setMapPickTarget(slot)
            }}
            onCancelMapPick={() => setMapPickTarget(null)}
            onSwap={handleSwap}
            onTravelModeChange={handleTravelModeChange}
            onDepartureModeChange={handleDepartureModeChange}
            onScheduledDepartureChange={(val) => {
              setDepartureError('')
              setScheduledDepartureInput(val)
            }}
            onApplyScheduledDeparture={handleApplyScheduledDeparture}
            onToggleCategory={handleToggleCategory}
            onSubmit={handleSearchSubmit}
          />
        </div>

        <ExploreMapCanvas
          deviceLocation={deviceLocation}
          originCoords={originCoords}
          destinationCoords={destinationCoords}
          routes={routes}
          selectedRouteId={selectedRoute?.id || null}
          onSelectRoute={setSelectedRouteId}
          nearbyPlaces={nearbyPlaces}
          highlightedCorridorPlace={highlightedCorridorPlace}
          selectedPlaceId={selectedPlaceId}
          onSelectPlace={handleSelectPlace}
          advisories={
            preferences.showCommunityAdvisoriesOnExplore
              ? exploreAdvisories
              : null
          }
          focusTarget={focusTarget}
          recenterSignal={recenterSignal}
          onRecenterClick={handleRecenterClick}
          requestingLocation={geolocation.status === 'requesting'}
          mapPickTarget={mapPickTarget}
          onPickLocationOnMap={handlePickLocationOnMap}
        />
      </div>

      {/* Route comparison bottom sheet (mobile) / side panel (desktop) */}
      <RouteComparisonPanel
        routes={routes}
        selectedRouteId={selectedRoute?.id || null}
        onSelectRoute={setSelectedRouteId}
        routeAnalysisMeta={routeAnalysisMeta}
        trafficNotice={trafficNotice}
        betaNotice={betaNotice}
        isComputingRoutes={isComputingRoutes}
        routeError={routeError}
        exploreAdvisories={
          preferences.showCommunityAdvisoriesOnExplore
            ? exploreAdvisories
            : null
        }
        advisoriesHiddenByPreference={
          !preferences.showCommunityAdvisoriesOnExplore
        }
        advisoriesError={advisoriesError}
        nearbyPlaces={nearbyPlaces}
        placesSummary={placesSummary}
        selectedCategories={selectedCategories}
        selectedPlaceId={selectedPlaceId}
        onSelectPlace={handleSelectPlace}
        onSelectCorridorAmenity={handleSelectCorridorAmenity}
        isSearchingPlaces={isSearchingPlaces}
        placesError={placesError}
        onRetryNearbySearch={() =>
          void runNearbySearch(selectedCategories, activeNearbyCenter)
        }
      />
    </div>
  )
}
