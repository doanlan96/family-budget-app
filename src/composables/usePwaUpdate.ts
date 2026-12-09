import { useRegisterSW } from 'virtual:pwa-register/vue'

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Registers the service worker. With registerType "prompt" a new version waits until the user
 * confirms, so an update never reloads the page mid-entry. Check for a new version hourly while
 * the app stays open (installed PWAs can run for days).
 */
export function usePwaUpdate(): ReturnType<typeof useRegisterSW> {
  return useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      // lives for the page lifetime, like the service worker registration itself
      setInterval(() => {
        if (registration.installing || !navigator.onLine) return
        registration.update().catch(() => {
          // offline or server hiccup: try again next hour
        })
      }, UPDATE_CHECK_INTERVAL_MS)
    },
  })
}
