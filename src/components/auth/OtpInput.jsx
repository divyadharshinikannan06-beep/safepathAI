import { useRef } from 'react'
import { cn } from '../../utils/cn'

const OTP_LENGTH = 6

/**
 * Accessible 6-digit OTP input component supporting:
 * - Auto-advance on digit entry
 * - Backspace navigation to previous fields
 * - Full OTP clipboard paste from any digit field
 * - ArrowLeft / ArrowRight navigation
 */
export function OtpInput({
  value = '',
  onChange,
  length = OTP_LENGTH,
  hasError = false,
  disabled = false,
  className,
}) {
  const inputRefs = useRef([])

  const digits = Array.from({ length }, (_, index) => value[index] || '')

  const focusBox = (index) => {
    const clamped = Math.max(0, Math.min(length - 1, index))
    inputRefs.current[clamped]?.focus()
    inputRefs.current[clamped]?.select?.()
  }

  const updateDigits = (nextDigits) => {
    onChange(nextDigits.join('').slice(0, length))
  }

  const handleChange = (index, event) => {
    const raw = event.target.value.replace(/\D/g, '')
    if (!raw) {
      const next = [...digits]
      next[index] = ''
      updateDigits(next)
      return
    }

    // Handle multi-character input (e.g., mobile autofill or paste fallback)
    if (raw.length > 1) {
      const next = [...digits]
      const startIndex = raw.length >= length ? 0 : index
      for (let i = 0; i < raw.length && startIndex + i < length; i += 1) {
        next[startIndex + i] = raw[i]
      }
      updateDigits(next)
      const nextFocus = Math.min(length - 1, startIndex + raw.length)
      focusBox(nextFocus)
      return
    }

    const next = [...digits]
    next[index] = raw
    updateDigits(next)

    if (index < length - 1) {
      focusBox(index + 1)
    }
  }

  const handleKeyDown = (index, event) => {
    if (event.key === 'Backspace') {
      event.preventDefault()
      const next = [...digits]
      if (next[index]) {
        next[index] = ''
        updateDigits(next)
        return
      }
      if (index > 0) {
        next[index - 1] = ''
        updateDigits(next)
        focusBox(index - 1)
      }
      return
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (index > 0) focusBox(index - 1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (index < length - 1) focusBox(index + 1)
    }
  }

  const handlePaste = (index, event) => {
    event.preventDefault()
    const pastedText = event.clipboardData?.getData('text') || ''
    const pastedDigits = pastedText.replace(/\D/g, '')
    if (!pastedDigits) return

    const next = [...digits]
    const startIndex = pastedDigits.length >= length ? 0 : index
    for (let i = 0; i < pastedDigits.length && startIndex + i < length; i += 1) {
      next[startIndex + i] = pastedDigits[i]
    }
    updateDigits(next)

    const targetIndex = Math.min(length - 1, startIndex + pastedDigits.length - 1)
    focusBox(targetIndex)
  }

  return (
    <div
      role="group"
      aria-label={`${length}-digit verification code`}
      className={cn('flex items-center justify-center gap-2 sm:gap-2.5', className)}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            inputRefs.current[index] = element
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={index === 0 ? length : 1}
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${index + 1} of ${length}`}
          aria-invalid={hasError}
          disabled={disabled}
          value={digit}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          onFocus={(event) => event.target.select()}
          className={cn(
            'w-11 h-12 sm:w-12 sm:h-13 rounded-[var(--radius-md)] bg-surface border text-center text-lg font-bold text-forest transition-colors duration-150',
            'focus:outline-none focus:border-muted-green focus:ring-2 focus:ring-sage',
            'disabled:opacity-60 disabled:cursor-not-allowed',
            hasError
              ? 'border-danger-soft'
              : digit
                ? 'border-muted-green bg-sage/15'
                : 'border-border-subtle',
          )}
        />
      ))}
    </div>
  )
}
