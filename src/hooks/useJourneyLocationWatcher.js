import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Explicit foreground-only GPS watcher for active Journey Guardian sessions.
 * Immediately clears `watchPosition` on unmount, permission withdrawal, or journey end.
 * Never activates hidden or background location tracking.
 */
export function useJourneyLocationWatcher({ enabled = false, onPositionUpdate }) {
  const [gpsStatus, setGpsStatus] = useState('idle')
  const [coords, setCoords] = useState(null)
  const [accuracy, setAccuracy] = useState(null)
  const [lastFixAt, setLastFixAt] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  const watchIdRef = useRef(null)
  const onUpdateRef = useRef(onPositionUpdate)

  useEffect(() => {
    onUpdateRef.current = onPositionUpdate
  })

  const clearWatcher = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation?.clearWatch
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current)
    }
    watchIdRef.current = null
  }, [])

  const stopWatching = useCallback(() => {
    clearWatcher()
    setGpsStatus('stopped')
  }, [clearWatcher])

  useEffect(() => {
    if (!enabled) {
      clearWatcher()
      queueMicrotask(() => {
        setGpsStatus((prev) => (prev === 'watching' ? 'stopped' : prev))
      })
      return undefined
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.watchPosition !== 'function'
    ) {
      queueMicrotask(() => {
        setGpsStatus('unavailable')
        setErrorMessage(
          'Browser geolocation is unsupported on this device. Time-based check-in reminders remain active.',
        )
      })
      return undefined
    }

    queueMicrotask(() => {
      setGpsStatus('watching')
      setErrorMessage('')
    })

    const id = navigator.geolocation.watchPosition(
      (position) => {
        const nextCoords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }
        const nextAccuracy =
          typeof position.coords.accuracy === 'number'
            ? Math.round(position.coords.accuracy)
            : null
        const nowIso = new Date().toISOString()
        setGpsStatus(
          nextAccuracy && nextAccuracy > 150 ? 'inaccurate' : 'watching',
        )
        setCoords(nextCoords)
        setAccuracy(nextAccuracy)
        setLastFixAt(nowIso)
        setErrorMessage('')
        onUpdateRef.current?.({
          coords: nextCoords,
          accuracy: nextAccuracy,
          timestamp: nowIso,
        })
      },
      (error) => {
        if (error?.code === 1) {
          clearWatcher()
          setGpsStatus('denied')
          setErrorMessage(
            'Location permission was denied. Check-in timers stay active without GPS progress tracking.',
          )
          return
        }
        if (error?.code === 3) {
          setGpsStatus('timeout')
          setErrorMessage(
            'GPS fix timed out — keep SafePath open in the foreground to retry.',
          )
          return
        }
        setGpsStatus('unavailable')
        setErrorMessage(
          'Location signal unavailable right now. Check-in reminders remain active.',
        )
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
      },
    )

    watchIdRef.current = id
    return () => {
      clearWatcher()
    }
  }, [clearWatcher, enabled])

  return {
    gpsStatus,
    coords,
    accuracy,
    lastFixAt,
    errorMessage,
    stopWatching,
  }
}
