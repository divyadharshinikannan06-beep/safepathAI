import assert from 'node:assert/strict'
import test from 'node:test'
import { AuthServiceError, apiRequest } from '../src/services/apiClient.js'

test('apiRequest maps cold-start 502/503 proxy HTML responses and request timeouts cleanly', async () => {
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async () =>
      new Response('<html><body>Bad Gateway - Sleeping</body></html>', {
        status: 503,
        headers: { 'Content-Type': 'text/html' },
      })

    await assert.rejects(
      () => apiRequest('/api/auth/me', { method: 'GET', requiresCsrf: false }),
      (err) => {
        assert.ok(err instanceof AuthServiceError)
        assert.equal(err.code, 'SERVICE_WAKING_OR_UNAVAILABLE')
        assert.match(err.message, /waking up/i)
        return true
      },
    )

    globalThis.fetch = async (_url, init) =>
      new Promise((_, reject) => {
        init.signal?.addEventListener(
          'abort',
          () => {
            const abortErr = new Error('The operation was aborted.')
            abortErr.name = 'AbortError'
            reject(abortErr)
          },
          { once: true },
        )
      })

    await assert.rejects(
      () =>
        apiRequest('/api/auth/me', {
          method: 'GET',
          requiresCsrf: false,
          timeoutMs: 25,
        }),
      (err) => {
        assert.ok(err instanceof AuthServiceError)
        assert.equal(err.code, 'REQUEST_TIMEOUT')
        assert.match(err.message, /too long to respond/i)
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
