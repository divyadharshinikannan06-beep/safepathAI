const ALLOWED_SAME_SITE = new Set(['lax', 'strict', 'none'])
const SUPPORTED_GEOCODING_PROVIDERS = new Set([
  'geoapify',
  'locationiq',
  'photon',
  'nominatim',
])

function parseGeocodingProviders(
  rawValue,
  isProduction,
  { hasGeoapifyKey = false, hasLocationIqKey = false } = {},
) {
  if (Array.isArray(rawValue)) {
    return rawValue
      .map((item) => String(item || '').trim().toLowerCase())
      .filter((id) => SUPPORTED_GEOCODING_PROVIDERS.has(id))
  }
  const str = rawValue !== undefined && rawValue !== null ? String(rawValue).trim() : ''
  if (!str) {
    const defaults = []
    if (hasGeoapifyKey) defaults.push('geoapify')
    if (hasLocationIqKey) defaults.push('locationiq')
    // Public Nominatim blocks shared cloud IPs (status 629); Photon demo may also drop cloud egress.
    // Configured cloud-permitted API providers (Geoapify/LocationIQ) take precedence whenever keyed.
    defaults.push(...(isProduction ? ['photon', 'nominatim'] : ['nominatim', 'photon']))
    return defaults
  }
  return [
    ...new Set(
      str
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter((id) => SUPPORTED_GEOCODING_PROVIDERS.has(id)),
    ),
  ]
}

