import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { InstallPlatform } from '@/composables/installPlatform'
import {
  INSTALL_BANNER_KEY,
  readBannerMemory,
  recordVisit,
  VISIT_SESSION_KEY,
} from '@/composables/useInstallBanner'
import InstallBanner from './InstallBanner.vue'

const isInstalled = ref(false)
const isNative = ref(false)
const promptInstall = vi.fn(async () => true)
let platform: InstallPlatform = 'android'

vi.mock('@/composables/useInstallPrompt', () => ({
  useInstallPrompt: () => ({
    platform,
    isInstalled,
    canPromptNatively: computed(() => isNative.value),
    promptInstall,
    stop: () => undefined,
  }),
}))

let wrapper: VueWrapper | null = null

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  isInstalled.value = false
  isNative.value = false
  platform = 'android'
  promptInstall.mockClear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function visit(times: number): void {
  for (let i = 0; i < times; i += 1) {
    sessionStorage.removeItem(VISIT_SESSION_KEY)
    recordVisit()
  }
}

function render(): VueWrapper {
  wrapper = mount(InstallBanner, { attachTo: document.body })
  return wrapper
}

const banner = (w: VueWrapper) => w.find('.install-banner')

describe('install banner', () => {
  it('appears from the second visit; a reload is not a visit', () => {
    recordVisit()
    recordVisit()
    expect(readBannerMemory().visits).toBe(1)
    expect(banner(render()).exists()).toBe(false)

    wrapper?.unmount()
    visit(1)
    expect(banner(render()).exists()).toBe(true)
  })

  it('stays closed once dismissed', async () => {
    visit(2)
    const first = render()
    await first.get('[aria-label="Đóng gợi ý cài đặt"]').trigger('click')
    expect(banner(first).exists()).toBe(false)

    first.unmount()
    visit(1)
    expect(banner(render()).exists()).toBe(false)
  })

  it('is not shown when installed, nor on a desktop that cannot install', () => {
    visit(2)
    isInstalled.value = true
    expect(banner(render()).exists()).toBe(false)

    wrapper?.unmount()
    isInstalled.value = false
    platform = 'other'
    expect(banner(render()).exists()).toBe(false)
  })

  it('iOS opens the manual steps', async () => {
    visit(2)
    platform = 'ios'
    const w = render()
    await w.get('.btn--primary').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Cài Sổ Nhà vào iPhone')
    expect(promptInstall).not.toHaveBeenCalled()
  })

  it('Android prompts in one tap, and a refusal closes the banner', async () => {
    visit(2)
    isNative.value = true
    promptInstall.mockResolvedValueOnce(false)
    const w = render()
    expect(w.get('.btn--primary').text()).toBe('Cài đặt')
    await w.get('.btn--primary').trigger('click')
    await flushPromises()
    expect(promptInstall).toHaveBeenCalledOnce()
    expect(banner(w).exists()).toBe(false)
    expect(localStorage.getItem(INSTALL_BANNER_KEY)).toContain('"isDismissed":true')
  })
})
