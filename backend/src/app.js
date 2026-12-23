import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import { createAuthController } from './controllers/authController.js'
import { createCompanionController } from './controllers/companionController.js'
import { createHazardReportsController } from './controllers/hazardReportsController.js'
import { createJourneyController } from './controllers/journeyController.js'
import { createMapsController } from './controllers/mapsController.js'
import { createProfileController } from './controllers/profileController.js'
import { createSosController } from './controllers/sosController.js'
import {
  createRequireAuthMiddleware,
  createRequireModeratorMiddleware,
} from './middleware/auth.js'
import { createCorsMiddleware } from './middleware/cors.js'
import { createCsrfMiddleware } from './middleware/csrf.js'
import { errorHandler } from './middleware/errorHandler.js'
import { createRateLimiters } from './middleware/rateLimit.js'
import { createAuthRouter } from './routes/authRoutes.js'
import { createCompanionRouter } from './routes/companionRoutes.js'
import { createHazardReportRouter } from './routes/hazardReportRoutes.js'
import { createJourneyRouter } from './routes/journeyRoutes.js'
import { createMapsRouter } from './routes/mapsRoutes.js'
import { createProfileRouter } from './routes/profileRoutes.js'
import { createSosRouter } from './routes/sosRoutes.js'
import { createCompanionService } from './services/companion/companionService.js'
import { createEmailService } from './services/emailService.js'
import { createHazardReportService } from './services/hazardReportService.js'
import { createJourneyService } from './services/journeyService.js'
import { createGeocodingService } from './services/geocoding/geocodingService.js'
import { createGeoapifyProvider } from './services/geocoding/providers/geoapifyProvider.js'
import { createLocationIqProvider } from './services/geocoding/providers/locationIqProvider.js'
import { createNominatimProvider } from './services/geocoding/providers/nominatimProvider.js'
import { createPhotonProvider } from './services/geocoding/providers/photonProvider.js'
import { createOsmHttpClient } from './services/osmHttpClient.js'
import { createOsrmService } from './services/osrmService.js'
import { createOtpService } from './services/otpService.js'
import { createOverpassService } from './services/overpassService.js'
import { createProfileService } from './services/profileService.js'
import { createRouteAnalysisService } from './services/routeAnalysis/routeAnalysisService.js'
import { createSessionService } from './services/sessionService.js'
import { createSosService } from './services/sosService.js'
import { createMemoryHazardStore } from './stores/memoryHazardStore.js'
import { createMemoryJourneyStore } from './stores/memoryJourneyStore.js'
import { createMemoryPreferencesStore } from './stores/memoryPreferencesStore.js'
import { createMemorySosStore } from './stores/memorySosStore.js'

/**
 * Creates a configured Express application instance with injectable store,
 * email sender, maps transport, and clock for production and deterministic tests.
 */
