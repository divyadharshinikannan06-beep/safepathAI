import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LoadingIndicator } from '../components'
import { EmailOtpVerificationView } from '../components/auth/EmailOtpVerificationView'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import {
  resendRegistrationOtp,
  verifyRegistrationOtp,
} from '../services/authService'
import { ROUTES } from '../utils/routes'

/**
 * Six-digit email OTP verification screen for new account registration (/verify-otp).
 */
export function VerifyOtpPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { initializing, isAuthenticated, setAuthenticatedUser } = useAuth()

  if (initializing) {
    return (
      <AuthLayout>
        <div className="flex justify-center py-12">
          <LoadingIndicator label="Checking session" showLabel />
        </div>
      </AuthLayout>
    )
  }

  if (isAuthenticated) {
    return <Navigate to={ROUTES.HOME} replace />
  }

  const handleVerify = async ({ email, otp }) => {
    const result = await verifyRegistrationOtp({ email, otp })
    setAuthenticatedUser(result.user)
    navigate(ROUTES.HOME, { replace: true })
  }

  return (
    <EmailOtpVerificationView
      purpose="register"
      routeState={location.state || {}}
      title="Verify your email."
      subtitlePrefix="Enter the 6-digit registration code sent to"
      submitLabel="Verify and Continue"
      verifyingLabel="Verifying..."
      changeEmailLabel="Use a different email"
      missingFlowMessage="No active email verification session was found. Please create an account to receive a 6-digit verification code."
      missingFlowActionLabel="Go to registration"
      onMissingFlowAction={() => navigate(ROUTES.REGISTER, { replace: true })}
      onChangeEmail={() => navigate(ROUTES.REGISTER, { replace: true })}
      onVerify={handleVerify}
      onResend={resendRegistrationOtp}
    />
  )
}
