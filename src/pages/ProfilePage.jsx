import {
  AlertCircle,
  Bell,
  Bot,
  CheckCircle2,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Volume2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { HelpSupportSection } from '../components/profile/HelpSupportSection'
import { PrivacyPermissionsCard } from '../components/profile/PrivacyPermissionsCard'
import { useAuth } from '../hooks/useAuth'
import { usePreferences } from '../hooks/usePreferences'
import { fetchCompanionStatus } from '../services/companionService'
import {
  changeAccountPassword,
  submitAccountDeletionRequest,
  updateProfileName,
} from '../services/profileService'
import { cn } from '../utils/cn'
import { writeSessionMessages } from '../utils/companionDisplay'
import {
  SPEECH_LANGUAGE_OPTIONS,
  SPEECH_RATE_OPTIONS,
  TRAVEL_MODE_OPTIONS,
  validateChangePasswordForm,
} from '../utils/preferencesDefaults'
import { ROUTES } from '../utils/routes'
import { COMPANION_STORAGE_KEY } from '../utils/travelContextSanitizer'

const CHECK_IN_OPTIONS = [5, 10, 15]

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'SP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatShortDate(iso) {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function PreferenceToggleRow({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-3.5 text-xs transition-colors',
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-ivory',
      )}
    >
      <div className="space-y-0.5 pr-2">
        <span className="block font-bold text-forest">{label}</span>
        <span className="block text-[11px] text-forest-muted leading-relaxed">
          {description}
        </span>
      </div>
      <input
        id={id}
        type="checkbox"
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-forest shrink-0 cursor-pointer"
      />
    </label>
  )
}

