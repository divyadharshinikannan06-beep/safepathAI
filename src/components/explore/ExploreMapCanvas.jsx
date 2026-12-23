import { AlertCircle, LocateFixed } from 'lucide-react'
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef, useState } from 'react'

setWorkerUrl(maplibreWorkerUrl)
import { appConfig } from '../../services/config'
import { computeCombinedBounds, decodeEncodedPolyline } from '../../utils/polyline'
import { LoadingIndicator } from '../LoadingIndicator'

const DEFAULT_MAP_CENTER = { lat: 20.5937, lng: 78.9629 }
const DEFAULT_MAP_ZOOM = 4.5

const ROUTES_SOURCE_ID = 'safepath-routes-source'
const UNSELECTED_LAYER_ID = 'safepath-routes-unselected'
const SELECTED_LAYER_ID = 'safepath-routes-selected'
const ADVISORIES_SOURCE_ID = 'safepath-explore-advisories-source'
const ADVISORIES_FILL_LAYER_ID = 'safepath-explore-advisories-fill'
const ADVISORIES_OUTLINE_LAYER_ID = 'safepath-explore-advisories-outline'

function createApproxCircleRing(lng, lat, radiusMeters = 350, steps = 24) {
  const latRadius = radiusMeters / 111320
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.2)
  const lngRadius = radiusMeters / (111320 * cosLat)
  const ring = []
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2
    ring.push([
      lng + lngRadius * Math.cos(angle),
      lat + latRadius * Math.sin(angle),
    ])
  }
  return ring
}

function buildAdvisoriesGeoJson(verifiedActive = []) {
  const features = []
  for (const item of verifiedActive) {
    const lat = item?.generalizedLocation?.lat
    const lng = item?.generalizedLocation?.lng
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    features.push({
      type: 'Feature',
      properties: {
        reportId: item.id,
        categoryLabel: item.categoryLabel || 'Public road advisory',
        areaLabel: item.areaLabel || 'Public corridor',
        description: item.description || '',
        freshnessLabel: item.freshnessLabel || 'Active',
        lng,
        lat,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          createApproxCircleRing(
            lng,
            lat,
            item.generalizationRadiusMeters || 350,
          ),
        ],
      },
    })
  }
  return {
    type: 'FeatureCollection',
    features,
  }
}

function buildAdvisoryPopupNode(props) {
  const container = document.createElement('div')
  container.style.color = '#263B35'
  container.style.fontFamily = 'inherit'
  container.style.maxWidth = '215px'

  const tag = document.createElement('p')
  tag.style.fontSize = '10px'
  tag.style.fontWeight = '700'
  tag.style.color = '#5B4578'
  tag.style.margin = '0 0 2px 0'
  tag.textContent = `Moderator verified advisory • ${props.freshnessLabel}`

  const title = document.createElement('p')
  title.style.fontSize = '12px'
  title.style.fontWeight = '700'
  title.style.margin = '0 0 2px 0'
  title.textContent = `${props.categoryLabel} (${props.areaLabel})`

  const desc = document.createElement('p')
  desc.style.fontSize = '11px'
  desc.style.lineHeight = '1.35'
  desc.style.margin = '0 0 4px 0'
  desc.textContent = props.description

  const note = document.createElement('p')
  note.style.fontSize = '10px'
  note.style.color = '#4F665E'
  note.style.margin = '0'
  note.textContent = 'Generalized ~350 m area • Separate from TAMORSI v1'

  container.appendChild(tag)
  container.appendChild(title)
  container.appendChild(desc)
  container.appendChild(note)
  return container
}

const SERVICE_PIN_COLORS = {
  hospital: { bg: '#C65D5D', border: '#8F3636', label: 'H' },
  pharmacy: { bg: '#719782', border: '#263B35', label: 'Rx' },
  police: { bg: '#263B35', border: '#162520', label: 'P' },
  petrol_station: { bg: '#D18B47', border: '#8A5522', label: 'F' },
  shop: { bg: '#7E6BA8', border: '#4A3B6E', label: 'S' },
}

function checkWebGLSupported() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(
      typeof window !== 'undefined' &&
        window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl')),
    )
  } catch {
    return false
  }
}

