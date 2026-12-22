import assert from 'node:assert/strict'
import test from 'node:test'
import {
  changeAccountPassword,
  fetchProfileAndPreferences,
  submitAccountDeletionRequest,
  updateProfileName,
  updateUserPreferences,
} from '../src/services/profileService.js'
import {
  DEFAULT_USER_PREFERENCES,
  SAFEPATH_HELP_TOPICS,
  SPEECH_LANGUAGE_OPTIONS,
  TRAVEL_MODE_OPTIONS,
  validateChangePasswordForm,
} from '../src/utils/preferencesDefaults.js'

test('profileService retrieves and mutates profile/preferences with CSRF token attachment', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || 'GET',
      headers: init.headers || {},
      body: init.body ? JSON.parse(init.body) : undefined,
    })

    if (String(url).endsWith('/api/auth/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'profile-csrf-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (String(url).endsWith('/api/profile/change-password')) {
      return new Response(
        JSON.stringify({
          user: { id: 'u-1', name: 'Asha', email: 'asha@example.com' },
          csrfToken: 'profile-csrf-rotated',
          sessionRotated: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    await fetchProfileAndPreferences()
    await updateProfileName({ name: 'Asha Menon' })
    await updateUserPreferences({
      defaultCheckInIntervalMinutes: 15,
      preferredTravelMode: 'WALK',
      companionSpeechRate: 1.15,
    })
    await changeAccountPassword({
      currentPassword: 'OldPass123',
      password: 'NewPass456',
      confirmPassword: 'NewPass456',
    })
    await submitAccountDeletionRequest({
      action: 'request',
      reason: 'Privacy cleanup test',
    })

    assert.equal(calls[0].url, '/api/profile')
    assert.equal(calls[0].method, 'GET')

    const mutations = calls.filter(
      (c) => c.method === 'PUT' || c.method === 'POST',
    )
    assert.equal(mutations.length, 4)
    assert.equal(mutations[0].url, '/api/profile')
    assert.equal(mutations[0].headers['X-CSRF-Token'], 'profile-csrf-1')
    assert.equal(mutations[1].url, '/api/profile/preferences')
    assert.equal(mutations[1].body.preferences.preferredTravelMode, 'WALK')
    assert.equal(mutations[2].url, '/api/profile/change-password')
    assert.equal(mutations[3].url, '/api/profile/deletion-request')
    // Ensures rotated csrfToken returned from change-password is used for subsequent POST
    assert.equal(mutations[3].headers['X-CSRF-Token'], 'profile-csrf-rotated')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('DEFAULT_USER_PREFERENCES keeps location sharing opt-in disabled by default', () => {
  assert.equal(DEFAULT_USER_PREFERENCES.defaultShareLocationSnapshot, false)
  assert.equal(DEFAULT_USER_PREFERENCES.defaultCheckInIntervalMinutes, 10)
  assert.equal(DEFAULT_USER_PREFERENCES.preferredTravelMode, 'DRIVE')
  assert.equal(DEFAULT_USER_PREFERENCES.companionVoiceEnabled, false)
  assert.equal(DEFAULT_USER_PREFERENCES.deletionRequest.status, 'NONE')

  assert.deepEqual(
    TRAVEL_MODE_OPTIONS.map((m) => m.id),
    ['DRIVE', 'WALK', 'BICYCLE'],
  )
  assert.ok(SPEECH_LANGUAGE_OPTIONS.some((l) => l.id === 'en-IN'))
})

test('validateChangePasswordForm validates complexity, mismatch, and current-vs-new password difference', () => {
  assert.equal(
    validateChangePasswordForm({
      currentPassword: '',
      password: 'NewPass123',
      confirmPassword: 'NewPass123',
    }),
    'Enter your current password.',
  )
  assert.equal(
    validateChangePasswordForm({
      currentPassword: 'SafePass123',
      password: 'weak',
      confirmPassword: 'weak',
    }),
    'New password must be between 8 and 72 characters.',
  )
  assert.equal(
    validateChangePasswordForm({
      currentPassword: 'SafePass123',
      password: 'SafePass123',
      confirmPassword: 'SafePass123',
    }),
    'New password must differ from your current password.',
  )
  assert.equal(
    validateChangePasswordForm({
      currentPassword: 'SafePass123',
      password: 'BetterPass999',
      confirmPassword: 'MismatchPass999',
    }),
    'New password and confirmation do not match.',
  )
  assert.equal(
    validateChangePasswordForm({
      currentPassword: 'SafePass123',
      password: 'BetterPass999',
      confirmPassword: 'BetterPass999',
    }),
    '',
  )
})

test('SAFEPATH_HELP_TOPICS includes TAMORSI v1, Unknown hours, GPS/Resend limitations, disclaimer, and OSM attribution', () => {
  const combined = SAFEPATH_HELP_TOPICS.map(
    (t) => `${t.title} ${t.body}`,
  ).join(' ')
  assert.match(combined, /TAMORSI v1/i)
  assert.match(combined, /Unknown/i)
  assert.match(combined, /OpenStreetMap/i)
  assert.match(combined, /Resend/i)
  assert.match(combined, /NOT a guaranteed personal safety/i)
  assert.match(combined, /foreground/i)
})