export function createApp({
  config,
  store,
  hazardStore,
  sosStore,
  journeyStore,
  preferencesStore,
  emailService,
  mapsFetch,
  aiFetch,
  nowProvider = () => new Date(),
}) {
  const app = express()

  if (config.trustProxy) {
    app.set('trust proxy', config.trustProxy)
  }

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(createCorsMiddleware(config.corsOrigins))
  app.use(express.json({ limit: '32kb' }))
  app.use(cookieParser())

  const limiters = createRateLimiters(config)
  app.use('/api', limiters.globalLimiter)

  const resolvedEmailService =
    emailService ||
    createEmailService({
      resendApiKey: config.resendApiKey,
      resendFromEmail: config.resendFromEmail,
    })

  const otpService = createOtpService({
    store,
    emailService: resolvedEmailService,
    config,
    nowProvider,
  })

  const sessionService = createSessionService({
    store,
    config,
    nowProvider,
  })

  const controller = createAuthController({
    store,
    otpService,
    sessionService,
    emailService: resolvedEmailService,
    config,
    nowProvider,
  })

  const requireAuth = createRequireAuthMiddleware(sessionService)
  const requireModerator = createRequireModeratorMiddleware(config)
  const csrfMiddleware = createCsrfMiddleware(config)

  const resolvedHazardStore = hazardStore || createMemoryHazardStore()
  const hazardReportService = createHazardReportService({
    hazardStore: resolvedHazardStore,
    nowProvider,
  })
  const hazardReportsController = createHazardReportsController({
    hazardReportService,
  })
  const resolvedSosStore = sosStore || createMemorySosStore()
  const resolvedPreferencesStore =
    preferencesStore || createMemoryPreferencesStore()
  const profileService = createProfileService({
    authStore: store,
    preferencesStore: resolvedPreferencesStore,
    sosStore: resolvedSosStore,
    sessionService,
    config,
    nowProvider,
  })
  const profileController = createProfileController({ profileService })

  const sosService = createSosService({
    sosStore: resolvedSosStore,
    emailService: resolvedEmailService,
    config,
    nowProvider,
  })
  const sosController = createSosController({ sosService })

  const resolvedJourneyStore = journeyStore || createMemoryJourneyStore()
  const journeyService = createJourneyService({
    journeyStore: resolvedJourneyStore,
    sosStore: resolvedSosStore,
    emailService: resolvedEmailService,
    config,
    nowProvider,
  })
  const journeyController = createJourneyController({ journeyService })

  const companionService = createCompanionService({
    config,
    hazardReportService,
    journeyService,
    aiFetch,
  })
  const companionController = createCompanionController({
    companionService,
  })

  const osmHttpClient = createOsmHttpClient({
    userAgent: config.osmUserAgent,
    contactEmail: config.osmContactEmail,
    timeoutMs: config.mapsTimeoutMs,
    fetchImpl: mapsFetch,
  })
  const geocodingProviderFactories = {
    geoapify: () =>
      config.geoapifyApiKey
        ? createGeoapifyProvider({
            httpClient: osmHttpClient,
            apiKey: config.geoapifyApiKey,
            baseUrl: config.geoapifyBaseUrl,
            minIntervalMs: config.osmMinIntervalMs ?? 250,
            nowProvider: () => nowProvider().getTime(),
          })
        : null,
    locationiq: () =>
      config.locationIqApiKey
        ? createLocationIqProvider({
            httpClient: osmHttpClient,
            apiKey: config.locationIqApiKey,
            baseUrl: config.locationIqBaseUrl,
            minIntervalMs: config.osmMinIntervalMs ?? 550,
            nowProvider: () => nowProvider().getTime(),
          })
        : null,
    photon: () =>
      createPhotonProvider({
        httpClient: osmHttpClient,
        baseUrl: config.photonBaseUrl,
        minIntervalMs: config.osmMinIntervalMs ?? 1000,
        nowProvider: () => nowProvider().getTime(),
      }),
    nominatim: () =>
      createNominatimProvider({
        httpClient: osmHttpClient,
        baseUrl: config.nominatimBaseUrl,
        contactEmail: config.osmContactEmail,
        minIntervalMs: config.osmMinIntervalMs ?? 1100,
        nowProvider: () => nowProvider().getTime(),
      }),
  }

  const configuredProviders = (config.geocodingProviders || [])
    .map((id) => geocodingProviderFactories[id]?.())
    .filter(Boolean)

  const geocodingService = createGeocodingService({
    providers: configuredProviders,
    nowProvider: () => nowProvider().getTime(),
  })

  const osrmService = createOsrmService({
    httpClient: osmHttpClient,
    geocodingService,
    endpoints: {
      DRIVE: config.osrmDriveBaseUrl,
      WALK: config.osrmWalkBaseUrl,
      BICYCLE: config.osrmBikeBaseUrl,
    },
    minIntervalMs: config.osmMinIntervalMs ?? 250,
    nowProvider: () => nowProvider().getTime(),
  })
  const overpassService = createOverpassService({
    httpClient: osmHttpClient,
    apiUrl: config.overpassApiUrl,
    fallbackUrls: config.overpassFallbackUrls,
    minIntervalMs: config.osmMinIntervalMs ?? 1200,
    nowProvider,
  })
  const routeAnalysisService = createRouteAnalysisService({
    osrmService,
    overpassService,
    nowProvider,
  })
  const mapsController = createMapsController({
    geocodingService,
    osrmService,
    overpassService,
    routeAnalysisService,
  })

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'safepath-backend',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: nowProvider().toISOString(),
    })
  })

  app.use(
    '/api/auth',
    createAuthRouter({
      controller,
      requireAuth,
      csrfMiddleware,
      limiters,
    }),
  )

  app.use(
    '/api/maps',
    createMapsRouter({
      controller: mapsController,
      requireAuth,
      csrfMiddleware,
      mapsLimiter: limiters.mapsLimiter,
    }),
  )

  app.use(
    '/api/safety-reports',
    createHazardReportRouter({
      controller: hazardReportsController,
      requireAuth,
      requireModerator,
      csrfMiddleware,
      reportsLimiter: limiters.reportsLimiter,
    }),
  )

  app.use(
    '/api/companion',
    createCompanionRouter({
      controller: companionController,
      requireAuth,
      csrfMiddleware,
      limiters,
    }),
  )

  app.use(
    '/api/sos',
    createSosRouter({
      controller: sosController,
      requireAuth,
      csrfMiddleware,
      sosLimiter: limiters.sosLimiter,
    }),
  )

  app.use(
    '/api/journey',
    createJourneyRouter({
      controller: journeyController,
      requireAuth,
      csrfMiddleware,
      journeyLimiter: limiters.journeyLimiter,
    }),
  )

  app.use(
    '/api/profile',
    createProfileRouter({
      controller: profileController,
      requireAuth,
      csrfMiddleware,
      limiters,
    }),
  )

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested endpoint was not found.',
      },
    })
  })

  app.use(errorHandler)

  return app
}