function buildRoutesGeoJson(routes, selectedRouteId) {
  const features = []
  for (const route of routes) {
    const points = decodeEncodedPolyline(route.encodedPolyline)
    if (points.length < 2) continue
    features.push({
      type: 'Feature',
      properties: {
        routeId: route.id,
        selected: route.id === selectedRouteId,
      },
      geometry: {
        type: 'LineString',
        coordinates: points.map((pt) => [pt.lng, pt.lat]),
      },
    })
  }
  return {
    type: 'FeatureCollection',
    features,
  }
}

function createPinMarkerElement({ bg, border, labelText, ariaLabel }) {
  const wrapper = document.createElement('div')
  wrapper.setAttribute('aria-label', ariaLabel)
  wrapper.style.display = 'flex'
  wrapper.style.alignItems = 'center'
  wrapper.style.justifyContent = 'center'
  wrapper.style.width = '28px'
  wrapper.style.height = '28px'
  wrapper.style.borderRadius = '9999px'
  wrapper.style.backgroundColor = bg
  wrapper.style.border = `2.5px solid ${border}`
  wrapper.style.color = '#FFFFFF'
  wrapper.style.fontSize = '11px'
  wrapper.style.fontWeight = '700'
  wrapper.style.boxShadow = '0 4px 10px rgba(38, 59, 53, 0.25)'
  wrapper.textContent = labelText
  return wrapper
}

function createGpsDotElement() {
  const outer = document.createElement('div')
  outer.setAttribute('aria-label', 'Your current location')
  outer.style.position = 'relative'
  outer.style.display = 'flex'
  outer.style.alignItems = 'center'
  outer.style.justifyContent = 'center'
  outer.style.width = '26px'
  outer.style.height = '26px'

  const halo = document.createElement('span')
  halo.style.position = 'absolute'
  halo.style.width = '26px'
  halo.style.height = '26px'
  halo.style.borderRadius = '9999px'
  halo.style.backgroundColor = 'rgba(113, 151, 130, 0.35)'

  const core = document.createElement('span')
  core.style.position = 'relative'
  core.style.width = '14px'
  core.style.height = '14px'
  core.style.borderRadius = '9999px'
  core.style.backgroundColor = '#719782'
  core.style.border = '2.5px solid #FFFFFF'
  core.style.boxShadow = '0 2px 6px rgba(38, 59, 53, 0.35)'

  outer.appendChild(halo)
  outer.appendChild(core)
  return outer
}

function createServiceButtonElement(place, isSelected) {
  const palette = SERVICE_PIN_COLORS[place.category] || {
    bg: '#719782',
    border: '#263B35',
    label: '•',
  }
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('aria-label', `${place.name} (${place.categoryLabel})`)
  btn.style.display = 'flex'
  btn.style.alignItems = 'center'
  btn.style.justifyContent = 'center'
  btn.style.width = isSelected ? '32px' : '28px'
  btn.style.height = isSelected ? '32px' : '28px'
  btn.style.borderRadius = '9999px'
  btn.style.backgroundColor = palette.bg
  btn.style.border = `2px solid ${palette.border}`
  btn.style.color = '#FFFFFF'
  btn.style.fontSize = '10px'
  btn.style.fontWeight = '700'
  btn.style.cursor = 'pointer'
  btn.style.boxShadow = isSelected
    ? '0 0 0 3px #FFFFFF, 0 6px 14px rgba(38, 59, 53, 0.32)'
    : '0 3px 8px rgba(38, 59, 53, 0.25)'
  btn.textContent = palette.label
  return btn
}

