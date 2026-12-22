import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Input, LoadingIndicator } from '../components'
import { PasswordRequirements } from '../components/auth/PasswordRequirements'
import { LoginCalmIllustration } from '../components/auth/illustrations/LoginCalmIllustration'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import {
  confirmPasswordReset,
  getPasswordResetStatus,
} from '../services/authService'
import { ROUTES } from '../utils/routes'
import {
  validateConfirmPassword,
  validatePassword,
} from '../utils/validation'

/**
 * Create New Password screen (/reset-password).
 * Enforces valid server-side reset authorization before permitting password update.
 */
export function ResetPasswordPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { initializing, isAuthenticated, setAuthenticatedUser } = useAuth()

  const [checkingAuth, setCheckingAuth] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [emailMasked, setEmailMasked] = useState(
    location.state?.emailMasked || '',
  )
  const [statusError, setStatusError] = useState('')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true

    async function verifyServerResetAuthorization() {
      try {
        const status = await getPasswordResetStatus()
        if (!active) return
        setAuthorized(Boolean(status?.authorized))
        if (status?.emailMasked) {
          setEmailMasked(status.emailMasked)
        }
      } catch (error) {
        if (!active) return
        setAuthorized(false)
        setStatusError(
          error?.message ||
            'Unable to verify password reset authorization right now.',
        )
      } finally {
        if (active) setCheckingAuth(false)
      }
    }

    verifyServerResetAuthorization()
    return () => {
      active = false
    }
  }, [])

  if (initializing || checkingAuth) {
    return (
      <AuthLayout>
        <div className="flex justify-center py-12">
          <LoadingIndicator label="Verifying reset authorization" showLabel />
        </div>
      </AuthLayout>
    )
  }

  if (isAuthenticated) {
    return <Navigate to={ROUTES.HOME} replace />
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')

    const passwordCheck = validatePassword(password)
    const confirmCheck = validateConfirmPassword(password, confirmPassword)

    setPasswordError(passwordCheck.valid ? '' : passwordCheck.error)
    setConfirmError(confirmCheck.valid ? '' : confirmCheck.error)

    if (!passwordCheck.valid || !confirmCheck.valid) {
      return
    }

    setSubmitting(true)
    try {
      const result = await confirmPasswordReset({
        password,
        confirmPassword,
      })
      setAuthenticatedUser(null)
      navigate(ROUTES.LOGIN, {
        replace: true,
        state: {
          notice:
            result?.message ||
            'Your password has been updated. Please sign in with your new password.',
        },
      })
    } catch (error) {
      if (
        error?.code === 'RESET_AUTHORIZATION_REQUIRED' ||
        error?.code === 'RESET_AUTHORIZATION_INVALID'
      ) {
        setAuthorized(false)
      }
      setFormError(
        error?.message || 'Unable to reset your password. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      headerAction={
        <Link
          to={ROUTES.LOGIN}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-sm)] text-sm font-semibold text-forest-muted hover:text-forest hover:bg-sage/45 transition-colors duration-150"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Sign in</span>
        </Link>
      }
      aside={
        <div className="max-w-[380px] text-center lg:text-left">
          <LoginCalmIllustration className="w-full h-auto max-w-[340px] mx-auto lg:mx-0" />
          <p className="mt-5 text-sm leading-relaxed text-forest-muted max-w-[320px]">
            Choose a strong new password. All existing sessions will be signed
            out automatically after updating.
          </p>
        </div>
      }
    >
      <section className="sp-animate-fade-up">
        <h1 className="text-[26px] sm:text-[28px] leading-tight font-bold tracking-[-0.02em] text-forest">
          Create new password
        </h1>

        {!authorized ? (
          <div className="mt-4 space-y-5">
            <div
              role="alert"
              className="rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/35 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-forest"
            >
              {formError ||
                statusError ||
                'Your password reset authorization is missing or has expired. Please request and verify a new 6-digit reset code.'}
            </div>

            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate(ROUTES.FORGOT_PASSWORD, { replace: true })}
            >
              Request new reset code
            </Button>
          </div>
        ) : (
          <>
            <p className="mt-1.5 text-[15px] text-forest-muted">
              {emailMasked
                ? `Set a new password for ${emailMasked}.`
                : 'Enter and confirm your new SafePath AI password.'}
            </p>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/35 px-3.5 py-2.5 text-[13px] font-medium text-forest"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Input
                  label="New password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Create a new password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (passwordError) setPasswordError('')
                    if (formError) setFormError('')
                  }}
                  error={passwordError}
                  leftIcon={<Lock className="h-4 w-4" />}
                  rightElement={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="p-1 text-forest-muted hover:text-forest cursor-pointer rounded"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  }
                  disabled={submitting}
                />
                <PasswordRequirements password={password} />
              </div>

              <Input
                label="Confirm new password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value)
                  if (confirmError) setConfirmError('')
                  if (formError) setFormError('')
                }}
                error={confirmError}
                leftIcon={<Lock className="h-4 w-4" />}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirm password'
                        : 'Show confirm password'
                    }
                    className="p-1 text-forest-muted hover:text-forest cursor-pointer rounded"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
                disabled={submitting}
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {submitting ? 'Updating password...' : 'Update password'}
              </Button>
            </form>
          </>
        )}
      </section>
    </AuthLayout>
  )
}
