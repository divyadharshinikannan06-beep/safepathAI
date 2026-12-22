import { AlertCircle, ShieldAlert } from 'lucide-react'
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
import { appConfig } from '../../services/config'
import {
  formatApproximateDateTime,
  getCategoryMeta,
  getFreshnessMeta,
  getVerificationMeta,
} from '../../utils/hazardDisplay'
import { LoadingIndicator } from '../LoadingIndicator'

setWorkerUrl(maplibreWorkerUrl)

const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 }
const DEFAULT_ZOOM = 4.4

const ZONES_SOURCE_ID = 'safepath-hazard-zones-source'
const ZONES_FILL_LAYER_ID = 'safepath-hazard-zones-fill'
const ZONES_OUTLINE_LAYER_ID = 'safepath-hazard-zones-outline'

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

/**
 * Generates an approximate geographic polygon ring around a generalized zone center
 * (~350 m radius) so the map visually communicates area uncertainty instead of
 * pinpoint personal coordinates.
 */
function createApproxCircleRing(lng, lat, radiusMeters = 350, steps = 28) {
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

function buildZonesGeoJson(reports, selectedReportId) {
  const features = []
  for (const report of reports) {
    const lat = report?.generalizedLocation?.lat
    const lng = report?.generalizedLocation?.lng
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue

    const categoryMeta = getCategoryMeta(report.category)
    const freshnessMeta = getFreshnessMeta(report)
    const isSelected = report.id === selectedReportId
    const radius = report.generalizationRadiusMeters || 350

    features.push({
      type: 'Feature',
      properties: {
        reportId: report.id,
        fillColor: categoryMeta.mapFillColor,
        borderColor: categoryMeta.mapBorderColor,
        fillOpacity: freshnessMeta.isInactive
          ? 0.12
          : isSelected
            ? 0.34
            : report.verificationStatus === 'VERIFIED'
              ? 0.26
              : 0.16,
        lineWidth: isSelected ? 2.5 : 1.5,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [createApproxCircleRing(lng, lat, radius)],
      },
    })
  }

  return {
    type: 'FeatureCollection',
    features,
  }
}

function createZoneBadgeElement(report, isSelected) {
  const categoryMeta = getCategoryMeta(report.category)
  const freshnessMeta = getFreshnessMeta(report)
  const isVerified = report.verificationStatus === 'VERIFIED'

  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute(
    'aria-label',
    `${categoryMeta.label} advisory near ${report.areaLabel} (${radiusLabel(report)})`,
  )
  button.style.display = 'flex'
  button.style.alignItems = 'center'
  button.style.justifyContent = 'center'
  button.style.padding = '3px 7px'
  button.style.borderRadius = '9999px'
  button.style.backgroundColor = freshnessMeta.isInactive
    ? '#EEF1ED'
    : isVerified
      ? '#263B35'
      : '#FFFFFF'
  button.style.color = freshnessMeta.isInactive
    ? '#5E6863'
    : isVerified
      ? '#FAF9F6'
      : '#263B35'
  button.style.border = `2px solid ${categoryMeta.mapBorderColor}`
  button.style.fontSize = '10px'
  button.style.fontWeight = '700'
  button.style.cursor = 'pointer'
  button.style.whiteSpace = 'nowrap'
  button.style.boxShadow = isSelected
    ? '0 0 0 3px #DCE9DF, 0 6px 14px rgba(38, 59, 53, 0.28)'
    : '0 2px 6px rgba(38, 59, 53, 0.2)'
  button.textContent = categoryMeta.shortLabel
  return button
}

function radiusLabel(report) {
  return `approx. ${report?.generalizationRadiusMeters || 350} m zone`
}

function buildHazardPopupNode(report) {
  const categoryMeta = getCategoryMeta(report.category)
  const verificationMeta = getVerificationMeta(report.verificationStatus)
  const freshnessMeta = getFreshnessMeta(report)

  const container = document.createElement('div')
  container.style.color = '#263B35'
  container.style.fontFamily = 'inherit'
  container.style.maxWidth = '230px'

  const title = document.createElement('p')
  title.style.fontSize = '12.5px'
  title.style.fontWeight = '700'
  title.style.margin = '0 0 2px 0'
  title.textContent = report.areaLabel

  const catLine = document.createElement('p')
  catLine.style.fontSize = '11px'
  catLine.style.color = '#4F665E'
  catLine.style.margin = '0 0 6px 0'
  catLine.textContent = `${categoryMeta.label} • ${radiusLabel(report)}`

  const badgeRow = document.createElement('div')
  badgeRow.style.display = 'flex'
  badgeRow.style.flexWrap = 'wrap'
  badgeRow.style.gap = '4px'
  badgeRow.style.marginBottom = '6px'

  const vBadge = document.createElement('span')
  vBadge.style.padding = '2px 7px'
  vBadge.style.borderRadius = '9999px'
  vBadge.style.fontSize = '10px'
  vBadge.style.fontWeight = '600'
  vBadge.style.backgroundColor =
    report.verificationStatus === 'VERIFIED' ? '#DCE9DF' : '#E8E1F4'
  vBadge.style.color = '#263B35'
  vBadge.textContent = verificationMeta.shortLabel

  const fBadge = document.createElement('span')
  fBadge.style.padding = '2px 7px'
  fBadge.style.borderRadius = '9999px'
  fBadge.style.fontSize = '10px'
  fBadge.style.fontWeight = '600'
  fBadge.style.backgroundColor = '#FAF9F6'
  fBadge.style.border = '1px solid #DFDDD6'
  fBadge.style.color = '#263B35'
  fBadge.textContent = freshnessMeta.label

  badgeRow.appendChild(vBadge)
  badgeRow.appendChild(fBadge)

  const desc = document.createElement('p')
  desc.style.fontSize = '11px'
  desc.style.lineHeight = '1.35'
  desc.style.margin = '0 0 5px 0'
  desc.textContent = report.description

  const meta = document.createElement('p')
  meta.style.fontSize = '10px'
  meta.style.color = '#4F665E'
  meta.style.margin = '0'
  meta.textContent = `Reported: ${formatApproximateDateTime(report.reportedAt)}`

  container.appendChild(title)
  container.appendChild(catLine)
  container.appendChild(badgeRow)
  container.appendChild(desc)
  container.appendChild(meta)

  return container
}

/**
 * Interactive MapLibre GL JS view displaying generalized (~350 m) community road
 * hazard zones without exposing pinpoint private addresses.
 */
export function HazardAdvisoryMap({
  reports = [],
  selectedReportId = null,
  onSelectReport,
  focusSignal = 0,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const activePopupRef = useRef(null)
  const lastFitSignatureRef = useRef('')
  const onSelectReportRef = useRef(onSelectReport)

  const [webglSupported] = useState(() => checkWebGLSupported())
  const [styleReady, setStyleReady] = useState(false)
  const [tileError, setTileError] = useState('')
  const [initError, setInitError] = useState('')

  useEffect(() => {
    onSelectReportRef.current = onSelectReport
  })

  useEffect(() => {
    if (!webglSupported || !containerRef.current) {
      return undefined
    }

    let mapInstance
    try {
      mapInstance = new MapLibreMap({
        container: containerRef.current,
        style: appConfig.mapStyleUrl,
        center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
        zoom: DEFAULT_ZOOM,
        attributionControl: false,
      })
    } catch (error) {
      queueMicrotask(() => {
        setInitError(
          error?.message ||
            'Unable to initialize interactive hazard zone map.',
        )
      })
      return undefined
    }

    mapRef.current = mapInstance

    mapInstance.addControl(
      new AttributionControl({ compact: true }),
      'bottom-right',
    )
    mapInstance.addControl(
      new NavigationControl({ showCompass: false }),
      'bottom-right',
    )

    mapInstance.on('load', () => {
      if (!mapInstance.getSource(ZONES_SOURCE_ID)) {
        mapInstance.addSource(ZONES_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        })
      }

      if (!mapInstance.getLayer(ZONES_FILL_LAYER_ID)) {
        mapInstance.addLayer({
          id: ZONES_FILL_LAYER_ID,
          type: 'fill',
          source: ZONES_SOURCE_ID,
          paint: {
            'fill-color': ['get', 'fillColor'],
            'fill-opacity': ['get', 'fillOpacity'],
          },
        })
      }

      if (!mapInstance.getLayer(ZONES_OUTLINE_LAYER_ID)) {
        mapInstance.addLayer({
          id: ZONES_OUTLINE_LAYER_ID,
          type: 'line',
          source: ZONES_SOURCE_ID,
          paint: {
            'line-color': ['get', 'borderColor'],
            'line-width': ['get', 'lineWidth'],
            'line-opacity': 0.8,
          },
        })
      }

      mapInstance.on('click', ZONES_FILL_LAYER_ID, (event) => {
        const clickedId = event.features?.[0]?.properties?.reportId
        if (clickedId) {
          onSelectReportRef.current?.(clickedId)
        }
      })

      mapInstance.on('mouseenter', ZONES_FILL_LAYER_ID, () => {
        mapInstance.getCanvas().style.cursor = 'pointer'
      })
      mapInstance.on('mouseleave', ZONES_FILL_LAYER_ID, () => {
        mapInstance.getCanvas().style.cursor = ''
      })

      setStyleReady(true)
    })

    mapInstance.on('error', (event) => {
      const message = event?.error?.message || ''
      if (message.toLowerCase().includes('style')) {
        setTileError(
          'Unable to load OpenStreetMap tiles right now. Hazard reports remain accessible in list view.',
        )
      }
    })

    const resizeObserver = new ResizeObserver(() => {
      mapInstance.resize()
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      for (const marker of markersRef.current) {
        marker.remove()
      }
      markersRef.current = []
      if (activePopupRef.current) {
        activePopupRef.current.remove()
        activePopupRef.current = null
      }
      mapInstance.remove()
      mapRef.current = null
      setStyleReady(false)
    }
  }, [webglSupported])

  useEffect(() => {
    const mapInstance = mapRef.current
    if (!mapInstance || !styleReady) return

    const source = mapInstance.getSource(ZONES_SOURCE_ID)
    if (source) {
      source.setData(buildZonesGeoJson(reports, selectedReportId))
    }

    for (const marker of markersRef.current) {
      marker.remove()
    }
    markersRef.current = []

    if (activePopupRef.current) {
      activePopupRef.current.remove()
      activePopupRef.current = null
    }

    for (const report of reports) {
      const lat = report?.generalizedLocation?.lat
      const lng = report?.generalizedLocation?.lng
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue

      const isSelected = report.id === selectedReportId
      const element = createZoneBadgeElement(report, isSelected)
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        onSelectReportRef.current?.(report.id)
      })

      const marker = new Marker({ element, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(mapInstance)

      markersRef.current.push(marker)

      if (isSelected) {
        const popup = new Popup({ offset: 18, maxWidth: '245px' })
          .setLngLat([lng, lat])
          .setDOMContent(buildHazardPopupNode(report))
          .addTo(mapInstance)
        activePopupRef.current = popup
      }
    }

    if (reports.length > 0) {
      const signature = reports.map((r) => r.id).join(',')
      if (signature !== lastFitSignatureRef.current) {
        lastFitSignatureRef.current = signature
        let minLat = Infinity
        let maxLat = -Infinity
        let minLng = Infinity
        let maxLng = -Infinity
        for (const r of reports) {
          const lat = r?.generalizedLocation?.lat
          const lng = r?.generalizedLocation?.lng
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
          if (lat < minLat) minLat = lat
          if (lat > maxLat) maxLat = lat
          if (lng < minLng) minLng = lng
          if (lng > maxLng) maxLng = lng
        }

        if (Number.isFinite(minLat) && Number.isFinite(minLng)) {
          if (Math.abs(maxLat - minLat) < 0.005 && Math.abs(maxLng - minLng) < 0.005) {
            mapInstance.flyTo({
              center: [minLng, minLat],
              zoom: 14,
              duration: 500,
            })
          } else {
            mapInstance.fitBounds(
              [
                [minLng, minLat],
                [maxLng, maxLat],
              ],
              { padding: 54, maxZoom: 15, duration: 500 },
            )
          }
        }
      }
    }
  }, [reports, selectedReportId, styleReady])

  useEffect(() => {
    const mapInstance = mapRef.current
    if (!mapInstance || !styleReady || !selectedReportId) return
    const match = reports.find((r) => r.id === selectedReportId)
    if (!match?.generalizedLocation) return

    mapInstance.flyTo({
      center: [match.generalizedLocation.lng, match.generalizedLocation.lat],
      zoom: Math.max(mapInstance.getZoom(), 14.2),
      duration: 550,
    })
  }, [focusSignal, selectedReportId, reports, styleReady])

  if (!webglSupported || initError) {
    return (
      <div className="h-full min-h-[280px] rounded-[var(--radius-lg)] border border-border-subtle bg-sage/35 p-6 flex flex-col items-center justify-center text-center">
        <div className="h-11 w-11 rounded-full bg-surface border border-border-subtle flex items-center justify-center mb-3 text-forest">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-forest">
          Interactive Zone Map Unavailable in This Browser
        </h3>
        <p className="mt-1.5 text-xs text-forest-muted max-w-sm leading-relaxed">
          {initError ||
            'WebGL acceleration is disabled or unsupported here. You can still filter, review, and submit ~350 m generalized advisories in the list view.'}
        </p>
      </div>
    )
  }

  return (
    <div className="h-full min-h-[280px] w-full rounded-[var(--radius-lg)] overflow-hidden border border-border-subtle bg-surface flex flex-col">
      <div className="relative flex-1 min-h-[240px] w-full bg-[#EDEAE2]">
        <div
          ref={containerRef}
          className="w-full h-full min-h-[240px]"
          aria-label="Generalized road hazard zones OpenStreetMap view"
        />

        {!styleReady && (
          <div className="absolute inset-0 bg-ivory/80 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
            <LoadingIndicator label="Loading zone map" showLabel />
          </div>
        )}

        {tileError && (
          <div
            role="status"
            className="absolute top-3 left-3 right-3 rounded-[var(--radius-md)] bg-surface/95 border border-danger-soft/30 px-3 py-2 text-xs text-forest flex items-center gap-2 shadow-sm"
          >
            <AlertCircle
              className="h-4 w-4 text-danger-soft shrink-0"
              aria-hidden="true"
            />
            <span>{tileError}</span>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border-subtle bg-surface px-3 py-2 text-[11px] text-forest-muted leading-snug">
        <span className="font-semibold text-forest">Privacy protection:</span>{' '}
        Zones show ~350 m rounded public corridors, never exact addresses.
      </div>
    </div>
  )
}
