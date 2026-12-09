import { describe, expect, it, vi } from 'vitest'
import { detectPlatform, isStandalone } from './installPlatform'
import {
  type BeforeInstallPromptEvent,
  createInstallPrompt,
  type InstallEnv,
} from './useInstallPrompt'

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadOs:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  desktopMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
}

describe('detectPlatform', () => {
  it('recognises iPhone, iPadOS (Mac UA + touch), Android and everything else', () => {
    expect(detectPlatform({ userAgent: UA.iphoneSafari })).toBe('ios')
    expect(detectPlatform({ userAgent: UA.ipadOs, maxTouchPoints: 5 })).toBe('ios')
    expect(detectPlatform({ userAgent: UA.desktopMac, maxTouchPoints: 0 })).toBe('other')
    expect(detectPlatform({ userAgent: UA.androidChrome })).toBe('android')
    expect(detectPlatform({ userAgent: UA.windowsChrome })).toBe('other')
  })
})

describe('isStandalone', () => {
  it('uses display-mode or the Safari navigator.standalone flag', () => {
    expect(isStandalone({ isDisplayModeStandalone: false })).toBe(false)
    expect(isStandalone({ isDisplayModeStandalone: false, navigatorStandalone: false })).toBe(false)
    expect(isStandalone({ isDisplayModeStandalone: true })).toBe(true)
    expect(isStandalone({ isDisplayModeStandalone: false, navigatorStandalone: true })).toBe(true)
  })
})

type FakeOptions = { userAgent: string; isStandaloneMode?: boolean; navigatorStandalone?: boolean }

function fakeEnv({ userAgent, isStandaloneMode = false, navigatorStandalone }: FakeOptions): {
  env: InstallEnv
  target: EventTarget
  display: EventTarget & { matches: boolean }
} {
  const target = new EventTarget()
  const display = Object.assign(new EventTarget(), { matches: isStandaloneMode })
  const env = {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    matchMedia: () => display,
    navigator: { userAgent, standalone: navigatorStandalone },
  } as unknown as InstallEnv
  return { env, target, display }
}

function installEvent(outcome: 'accepted' | 'dismissed'): BeforeInstallPromptEvent {
  return Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome }),
  })
}

describe('createInstallPrompt', () => {
  it('Android: keeps beforeinstallprompt, prevents the mini-infobar, prompts once', async () => {
    const { env, target } = fakeEnv({ userAgent: UA.androidChrome })
    const install = createInstallPrompt(env)
    expect(install.platform).toBe('android')
    expect(install.canPromptNatively.value).toBe(false)
    expect(await install.promptInstall()).toBe(false)

    const event = installEvent('accepted')
    target.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(install.canPromptNatively.value).toBe(true)

    expect(await install.promptInstall()).toBe(true)
    expect(event.prompt).toHaveBeenCalledOnce()
    expect(install.canPromptNatively.value).toBe(false)
    install.stop()
  })

  it('reports a dismissed prompt as not installed', async () => {
    const { env, target } = fakeEnv({ userAgent: UA.androidChrome })
    const install = createInstallPrompt(env)
    target.dispatchEvent(installEvent('dismissed'))
    expect(await install.promptInstall()).toBe(false)
    install.stop()
  })

  it('iOS: no native prompt, manual steps only', () => {
    const { env } = fakeEnv({ userAgent: UA.iphoneSafari })
    const install = createInstallPrompt(env)
    expect(install.platform).toBe('ios')
    expect(install.canPromptNatively.value).toBe(false)
    expect(install.isInstalled.value).toBe(false)
    install.stop()
  })

  it('detects an already installed app on iOS (navigator.standalone) and Android (display-mode)', () => {
    const ios = createInstallPrompt(
      fakeEnv({ userAgent: UA.iphoneSafari, navigatorStandalone: true }).env,
    )
    expect(ios.isInstalled.value).toBe(true)
    const android = createInstallPrompt(
      fakeEnv({ userAgent: UA.androidChrome, isStandaloneMode: true }).env,
    )
    expect(android.isInstalled.value).toBe(true)
    ios.stop()
    android.stop()
  })

  it('marks the app installed on appinstalled and drops the stored event', () => {
    const { env, target } = fakeEnv({ userAgent: UA.androidChrome })
    const install = createInstallPrompt(env)
    target.dispatchEvent(installEvent('accepted'))
    target.dispatchEvent(new Event('appinstalled'))
    expect(install.isInstalled.value).toBe(true)
    expect(install.canPromptNatively.value).toBe(false)
    install.stop()
  })

  it('follows display-mode changes and stops listening after stop()', () => {
    const { env, target, display } = fakeEnv({ userAgent: UA.androidChrome })
    const install = createInstallPrompt(env)
    display.matches = true
    display.dispatchEvent(new Event('change'))
    expect(install.isInstalled.value).toBe(true)

    install.stop()
    target.dispatchEvent(installEvent('accepted'))
    expect(install.canPromptNatively.value).toBe(false)
  })
})
