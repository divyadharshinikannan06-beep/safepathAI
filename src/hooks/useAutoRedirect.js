import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

/**
 * Automatically transitions to a target route after a specified delay.
 * Uses replace navigation so the splash route is not kept in back history.
 */
export function useAutoRedirect(targetPath, delayMs, { enabled = true } = {}) {
  const navigate = useNavigate()

  useEffect(() => {
    if (!enabled || !targetPath) return undefined

    const timerId = window.setTimeout(() => {
      navigate(targetPath, { replace: true })
    }, delayMs)

    return () => window.clearTimeout(timerId)
  }, [delayMs, enabled, navigate, targetPath])
}
