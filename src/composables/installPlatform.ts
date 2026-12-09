export type InstallPlatform = 'ios' | 'android' | 'other'

export type PlatformInput = {
  userAgent: string
  /** navigator.maxTouchPoints: iPadOS 13+ reports a Mac user agent but has touch points. */
  maxTouchPoints?: number
}

/** iPhone, iPod and iPad (including iPadOS, which pretends to be a Mac). */
export function detectPlatform({ userAgent, maxTouchPoints = 0 }: PlatformInput): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'other'
}

export type StandaloneInput = {
  /** Result of matchMedia('(display-mode: standalone)').matches, if available. */
  isDisplayModeStandalone: boolean
  /** Safari-only navigator.standalone. */
  navigatorStandalone?: boolean
}

export function isStandalone({
  isDisplayModeStandalone,
  navigatorStandalone,
}: StandaloneInput): boolean {
  return isDisplayModeStandalone || navigatorStandalone === true
}
