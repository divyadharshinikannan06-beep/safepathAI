import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Input, LoadingIndicator } from '../components'
import { LoginCalmIllustration } from '../components/auth/illustrations/LoginCalmIllustration'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import {
  loginWithEmail,
  savePendingOtpFlow,
} from '../services/authService'
import { ROUTES } from '../utils/routes'
import { maskEmail, validateEmail } from '../utils/validation'

/**
 * Email & Password Login screen (/login).
 * Authenticates against the Express backend using HttpOnly cookie sessions.
 */
export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { initializing, isAuthenticated, setAuthenticatedUser } = useAuth()

  const noticeMessage = location.state?.notice || ''

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [formError, setFormError] = useState('')
  const [unverifiedEmail, setUnverifiedEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)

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

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setUnverifiedEmail('')

    const emailCheck = validateEmail(email)
    let hasError = false

    if (!emailCheck.valid) {
      setEmailError(emailCheck.error)
      hasError = true
    } else {
      setEmailError('')
    }

    if (!password) {
      setPasswordError('Please enter your password.')
      hasError = true
    } else {
      setPasswordError('')
    }

    if (hasError) return

    setSubmitting(true)
    try {
      const result = await loginWithEmail({
        email: emailCheck.value,
        password,
      })
      setAuthenticatedUser(result.user)
      navigate(ROUTES.HOME, { replace: true })
    } catch (error) {
      if (error?.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(error.details?.email || emailCheck.value)
      }
      setFormError(
        error?.message || 'Unable to sign in right now. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleContinueVerification = () => {
    const targetEmail = unverifiedEmail || email.trim().toLowerCase()
    savePendingOtpFlow('register', {
      email: targetEmail,
      emailMasked: maskEmail(targetEmail),
      cooldownSeconds: 0,
      infoMessage:
        'Enter the verification code sent earlier, or request a new 6-digit code.',
    })
    navigate(ROUTES.VERIFY_OTP, {
      state: {
        email: targetEmail,
        emailMasked: maskEmail(targetEmail),
        cooldownSeconds: 0,
        infoMessage:
          'Enter the verification code sent earlier, or request a new 6-digit code.',
      },
    })
  }

  return (
    <AuthLayout
      aside={
        <div className="max-w-[380px] text-center lg:text-left">
          <LoginCalmIllustration className="w-full h-auto max-w-[340px] mx-auto lg:mx-0" />
          <p className="mt-5 text-sm leading-relaxed text-forest-muted max-w-[320px]">
            Sign in to access your travel preferences, trusted contacts, and
            contextual route guidance.
          </p>
        </div>
      }
    >
      <section className="sp-animate-fade-up">
        <h1 className="text-[26px] sm:text-[28px] leading-tight font-bold tracking-[-0.02em] text-forest">
          Welcome back
        </h1>
        <p className="mt-1.5 text-[15px] text-forest-muted">
          Sign in with your email and password to continue.
        </p>

        {noticeMessage && !formError && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-[var(--radius-md)] bg-sage/55 border border-sage px-3.5 py-2.5 text-[13px] font-medium text-forest"
          >
            {noticeMessage}
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/35 px-3.5 py-2.5 text-[13px] font-medium text-forest space-y-2"
          >
            <p>{formError}</p>
            {unverifiedEmail && (
              <button
                type="button"
                onClick={handleContinueVerification}
                className="font-semibold text-forest underline underline-offset-4 hover:text-muted-green cursor-pointer"
              >
                Verify your email address
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (emailError) setEmailError('')
              if (formError) setFormError('')
            }}
            error={emailError}
            leftIcon={<Mail className="h-4 w-4" />}
            disabled={submitting}
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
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

            <div className="flex justify-end">
              <Link
                to={ROUTES.FORGOT_PASSWORD}
                className="text-xs font-semibold text-forest-muted hover:text-forest underline-offset-4 hover:underline py-1"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            rightIcon={<ArrowRight className="h-4 w-4" />}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-forest-muted">
          New to SafePath AI?{' '}
          <Link
            to={ROUTES.REGISTER}
            className="font-semibold text-forest hover:text-muted-green underline-offset-4 hover:underline"
          >
            Create account
          </Link>
        </p>
      </section>
    </AuthLayout>
  )
}
