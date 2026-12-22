import cors from 'cors'
import { forbidden } from '../utils/errors.js'

/**
 * Restricted CORS policy allowing only configured frontend origins with credentials.
 */
export function createCorsMiddleware(allowedOrigins) {
  const originSet = new Set(allowedOrigins)

  return cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true)
        return
      }
      const normalized = origin.replace(/\/+$/, '')
      if (originSet.has(normalized)) {
        callback(null, true)
        return
      }
      callback(
        forbidden(
          'CORS_ORIGIN_DENIED',
          'Cross-origin request denied by CORS policy.',
        ),
      )
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    optionsSuccessStatus: 204,
  })
}
