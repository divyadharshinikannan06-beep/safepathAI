import { useCallback, useEffect, useRef, useState } from 'react'

const INITIAL_STATE = {
  status: 'idle',
  coords: null,
  accuracy: null,
  errorMessage: '',
}

/**
 * Explicit opt-in browser geolocation hook.
 * Never requests location automatically on mount; only prompts when
 * `requestLocation()` is invoked by direct user action.
 */
export function useGeolocation() {
  const [state, setState] = useState(INITIAL_STATE)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const requestLocation = useCallback(({ onSuccess, onError } = {}) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== 'function'
    ) {
      const errorMessage =
        'Location services are not supported in this browser or device.'
      setState({
        status: 'unsupported',
        coords: null,
        accuracy: null,
        errorMessage,
      })
      onError?.(errorMessage, 'unsupported')
      return
    }

    setState((prev) => ({
      ...prev,
      status: 'requesting',
      errorMessage: '',
    }))

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current) return
        const coords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }
        const accuracy =
          typeof position.coords.accuracy === 'number'
            ? Math.round(position.coords.accuracy)
            : null
        setState({
          status: 'granted',
          coords,
          accuracy,
          errorMessage: '',
        })
        onSuccess?.(coords, accuracy)
      },
      (error) => {
        if (!mountedRef.current) return

        if (error?.code === 1) {
          const errorMessage =
            'Location permission was denied. Enable location access in your browser settings to share your position.'
          setState({
            status: 'denied',
            coords: null,
            accuracy: null,
            errorMessage,
          })
          onError?.(errorMessage, 'denied')
          return
        }

        if (error?.code === 3) {
          const errorMessage =
            'Location lookup timed out. Check your signal and try again.'
          setState({
            status: 'timeout',
            coords: null,
            accuracy: null,
            errorMessage,
          })
          onError?.(errorMessage, 'timeout')
          return
        }

        const errorMessage =
          'Current location is temporarily unavailable. Check device location services and try again.'
        setState({
          status: 'unavailable',
          coords: null,
          accuracy: null,
          errorMessage,
        })
        onError?.(errorMessage, 'unavailable')
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      },
    )
  }, [])

  return {
    ...state,
    requestLocation,
  }
}
