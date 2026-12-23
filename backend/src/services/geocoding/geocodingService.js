import { AppError, badGateway } from '../../utils/errors.js'
import { createTtlCache } from '../osmHttpClient.js'
import {
  validateReverseCoordinates,
  validateSearchParams,
} from './osmAddressFormatter.js'

const RETRYABLE_PROVIDER_CODES = new Set([
  'MAPS_POLICY_ERROR',
  'MAPS_RATE_LIMITED',
  'MAPS_UPSTREAM_ERROR',
  'MAPS_NETWORK_ERROR',
  'MAPS_TIMEOUT',
  'MAPS_INVALID_RESPONSE',
])

/**
 * Provider-independent geocoding orchestrator.
 * - Normalizes results across configurable providers (Photon, Nominatim, self-hosted instances)
 * - Caches forward search & reverse geocoding results in memory
 * - Respects upstream policy/IP blocks via bounded cooldowns without attempting block bypass
 * - Falls back cleanly across configured providers and returns meaningful error diagnostics
 */
export function createGeocodingService({
  providers = [],
  cacheTtlMs = 15 * 60 * 1000,
  policyCooldownMs = 15 * 60 * 1000,
  rateLimitCooldownMs = 60 * 1000,
  nowProvider = () => Date.now(),
}) {
  const configuredProviders = Array.isArray(providers)
    ? providers.filter(Boolean)
    : []

  const searchCache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 300,
    nowProvider,
  })
  const reverseCache = createTtlCache({
    ttlMs: cacheTtlMs,
    maxEntries: 200,
    nowProvider,
  })

  // Track upstream cooldown timestamps per provider so policy/IP blocks (403/629)
  // or rate limits (429) are respected without hammering blocked servers.
  const cooldownUntilByProvider = new Map()

  function getCooldownRemainingMs(providerId) {
    const until = cooldownUntilByProvider.get(providerId)
    if (!until) return 0
    const remaining = until - nowProvider()
    if (remaining <= 0) {
      cooldownUntilByProvider.delete(providerId)
      return 0
    }
    return remaining
  }

  function recordProviderFailure(providerId, error) {
    if (!error) return
    if (error.code === 'MAPS_POLICY_ERROR' || error.upstreamStatus === 629) {
      cooldownUntilByProvider.set(providerId, nowProvider() + policyCooldownMs)
    } else if (error.code === 'MAPS_RATE_LIMITED') {
      cooldownUntilByProvider.set(providerId, nowProvider() + rateLimitCooldownMs)
    }
  }

  function buildExhaustedError(failures, operationLabel) {
    if (failures.length === 0) {
      return badGateway(
        'GEOCODER_UNAVAILABLE',
        'No OpenStreetMap geocoding providers are configured.',
      )
    }

    const lastFailure = failures[failures.length - 1]
    if (failures.every((f) => f.code === 'MAPS_RATE_LIMITED')) {
      return new AppError(
        429,
        'MAPS_RATE_LIMITED',
        'OpenStreetMap geocoding providers are rate-limited right now. Please wait briefly and try again.',
      )
    }
    if (failures.every((f) => f.code === 'MAPS_TIMEOUT')) {
      return new AppError(
        504,
        'MAPS_TIMEOUT',
        `Location ${operationLabel} timed out across configured OpenStreetMap providers. You can also enable GPS or select on the map.`,
      )
    }
    if (failures.some((f) => f.code === 'MAPS_POLICY_ERROR')) {
      return badGateway(
        'GEOCODER_UNAVAILABLE',
        'Location search could not be completed because upstream geocoding providers rejected or restricted access from this server. Try GPS or pick coordinates on the map.',
      )
    }

    return badGateway(
      'GEOCODER_UNAVAILABLE',
      lastFailure.message ||
        `Location ${operationLabel} is temporarily unavailable across configured providers.`,
    )
  }

  async function executeWithFallback(operationName, executor, signal) {
    if (configuredProviders.length === 0) {
      throw badGateway(
        'GEOCODER_UNAVAILABLE',
        'No geocoding providers are configured on the server.',
      )
    }

    // Prefer non-cooled-down providers; if ALL are in cooldown, allow trying only
    // rate-limited ones after waiting OR never bypass 403/629 policy blocks within cooldown.
    const activeProviders = []
    const blockedProviders = []

    for (const provider of configuredProviders) {
      if (getCooldownRemainingMs(provider.id) > 0) {
        blockedProviders.push(provider)
      } else {
        activeProviders.push(provider)
      }
    }

    if (activeProviders.length === 0) {
      throw badGateway(
        'GEOCODER_UNAVAILABLE',
        'OpenStreetMap geocoding providers are temporarily cooling down to respect upstream rate and access policies. Use GPS location or try again shortly.',
      )
    }

    const attemptedProviders = []
    const failures = []

    for (let idx = 0; idx < activeProviders.length; idx += 1) {
      const provider = activeProviders[idx]
      attemptedProviders.push(provider.id)
      try {
        const data = await executor(provider)
        return {
          provider,
          data,
          fallbackUsed: idx > 0 || blockedProviders.length > 0,
          attemptedProviders,
        }
      } catch (error) {
        if (error?.code === 'REQUEST_CANCELLED' || signal?.aborted) {
          throw error
        }
        recordProviderFailure(provider.id, error)
        if (!RETRYABLE_PROVIDER_CODES.has(error?.code)) {
          throw error
        }
        failures.push(error)
      }
    }

    throw buildExhaustedError(failures, operationName)
  }

  return {
    getConfiguredProviders() {
      return configuredProviders.map((provider) => ({
        id: provider.id,
        label: provider.label,
        attribution: provider.attribution,
        coolingDown: getCooldownRemainingMs(provider.id) > 0,
      }))
    },

    async search({ query, limit = 5, bias, signal }) {
      const { normalizedQuery, clampedLimit, bias: validBias } =
        validateSearchParams({ query, limit, bias })

      const biasBucket = validBias
        ? `${validBias.lat.toFixed(1)},${validBias.lng.toFixed(1)}`
        : 'none'
      const cacheKey = `${normalizedQuery.toLowerCase()}::${clampedLimit}::${biasBucket}`

      const cached = searchCache.get(cacheKey)
      if (cached) {
        return { ...cached, cached: true }
      }

      const { provider, data: results, fallbackUsed, attemptedProviders } =
        await executeWithFallback(
          'search',
          (activeProvider) =>
            activeProvider.search({
              query: normalizedQuery,
              limit: clampedLimit,
              bias: validBias,
              signal,
            }),
          signal,
        )

      const response = {
        query: normalizedQuery,
        source: provider.id,
        attribution: provider.attribution,
        fallbackUsed,
        attemptedProviders,
        results,
        cached: false,
      }

      searchCache.set(cacheKey, response)
      return response
    },

    async reverse({ latitude, longitude, signal }) {
      const { lat, lng } = validateReverseCoordinates({ latitude, longitude })
      const cacheKey = `rev::${lat.toFixed(5)},${lng.toFixed(5)}`

      const cached = reverseCache.get(cacheKey)
      if (cached) {
        return { ...cached, cached: true }
      }

      const { provider, data: result, fallbackUsed, attemptedProviders } =
        await executeWithFallback(
          'reverse lookup',
          (activeProvider) =>
            activeProvider.reverse({
              lat,
              lng,
              signal,
            }),
          signal,
        )

      const response = {
        coordinates: { lat, lng },
        source: provider.id,
        attribution: provider.attribution,
        fallbackUsed,
        attemptedProviders,
        result,
        cached: false,
      }

      reverseCache.set(cacheKey, response)
      return response
    },
  }
}