function buildPlacePopupNode(place) {
  const container = document.createElement('div')
  container.style.color = '#263B35'
  container.style.fontFamily = 'inherit'
  container.style.maxWidth = '210px'

  const title = document.createElement('p')
  title.style.fontSize = '13px'
  title.style.fontWeight = '700'
  title.style.margin = '0 0 2px 0'
  title.textContent = place.name

  const category = document.createElement('p')
  category.style.fontSize = '11px'
  category.style.color = '#4F665E'
  category.style.margin = '0 0 4px 0'
  category.textContent = place.categoryLabel

  const address = document.createElement('p')
  address.style.fontSize = '11px'
  address.style.color = '#4F665E'
  address.style.margin = '0 0 6px 0'
  address.textContent = place.address

  const badge = document.createElement('span')
  badge.style.display = 'inline-block'
  badge.style.padding = '2px 8px'
  badge.style.borderRadius = '9999px'
  badge.style.fontSize = '10px'
  badge.style.fontWeight = '600'
  badge.style.backgroundColor =
    place.openingStatus === 'OPEN'
      ? '#DCE9DF'
      : place.openingStatus === 'CLOSED'
        ? '#F6DDD2'
        : '#FAF9F6'
  badge.style.color = '#263B35'
  badge.style.border = '1px solid #E3E2DC'
  badge.textContent = place.openingLabel

  container.appendChild(title)
  container.appendChild(category)
  container.appendChild(address)
  container.appendChild(badge)

  const hoursNote = document.createElement('p')
  hoursNote.style.fontSize = '10px'
  hoursNote.style.color = '#4F665E'
  hoursNote.style.margin = '5px 0 0 0'
  hoursNote.textContent = place.openingHoursTag
    ? place.openingReason === 'CONDITIONAL'
      ? `Conditional hours: ${place.openingHoursTag}`
      : `Hours: ${place.openingHoursTag}`
    : 'Opening hours not recorded in OpenStreetMap'
  container.appendChild(hoursNote)

  if (place.estimatedPassLocalLabel) {
    const passNote = document.createElement('p')
    passNote.style.fontSize = '10px'
    passNote.style.fontWeight = '600'
    passNote.style.color = '#263B35'
    passNote.style.margin = '3px 0 0 0'
    passNote.textContent = `Est. pass-through: ${place.estimatedPassLocalLabel}`
    container.appendChild(passNote)
  }

  return container
}

/**
 * Interactive MapLibre GL JS viewport backed by OpenStreetMap vector tiles,
 * rendering routes, markers, zoom/pan controls, and OSM attribution.
 */
