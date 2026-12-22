import { AppError } from '../utils/errors.js'

/**
 * Converts thrown errors into consistent, non-leaking JSON API responses.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Invalid JSON request payload.',
      },
    })
    return
  }

  if (err instanceof AppError) {
    if (err.details?.retryAfterSeconds) {
      res.set('Retry-After', String(err.details.retryAfterSeconds))
    }
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details || {}),
      },
    })
    return
  }

  console.error('Unhandled backend error:', err?.message || 'Unknown error')
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again.',
    },
  })
}
