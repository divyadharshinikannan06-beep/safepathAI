import { useContext } from 'react'
import { PreferencesContext } from '../context/preferencesContextValue'

export function usePreferences() {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used inside a PreferencesProvider')
  }
  return ctx
}
