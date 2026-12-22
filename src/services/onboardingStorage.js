const ONBOARDING_COMPLETED_KEY = 'safepath_onboarding_completed'

/**
 * Reads whether the user has already completed or skipped onboarding.
 * Wrapped in try/catch for environments with restricted web storage.
 */
export function isOnboardingCompleted() {
  try {
    return window.localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true'
  } catch {
    return false
  }
}

/**
 * Persists onboarding completion so returning users skip directly to login.
 */
export function markOnboardingCompleted() {
  try {
    window.localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true')
  } catch {
    // Ignore storage write errors in restricted browsing modes
  }
}
