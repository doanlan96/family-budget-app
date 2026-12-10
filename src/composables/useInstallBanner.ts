/**
 * The second install prompt (DESIGN decision 12): a banner on the home screen from the second
 * visit, until it is closed or the app is installed. A visit is one browsing session, so a reload
 * (an update, a discarded tab) does not count twice.
 */
import { computed, type Ref, ref } from 'vue'
import { type InstallPrompt, useInstallPrompt } from './useInstallPrompt'

export const INSTALL_BANNER_KEY = 'sonha.installBanner'
export const VISIT_SESSION_KEY = 'sonha.visit'
export const BANNER_FROM_VISIT = 2

export type BannerMemory = { visits: number; isDismissed: boolean }

export function readBannerMemory(): BannerMemory {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(INSTALL_BANNER_KEY) ?? 'null')
    const record = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<
      string,
      unknown
    >
    return {
      visits: typeof record.visits === 'number' && record.visits > 0 ? record.visits : 0,
      isDismissed: record.isDismissed === true,
    }
  } catch {
    return { visits: 0, isDismissed: false }
  }
}

function writeBannerMemory(memory: BannerMemory): void {
  try {
    window.localStorage.setItem(INSTALL_BANNER_KEY, JSON.stringify(memory))
  } catch {
    // storage blocked: the banner stays away or is asked again, both are harmless
  }
}

/** Call once at startup. */
export function recordVisit(): void {
  try {
    if (window.sessionStorage.getItem(VISIT_SESSION_KEY)) return
    window.sessionStorage.setItem(VISIT_SESSION_KEY, '1')
  } catch {
    return
  }
  const memory = readBannerMemory()
  writeBannerMemory({ ...memory, visits: memory.visits + 1 })
}

export function useInstallBanner(install: InstallPrompt = useInstallPrompt()): {
  isVisible: Ref<boolean>
  dismiss: () => void
} {
  const memory = ref(readBannerMemory())

  const isVisible = computed(
    () =>
      !install.isInstalled.value &&
      !memory.value.isDismissed &&
      memory.value.visits >= BANNER_FROM_VISIT &&
      // a desktop browser that cannot install gets no banner; Cài đặt still has the steps
      (install.platform !== 'other' || install.canPromptNatively.value),
  )

  function dismiss(): void {
    memory.value = { ...readBannerMemory(), isDismissed: true }
    writeBannerMemory(memory.value)
  }

  return { isVisible, dismiss }
}
