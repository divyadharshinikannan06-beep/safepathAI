/**
 * Runtime environment configuration for SafePath AI frontend.
 * Backend secrets, database URIs, and email API keys stay exclusively in backend/.env.
 */
const env = import.meta.env || {}

export const appConfig = {
  apiBaseUrl: (env.VITE_API_BASE_URL || '').replace(/\/+$/, ''),
  mapStyleUrl: (
    env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron'
  ).trim(),
}
