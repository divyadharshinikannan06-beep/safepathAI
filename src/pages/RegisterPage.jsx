import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button, Input, LoadingIndicator } from '../components'
import { PasswordRequirements } from '../components/auth/PasswordRequirements'
import { LoginCalmIllustration } from '../components/auth/illustrations/LoginCalmIllustration'
import { useAuth } from '../hooks/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import { registerAccount, savePendingOtpFlow } from '../services/authService'
import { ROUTES } from '../utils/routes'
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from '../utils/validation'

/**
 * Account Registration screen (/register) collecting name, email, password,
 * and confirm password, then routing to 6-digit email OTP verification.
 */
export function RegisterPage() {
  const navigate = useNavigate()
  const { initializing, isAuthenticated } = useAuth()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [nameError, setNameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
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

    const nameCheck = validateName(name)
    const emailCheck = validateEmail(email)
    const passwordCheck = validatePassword(password)
    const confirmCheck = validateConfirmPassword(password, confirmPassword)

    setNameError(nameCheck.valid ? '' : nameCheck.error)
    setEmailError(emailCheck.valid ? '' : emailCheck.error)
    setPasswordError(passwordCheck.valid ? '' : passwordCheck.error)
    setConfirmError(confirmCheck.valid ? '' : confirmCheck.error)

    if (
      !nameCheck.valid ||
      !emailCheck.valid ||
      !passwordCheck.valid ||
      !confirmCheck.valid
    ) {
      return
    }

    setSubmitting(true)
    try {
      const result = await registerAccount({
        name: nameCheck.value,
        email: emailCheck.value,
        password,
        confirmPassword,
      })

      savePendingOtpFlow('register', {
        email: result.email,
        emailMasked: result.emailMasked,
        cooldownSeconds: result.cooldownSeconds,
        infoMessage: result.message,
      })

      navigate(ROUTES.VERIFY_OTP, {
        state: {
          email: result.email,
          emailMasked: result.emailMasked,
          cooldownSeconds: result.cooldownSeconds,
          infoMessage: result.message,
        },
      })
    } catch (error) {
      setFormError(
        error?.message || 'Unable to create your account. Please try again.',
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
            Create your SafePath AI account and verify your email so your
            profile and trusted contacts stay protected.
          </p>
        </div>
      }
    >
      <section className="sp-animate-fade-up">
        <h1 className="text-[26px] sm:text-[28px] leading-tight font-bold tracking-[-0.02em] text-forest">
          Create account
        </h1>
        <p className="mt-1.5 text-[15px] text-forest-muted">
          Set up your SafePath AI profile with email verification.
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
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              if (nameError) setNameError('')
              if (formError) setFormError('')
            }}
            error={nameError}
            leftIcon={<User className="h-4 w-4" />}
            disabled={submitting}
          />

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
              autoComplete="new-password"
              placeholder="Create a strong password"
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
            label="Confirm password"
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Re-enter your password"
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
            {submitting ? 'Creating account...' : 'Create account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-forest-muted">
          Already have an account?{' '}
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
