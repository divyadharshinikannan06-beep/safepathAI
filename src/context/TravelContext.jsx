import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import {
  COMPANION_STORAGE_KEY,
  EMPTY_TRAVEL_SNAPSHOT,
  TRAVEL_STORAGE_KEY,
} from '../utils/travelContextSanitizer'
import { TravelContext } from './travelContextValue'

function readStoredTravelSnapshot() {
  if (typeof sessionStorage === 'undefined') return EMPTY_TRAVEL_SNAPSHOT
  try {
    const raw = sessionStorage.getItem(TRAVEL_STORAGE_KEY)
    if (!raw) return EMPTY_TRAVEL_SNAPSHOT
    const parsed = JSON.parse(raw)
    return {
      ...EMPTY_TRAVEL_SNAPSHOT,
      ...parsed,
    }
  } catch {
    return EMPTY_TRAVEL_SNAPSHOT
  }
}

export function TravelProvider({ children }) {
  const { isAuthenticated, initializing } = useAuth()
  const [travelSnapshot, setTravelSnapshot] = useState(readStoredTravelSnapshot)

  const updateTravelSnapshot = useCallback((partialOrUpdater) => {
    setTravelSnapshot((prev) => {
      const partial =
        typeof partialOrUpdater === 'function'
          ? partialOrUpdater(prev)
          : partialOrUpdater
      const next = {
        ...prev,
        ...partial,
        updatedAt: new Date().toISOString(),
      }
      if (typeof sessionStorage !== 'undefined') {
        try {
          sessionStorage.setItem(TRAVEL_STORAGE_KEY, JSON.stringify(next))
        } catch {
          // Ignore quota issues silently
        }
      }
      return next
    })
  }, [])

  const clearTravelSnapshot = useCallback(() => {
    setTravelSnapshot(EMPTY_TRAVEL_SNAPSHOT)
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(TRAVEL_STORAGE_KEY)
    }
  }, [])

  useEffect(() => {
    if (!initializing && !isAuthenticated) {
      queueMicrotask(() => {
        setTravelSnapshot(EMPTY_TRAVEL_SNAPSHOT)
      })
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(TRAVEL_STORAGE_KEY)
        sessionStorage.removeItem(COMPANION_STORAGE_KEY)
      }
    }
  }, [initializing, isAuthenticated])

  const value = useMemo(
    () => ({
      travelSnapshot,
      updateTravelSnapshot,
      clearTravelSnapshot,
    }),
    [clearTravelSnapshot, travelSnapshot, updateTravelSnapshot],
  )

  return (
    <TravelContext.Provider value={value}>{children}</TravelContext.Provider>
  )
}
