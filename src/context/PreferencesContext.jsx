import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import {
  fetchProfileAndPreferences,
  updateUserPreferences,
} from '../services/profileService'
import { DEFAULT_USER_PREFERENCES } from '../utils/preferencesDefaults'
import { PreferencesContext } from './preferencesContextValue'

export function PreferencesProvider({ children }) {
  const { isAuthenticated, initializing } = useAuth()
  const [preferences, setPreferences] = useState(DEFAULT_USER_PREFERENCES)
  const [accountMeta, setAccountMeta] = useState(null)
  const [providerSupport, setProviderSupport] = useState(null)
  const [trustedContactsCount, setTrustedContactsCount] = useState(0)
  const [loadingPreferences, setLoadingPreferences] = useState(false)

  useEffect(() => {
    if (initializing) return undefined
    if (!isAuthenticated) {
      queueMicrotask(() => {
        setPreferences(DEFAULT_USER_PREFERENCES)
        setAccountMeta(null)
        setProviderSupport(null)
        setTrustedContactsCount(0)
      })
      return undefined
    }

    let cancelled = false
    const controller = new AbortController()
    queueMicrotask(() => {
      if (!cancelled) setLoadingPreferences(true)
    })

    fetchProfileAndPreferences({ signal: controller.signal })
      .then((res) => {
        if (cancelled) return
        if (res?.preferences) {
          setPreferences({
            ...DEFAULT_USER_PREFERENCES,
            ...res.preferences,
          })
        }
        setAccountMeta(res?.accountMeta || null)
        setProviderSupport(res?.providerSupport || null)
        setTrustedContactsCount(res?.trustedContactsCount ?? 0)
        setLoadingPreferences(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setLoadingPreferences(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [initializing, isAuthenticated])

  const refreshPreferences = useCallback(async () => {
    if (!isAuthenticated) return null
    const res = await fetchProfileAndPreferences()
    if (res?.preferences) {
      setPreferences({
        ...DEFAULT_USER_PREFERENCES,
        ...res.preferences,
      })
    }
    setAccountMeta(res?.accountMeta || null)
    setProviderSupport(res?.providerSupport || null)
    setTrustedContactsCount(res?.trustedContactsCount ?? 0)
    return res
  }, [isAuthenticated])

  const savePreferences = useCallback(async (partialPrefs) => {
    const res = await updateUserPreferences(partialPrefs)
    if (res?.preferences) {
      setPreferences({
        ...DEFAULT_USER_PREFERENCES,
        ...res.preferences,
      })
    }
    return res
  }, [])

  const value = useMemo(
    () => ({
      preferences,
      accountMeta,
      providerSupport,
      trustedContactsCount,
      loadingPreferences,
      refreshPreferences,
      savePreferences,
      setPreferencesLocal: setPreferences,
    }),
    [
      accountMeta,
      loadingPreferences,
      preferences,
      providerSupport,
      refreshPreferences,
      savePreferences,
      trustedContactsCount,
    ],
  )

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  )
}
