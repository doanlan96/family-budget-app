import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWebHistory, type Router, type RouterHistory } from 'vue-router'
import App from '@/App.vue'
import { MemoryRepository } from '@/data/memoryRepository'
import { useLedgerStore } from '@/stores/ledger'
import { type BrowserHistory, installBrowserHistory } from '@/test/browserHistory'
import { createFakeClock, createIdSequence } from '@/test/ledgerFixtures'
import { createAppRouter, routes } from './index'

let browser: BrowserHistory
let history: RouterHistory
let router: Router
let wrapper: VueWrapper

beforeEach(async () => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  browser = installBrowserHistory()
  const pinia = createPinia()
  setActivePinia(pinia)
  const { clock } = createFakeClock('2026-12-09T03:00:00.000Z')
  const repository = new MemoryRepository({
    clock,
    newId: createIdSequence('55555555-0000-4000-8000-'),
  })
  await useLedgerStore().init({ repository, clock, newId: createIdSequence() })
  history = createWebHistory()
  router = createAppRouter(history)
  await router.push('/')
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await settle()
})

afterEach(() => {
  wrapper.unmount()
  history.destroy()
  browser.restore()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function settle(): Promise<void> {
  for (let round = 0; round < 8; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await flushPromises()
  }
}

async function until(name: string): Promise<void> {
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe(name), { timeout: 5000 })
  await settle()
}

describe('lazy routes', () => {
  it('only the month and add screens are in the first download', () => {
    const eager = routes
      .filter((route) => route.component && typeof route.component !== 'function')
      .map((route) => String(route.name))
    expect(eager).toEqual(['month', 'add', 'transaction-edit'])
  })

  it('the discard guard still holds when leaving Thêm for a screen not loaded yet', async () => {
    await router.push('/add')
    await settle()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '4' }))
    await settle()

    await router.push('/reports')
    await settle()
    expect(router.currentRoute.value.name).toBe('add')
    expect(document.body.textContent).toContain('Bỏ thay đổi?')

    const confirm = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Bỏ',
    )
    confirm?.click()
    await until('reports')
    expect(wrapper.get('main h1').text()).toBe('Báo cáo')
  })

  it('back and forward through lazy screens land on the right screen', async () => {
    await router.push('/settings')
    await router.push('/settings/theme')
    await settle()
    expect(wrapper.get('main h1').text()).toBe('Màu và chế độ')

    await wrapper.get('[aria-label="Quay lại"]').trigger('click')
    await until('settings')
    expect(wrapper.get('main h1').text()).toBe('Cài đặt')

    window.history.back()
    await until('month')
    window.history.forward()
    await until('settings')
  })
})
