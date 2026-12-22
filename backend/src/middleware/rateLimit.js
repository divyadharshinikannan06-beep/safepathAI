import rateLimit from 'express-rate-limit'

function createLimiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      })
    },
  })
}

/**
 * Builds isolated rate limiter middleware instances per Express app instance.
 */
export function createRateLimiters(config) {
  return {
    globalLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxGlobal,
      message: 'Too many requests from this network. Please slow down.',
    }),
    authLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxAuth,
      message:
        'Too many authentication attempts. Please wait a few minutes before trying again.',
    }),
    otpLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxOtp,
      message:
        'Too many verification code requests. Please wait a few minutes before trying again.',
    }),
    mapsLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxMaps,
      message:
        'Too many map or route requests. Please wait a moment before trying again.',
    }),
    reportsLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxReports,
      message:
        'Too many safety report or moderation requests. Please wait before submitting again.',
    }),
    companionLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxCompanion,
      message:
        'Too many travel companion requests. Please pause briefly before sending another question.',
    }),
    sosLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxSos,
      message:
        'Too many SOS or trusted contact updates in a short window. If this is an emergency, dial 112 directly.',
    }),
    journeyLimiter: createLimiter({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMaxJourney,
      message:
        'Too many Journey Guardian updates in a short window. Foreground tracking continues locally; retry shortly.',
    }),
  }
}
