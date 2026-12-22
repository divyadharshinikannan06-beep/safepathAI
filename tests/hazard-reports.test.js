import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fetchExploreAdvisories,
  fetchModerationHistory,
  fetchSafetyCategories,
  fetchSafetyReports,
  moderateSafetyReport,
  submitSafetyReport,
} from '../src/services/safetyReportsService.js'
import {
  SAFETY_CATEGORY_OPTIONS,
  detectPersonalContactText,
  getCategoryMeta,
  getComplaintWorkflowMeta,
  getFreshnessMeta,
  getVerificationMeta,
} from '../src/utils/hazardDisplay.js'

test('safetyReportsService uses GET for reads and attaches CSRF token for writes', async () => {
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
      return new Response(JSON.stringify({ csrfToken: 'hazard-csrf-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ ok: true, reports: [], categories: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    await fetchSafetyCategories()
    await fetchSafetyReports({
      category: 'broken_streetlight',
      verificationStatus: 'VERIFIED',
      includeExpired: false,
      limit: 25,
    })
    await fetchExploreAdvisories({
      bounds: { south: 13.0, west: 80.2, north: 13.1, east: 80.3 },
      limit: 15,
    })
    await fetchModerationHistory('rep-123')

    await submitSafetyReport({
      category: 'broken_streetlight',
      areaLabel: 'Anna Nagar West corridor',
      description: 'Three consecutive streetlight poles remain dark after 7 PM.',
      latitude: 13.085,
      longitude: 80.21,
      recordInfrastructureComplaint: true,
    })

    await moderateSafetyReport('rep-123', {
      action: 'VERIFY',
      note: 'Verified corridor condition',
    })

    const getUrls = calls.filter((c) => c.method === 'GET').map((c) => c.url)
    assert.ok(getUrls.includes('/api/safety-reports/categories'))
    assert.ok(
      getUrls.some(
        (u) =>
          u.startsWith('/api/safety-reports?') &&
          u.includes('category=broken_streetlight') &&
          u.includes('verificationStatus=VERIFIED') &&
          u.includes('includeExpired=false'),
      ),
    )
    assert.ok(
      getUrls.some(
        (u) =>
          u.startsWith('/api/safety-reports/advisories?') &&
          u.includes('south=13'),
      ),
    )
    assert.ok(getUrls.includes('/api/safety-reports/rep-123/history'))

    const postCalls = calls.filter((c) => c.method === 'POST')
    assert.equal(postCalls.length, 2)
    assert.equal(postCalls[0].url, '/api/safety-reports')
    assert.equal(postCalls[0].headers['X-CSRF-Token'], 'hazard-csrf-token')
    assert.equal(postCalls[0].body.recordInfrastructureComplaint, true)

    assert.equal(postCalls[1].url, '/api/safety-reports/rep-123/moderate')
    assert.equal(postCalls[1].headers['X-CSRF-Token'], 'hazard-csrf-token')
    assert.equal(postCalls[1].body.action, 'VERIFY')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('hazardDisplay helpers distinguish verified vs pending vs expired states and reject PII', () => {
  assert.equal(SAFETY_CATEGORY_OPTIONS.length, 6)
  assert.equal(getCategoryMeta('flooding').shortLabel, 'Flooding')

  assert.equal(getVerificationMeta('VERIFIED').tone, 'verified')
  assert.equal(getVerificationMeta('PENDING_VERIFICATION').label, 'Unverified (Pending review)')
  assert.equal(getFreshnessMeta({ freshness: 'EXPIRED' }).isInactive, true)
  assert.equal(getFreshnessMeta({ freshness: 'OUTDATED' }).isInactive, false)

  const complaintMeta = getComplaintWorkflowMeta({
    isComplaint: true,
    complaintReferenceCode: 'SP-SL-AB12CD34',
    complaintStatus: 'RECORDED_LOCALLY',
    officialChannelGuidance: 'Call Greater Chennai Corporation helpline 1913.',
    dispatchedToAuthority: false,
  })
  assert.equal(complaintMeta.dispatchedToAuthority, false)
  assert.equal(complaintMeta.referenceCode, 'SP-SL-AB12CD34')

  assert.ok(detectPersonalContactText('Call me at +91 9876543210 today').length > 0)
  assert.ok(detectPersonalContactText('Email test@example.com for details').length > 0)
  assert.equal(
    detectPersonalContactText('Streetlight pole near main bus shelter is unlit at night.'),
    '',
  )
})