function ProfileNameForm({ initialName, userEmail, emailChangeReason, onUpdated }) {
  const [nameInput, setNameInput] = useState(initialName || '')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const trimmed = nameInput.trim()
    if (trimmed.length < 2) {
      setFeedback({
        type: 'error',
        message: 'Name must contain at least 2 characters.',
      })
      return
    }

    setBusy(true)
    setFeedback(null)
    try {
      const res = await updateProfileName({ name: trimmed })
      setNameInput(res?.user?.name || trimmed)
      onUpdated?.(res)
      setFeedback({
        type: 'success',
        message: res?.message || 'Profile details updated.',
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error?.message || 'Unable to update profile name right now.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div>
        <label
          htmlFor="profile-name-input"
          className="block text-xs font-bold text-forest mb-1"
        >
          Full name
        </label>
        <input
          id="profile-name-input"
          type="text"
          value={nameInput}
          maxLength={60}
          onChange={(e) => setNameInput(e.target.value)}
          className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2.5 text-sm text-forest focus:border-muted-green focus:bg-surface focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="profile-email-readonly"
          className="block text-xs font-bold text-forest mb-1"
        >
          Registered email
        </label>
        <input
          id="profile-email-readonly"
          type="email"
          value={userEmail || ''}
          disabled
          readOnly
          className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory/70 px-3.5 py-2.5 text-sm text-forest-muted cursor-not-allowed"
        />
        <p className="mt-1 text-[11px] text-forest-muted flex items-start gap-1.5 leading-snug">
          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {emailChangeReason ||
              'Email changes remain disabled until a verified email-change workflow is configured.'}
          </span>
        </p>
      </div>

      {feedback && (
        <p
          role="status"
          className={cn(
            'rounded-[var(--radius-sm)] border px-3 py-2 text-xs flex items-center gap-1.5',
            feedback.type === 'error'
              ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
              : 'bg-sage/40 border-[#B6D0BE] text-forest',
          )}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-50"
      >
        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{busy ? 'Saving...' : 'Save Profile'}</span>
      </button>
    </form>
  )
}

export function ProfilePage() {
  const navigate = useNavigate()
  const { user, signOut, setAuthenticatedUser } = useAuth()
  const {
    preferences,
    accountMeta,
    providerSupport,
    trustedContactsCount,
    savePreferences,
    refreshPreferences,
  } = usePreferences()

  const [signingOut, setSigningOut] = useState(false)

  // Change password form state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordFeedback, setPasswordFeedback] = useState(null)

  // Preferences persistence feedback
  const [savingPrefKey, setSavingPrefKey] = useState('')
  const [safetyFeedback, setSafetyFeedback] = useState(null)
  const [companionFeedback, setCompanionFeedback] = useState(null)
  const [notificationsFeedback, setNotificationsFeedback] = useState(null)

  // Companion status & local history control
  const [aiStatus, setAiStatus] = useState(null)
  const [sessionClearedNote, setSessionClearedNote] = useState('')

  // Account deletion request feedback
  const [deletionBusy, setDeletionBusy] = useState(false)
  const [deletionFeedback, setDeletionFeedback] = useState(null)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    fetchCompanionStatus({ signal: controller.signal })
      .then((res) => {
        if (!cancelled) setAiStatus(res)
      })
      .catch(() => {
        if (!cancelled) setAiStatus(null)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [])

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await signOut()
      navigate(ROUTES.LOGIN, { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  const updatePreferenceGroup = async (groupFeedbackSetter, key, partial) => {
    if (savingPrefKey) return
    setSavingPrefKey(key)
    groupFeedbackSetter(null)
    try {
      await savePreferences(partial)
      groupFeedbackSetter({
        type: 'success',
        message: 'Preferences saved.',
      })
    } catch (error) {
      groupFeedbackSetter({
        type: 'error',
        message: error?.message || 'Unable to save preference right now.',
      })
    } finally {
      setSavingPrefKey('')
    }
  }

  const handlePasswordSubmit = async (event) => {
    event.preventDefault()
    if (passwordBusy) return

    const validationError = validateChangePasswordForm({
      currentPassword,
      password: newPassword,
      confirmPassword,
    })
    if (validationError) {
      setPasswordFeedback({ type: 'error', message: validationError })
      return
    }

    setPasswordBusy(true)
    setPasswordFeedback(null)
    try {
      const res = await changeAccountPassword({
        currentPassword,
        password: newPassword,
        confirmPassword,
      })
      if (res?.user) {
        setAuthenticatedUser(res.user)
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      void refreshPreferences()
      setPasswordFeedback({
        type: 'success',
        message:
          res?.message ||
          'Password changed cleanly. Other active sessions were signed out.',
      })
    } catch (error) {
      setPasswordFeedback({
        type: 'error',
        message:
          error?.message || 'Unable to update your password right now.',
      })
    } finally {
      setPasswordBusy(false)
    }
  }

  const handleClearCompanionChat = () => {
    writeSessionMessages(COMPANION_STORAGE_KEY, [])
    setSessionClearedNote(
      'Current browser session conversation cleared from AI Companion.',
    )
  }

  const handleSubmitDeletionRequest = async (reason) => {
    setDeletionBusy(true)
    setDeletionFeedback(null)
    try {
      const res = await submitAccountDeletionRequest({
        action: 'request',
        reason,
      })
      await refreshPreferences()
      setDeletionFeedback({
        type: 'success',
        message:
          res?.message || 'Account data deletion request recorded.',
      })
      return true
    } catch (error) {
      setDeletionFeedback({
        type: 'error',
        message:
          error?.message || 'Unable to record deletion request right now.',
      })
      return false
    } finally {
      setDeletionBusy(false)
    }
  }

  const handleCancelDeletionRequest = async () => {
    setDeletionBusy(true)
    setDeletionFeedback(null)
    try {
      const res = await submitAccountDeletionRequest({ action: 'cancel' })
      await refreshPreferences()
      setDeletionFeedback({
        type: 'success',
        message: res?.message || 'Deletion request cancelled.',
      })
    } catch (error) {
      setDeletionFeedback({
        type: 'error',
        message:
          error?.message || 'Unable to cancel deletion request right now.',
      })
    } finally {
      setDeletionBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Profile Header Card */}
      <header className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.18)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-sage/70 border border-[#B6D0BE] text-lg font-bold text-forest"
          >
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-forest truncate">
                {user?.name || 'SafePath User'}
              </h1>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  user?.isEmailVerified
                    ? 'bg-sage/55 border-[#B6D0BE] text-forest'
                    : 'bg-peach/60 border-danger-soft/35 text-forest',
                )}
              >
                <MailCheck className="h-3 w-3" aria-hidden="true" />
                {user?.isEmailVerified ? 'Email verified' : 'Verification pending'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-forest-muted truncate">
              {user?.email || 'No email available'}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-forest-muted">
              <span>Trusted contacts: {trustedContactsCount}</span>
              {accountMeta?.passwordChangedAt && (
                <span>
                  Password updated {formatShortDate(accountMeta.passwordChangedAt)}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] border border-danger-soft/45 bg-peach/45 px-4 py-2.5 text-xs font-bold text-danger-soft hover:bg-peach/70 transition-colors cursor-pointer disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </header>

      {/* 2. Account Details & Change Password */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-labelledby="edit-profile-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-4"
        >
          <div className="space-y-1">
            <h2
              id="edit-profile-heading"
              className="text-base font-bold text-forest"
            >
              Account Profile
            </h2>
            <p className="text-xs text-forest-muted leading-relaxed">
              Update how your name appears across the SafePath dashboard and
              trusted contact message previews.
            </p>
          </div>

          <ProfileNameForm
            key={user?.id || 'profile-form'}
            initialName={user?.name || ''}
            userEmail={user?.email || ''}
            emailChangeReason={providerSupport?.emailChangeReason}
            onUpdated={(res) => {
              if (res?.user) {
                setAuthenticatedUser(res.user)
              }
            }}
          />
        </section>

        <section
          aria-labelledby="change-password-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <h2
                id="change-password-heading"
                className="text-base font-bold text-forest"
              >
                Account Security & Password
              </h2>
              <p className="text-xs text-forest-muted leading-relaxed">
                Requires your current password and rotates active sessions cleanly
                on other devices.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-ivory p-2 text-forest-muted hover:text-forest cursor-pointer"
            >
              {showPasswords ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="current-password-input"
                className="block text-xs font-bold text-forest mb-1"
              >
                Current password
              </label>
              <input
                id="current-password-input"
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-sm text-forest focus:border-muted-green focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-password-input"
                  className="block text-xs font-bold text-forest mb-1"
                >
                  New password
                </label>
                <input
                  id="new-password-input"
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-sm text-forest focus:border-muted-green focus:bg-surface focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-password-input"
                  className="block text-xs font-bold text-forest mb-1"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-password-input"
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-sm text-forest focus:border-muted-green focus:bg-surface focus:outline-none"
                />
              </div>
            </div>

            {passwordFeedback && (
              <p
                role="status"
                className={cn(
                  'rounded-[var(--radius-sm)] border px-3 py-2 text-xs flex items-center gap-1.5',
                  passwordFeedback.type === 'error'
                    ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
                    : 'bg-sage/40 border-[#B6D0BE] text-forest',
                )}
              >
                {passwordFeedback.type === 'error' ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
                )}
                <span>{passwordFeedback.message}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={passwordBusy}
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{passwordBusy ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* 3. Safety & Journey Preferences */}
      <section
        aria-labelledby="safety-prefs-heading"
        className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage/60 border border-[#B6D0BE] text-forest">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2
                id="safety-prefs-heading"
                className="text-base font-bold text-forest"
              >
                Safety & Route Preferences
              </h2>
              <p className="text-xs text-forest-muted leading-relaxed">
                Defaults below apply directly to Explore route lookups, Journey
                Guardian timers, and opt-in SOS controls.
              </p>
            </div>
          </div>

          <Link
            to={ROUTES.SOS}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/40 transition-colors"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trusted Contacts ({trustedContactsCount})</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-4">
            <p className="text-xs font-bold text-forest">
              Default Journey check-in interval
            </p>
            <div className="flex flex-wrap gap-2">
              {CHECK_IN_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  disabled={Boolean(savingPrefKey)}
                  aria-pressed={preferences.defaultCheckInIntervalMinutes === mins}
                  onClick={() =>
                    void updatePreferenceGroup(
                      setSafetyFeedback,
                      'interval',
                      { defaultCheckInIntervalMinutes: mins },
                    )
                  }
                  className={cn(
                    'rounded-[var(--radius-md)] border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60',
                    preferences.defaultCheckInIntervalMinutes === mins
                      ? 'border-forest bg-forest text-ivory'
                      : 'border-border-subtle bg-surface text-forest hover:bg-sage/40',
                  )}
                >
                  {mins} min
                </button>
              ))}
            </div>
            <p className="text-[11px] text-forest-muted">
              Used as the starting timer choice when opening Journey Guardian.
            </p>
          </div>

          <div className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/75 p-4">
            <p className="text-xs font-bold text-forest flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 text-muted-green" aria-hidden="true" />
              <span>Preferred Explore travel mode</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {TRAVEL_MODE_OPTIONS.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  disabled={Boolean(savingPrefKey)}
                  aria-pressed={preferences.preferredTravelMode === mode.id}
                  onClick={() =>
                    void updatePreferenceGroup(
                      setSafetyFeedback,
                      'travelMode',
                      { preferredTravelMode: mode.id },
                    )
                  }
                  className={cn(
                    'rounded-[var(--radius-md)] border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60',
                    preferences.preferredTravelMode === mode.id
                      ? 'border-forest bg-forest text-ivory'
                      : 'border-border-subtle bg-surface text-forest hover:bg-sage/40',
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-forest-muted">
              Pre-selects your default OpenStreetMap OSRM mode on Explore.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <PreferenceToggleRow
            id="pref-default-share-location"
            label="Default location snapshot opt-in (SOS & Journey)"
            description="Kept OFF by default. Never triggers background tracking or requests GPS before you start a trip or SOS preview."
            checked={preferences.defaultShareLocationSnapshot}
            disabled={Boolean(savingPrefKey)}
            onChange={(checked) =>
              void updatePreferenceGroup(
                setSafetyFeedback,
                'defaultShareLocationSnapshot',
                { defaultShareLocationSnapshot: checked },
              )
            }
          />
          <PreferenceToggleRow
            id="pref-journey-reminders"
            label="Enable scheduled Journey check-in prompts"
            description="Displays reminder actions when your check-in interval elapses. Never auto-alerts emergency services."
            checked={preferences.journeyReminderEnabled}
            disabled={Boolean(savingPrefKey)}
            onChange={(checked) =>
              void updatePreferenceGroup(
                setSafetyFeedback,
                'journeyReminderEnabled',
                { journeyReminderEnabled: checked },
              )
            }
          />
        </div>

        {safetyFeedback && (
          <p
            role="status"
            className={cn(
              'rounded-[var(--radius-sm)] border px-3 py-2 text-xs flex items-center gap-1.5',
              safetyFeedback.type === 'error'
                ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
                : 'bg-sage/40 border-[#B6D0BE] text-forest',
            )}
          >
            {safetyFeedback.type === 'error' ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
            )}
            <span>{safetyFeedback.message}</span>
          </p>
        )}
      </section>

      {/* 4. Companion & Voice Preferences + Notification Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-labelledby="companion-prefs-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender border border-[#D9CCE8] text-forest">
                <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <h2
                  id="companion-prefs-heading"
                  className="text-base font-bold text-forest"
                >
                  AI Companion Preferences
                </h2>
                <p className="text-xs text-forest-muted">
                  Configure speech synthesis and active session history.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/85 px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-forest">
              {aiStatus?.isAiModelAvailable ? (
                <>
                  <Cpu className="h-3.5 w-3.5 text-muted-green" aria-hidden="true" />
                  <span>Local Ollama AI Model Connected</span>
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                  <span>Deterministic Travel Assistant Active</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-forest-muted leading-snug">
              {aiStatus?.isAiModelAvailable
                ? `Using local model (${aiStatus?.localModel?.model || 'Ollama'}). SafePath distinguishes local generative replies from deterministic grounded answers.`
                : aiStatus?.localModel?.reason ||
                  'Gemini API & local Ollama unavailable — Companion runs strictly on deterministic grounded route & safety responses.'}
            </p>
          </div>

          <PreferenceToggleRow
            id="pref-companion-voice"
            label="Speak Companion replies automatically"
            description="Uses browser speech synthesis when a reply arrives (can also be toggled inline on Companion)."
            checked={preferences.companionVoiceEnabled}
            disabled={Boolean(savingPrefKey)}
            onChange={(checked) =>
              void updatePreferenceGroup(
                setCompanionFeedback,
                'companionVoiceEnabled',
                { companionVoiceEnabled: checked },
              )
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-forest flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 text-muted-green" aria-hidden="true" />
                <span>Speech rate</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SPEECH_RATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={Boolean(savingPrefKey)}
                    aria-pressed={preferences.companionSpeechRate === opt.value}
                    onClick={() =>
                      void updatePreferenceGroup(
                        setCompanionFeedback,
                        'companionSpeechRate',
                        { companionSpeechRate: opt.value },
                      )
                    }
                    className={cn(
                      'rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer disabled:opacity-60',
                      preferences.companionSpeechRate === opt.value
                        ? 'border-forest bg-forest text-ivory'
                        : 'border-border-subtle bg-ivory text-forest hover:bg-sage/40',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="companion-lang-select"
                className="block text-xs font-bold text-forest"
              >
                Speech language
              </label>
              <select
                id="companion-lang-select"
                disabled={Boolean(savingPrefKey)}
                value={preferences.companionSpeechLang}
                onChange={(e) =>
                  void updatePreferenceGroup(
                    setCompanionFeedback,
                    'companionSpeechLang',
                    { companionSpeechLang: e.target.value },
                  )
                }
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-xs text-forest focus:border-muted-green focus:bg-surface focus:outline-none"
              >
                {SPEECH_LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleClearCompanionChat}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-1.5 text-xs font-semibold text-forest hover:bg-peach/45 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Session Companion Chat</span>
            </button>
          </div>

          {(companionFeedback || sessionClearedNote) && (
            <p
              role="status"
              className={cn(
                'rounded-[var(--radius-sm)] border px-3 py-2 text-xs flex items-center gap-1.5',
                companionFeedback?.type === 'error'
                  ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
                  : 'bg-sage/40 border-[#B6D0BE] text-forest',
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
              <span>{companionFeedback?.message || sessionClearedNote}</span>
            </p>
          )}
        </section>

        <section
          aria-labelledby="notification-settings-heading"
          className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage/55 border border-[#B6D0BE] text-forest">
              <Bell className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h2
                id="notification-settings-heading"
                className="text-base font-bold text-forest"
              >
                Notification & Display Settings
              </h2>
              <p className="text-xs text-forest-muted">
                Only supported foreground and display settings are shown here.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <PreferenceToggleRow
              id="pref-inapp-reminders"
              label="In-app Journey check-in banners"
              description="Shows interactive check-in banners inside Journey Guardian when your timer expires."
              checked={preferences.inAppJourneyReminders}
              disabled={Boolean(savingPrefKey)}
              onChange={(checked) =>
                void updatePreferenceGroup(
                  setNotificationsFeedback,
                  'inAppJourneyReminders',
                  { inAppJourneyReminders: checked },
                )
              }
            />
            <PreferenceToggleRow
              id="pref-trusted-checkin-prompt"
              label="Trusted contact check-in options in Journey"
              description="Displays the quick trusted-contact check-in dialog shortcut on Journey Guardian."
              checked={preferences.trustedContactCheckInPrompt}
              disabled={Boolean(savingPrefKey)}
              onChange={(checked) =>
                void updatePreferenceGroup(
                  setNotificationsFeedback,
                  'trustedContactCheckInPrompt',
                  { trustedContactCheckInPrompt: checked },
                )
              }
            />
            <PreferenceToggleRow
              id="pref-explore-advisories"
              label="Show community road advisories on Explore"
              description="Displays generalized civic hazard notices alongside Explore routes (strictly separate from TAMORSI v1 scores)."
              checked={preferences.showCommunityAdvisoriesOnExplore}
              disabled={Boolean(savingPrefKey)}
              onChange={(checked) =>
                void updatePreferenceGroup(
                  setNotificationsFeedback,
                  'showCommunityAdvisoriesOnExplore',
                  { showCommunityAdvisoriesOnExplore: checked },
                )
              }
            />
          </div>

          <div className="rounded-[var(--radius-md)] border border-[#E6C7BA] bg-peach/40 px-3.5 py-2.5 text-[11px] text-forest leading-relaxed">
            <strong>Supported delivery notice:</strong> Background push
            notifications and automated server SMS alerts are not active in
            browser mode. Direct emergency calling (<strong>112</strong>) on
            the SOS page remains accessible regardless of your notification
            settings.
          </div>

          {notificationsFeedback && (
            <p
              role="status"
              className={cn(
                'rounded-[var(--radius-sm)] border px-3 py-2 text-xs flex items-center gap-1.5',
                notificationsFeedback.type === 'error'
                  ? 'bg-peach/65 border-danger-soft/35 text-danger-soft'
                  : 'bg-sage/40 border-[#B6D0BE] text-forest',
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-green" aria-hidden="true" />
              <span>{notificationsFeedback.message}</span>
            </p>
          )}
        </section>
      </div>

      {/* 5. Privacy, Permissions & Deletion Request */}
      <PrivacyPermissionsCard
        deletionRequest={preferences.deletionRequest}
        retentionHours={providerSupport?.retentionHours || 72}
        onSubmitDeletionRequest={handleSubmitDeletionRequest}
        onCancelDeletionRequest={handleCancelDeletionRequest}
        deletionBusy={deletionBusy}
        deletionFeedback={deletionFeedback}
      />

      {/* 6. Help, Limitations & Attribution */}
      <HelpSupportSection />
    </div>
  )
}
