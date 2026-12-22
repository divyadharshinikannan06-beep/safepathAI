import { ArrowLeft, ArrowRight, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AuthLayout } from '../../layouts/AuthLayout'
import {
  OTP_EXPIRY_MINUTES,
  RESEND_COOLDOWN_SECONDS,
  clearPendingOtpFlow,
  getCooldownSecondsFromTimestamp,
  getPendingOtpFlow,
  savePendingOtpFlow,
} from '../../services/authService'
import { maskEmail } from '../../utils/validation'
import { Button } from '../Button'
import { OtpInput } from './OtpInput'
import { OtpVerificationIllustration } from './illustrations/OtpVerificationIllustration'

const OTP_DIGITS = 6

/**
 * Shared 6-digit email OTP verification view used by registration verification
 * and password reset verification flows while keeping their backend endpoints
 * and purposes strictly separated.
 */
export function EmailOtpVerificationView({
  purpose,
  routeState = {},
  title,
  subtitlePrefix = 'Enter the 6-digit code sent to',
  submitLabel = 'Verify and Continue',
  verifyingLabel = 'Verifying...',
  changeEmailLabel = 'Use a different email',
  missingFlowMessage,
  missingFlowActionLabel,
  onMissingFlowAction,
  onChangeEmail,
  onVerify,
  onResend,
}) {
  const storedFlow = getPendingOtpFlow(purpose)
  const email = routeState.email || storedFlow?.email || ''
  const emailMasked =
    routeState.emailMasked ||
    storedFlow?.emailMasked ||
    (email ? maskEmail(email) : 'your email address')

  const [otp, setOtp] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState(
    routeState.infoMessage || storedFlow?.infoMessage || '',
  )
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(() => {
    if (routeState.cooldownSeconds) {
      return Date.now() + routeState.cooldownSeconds * 1000
    }
    if (storedFlow?.resendAvailableAt) {
      return storedFlow.resendAvailableAt
    }
    return 0
  })
  const [cooldown, setCooldown] = useState(() =>
    getCooldownSecondsFromTimestamp(
      routeState.cooldownSeconds
        ? Date.now() + routeState.cooldownSeconds * 1000
        : storedFlow?.resendAvailableAt || 0,
    ),
  )

  useEffect(() => {
    if (routeState.email) {
      savePendingOtpFlow(purpose, {
        email: routeState.email,
        emailMasked:
          routeState.emailMasked || maskEmail(routeState.email),
        cooldownSeconds:
          routeState.cooldownSeconds ?? getCooldownSecondsFromTimestamp(storedFlow?.resendAvailableAt),
        infoMessage: routeState.infoMessage || '',
      })
    }
  }, [
    purpose,
    routeState.cooldownSeconds,
    routeState.email,
    routeState.emailMasked,
    routeState.infoMessage,
    storedFlow?.resendAvailableAt,
  ])

  useEffect(() => {
    const syncRemaining = () => {
      const remaining = getCooldownSecondsFromTimestamp(resendAvailableAt)
      setCooldown(remaining)
      return remaining
    }

    if (syncRemaining() <= 0) return undefined

    const timerId = window.setInterval(() => {
      const remaining = syncRemaining()
      if (remaining <= 0) {
        window.clearInterval(timerId)
      }
    }, 1000)

    return () => window.clearInterval(timerId)
  }, [resendAvailableAt])

  const hasPendingEmail = Boolean(email)
  const isBusy = verifying || resending

  const handleVerifySubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')
    setStatusMessage('')

    if (!hasPendingEmail) {
      setErrorMessage(missingFlowMessage)
      return
    }

    if (otp.length < OTP_DIGITS) {
      setErrorMessage('Please enter the complete 6-digit verification code.')
      return
    }

    setVerifying(true)
    try {
      await onVerify({ email, otp })
      clearPendingOtpFlow(purpose)
    } catch (error) {
      setErrorMessage(
        error?.message ||
          'Incorrect or expired verification code. Please check and try again.',
      )
    } finally {
      setVerifying(false)
    }
  }

  const handleResend = async () => {
    if (cooldown > 0 || isBusy || !hasPendingEmail) return

    setErrorMessage('')
    setStatusMessage('')
    setResending(true)

    try {
      const result = await onResend({ email })
      const nextCooldown = result?.cooldownSeconds || RESEND_COOLDOWN_SECONDS
      const nextTarget = Date.now() + nextCooldown * 1000
      setOtp('')
      setResendAvailableAt(nextTarget)
      setCooldown(nextCooldown)
      savePendingOtpFlow(purpose, {
        email,
        emailMasked,
        cooldownSeconds: nextCooldown,
        infoMessage: '',
      })
      setStatusMessage(
        result?.message ||
          'A new 6-digit verification code has been sent to your email.',
      )
    } catch (error) {
      if (error?.details?.retryAfterSeconds) {
        const retrySeconds = Number(error.details.retryAfterSeconds)
        const nextTarget = Date.now() + retrySeconds * 1000
        setResendAvailableAt(nextTarget)
        setCooldown(retrySeconds)
        savePendingOtpFlow(purpose, {
          email,
          emailMasked,
          cooldownSeconds: retrySeconds,
          infoMessage: '',
        })
      }
      setErrorMessage(
        error?.message || 'Could not resend verification code right now.',
      )
    } finally {
      setResending(false)
    }
  }

  const handleBack = () => {
    clearPendingOtpFlow(purpose)
    onChangeEmail()
  }

  return (
    <AuthLayout
      showAsideOnMobile
      headerAction={
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-sm)] text-sm font-semibold text-forest-muted hover:text-forest hover:bg-sage/45 transition-colors duration-150 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>
      }
      aside={
        <div className="w-full max-w-[260px] sm:max-w-[280px] lg:max-w-[340px]">
          <OtpVerificationIllustration className="w-full h-auto max-h-[24dvh] sm:max-h-[26dvh] lg:max-h-none" />
        </div>
      }
    >
      <section className="sp-animate-fade-up text-center lg:text-left">
        <h1 className="text-[24px] sm:text-[28px] leading-tight font-bold tracking-[-0.02em] text-forest">
          {title}
        </h1>

        <p className="mt-2 text-[15px] leading-relaxed text-forest-muted">
          {subtitlePrefix}{' '}
          <span className="font-semibold text-forest break-all">
            {emailMasked}
          </span>
        </p>

        <p className="mt-1 text-xs text-forest-muted">
          Codes expire after {OTP_EXPIRY_MINUTES} minutes and can only be used once.
        </p>

        {!hasPendingEmail ? (
          <div className="mt-6 space-y-4">
            <div
              role="note"
              className="rounded-[var(--radius-md)] bg-lavender/45 border border-lavender px-3.5 py-3 text-left text-xs leading-relaxed text-forest"
            >
              {missingFlowMessage}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={onMissingFlowAction}
            >
              {missingFlowActionLabel}
            </Button>
          </div>
        ) : (
          <>
            <form onSubmit={handleVerifySubmit} noValidate className="mt-6 space-y-5">
              <OtpInput
                value={otp}
                onChange={(nextOtp) => {
                  setOtp(nextOtp)
                  if (errorMessage) setErrorMessage('')
                }}
                hasError={Boolean(errorMessage)}
                disabled={isBusy}
                className="lg:justify-start"
              />

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] bg-peach/65 border border-danger-soft/35 px-3.5 py-2.5 text-left text-[13px] font-medium text-forest"
                >
                  {errorMessage}
                </div>
              )}

              {statusMessage && !errorMessage && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[var(--radius-md)] bg-sage/55 border border-sage px-3.5 py-2.5 text-left text-[13px] font-medium text-forest"
                >
                  {statusMessage}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={verifying}
                disabled={isBusy}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {verifying ? verifyingLabel : submitLabel}
              </Button>
            </form>

            <div className="mt-6 flex flex-col items-center lg:items-start gap-3">
              <div className="flex items-center gap-2 text-sm">
                {cooldown > 0 ? (
                  <span
                    aria-live="polite"
                    className="text-forest-muted font-medium"
                  >
                    Resend code in{' '}
                    <span className="font-semibold text-forest tabular-nums">
                      {cooldown}s
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 font-semibold text-forest hover:text-muted-green transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw
                      className={
                        resending ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'
                      }
                      aria-hidden="true"
                    />
                    <span>{resending ? 'Resending...' : 'Resend OTP'}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleBack}
                disabled={isBusy}
                className="text-sm font-semibold text-forest-muted hover:text-forest underline-offset-4 hover:underline transition-colors cursor-pointer py-1"
              >
                {changeEmailLabel}
              </button>
            </div>
          </>
        )}
      </section>
    </AuthLayout>
  )
}
