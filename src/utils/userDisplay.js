/**
 * Formats user initials, display names, time-of-day greetings, and raw
 * geolocation coordinates without hardcoding personal identity or locations.
 */

export function getUserInitials(name, email) {
  const trimmedName = String(name || '').trim()
  if (trimmedName) {
    const parts = trimmedName.split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
    }
    return parts[0][0].toUpperCase()
  }

  const trimmedEmail = String(email || '').trim()
  if (trimmedEmail) {
    return trimmedEmail[0].toUpperCase()
  }

  return 'SP'
}

export function getDisplayFirstName(name, email) {
  const trimmedName = String(name || '').trim()
  if (trimmedName) {
    return trimmedName.split(/\s+/)[0]
  }

  const trimmedEmail = String(email || '').trim()
  if (trimmedEmail && trimmedEmail.includes('@')) {
    return trimmedEmail.split('@')[0]
  }

  return 'Traveler'
}

export function getGreetingPrefix(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export function formatCoordinates(latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return ''
  }

  const latHemisphere = latitude >= 0 ? 'N' : 'S'
  const lonHemisphere = longitude >= 0 ? 'E' : 'W'
  return `${Math.abs(latitude).toFixed(4)}° ${latHemisphere}, ${Math.abs(longitude).toFixed(4)}° ${lonHemisphere}`
}
