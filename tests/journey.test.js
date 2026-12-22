import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cancelJourneySession,
  completeJourneySession,
  fetchCurrentJourney,
  requestTrustedContactCheckIn,
  startJourneySession,
  submitJourneyCheckIn,
  syncJourneyProgress,
} from '../src/services/journeyService.js'
import {
  calculateRouteProgress,
  formatCheckInCountdown,
  getJourneyStatusMeta,
  haversineDistanceMeters,
} from '../src/utils/journeyProgress.js'

test('journeyService calls all Journey Guardian endpoints with CSRF tokens', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || 'GET',
      headers: init.headers || {},
    })

    if (String(url).endsWith('/api/auth/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'journey-csrf-token' }), {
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
    await fetchCurrentJourney()
    await startJourneySession({
      routeSummary: {
        originLabel: 'Egmore',
        destinationLabel: 'Chennai Central',
        distanceMeters: 2700,
        durationSeconds: 900,
      },
      checkInIntervalMinutes: 10,
    })
    await syncJourneyProgress('j-1', { progressPercent: 45 })
    await submitJourneyCheckIn('j-1', { action: 'IM_SAFE' })
    await requestTrustedContactCheckIn('j-1', {
      contactId: 'c-1',
      mode: 'prepare',
    })
    await completeJourneySession('j-1')
    await cancelJourneySession('j-1')

    assert.equal(calls[0].url, '/api/journey/current')
    const posts = calls.filter((c) => c.method === 'POST')
    assert.equal(posts.length, 6)
    for (const p of posts) {
      assert.equal(p.headers['X-CSRF-Token'], 'journey-csrf-token')
    }
    assert.equal(posts[0].url, '/api/journey')
    assert.equal(posts[1].url, '/api/journey/j-1/progress')
    assert.equal(posts[2].url, '/api/journey/j-1/checkin')
    assert.equal(posts[3].url, '/api/journey/j-1/check-in-contact')
    assert.equal(posts[4].url, '/api/journey/j-1/complete')
    assert.equal(posts[5].url, '/api/journey/j-1/cancel')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('calculateRouteProgress computes midpoint progress, deviation, inaccurate GPS suppression, and delays cleanly', () => {
  // Straight north path (~2.22 km) along longitude 80.25
  const pathPoints = [
    { lat: 13.0, lng: 80.25 },
    { lat: 13.02, lng: 80.25 },
  ]
  const totalDistanceMeters = Math.round(
    haversineDistanceMeters(pathPoints[0], pathPoints[1]),
  )
  const totalDurationSeconds = 900 // 15 min
  const startedAtMs = Date.UTC(2026, 11, 22, 14, 0, 0)

  // Midpoint with reliable GPS accuracy (15 m) -> ~50%, not deviated
  const midProgress = calculateRouteProgress({
    pathPoints,
    totalDistanceMeters,
    totalDurationSeconds,
    currentCoords: { lat: 13.01, lng: 80.25 },
    accuracyMeters: 15,
    startedAtMs,
    nowMs: startedAtMs + 450 * 1000,
  })
  assert.ok(midProgress.progressPercent >= 48 && midProgress.progressPercent <= 52)
  assert.equal(midProgress.isDeviated, false)
  assert.equal(midProgress.isDelayed, false)
  assert.equal(midProgress.inaccurateGps, false)

  // Off-route point (~325 m east) with good GPS accuracy (20 m) -> deviated
  const deviated = calculateRouteProgress({
    pathPoints,
    totalDistanceMeters,
    totalDurationSeconds,
    currentCoords: { lat: 13.01, lng: 80.253 },
    accuracyMeters: 20,
    startedAtMs,
    nowMs: startedAtMs + 450 * 1000,
  })
  assert.ok(deviated.deviationMeters > 180)
  assert.equal(deviated.isDeviated, true)

  // Same off-route coordinate with inaccurate GPS (accuracy 280 m) -> suppresses false deviation!
  const coarseGps = calculateRouteProgress({
    pathPoints,
    totalDistanceMeters,
    totalDurationSeconds,
    currentCoords: { lat: 13.01, lng: 80.253 },
    accuracyMeters: 280,
    startedAtMs,
    nowMs: startedAtMs + 450 * 1000,
  })
  assert.equal(coarseGps.inaccurateGps, true)
  assert.equal(coarseGps.isDeviated, false)

  // Delay detection when elapsed far exceeds expected time at early progress
  const delayed = calculateRouteProgress({
    pathPoints,
    totalDistanceMeters,
    totalDurationSeconds,
    currentCoords: { lat: 13.002, lng: 80.25 },
    accuracyMeters: 20,
    startedAtMs,
    nowMs: startedAtMs + 720 * 1000,
  })
  assert.equal(delayed.isDelayed, true)

  // Countdown & status badge helpers
  const now = Date.UTC(2026, 11, 22, 14, 5, 0)
  assert.equal(
    formatCheckInCountdown(new Date(now + 125 * 1000).toISOString(), now),
    '2m 05s',
  )
  assert.equal(
    formatCheckInCountdown(new Date(now - 180 * 1000).toISOString(), now),
    'Overdue by 3 min',
  )
  assert.equal(getJourneyStatusMeta('CHECK_IN_MISSED').tone, 'missed')
})
