import assert from 'node:assert/strict'
import test from 'node:test'
import {
  acknowledgeSosEvent,
  cancelSosEvent,
  confirmSosEvent,
  createTrustedContact,
  deleteTrustedContact,
  fetchSosState,
  prepareSosEvent,
  updateTrustedContact,
} from '../src/services/sosService.js'
import {
  INDIA_EMERGENCY_HELPLINES,
  buildSmsHref,
  buildTelHref,
  getDeliveryStatusMeta,
  getEventStatusMeta,
  validateTrustedContactForm,
} from '../src/utils/sosDisplay.js'

test('sosService calls all trusted contact & SOS endpoints with CSRF headers', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || 'GET',
      headers: init.headers || {},
      body: init.body ? JSON.parse(init.body) : null,
    })

    if (String(url).endsWith('/api/auth/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'sos-csrf-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    await fetchSosState()
    await createTrustedContact({
      name: 'Meera Nair',
      relationship: 'Family',
      phone: '+91 9876543210',
      email: 'meera@example.com',
    })
    await updateTrustedContact('c-1', {
      name: 'Meera Nair',
      relationship: 'Sister',
      phone: '+919876543210',
      email: '',
    })
    await deleteTrustedContact('c-1')
    await prepareSosEvent({
      customMessage: 'Emergency check-in test message',
      locationShared: true,
      locationSnapshot: { lat: 13.08, lng: 80.27 },
      selectedContactIds: ['c-1'],
      idempotencyKey: 'key-1',
    })
    await confirmSosEvent('ev-1')
    await cancelSosEvent('ev-1')
    await acknowledgeSosEvent('ev-1', { note: 'Called back' })

    const getUrls = calls.filter((c) => c.method === 'GET').map((c) => c.url)
    assert.ok(getUrls.includes('/api/sos/state'))

    const mutating = calls.filter((c) => c.method !== 'GET')
    assert.equal(mutating.length, 7)
    for (const c of mutating) {
      assert.equal(c.headers['X-CSRF-Token'], 'sos-csrf-token')
    }
    assert.equal(mutating[0].url, '/api/sos/contacts')
    assert.equal(mutating[1].method, 'PUT')
    assert.equal(mutating[2].method, 'DELETE')
    assert.equal(mutating[3].url, '/api/sos/events')
    assert.equal(mutating[4].url, '/api/sos/events/ev-1/confirm')
    assert.equal(mutating[5].url, '/api/sos/events/ev-1/cancel')
    assert.equal(mutating[6].url, '/api/sos/events/ev-1/acknowledge')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sosDisplay builds tel/sms links, status labels, and validates contacts cleanly', () => {
  assert.ok(INDIA_EMERGENCY_HELPLINES.some((h) => h.number === '112'))
  assert.equal(buildTelHref('112'), 'tel:112')
  assert.equal(buildTelHref('+91 98765-43210'), 'tel:+919876543210')
  assert.match(
    buildSmsHref('+91 9876543210', 'Help needed'),
    /^sms:\+919876543210\?body=Help%20needed$/,
  )

  assert.equal(getDeliveryStatusMeta('PREPARED').tone, 'prepared')
  assert.equal(getDeliveryStatusMeta('SUBMITTED').tone, 'pending')
  assert.match(getDeliveryStatusMeta('PROVIDER_ACCEPTED').label, /unverified read/i)
  assert.equal(getDeliveryStatusMeta('FAILED').tone, 'error')
  assert.equal(getDeliveryStatusMeta('ACKNOWLEDGED').tone, 'success')
  assert.equal(getEventStatusMeta('ACTIVE').label, 'Active SOS')

  assert.equal(
    validateTrustedContactForm({
      name: 'Meera Nair',
      relationship: 'Family',
      phone: '9876543210',
      email: 'meera@example.com',
    }),
    '',
  )
  assert.ok(
    validateTrustedContactForm({
      name: 'M',
      relationship: 'Family',
      phone: '9876543210',
    }).length > 0,
  )
  assert.ok(
    validateTrustedContactForm({
      name: 'Meera Nair',
      relationship: 'Family',
      phone: '12345',
    }).length > 0,
  )
  assert.ok(
    validateTrustedContactForm({
      name: 'Meera Nair',
      relationship: 'Family',
      phone: '9876543210',
      email: 'bad-email',
    }).length > 0,
  )
})
