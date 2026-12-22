import { AlertCircle, Map as MapIcon } from 'lucide-react'
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { appConfig } from '../../services/config'
import { computeCombinedBounds, decodeEncodedPolyline } from '../../utils/polyline'
import { LoadingIndicator } from '../LoadingIndicator'

setWorkerUrl(maplibreWorkerUrl)

const ROUTE_SOURCE_ID = 'safepath-journey-route-source'
const ROUTE_LAYER_ID = 'safepath-journey-route-layer'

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

function createPinEl({ bg, border, label, ariaLabel }) {
  const el = document.createElement('div')
  el.setAttribute('aria-label', ariaLabel)
  el.style.display = 'flex'
  el.style.alignItems = 'center'
  el.style.justifyContent = 'center'
  el.style.width = '26px'
  el.style.height = '26px'
  el.style.borderRadius = '9999px'
  el.style.backgroundColor = bg
  el.style.border = `2px solid ${border}`
  el.style.color = '#FFFFFF'
  el.style.fontSize = '11px'
  el.style.fontWeight = '700'
  el.textContent = label
  return el
}

function createLiveDotEl() {
  const outer = document.createElement('div')
  outer.setAttribute('aria-label', 'Foreground journey position')
  outer.style.position = 'relative'
  outer.style.width = '24px'
  outer.style.height = '24px'
  outer.style.display = 'flex'
  outer.style.alignItems = 'center'
  outer.style.justifyContent = 'center'

  const ring = document.createElement('span')
  ring.style.position = 'absolute'
  ring.style.inset = '0'
  ring.style.borderRadius = '9999px'
  ring.style.backgroundColor = 'rgba(113, 151, 130, 0.35)'

  const core = document.createElement('span')
  core.style.position = 'relative'
  core.style.width = '12px'
  core.style.height = '12px'
  core.style.borderRadius = '9999px'
  core.style.backgroundColor = '#263B35'
  core.style.border = '2px solid #FFFFFF'

  outer.appendChild(ring)
  outer.appendChild(core)
  return outer
}

