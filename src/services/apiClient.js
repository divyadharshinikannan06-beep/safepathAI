import { appConfig } from './config.js'

const DEFAULT_API_TIMEOUT_MS = 55_000

let inMemoryCsrfToken = null
let csrfRequestPromise = null

export class AuthServiceError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'AuthServiceError'
    this.code = code
    this.details = details
  }
}

function buildApiUrl(path) {
  return `${appConfig.apiBaseUrl}${path}`
}

async function parseJsonSafe(response) {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    return null
  }
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function fetchWithColdStartTimeout(
  url,
  options = {},
  timeoutMs = DEFAULT_API_TIMEOUT_MS,
) {
  const externalSignal = options.signal
  if (externalSignal?.aborted) {
    throw new AuthServiceError('REQUEST_CANCELLED', 'Request was cancelled.')
  }

  const controller = new AbortController()
  let timedOut = false

  const onExternalAbort = () => {
    controller.abort()
  }
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true })
  }

  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    })
  } catch (error) {
    if (externalSignal?.aborted) {
      throw new AuthServiceError('REQUEST_CANCELLED', 'Request was cancelled.')
    }
    if (timedOut || error?.name === 'TimeoutError') {
      throw new AuthServiceError(
        'REQUEST_TIMEOUT',
        'The SafePath server took too long to respond (free cloud instances may need up to 50 seconds to wake from sleep). Please try again.',
      )
    }
    if (error?.name === 'AbortError') {
      throw new AuthServiceError('REQUEST_CANCELLED', 'Request was cancelled.')
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }
}

export async function ensureCsrfToken({ forceRefresh = false } = {}) {
  if (!forceRefresh && inMemoryCsrfToken) {
    return inMemoryCsrfToken
  }

  if (!forceRefresh && csrfRequestPromise) {
    return csrfRequestPromise
  }

  csrfRequestPromise = (async () => {
    let response
    try {
      response = await fetchWithColdStartTimeout(buildApiUrl('/api/auth/csrf'), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      })
    } catch (error) {
      if (error instanceof AuthServiceError) {
        throw error
      }
      throw new AuthServiceError(
        'NETWORK_ERROR',
        'Unable to reach the SafePath AI server. Please verify the backend is running.',
      )
    }

    const data = await parseJsonSafe(response)
    if (!response.ok || !data?.csrfToken) {
      if (response.status >= 502 && response.status <= 504 && !data?.error) {
        throw new AuthServiceError(
          'SERVICE_WAKING_OR_UNAVAILABLE',
          'The SafePath server is waking up from idle sleep or temporarily unavailable. Please wait a few seconds and retry.',
          { status: response.status },
        )
      }
      throw new AuthServiceError(
        data?.error?.code || 'CSRF_FETCH_FAILED',
        data?.error?.message || 'Unable to initialize secure session protection.',
        { status: response.status },
      )
    }

    inMemoryCsrfToken = data.csrfToken
    return inMemoryCsrfToken
  })()

  try {
    return await csrfRequestPromise
  } finally {
    csrfRequestPromise = null
  }
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    requiresCsrf = method !== 'GET',
    retriedCsrf = false,
    signal,
    timeoutMs = DEFAULT_API_TIMEOUT_MS,
  } = {},
) {
  const headers = {
    Accept: 'application/json',
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (requiresCsrf) {
    const token = await ensureCsrfToken()
    headers['X-CSRF-Token'] = token
  }

  let response
  try {
    response = await fetchWithColdStartTimeout(
      buildApiUrl(path),
      {
        method,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      },
      timeoutMs,
    )
  } catch (error) {
    if (error instanceof AuthServiceError) {
      throw error
    }
    throw new AuthServiceError(
      'NETWORK_ERROR',
      'Unable to connect to the SafePath AI server. Please check your connection and try again.',
    )
  }

  const data = await parseJsonSafe(response)

  if (data?.csrfToken) {
    inMemoryCsrfToken = data.csrfToken
  }

  if (
    !response.ok &&
    response.status === 403 &&
    data?.error?.code === 'CSRF_TOKEN_INVALID' &&
    requiresCsrf &&
    !retriedCsrf
  ) {
    inMemoryCsrfToken = null
    await ensureCsrfToken({ forceRefresh: true })
    return apiRequest(path, {
      method,
      body,
      requiresCsrf,
      retriedCsrf: true,
      signal,
      timeoutMs,
    })
  }

  if (!response.ok) {
    if (response.status >= 502 && response.status <= 504 && !data?.error) {
      throw new AuthServiceError(
        'SERVICE_WAKING_OR_UNAVAILABLE',
        'The SafePath server is waking up from idle sleep or temporarily unavailable. Please wait a few seconds and try again.',
        { status: response.status },
      )
    }

    const errPayload = data?.error || {}
    throw new AuthServiceError(
      errPayload.code || 'REQUEST_FAILED',
      errPayload.message || 'Request could not be completed. Please try again.',
      {
        status: response.status,
        retryAfterSeconds: errPayload.retryAfterSeconds,
        remainingAttempts: errPayload.remainingAttempts,
        email: errPayload.email,
        emailMasked: errPayload.emailMasked,
      },
    )
  }

  return data
}
