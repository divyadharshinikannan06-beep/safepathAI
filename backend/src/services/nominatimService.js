import { createGeocodingService } from './geocoding/geocodingService.js'
import { createNominatimProvider } from './geocoding/providers/nominatimProvider.js'

/**
 * Backward-compatible wrapper preserving `createNominatimService`
 * on top of the provider-independent geocoding architecture.
 */
export function createNominatimService({
  httpClient,
  baseUrl,
  contactEmail = '',
  minIntervalMs = 1100,
  cacheTtlMs = 15 * 60 * 1000,
  nowProvider = () => Date.now(),
  sleepFn,
}) {
  const provider = createNominatimProvider({
    httpClient,
    baseUrl,
    contactEmail,
    minIntervalMs,
    nowProvider,
    sleepFn,
  })

  return createGeocodingService({
    providers: [provider],
    cacheTtlMs,
    nowProvider,
  })
}
