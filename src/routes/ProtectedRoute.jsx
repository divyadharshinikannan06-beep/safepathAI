import { Navigate } from 'react-router-dom'
import { LoadingIndicator } from '../components'
import { useAuth } from '../hooks/useAuth'
import { MobileShellLayout } from '../layouts/MobileShellLayout'
import { ROUTES } from '../utils/routes'

/**
 * Protects authenticated routes so unauthenticated visitors are redirected
 * cleanly to /login.
 */
export function ProtectedRoute({ children }) {
  const { initializing, isAuthenticated } = useAuth()

  if (initializing) {
    return (
      <MobileShellLayout contentClassName="justify-center items-center">
        <LoadingIndicator label="Checking session" showLabel />
      </MobileShellLayout>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} replace />
  }

  return children
}
