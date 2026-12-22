import {
  AuthServiceError,
  apiRequest,
  ensureCsrfToken,
} from './apiClient'

export { AuthServiceError, ensureCsrfToken }

export const RESEND_COOLDOWN_SECONDS = 60
export const OTP_EXPIRY_MINUTES = 5

const PENDING_FLOW_PREFIX = 'safepath_pending_otp_'

/**
 * Stores non-secret pending OTP metadata in sessionStorage so refreshing
 * the OTP screen keeps the target email and active resend cooldown timer.
 */
export function savePendingOtpFlow(
  purpose,
  { email, emailMasked, cooldownSeconds = RESEND_COOLDOWN_SECONDS, infoMessage = '' },
) {
  try {
    const payload = {
      email,
      emailMasked,
      resendAvailableAt: Date.now() + cooldownSeconds * 1000,
      infoMessage,
    }
    window.sessionStorage.setItem(
      `${PENDING_FLOW_PREFIX}${purpose}`,
      JSON.stringify(payload),
    )
  } catch {
    // Ignore storage errors in restricted browser environments
  }
}

export function getPendingOtpFlow(purpose) {
  try {
    const raw = window.sessionStorage.getItem(`${PENDING_FLOW_PREFIX}${purpose}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.email) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPendingOtpFlow(purpose) {
  try {
    window.sessionStorage.removeItem(`${PENDING_FLOW_PREFIX}${purpose}`)
  } catch {
    // Ignore storage errors in restricted browser environments
  }
}

export function getCooldownSecondsFromTimestamp(resendAvailableAt) {
  if (!resendAvailableAt) return 0
  const remainingMs = Number(resendAvailableAt) - Date.now()
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
}

export async function getCurrentUser() {
  try {
    const data = await apiRequest('/api/auth/me', {
      method: 'GET',
      requiresCsrf: false,
    })
    return data?.user || null
  } catch (error) {
    if (error instanceof AuthServiceError && error.details?.status === 401) {
      return null
    }
    throw error
  }
}

export async function registerAccount({
  name,
  email,
  password,
  confirmPassword,
}) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, password, confirmPassword },
  })
}

export async function verifyRegistrationOtp({ email, otp }) {
  return apiRequest('/api/auth/register/verify-otp', {
    method: 'POST',
    body: { email, otp },
  })
}

export async function resendRegistrationOtp({ email }) {
  return apiRequest('/api/auth/register/resend-otp', {
    method: 'POST',
    body: { email },
  })
}

export async function loginWithEmail({ email, password }) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  })
}

export async function signOut() {
  await apiRequest('/api/auth/logout', {
    method: 'POST',
  })
  clearPendingOtpFlow('register')
  clearPendingOtpFlow('password_reset')
}

export async function requestPasswordReset({ email }) {
  return apiRequest('/api/auth/forgot-password', {
    method: 'POST',
    body: { email },
  })
}

export async function resendPasswordResetOtp({ email }) {
  return apiRequest('/api/auth/password-reset/resend-otp', {
    method: 'POST',
    body: { email },
  })
}

export async function verifyPasswordResetOtp({ email, otp }) {
  return apiRequest('/api/auth/password-reset/verify-otp', {
    method: 'POST',
    body: { email, otp },
  })
}

export async function getPasswordResetStatus() {
  return apiRequest('/api/auth/password-reset/status', {
    method: 'GET',
    requiresCsrf: false,
  })
}

export async function confirmPasswordReset({ password, confirmPassword }) {
  return apiRequest('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: { password, confirmPassword },
  })
}
