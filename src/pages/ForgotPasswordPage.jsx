import { ArrowLeft, ArrowRight, Mail } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button, Input, LoadingIndicator } from '../components'
import { LoginCalmIllustration } from '../components/auth/illustrations/LoginCalmIllustration'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import {
  requestPasswordReset,
  savePendingOtpFlow,
} from '../services/authService'
import { ROUTES } from '../utils/routes'
import { validateEmail } from '../utils/validation'

/**
 * Forgot Password request page (/forgot-password).
 * Initiates the 6-digit password reset email OTP flow.
 */
export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { initializing, isAuthenticated } = useAuth()

  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [formError, setFormError] = useState('')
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

    const emailCheck = validateEmail(email)
    if (!emailCheck.valid) {
      setEmailError(emailCheck.error)
      return
    }
    setEmailError('')

    setSubmitting(true)
    try {
      const result = await requestPasswordReset({ email: emailCheck.value })

      savePendingOtpFlow('password_reset', {
        email: result.email,
        emailMasked: result.emailMasked,
        cooldownSeconds: result.cooldownSeconds,
        infoMessage: result.message,
      })

      navigate(ROUTES.RESET_PASSWORD_OTP, {
        state: {
          email: result.email,
          emailMasked: result.emailMasked,
          cooldownSeconds: result.cooldownSeconds,
          infoMessage: result.message,
        },
      })
    } catch (error) {
      setFormError(
        error?.message ||
          'Unable to send a password reset code right now. Please try again.',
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
          <span>Back</span>
        </Link>
      }
      aside={
        <div className="max-w-[380px] text-center lg:text-left">
          <LoginCalmIllustration className="w-full h-auto max-w-[340px] mx-auto lg:mx-0" />
          <p className="mt-5 text-sm leading-relaxed text-forest-muted max-w-[320px]">
            We will send a single-use 6-digit verification code so you can
            securely create a new password.
          </p>
        </div>
      }
    >
      <section className="sp-animate-fade-up">
        <h1 className="text-[26px] sm:text-[28px] leading-tight font-bold tracking-[-0.02em] text-forest">
          Forgot password
        </h1>
        <p className="mt-1.5 text-[15px] text-forest-muted">
          Enter your registered email address to receive a password reset code.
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
            hint="Your 6-digit code will expire after 5 minutes."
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
            {submitting ? 'Sending code...' : 'Send reset code'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-forest-muted">
          Remembered your password?{' '}
          <Link
            to={ROUTES.LOGIN}
            className="font-semibold text-forest hover:text-muted-green underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </section>
    </AuthLayout>
  )
}
