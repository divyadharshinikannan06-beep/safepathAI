import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getCurrentUser,
  signOut as authSignOut,
} from '../services/authService'
import { AuthContext } from './authContextValue'

/**
 * Provides backend HttpOnly cookie session state across the SafePath AI router.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [initializing, setInitializing] = useState(true)

  const refreshSession = useCallback(async () => {
    try {
      const currentUser = await getCurrentUser()
      setUser(currentUser)
      return currentUser
    } catch {
      setUser(null)
      return null
    } finally {
      setInitializing(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    getCurrentUser()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser)
        }
      })
      .catch(() => {
        if (active) {
          setUser(null)
        }
      })
      .finally(() => {
        if (active) {
          setInitializing(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const setAuthenticatedUser = useCallback((nextUser) => {
    setUser(nextUser || null)
    setInitializing(false)
  }, [])

  const handleSignOut = useCallback(async () => {
    try {
      await authSignOut()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      initializing,
      isAuthenticated: Boolean(user),
      setAuthenticatedUser,
      refreshSession,
      signOut: handleSignOut,
    }),
    [handleSignOut, initializing, refreshSession, setAuthenticatedUser, user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
