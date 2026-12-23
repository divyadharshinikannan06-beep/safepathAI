import {
  AppError,
  badGateway,
  badRequest,
  tooManyRequests,
} from '../utils/errors.js'

function isTimeoutOrAbortError(error) {
  if (!error) return false
  const name = String(error.name || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    msg.includes('aborted') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  )
}

/**
 * Simple in-memory bounded TTL cache for OSM responses.
 */
export function createTtlCache({
  ttlMs = 300_000,
  maxEntries = 200,
  nowProvider = () => Date.now(),
} = {}) {
  const entries = new Map()

  return {
    get(key) {
      const record = entries.get(key)
      if (!record) return undefined
      if (record.expiresAt <= nowProvider()) {
        entries.delete(key)
        return undefined
      }
      return record.value
    },

    set(key, value, customTtlMs = ttlMs) {
      if (entries.has(key)) {
        entries.delete(key)
      }
      while (entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value
        if (oldestKey === undefined) break
        entries.delete(oldestKey)
      }
      entries.set(key, {
        value,
        expiresAt: nowProvider() + customTtlMs,
      })
    },

    clear() {
      entries.clear()
    },

    size() {
      return entries.size
    },
  }
}

/**
 * Serialized minimum-interval task queue for public OSM endpoints (e.g. 1 req/sec Nominatim policy).
 */
export function createRateLimitedQueue({
  minIntervalMs = 1100,
  maxPending = 5,
  nowProvider = () => Date.now(),
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let tail = Promise.resolve()
  let pendingCount = 0
  let lastStartedAt = 0

  return {
    getPendingCount() {
      return pendingCount
    },

    async schedule(task) {
      if (pendingCount >= maxPending) {
        throw tooManyRequests(
          'MAPS_QUEUE_FULL',
          'Too many map search requests are queued right now. Please wait a few seconds and try again.',
        )
      }

      pendingCount += 1
      const runTask = async () => {
        if (minIntervalMs > 0 && lastStartedAt > 0) {
          const elapsed = nowProvider() - lastStartedAt
          const remaining = minIntervalMs - elapsed
          if (remaining > 0) {
            await sleepFn(remaining)
          }
        }
        lastStartedAt = nowProvider()
        return task()
      }

      const execution = tail.then(runTask, runTask)
      tail = execution.catch(() => undefined)

      try {
        return await execution
      } finally {
        pendingCount -= 1
      }
    },
  }
}

/**
 * Shared HTTP client for OpenStreetMap-ecosystem services (Nominatim, OSRM, Overpass).
 * Enforces identifying User-Agent, request timeouts, safe JSON parsing, and error mapping.
 */
export function createOsmHttpClient({
  userAgent = 'SafePathAI/1.0',
  contactEmail = '',
  timeoutMs = 15000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const resolvedUserAgent =
    contactEmail && !String(userAgent).includes(contactEmail)
      ? `${userAgent} (${contactEmail})`
      : String(userAgent || 'SafePathAI/1.0')

  return {
    async requestJson({
      serviceName = 'OpenStreetMap',
      url,
      method = 'GET',
      headers = {},
      body,
      requestTimeoutMs = timeoutMs,
      signal,
    }) {
      if (typeof fetchImpl !== 'function') {
        throw badGateway(
          'MAPS_TRANSPORT_UNAVAILABLE',
          'No HTTP fetch implementation is available for OpenStreetMap requests.',
        )
      }

      if (signal?.aborted) {
        throw new AppError(
          499,
          'REQUEST_CANCELLED',
          `${serviceName} request was cancelled.`,
        )
      }

      const controller = new AbortController()
      let timedOut = false
      const timeoutHandle = setTimeout(() => {
        timedOut = true
        controller.abort(new Error(`${serviceName} request timed out`))
      }, requestTimeoutMs)

      const combinedSignal =
        signal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([controller.signal, signal])
          : controller.signal

      let response
      try {
        response = await fetchImpl(url, {
          method,
          headers: {
            Accept: 'application/json',
            'User-Agent': resolvedUserAgent,
            ...headers,
          },
          body,
          signal: combinedSignal,
        })
      } catch (error) {
        if (signal?.aborted && !timedOut) {
          throw new AppError(
            499,
            'REQUEST_CANCELLED',
            `${serviceName} request was cancelled.`,
          )
        }
        if (timedOut || isTimeoutOrAbortError(error)) {
          throw new AppError(
            504,
            'MAPS_TIMEOUT',
            `${serviceName} took too long to respond. Please try again in a moment.`,
          )
        }
        throw badGateway(
          'MAPS_NETWORK_ERROR',
          `Unable to reach ${serviceName} right now. Check network connectivity and try again.`,
        )
      } finally {
        clearTimeout(timeoutHandle)
      }

      const rawText = await response.text().catch(() => '')
      let payload = null
      if (rawText) {
        try {
          payload = JSON.parse(rawText)
        } catch {
          payload = null
        }
      }

      if (!response.ok) {
        let upstreamError
        if (response.status === 429) {
          upstreamError = tooManyRequests(
            'MAPS_RATE_LIMITED',
            `${serviceName} rate limit reached. Please wait a few seconds before trying again.`,
          )
        } else if (
          response.status === 401 ||
          response.status === 403 ||
          response.status === 629
        ) {
          upstreamError = badGateway(
            'MAPS_POLICY_ERROR',
            `${serviceName} rejected the request (status ${response.status}). Check provider usage policy or host restrictions.`,
          )
        } else if (response.status === 400) {
          upstreamError = badRequest(
            'MAPS_INVALID_REQUEST',
            payload?.message ||
              payload?.error ||
              `${serviceName} could not process the provided search parameters.`,
          )
        } else if (response.status === 504) {
          upstreamError = new AppError(
            504,
            'MAPS_TIMEOUT',
            `${serviceName} timed out while processing the request. Please try again.`,
          )
        } else {
          upstreamError = badGateway(
            'MAPS_UPSTREAM_ERROR',
            `${serviceName} is temporarily unavailable (status ${response.status}). Please try again shortly.`,
          )
        }
        upstreamError.upstreamStatus = response.status
        throw upstreamError
      }

      if (payload === null) {
        throw badGateway(
          'MAPS_INVALID_RESPONSE',
          `${serviceName} returned an unexpected non-JSON response.`,
        )
      }

      return payload
    },
  }
}