export function JourneyRouteMap({
  encodedPolyline = '',
  currentCoords = null,
  isTrackingForeground = false,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const startMarkerRef = useRef(null)
  const endMarkerRef = useRef(null)
  const gpsMarkerRef = useRef(null)

  const [webglSupported] = useState(() => checkWebGLSupported())
  const [styleReady, setStyleReady] = useState(false)
  const [tileError, setTileError] = useState('')
  const [initError, setInitError] = useState('')

  const points = useMemo(
    () => decodeEncodedPolyline(encodedPolyline),
    [encodedPolyline],
  )

  useEffect(() => {
    if (!webglSupported || !containerRef.current) return undefined

    let mapInstance
    try {
      mapInstance = new MapLibreMap({
        container: containerRef.current,
        style: appConfig.mapStyleUrl,
        center: points[0] ? [points[0].lng, points[0].lat] : [80.2707, 13.0827],
        zoom: points[0] ? 13 : 11,
        attributionControl: false,
      })
    } catch (error) {
      queueMicrotask(() => {
        setInitError(error?.message || 'Unable to load route preview map.')
      })
      return undefined
    }

    mapRef.current = mapInstance
    mapInstance.addControl(
      new NavigationControl({ showCompass: false }),
      'bottom-right',
    )
    mapInstance.addControl(
      new AttributionControl({ compact: true }),
      'bottom-right',
    )

    mapInstance.on('load', () => {
      if (!mapInstance.getSource(ROUTE_SOURCE_ID)) {
        mapInstance.addSource(ROUTE_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        })
      }
      if (!mapInstance.getLayer(ROUTE_LAYER_ID)) {
        mapInstance.addLayer({
          id: ROUTE_LAYER_ID,
          type: 'line',
          source: ROUTE_SOURCE_ID,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#263B35',
            'line-width': 5,
            'line-opacity': 0.92,
          },
        })
      }
      setStyleReady(true)
    })

    mapInstance.on('error', (event) => {
      if (event?.error?.message?.toLowerCase().includes('style')) {
        setTileError(
          'OpenStreetMap map tiles are unavailable right now. Progress metrics and check-ins remain active.',
        )
      }
    })

    const ro = new ResizeObserver(() => mapInstance.resize())
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      startMarkerRef.current?.remove()
      endMarkerRef.current?.remove()
      gpsMarkerRef.current?.remove()
      mapInstance.remove()
      mapRef.current = null
      setStyleReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglSupported])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return
    const src = map.getSource(ROUTE_SOURCE_ID)
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features:
          points.length >= 2
            ? [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: points.map((p) => [p.lng, p.lat]),
                  },
                },
              ]
            : [],
      })
    }

    startMarkerRef.current?.remove()
    endMarkerRef.current?.remove()
    if (points.length >= 2) {
      startMarkerRef.current = new Marker({
        element: createPinEl({
          bg: '#719782',
          border: '#263B35',
          label: 'A',
          ariaLabel: 'Journey start',
        }),
      })
        .setLngLat([points[0].lng, points[0].lat])
        .addTo(map)

      const last = points[points.length - 1]
      endMarkerRef.current = new Marker({
        element: createPinEl({
          bg: '#263B35',
          border: '#FFFFFF',
          label: 'B',
          ariaLabel: 'Journey destination',
        }),
      })
        .setLngLat([last.lng, last.lat])
        .addTo(map)

      const bounds = computeCombinedBounds(
        [{ decodedPath: points }],
        currentCoords ? [currentCoords] : [],
      )
      if (bounds) {
        map.fitBounds(
          [
            [bounds.west, bounds.south],
            [bounds.east, bounds.north],
          ],
          { padding: 40, maxZoom: 15, duration: 400 },
        )
      }
    }
  }, [points, styleReady, currentCoords])

  useEffect(() => {
    const map = mapRef.current
    gpsMarkerRef.current?.remove()
    gpsMarkerRef.current = null
    if (!map || !styleReady || !currentCoords) return

    gpsMarkerRef.current = new Marker({ element: createLiveDotEl() })
      .setLngLat([currentCoords.lng, currentCoords.lat])
      .addTo(map)
  }, [currentCoords, styleReady])

  if (!webglSupported || initError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-border-subtle bg-sage/30 p-5 text-center space-y-2 min-h-[220px] flex flex-col items-center justify-center">
        <MapIcon className="h-6 w-6 text-forest" aria-hidden="true" />
        <p className="text-xs font-semibold text-forest">
          Route Map Preview Unavailable
        </p>
        <p className="text-[11px] text-forest-muted max-w-xs">
          {initError ||
            'WebGL is unsupported in this browser. Route progress percentages and check-in timers remain active.'}
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-[var(--radius-lg)] overflow-hidden border border-border-subtle bg-surface flex flex-col">
      <div className="relative h-[220px] sm:h-[260px] w-full bg-[#EDEAE2]">
        <div
          ref={containerRef}
          className="w-full h-full"
          aria-label="Active Journey Guardian OpenStreetMap preview"
        />
        {!styleReady && (
          <div className="absolute inset-0 bg-ivory/80 flex items-center justify-center pointer-events-none">
            <LoadingIndicator label="Loading route map" showLabel />
          </div>
        )}
        {tileError && (
          <div
            role="status"
            className="absolute top-2.5 left-2.5 right-2.5 rounded-[var(--radius-sm)] bg-surface/95 border border-danger-soft/30 px-2.5 py-1.5 text-[11px] text-forest flex items-center gap-2"
          >
            <AlertCircle className="h-3.5 w-3.5 text-danger-soft shrink-0" aria-hidden="true" />
            <span>{tileError}</span>
          </div>
        )}
      </div>

      <div className="border-t border-border-subtle px-3 py-2 text-[11px] text-forest-muted">
        {isTrackingForeground
          ? 'Foreground GPS active while tab remains open • Stops automatically when journey ends.'
          : 'Route overview • GPS tracking paused or disabled.'}
      </div>
    </div>
  )
}