export function ExploreMapCanvas({
  deviceLocation,
  originCoords,
  destinationCoords,
  routes,
  selectedRouteId,
  onSelectRoute,
  nearbyPlaces,
  highlightedCorridorPlace = null,
  selectedPlaceId,
  onSelectPlace,
  advisories = null,
  focusTarget,
  recenterSignal,
  onRecenterClick,
  requestingLocation,
  mapPickTarget = null,
  onPickLocationOnMap = null,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const deviceMarkerRef = useRef(null)
  const originMarkerRef = useRef(null)
  const destinationMarkerRef = useRef(null)
  const serviceMarkersRef = useRef([])
  const activePopupRef = useRef(null)
  const advisoryPopupRef = useRef(null)
  const lastFittedKeyRef = useRef('')

  const initialCenterRef = useRef(deviceLocation || DEFAULT_MAP_CENTER)
  const initialZoomRef = useRef(deviceLocation ? 14 : DEFAULT_MAP_ZOOM)

  const onSelectRouteRef = useRef(onSelectRoute)
  const onSelectPlaceRef = useRef(onSelectPlace)
  const mapPickTargetRef = useRef(mapPickTarget)
  const onPickLocationOnMapRef = useRef(onPickLocationOnMap)

  const [webglSupported] = useState(() => checkWebGLSupported())
  const [styleReady, setStyleReady] = useState(false)
  const [tileError, setTileError] = useState('')
  const [initError, setInitError] = useState('')

  useEffect(() => {
    onSelectRouteRef.current = onSelectRoute
    onSelectPlaceRef.current = onSelectPlace
    mapPickTargetRef.current = mapPickTarget
    onPickLocationOnMapRef.current = onPickLocationOnMap
  })

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas?.()
    if (!canvas) return
    canvas.style.cursor = mapPickTarget ? 'crosshair' : ''
  }, [mapPickTarget])

  // Initialize MapLibre GL JS map once
  useEffect(() => {
    if (!webglSupported || !containerRef.current) {
      return undefined
    }

    let mapInstance
    try {
      mapInstance = new MapLibreMap({
        container: containerRef.current,
        style: appConfig.mapStyleUrl,
        center: [initialCenterRef.current.lng, initialCenterRef.current.lat],
        zoom: initialZoomRef.current,
        attributionControl: false,
      })
    } catch (error) {
      queueMicrotask(() => {
        setInitError(
          error?.message ||
            'Unable to initialize interactive OpenStreetMap view.',
        )
      })
      return undefined
    }

    mapRef.current = mapInstance

    mapInstance.addControl(
      new NavigationControl({ showCompass: false }),
      'bottom-right',
    )
    mapInstance.addControl(
      new AttributionControl({
        compact: true,
      }),
      'bottom-right',
    )

    let loaded = false
    mapInstance.on('load', () => {
      loaded = true
      setTileError('')

      if (!mapInstance.getSource(ADVISORIES_SOURCE_ID)) {
        mapInstance.addSource(ADVISORIES_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        })
      }

      if (!mapInstance.getLayer(ADVISORIES_FILL_LAYER_ID)) {
        mapInstance.addLayer({
          id: ADVISORIES_FILL_LAYER_ID,
          type: 'fill',
          source: ADVISORIES_SOURCE_ID,
          paint: {
            'fill-color': '#9D7BB5',
            'fill-opacity': 0.22,
          },
        })
      }

      if (!mapInstance.getLayer(ADVISORIES_OUTLINE_LAYER_ID)) {
        mapInstance.addLayer({
          id: ADVISORIES_OUTLINE_LAYER_ID,
          type: 'line',
          source: ADVISORIES_SOURCE_ID,
          paint: {
            'line-color': '#6D4E85',
            'line-width': 1.5,
            'line-dasharray': [2, 2],
            'line-opacity': 0.85,
          },
        })
      }

      mapInstance.on('click', ADVISORIES_FILL_LAYER_ID, (event) => {
        const props = event.features?.[0]?.properties
        if (!props) return
        advisoryPopupRef.current?.remove()
        advisoryPopupRef.current = new Popup({
          offset: 12,
          maxWidth: '230px',
        })
          .setLngLat([props.lng, props.lat])
          .setDOMContent(buildAdvisoryPopupNode(props))
          .addTo(mapInstance)
      })

      mapInstance.on('mouseenter', ADVISORIES_FILL_LAYER_ID, () => {
        mapInstance.getCanvas().style.cursor = 'pointer'
      })
      mapInstance.on('mouseleave', ADVISORIES_FILL_LAYER_ID, () => {
        mapInstance.getCanvas().style.cursor = ''
      })

      if (!mapInstance.getSource(ROUTES_SOURCE_ID)) {
        mapInstance.addSource(ROUTES_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        })
      }

      if (!mapInstance.getLayer(UNSELECTED_LAYER_ID)) {
        mapInstance.addLayer({
          id: UNSELECTED_LAYER_ID,
          type: 'line',
          source: ROUTES_SOURCE_ID,
          filter: ['!=', ['get', 'selected'], true],
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#8BA698',
            'line-width': 5,
            'line-opacity': 0.72,
          },
        })
      }

      if (!mapInstance.getLayer(SELECTED_LAYER_ID)) {
        mapInstance.addLayer({
          id: SELECTED_LAYER_ID,
          type: 'line',
          source: ROUTES_SOURCE_ID,
          filter: ['==', ['get', 'selected'], true],
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#263B35',
            'line-width': 7,
            'line-opacity': 0.96,
          },
        })
      }

      const handleLayerClick = (event) => {
        const routeId = event.features?.[0]?.properties?.routeId
        if (routeId) {
          onSelectRouteRef.current?.(routeId)
        }
      }

      for (const layerId of [UNSELECTED_LAYER_ID, SELECTED_LAYER_ID]) {
        mapInstance.on('click', layerId, handleLayerClick)
        mapInstance.on('mouseenter', layerId, () => {
          mapInstance.getCanvas().style.cursor = 'pointer'
        })
        mapInstance.on('mouseleave', layerId, () => {
          mapInstance.getCanvas().style.cursor = mapPickTargetRef.current
            ? 'crosshair'
            : ''
        })
      }

      mapInstance.on('click', (event) => {
        if (!mapPickTargetRef.current) return
        const { lat, lng } = event.lngLat || {}
        if (typeof lat === 'number' && typeof lng === 'number') {
          onPickLocationOnMapRef.current?.({ lat, lng })
        }
      })

      setStyleReady(true)
    })

    mapInstance.on('error', (event) => {
      if (!loaded && event?.error) {
        setTileError(
          'Unable to load OpenStreetMap map tiles right now. Route summaries remain usable when network connectivity allows.',
        )
      }
    })

    let resizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        mapInstance.resize()
      })
      resizeObserver.observe(containerRef.current)
    }

    return () => {
      resizeObserver?.disconnect()
      deviceMarkerRef.current?.remove()
      originMarkerRef.current?.remove()
      destinationMarkerRef.current?.remove()
      serviceMarkersRef.current.forEach((m) => m.remove())
      activePopupRef.current?.remove()
      advisoryPopupRef.current?.remove()
      mapInstance.remove()
      mapRef.current = null
      setStyleReady(false)
    }
  }, [webglSupported])

  const routesSignature = routes
    .map((route) => `${route.id}:${route.encodedPolyline}`)
    .join('|')

  // Sync OSRM routes into MapLibre GeoJSON layer and fit bounds on new route results
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return
    const source = map.getSource(ROUTES_SOURCE_ID)
    if (!source) return

    source.setData(buildRoutesGeoJson(routes, selectedRouteId))

    if (routes.length === 0) {
      lastFittedKeyRef.current = ''
      return
    }

    if (routesSignature && lastFittedKeyRef.current !== routesSignature) {
      const bounds = computeCombinedBounds(
        routes,
        [originCoords, destinationCoords].filter(Boolean),
      )
      if (bounds) {
        map.fitBounds(
          [
            [bounds.west, bounds.south],
            [bounds.east, bounds.north],
          ],
          {
            padding: { top: 88, right: 44, bottom: 44, left: 44 },
            maxZoom: 16,
            duration: 500,
          },
        )
      }
      lastFittedKeyRef.current = routesSignature
    }
  }, [
    destinationCoords,
    originCoords,
    routes,
    routesSignature,
    selectedRouteId,
    styleReady,
  ])

  // Sync generalized verified road advisories (~350 m circles) without affecting routes
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return
    const source = map.getSource(ADVISORIES_SOURCE_ID)
    if (!source) return
    advisoryPopupRef.current?.remove()
    advisoryPopupRef.current = null
    source.setData(buildAdvisoriesGeoJson(advisories?.verifiedActive || []))
  }, [advisories, styleReady])

  // Sync GPS device location marker
  useEffect(() => {
    deviceMarkerRef.current?.remove()
    deviceMarkerRef.current = null
    const map = mapRef.current
    if (!map || !deviceLocation) return

    deviceMarkerRef.current = new Marker({
      element: createGpsDotElement(),
      anchor: 'center',
    })
      .setLngLat([deviceLocation.lng, deviceLocation.lat])
      .addTo(map)
  }, [deviceLocation])

  // Sync Origin marker
  useEffect(() => {
    originMarkerRef.current?.remove()
    originMarkerRef.current = null
    const map = mapRef.current
    if (!map || !originCoords) return

    originMarkerRef.current = new Marker({
      element: createPinMarkerElement({
        bg: '#719782',
        border: '#263B35',
        labelText: 'A',
        ariaLabel: 'Starting point',
      }),
      anchor: 'center',
    })
      .setLngLat([originCoords.lng, originCoords.lat])
      .addTo(map)
  }, [originCoords])

  // Sync Destination marker
  useEffect(() => {
    destinationMarkerRef.current?.remove()
    destinationMarkerRef.current = null
    const map = mapRef.current
    if (!map || !destinationCoords) return

    destinationMarkerRef.current = new Marker({
      element: createPinMarkerElement({
        bg: '#263B35',
        border: '#FFFFFF',
        labelText: 'B',
        ariaLabel: 'Destination',
      }),
      anchor: 'center',
    })
      .setLngLat([destinationCoords.lng, destinationCoords.lat])
      .addTo(map)
  }, [destinationCoords])

  // Sync Overpass nearby service markers (+ highlighted route-corridor amenity) & popup
  useEffect(() => {
    serviceMarkersRef.current.forEach((m) => m.remove())
    serviceMarkersRef.current = []
    activePopupRef.current?.remove()
    activePopupRef.current = null

    const map = mapRef.current
    const combinedPlaces =
      highlightedCorridorPlace &&
      !nearbyPlaces.some((p) => p.id === highlightedCorridorPlace.id)
        ? [...nearbyPlaces, highlightedCorridorPlace]
        : nearbyPlaces

    if (!map || combinedPlaces.length === 0) return

    let disposed = false
    const createdMarkers = []
    for (const place of combinedPlaces) {
      if (!place?.location) continue
      const isSelected = place.id === selectedPlaceId
      const el = createServiceButtonElement(place, isSelected)
      el.addEventListener('click', (event) => {
        event.stopPropagation()
        onSelectPlaceRef.current?.(place.id)
      })

      const marker = new Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([place.location.lng, place.location.lat])
        .addTo(map)

      createdMarkers.push(marker)

      if (isSelected) {
        const isDesktop =
          typeof window !== 'undefined' && window.innerWidth >= 1024
        const popup = new Popup({
          offset: 18,
          anchor: isDesktop ? 'bottom' : 'top',
          closeButton: true,
          maxWidth: '230px',
        })
          .setLngLat([place.location.lng, place.location.lat])
          .setDOMContent(buildPlacePopupNode(place))
          .addTo(map)

        popup.on('close', () => {
          if (!disposed) {
            onSelectPlaceRef.current?.(null)
          }
        })
        activePopupRef.current = popup
      }
    }

    serviceMarkersRef.current = createdMarkers

    return () => {
      disposed = true
      createdMarkers.forEach((m) => m.remove())
      activePopupRef.current?.remove()
      activePopupRef.current = null
    }
  }, [highlightedCorridorPlace, nearbyPlaces, selectedPlaceId])

  // Pan to focused location or newly picked place, keeping markers/popups clear of floating search card
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusTarget) return
    const isDesktop =
      typeof window !== 'undefined' && window.innerWidth >= 1024
    map.easeTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: Math.max(map.getZoom(), 15),
      padding: isDesktop
        ? { top: 240, right: 24, bottom: 40, left: 420 }
        : { top: 168, right: 20, bottom: 195, left: 20 },
      duration: 450,
    })
  }, [focusTarget])

  // Recenter explicitly onto user's GPS coordinates
  useEffect(() => {
    const map = mapRef.current
    if (!map || !deviceLocation || recenterSignal === 0) return
    map.easeTo({
      center: [deviceLocation.lng, deviceLocation.lat],
      zoom: 15,
      duration: 450,
    })
  }, [deviceLocation, recenterSignal])

  if (!webglSupported || initError) {
    return (
      <div className="relative w-full h-full min-h-[260px] flex items-center justify-center p-4 pt-36 pb-16 lg:pt-6 lg:pb-6 lg:pl-[416px] bg-sage/20">
        <div
          role="alert"
          className="w-full max-w-sm rounded-[var(--radius-lg)] bg-surface border border-danger-soft/35 p-5 shadow-[var(--sp-shadow-card)] text-center space-y-2.5"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-peach/65 text-danger-soft">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-forest">
            Interactive map renderer unavailable
          </h2>
          <p className="text-xs leading-relaxed text-forest-muted">
            {initError ||
              'This browser session does not support WebGL required by MapLibre GL JS. You can still search OpenStreetMap places and compare OSRM routes using the panels.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRecenterClick}
          disabled={requestingLocation}
          aria-label="Enable or refresh current location"
          title="Enable or refresh current location"
          className="absolute bottom-4 right-3 z-20 inline-flex h-11 items-center gap-2 px-3.5 rounded-full bg-surface border border-border-subtle text-xs font-semibold text-forest shadow-[var(--sp-shadow-card)] hover:bg-sage/45 transition-colors cursor-pointer disabled:opacity-60"
        >
          <LocateFixed className="h-4 w-4 text-muted-green" aria-hidden="true" />
          <span>{deviceLocation ? 'GPS Ready' : 'Enable Location'}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="relative w-full h-full min-h-[260px] bg-sage/20">
      <div
        ref={containerRef}
        aria-label="OpenStreetMap interactive map"
        className="w-full h-full"
      />

      {!styleReady && !tileError && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-ivory/75">
          <LoadingIndicator label="Loading OpenStreetMap view" showLabel />
        </div>
      )}

      {tileError && (
        <div
          role="status"
          className="absolute bottom-4 left-3 right-16 z-10 max-w-md rounded-[var(--radius-md)] bg-surface/95 border border-danger-soft/35 px-3 py-2 text-xs text-forest shadow-[var(--sp-shadow-card)]"
        >
          {tileError}
        </div>
      )}

      {/* Minimal Recenter Location Control kept clear of MapLibre bottom-right zoom & attribution */}
      <button
        type="button"
        onClick={onRecenterClick}
        disabled={requestingLocation}
        aria-label="Recenter on current location"
        title="Recenter on current location"
        className="absolute bottom-28 right-2.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface border border-border-subtle text-forest shadow-[var(--sp-shadow-card)] hover:bg-sage/45 transition-colors cursor-pointer disabled:opacity-60"
      >
        <LocateFixed className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  )
}
