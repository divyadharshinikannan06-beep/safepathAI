/**
 * Formats a Date into `YYYY-MM-DDTHH:mm` in local browser time for `<input type="datetime-local">`.
 */
export function formatDateTimeLocalInput(date = new Date()) {
  const safe = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(safe.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}T${pad(safe.getHours())}:${pad(safe.getMinutes())}`
}

/**
 * Parses a `datetime-local` input value into an ISO-8601 UTC timestamp string,
 * preserving the user's selected local date/time cleanly.
 */
export function parseLocalDepartureToIso(localInputValue) {
  const raw = String(localInputValue || '').trim()
  if (!raw) return null
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}
