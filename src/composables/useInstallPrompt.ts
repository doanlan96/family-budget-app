import { type ComputedRef, computed, type Ref, ref, shallowRef } from 'vue'
import { detectPlatform, type InstallPlatform, isStandalone } from './installPlatform'

/** Chromium's install prompt event (not in lib.dom.d.ts). */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallEnv = {
  addEventListener: Window['addEventListener']
  removeEventListener: Window['removeEventListener']
  matchMedia: Window['matchMedia']
  navigator: { userAgent: string; maxTouchPoints?: number; standalone?: boolean }
}

export type InstallPrompt = {
  platform: InstallPlatform
  isInstalled: Ref<boolean>
  /** True once Chromium fired beforeinstallprompt and we hold the event. */
  canPromptNatively: ComputedRef<boolean>
  /** Opens the native install dialog. Resolves true when the user accepted. */
  promptInstall: () => Promise<boolean>
  stop: () => void
}

const STANDALONE_QUERY = '(display-mode: standalone)'

/**
 * Builds the install state around a window-like object so it can be tested with fakes.
 * Android/Chrome: keeps the `beforeinstallprompt` event. iOS: no event exists, the UI shows the
 * manual Share > "Thêm vào Màn hình chính" steps. Installed: standalone display mode.
 */
export function createInstallPrompt(env: InstallEnv): InstallPrompt {
  const platform = detectPlatform({
    userAgent: env.navigator.userAgent,
    maxTouchPoints: env.navigator.maxTouchPoints,
  })
  const standaloneQuery = env.matchMedia(STANDALONE_QUERY)
  const readInstalled = (): boolean =>
    isStandalone({
      isDisplayModeStandalone: standaloneQuery.matches,
      navigatorStandalone: env.navigator.standalone,
    })

  const isInstalled = ref(readInstalled())
  const deferred = shallowRef<BeforeInstallPromptEvent | null>(null)

  const onBeforeInstallPrompt = (event: Event): void => {
    event.preventDefault()
    deferred.value = event as BeforeInstallPromptEvent
  }
  const onAppInstalled = (): void => {
    isInstalled.value = true
    deferred.value = null
  }
  const onDisplayModeChange = (): void => {
    isInstalled.value = readInstalled()
  }

  env.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
  env.addEventListener('appinstalled', onAppInstalled)
  standaloneQuery.addEventListener?.('change', onDisplayModeChange)

  async function promptInstall(): Promise<boolean> {
    const event = deferred.value
    if (!event) return false
    deferred.value = null // the event can be used once
    await event.prompt()
    const { outcome } = await event.userChoice
    return outcome === 'accepted'
  }

  function stop(): void {
    env.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    env.removeEventListener('appinstalled', onAppInstalled)
    standaloneQuery.removeEventListener?.('change', onDisplayModeChange)
  }

  return {
    platform,
    isInstalled,
    canPromptNatively: computed(() => deferred.value !== null),
    promptInstall,
    stop,
  }
}

let shared: InstallPrompt | null = null

/** Call once at startup (main.ts): the browser may fire beforeinstallprompt before any screen mounts. */
export function startInstallPrompt(): InstallPrompt {
  shared ??= createInstallPrompt(window as unknown as InstallEnv)
  return shared
}

/** The app-wide install state. Its listeners live for the whole page lifetime on purpose. */
export function useInstallPrompt(): InstallPrompt {
  return startInstallPrompt()
}
