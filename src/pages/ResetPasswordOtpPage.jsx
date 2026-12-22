import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LoadingIndicator } from '../components'
import { EmailOtpVerificationView } from '../components/auth/EmailOtpVerificationView'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import {
  resendPasswordResetOtp,
  verifyPasswordResetOtp,
} from '../services/authService'
import { ROUTES } from '../utils/routes'

/**
 * Password reset 6-digit email OTP verification screen (/reset-password/verify-otp).
 * Obtains server-side reset authorization before permitting a password change.
 */
export function ResetPasswordOtpPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { initializing, isAuthenticated } = useAuth()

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
    const result = await verifyPasswordResetOtp({ email, otp })
    navigate(ROUTES.RESET_PASSWORD, {
      replace: true,
      state: {
        emailMasked: result.emailMasked,
      },
    })
  }

  return (
    <EmailOtpVerificationView
      purpose="password_reset"
      routeState={location.state || {}}
      title="Verify reset code."
      subtitlePrefix="Enter the 6-digit password reset code sent to"
      submitLabel="Verify reset code"
      verifyingLabel="Verifying..."
      changeEmailLabel="Use a different email"
      missingFlowMessage="No active password reset request was found. Please enter your email on the forgot password page first."
      missingFlowActionLabel="Back to forgot password"
      onMissingFlowAction={() =>
        navigate(ROUTES.FORGOT_PASSWORD, { replace: true })
      }
      onChangeEmail={() =>
        navigate(ROUTES.FORGOT_PASSWORD, { replace: true })
      }
      onVerify={handleVerify}
      onResend={resendPasswordResetOtp}
    />
  )
}