function parsePositiveInt(rawValue, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return fallback
  }
  const parsed = Number.parseInt(String(rawValue), 10)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid integer configuration value: "${rawValue}"`)
  }
  return parsed
}

function parseBoolean(rawValue, fallback) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return fallback
  }
  const normalized = String(rawValue).trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') return true
  if (normalized === 'false' || normalized === '0') return false
  return fallback
}

function parseTrustProxy(rawValue, fallback = false) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return fallback
  }
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) && rawValue >= 1 && rawValue <= 10
      ? rawValue
      : false
  }
  const normalized = String(rawValue).trim().toLowerCase()
  if (normalized === 'true') return 1
  if (normalized === 'false' || normalized === '0') return false
  const parsed = Number.parseInt(normalized, 10)
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10) {
    return parsed
  }
  return fallback
}

function parseCorsOrigins(rawValue) {
  const defaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
  ]
  if (!rawValue || !String(rawValue).trim()) {
    return defaults
  }
  return String(rawValue)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

/**
 * Loads runtime configuration from environment variables with optional test overrides.
 */
export function loadConfig(overrides = {}) {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development'
  const isProduction = nodeEnv === 'production'

  const cookieSameSiteRaw = (
    overrides.cookieSameSite ??
    process.env.COOKIE_SAME_SITE ??
    'lax'
  )
    .trim()
    .toLowerCase()

  if (!ALLOWED_SAME_SITE.has(cookieSameSiteRaw)) {
    throw new Error(
      `COOKIE_SAME_SITE must be one of lax, strict, or none (got "${cookieSameSiteRaw}")`,
    )
  }

  const cookieSecure =
    overrides.cookieSecure !== undefined
      ? Boolean(overrides.cookieSecure)
      : parseBoolean(process.env.COOKIE_SECURE, isProduction)

  if (cookieSameSiteRaw === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true')
  }

  const geoapifyApiKey =
    overrides.geoapifyApiKey ?? (process.env.GEOAPIFY_API_KEY || '').trim()
  const locationIqApiKey =
    overrides.locationIqApiKey ?? (process.env.LOCATIONIQ_API_KEY || '').trim()

  return {
    nodeEnv,
    isProduction,
    port: overrides.port ?? parsePositiveInt(process.env.PORT, 4000, 1, 65535),
    trustProxy:
      overrides.trustProxy !== undefined
        ? parseTrustProxy(overrides.trustProxy, false)
        : parseTrustProxy(process.env.TRUST_PROXY, false),
    corsOrigins:
      overrides.corsOrigins ?? parseCorsOrigins(process.env.CORS_ORIGINS),
    mongodbUri: overrides.mongodbUri ?? (process.env.MONGODB_URI || '').trim(),
    resendApiKey:
      overrides.resendApiKey ?? (process.env.RESEND_API_KEY || '').trim(),
    resendFromEmail:
      overrides.resendFromEmail ?? (process.env.RESEND_FROM_EMAIL || '').trim(),
    sessionSecret:
      overrides.sessionSecret ?? (process.env.SESSION_SECRET || '').trim(),
    otpHmacSecret:
      overrides.otpHmacSecret ?? (process.env.OTP_HMAC_SECRET || '').trim(),
    csrfSecret: overrides.csrfSecret ?? (process.env.CSRF_SECRET || '').trim(),
    resetTokenSecret:
      overrides.resetTokenSecret ??
      (process.env.RESET_TOKEN_SECRET || '').trim(),
    osmUserAgent:
      overrides.osmUserAgent ??
      (
        process.env.OSM_USER_AGENT ||
        'SafePathAI/1.0 (https://github.com/safepath-ai)'
      ).trim(),
    osmContactEmail:
      overrides.osmContactEmail ?? (process.env.OSM_CONTACT_EMAIL || '').trim(),
    geoapifyApiKey,
    geoapifyBaseUrl: (
      overrides.geoapifyBaseUrl ??
      (process.env.GEOAPIFY_BASE_URL || 'https://api.geoapify.com/v1/geocode')
    )
      .trim()
      .replace(/\/+$/, ''),
    locationIqApiKey,
    locationIqBaseUrl: (
      overrides.locationIqBaseUrl ??
      (process.env.LOCATIONIQ_BASE_URL || 'https://us1.locationiq.com/v1')
    )
      .trim()
      .replace(/\/+$/, ''),
    geocodingProviders: parseGeocodingProviders(
      overrides.geocodingProviders ?? process.env.GEOCODING_PROVIDERS,
      isProduction,
      {
        hasGeoapifyKey: Boolean(geoapifyApiKey),
        hasLocationIqKey: Boolean(locationIqApiKey),
      },
    ),
    photonBaseUrl: (
      overrides.photonBaseUrl ??
      (process.env.PHOTON_BASE_URL || 'https://photon.komoot.io')
    )
      .trim()
      .replace(/\/+$/, ''),
    nominatimBaseUrl: (
      overrides.nominatimBaseUrl ??
      (process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org')
    )
      .trim()
      .replace(/\/+$/, ''),
    osrmDriveBaseUrl: String(
      overrides.osrmDriveBaseUrl !== undefined
        ? overrides.osrmDriveBaseUrl
        : process.env.OSRM_DRIVE_BASE_URL === undefined
          ? 'https://routing.openstreetmap.de/routed-car'
          : process.env.OSRM_DRIVE_BASE_URL,
    )
      .trim()
      .replace(/\/+$/, ''),
    osrmWalkBaseUrl: String(
      overrides.osrmWalkBaseUrl !== undefined
        ? overrides.osrmWalkBaseUrl
        : process.env.OSRM_WALK_BASE_URL === undefined
          ? 'https://routing.openstreetmap.de/routed-foot'
          : process.env.OSRM_WALK_BASE_URL,
    )
      .trim()
      .replace(/\/+$/, ''),
    osrmBikeBaseUrl: String(
      overrides.osrmBikeBaseUrl !== undefined
        ? overrides.osrmBikeBaseUrl
        : process.env.OSRM_BICYCLE_BASE_URL === undefined
          ? 'https://routing.openstreetmap.de/routed-bike'
          : process.env.OSRM_BICYCLE_BASE_URL,
    )
      .trim()
      .replace(/\/+$/, ''),
    overpassApiUrl: (
      overrides.overpassApiUrl ??
      (process.env.OVERPASS_API_URL ||
        'https://lz4.overpass-api.de/api/interpreter')
    ).trim(),
    overpassFallbackUrls:
      overrides.overpassFallbackUrls !== undefined
        ? overrides.overpassFallbackUrls
        : process.env.OVERPASS_FALLBACK_URLS === undefined
          ? undefined
          : String(process.env.OVERPASS_FALLBACK_URLS)
              .split(',')
              .map((u) => u.trim())
              .filter(Boolean),
    mapsTimeoutMs:
      overrides.mapsTimeoutMs ??
      parsePositiveInt(process.env.MAPS_REQUEST_TIMEOUT_MS, 15000, 1000, 45000),
    osmMinIntervalMs: overrides.osmMinIntervalMs,
    cookieSecure,
    cookieSameSite: cookieSameSiteRaw,
    bcryptSaltRounds:
      overrides.bcryptSaltRounds ??
      parsePositiveInt(process.env.BCRYPT_SALT_ROUNDS, 12, 4, 15),
    sessionTtlDays:
      overrides.sessionTtlDays ??
      parsePositiveInt(process.env.SESSION_TTL_DAYS, 7, 1, 90),
    otpExpiryMinutes:
      overrides.otpExpiryMinutes ??
      parsePositiveInt(process.env.OTP_EXPIRY_MINUTES, 5, 1, 60),
    otpResendCooldownSeconds:
      overrides.otpResendCooldownSeconds ??
      parsePositiveInt(process.env.OTP_RESEND_COOLDOWN_SECONDS, 60, 10, 600),
    otpMaxAttempts:
      overrides.otpMaxAttempts ??
      parsePositiveInt(process.env.OTP_MAX_ATTEMPTS, 5, 1, 20),
    resetAuthExpiryMinutes:
      overrides.resetAuthExpiryMinutes ??
      parsePositiveInt(process.env.RESET_AUTH_EXPIRY_MINUTES, 10, 1, 60),
    rateLimitWindowMs: overrides.rateLimitWindowMs ?? 15 * 60 * 1000,
    rateLimitMaxGlobal: overrides.rateLimitMaxGlobal ?? 300,
    rateLimitMaxAuth: overrides.rateLimitMaxAuth ?? 20,
    rateLimitMaxOtp: overrides.rateLimitMaxOtp ?? 15,
    rateLimitMaxMaps: overrides.rateLimitMaxMaps ?? 60,
    rateLimitMaxReports: overrides.rateLimitMaxReports ?? 25,
    rateLimitMaxCompanion: overrides.rateLimitMaxCompanion ?? 40,
    rateLimitMaxSos: overrides.rateLimitMaxSos ?? 30,
    rateLimitMaxJourney: overrides.rateLimitMaxJourney ?? 90,
    journeyCheckInGraceSeconds:
      overrides.journeyCheckInGraceSeconds ??
      parsePositiveInt(process.env.JOURNEY_CHECKIN_GRACE_SECONDS, 120, 15, 600),
    sosDuplicateWindowSeconds:
      overrides.sosDuplicateWindowSeconds ??
      parsePositiveInt(process.env.SOS_DUPLICATE_WINDOW_SECONDS, 60, 10, 600),
    sosRetentionHours:
      overrides.sosRetentionHours ??
      parsePositiveInt(process.env.SOS_RETENTION_HOURS, 72, 1, 720),
    aiProviderMode: (
      overrides.aiProviderMode ??
      (process.env.AI_PROVIDER_MODE || 'auto')
    )
      .trim()
      .toLowerCase(),
    ollamaBaseUrl:
      overrides.ollamaBaseUrl !== undefined
        ? String(overrides.ollamaBaseUrl).trim()
        : process.env.OLLAMA_BASE_URL === undefined
          ? 'http://127.0.0.1:11434'
          : String(process.env.OLLAMA_BASE_URL).trim(),
    ollamaModel: (
      overrides.ollamaModel ??
      (process.env.OLLAMA_MODEL || 'qwen2.5:1.5b')
    ).trim(),
    aiProbeTimeoutMs:
      overrides.aiProbeTimeoutMs ??
      parsePositiveInt(process.env.AI_PROBE_TIMEOUT_MS, 900, 150, 10000),
    aiRequestTimeoutMs:
      overrides.aiRequestTimeoutMs ??
      parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 12000, 1000, 60000),
    moderatorEmails: (
      overrides.moderatorEmails ??
      String(process.env.MODERATOR_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    ),
  }
}

/**
 * Validates required environment variables before booting the HTTP server.
 */
export function validateStartupConfig(config) {
  const errors = []

  if (
    !config.mongodbUri ||
    (!config.mongodbUri.startsWith('mongodb://') &&
      !config.mongodbUri.startsWith('mongodb+srv://'))
  ) {
    errors.push(
      'MONGODB_URI must be set to a valid MongoDB Atlas connection string.',
    )
  }

  const secretFields = [
    ['SESSION_SECRET', config.sessionSecret],
    ['OTP_HMAC_SECRET', config.otpHmacSecret],
    ['CSRF_SECRET', config.csrfSecret],
    ['RESET_TOKEN_SECRET', config.resetTokenSecret],
  ]

  for (const [name, value] of secretFields) {
    if (!value || value.length < 32) {
      errors.push(`${name} must be set and at least 32 characters long.`)
    }
  }

  const nonEmptySecrets = secretFields.map(([, v]) => v).filter(Boolean)
  if (nonEmptySecrets.length === 4 && new Set(nonEmptySecrets).size < 4) {
    errors.push(
      'SESSION_SECRET, OTP_HMAC_SECRET, CSRF_SECRET, and RESET_TOKEN_SECRET must each be distinct.',
    )
  }

  if (config.isProduction) {
    if (!config.resendApiKey) {
      errors.push('RESEND_API_KEY is required in production.')
    }
    if (!config.resendFromEmail) {
      errors.push('RESEND_FROM_EMAIL is required in production.')
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid backend environment configuration:\n- ${errors.join('\n- ')}`,
    )
  }

  const warnings = []
  if (!config.resendApiKey || !config.resendFromEmail) {
    warnings.push(
      'RESEND_API_KEY or RESEND_FROM_EMAIL is missing. Email OTP endpoints will return 503 until configured.',
    )
  }
  if (config.isProduction && config.resendFromEmail.toLowerCase().includes('onboarding@resend.dev')) {
    warnings.push(
      'RESEND_FROM_EMAIL uses sandbox sender onboarding@resend.dev; external recipients require a verified custom domain.',
    )
  }
  if (
    config.isProduction &&
    config.corsOrigins.every((origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))
  ) {
    warnings.push(
      'CORS_ORIGINS only allows localhost origins while NODE_ENV=production. Add your hosted frontend origin(s).',
    )
  }
  if (
    !config.geocodingProviders ||
    config.geocodingProviders.length === 0
  ) {
    warnings.push(
      'GEOCODING_PROVIDERS contains no recognized provider IDs (supported: geoapify, locationiq, photon, nominatim). Address search will be unavailable.',
    )
  }
  if (
    !config.osrmDriveBaseUrl &&
    !config.osrmWalkBaseUrl &&
    !config.osrmBikeBaseUrl
  ) {
    warnings.push(
      'No OSRM routing endpoints are configured. Route calculation will return UNSUPPORTED_TRAVEL_MODE.',
    )
  }

  return { warnings }
}
