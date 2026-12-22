import { Capacitor } from '@capacitor/core'

/**
 * Platform helpers wrapping Capacitor core so web and future Android builds
 * can query runtime capabilities consistently.
 */
export function isNativeApp() {
  return Capacitor.isNativePlatform()
}

export function getPlatformName() {
  return Capacitor.getPlatform()
}
