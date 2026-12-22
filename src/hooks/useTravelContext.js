import { useContext } from 'react'
import { TravelContext } from '../context/travelContextValue'

export function useTravelContext() {
  const ctx = useContext(TravelContext)
  if (!ctx) {
    throw new Error('useTravelContext must be used inside a TravelProvider')
  }
  return ctx
}
