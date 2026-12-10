import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '@/App.vue'
import { createAppRouter } from '@/router'
import { useOnboardingStore } from '@/stores/onboarding'

let wrapper: VueWrapper

beforeEach(async () => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  const pinia = createPinia()
  setActivePinia(pinia)
  useOnboardingStore().state = 'open'
  const router = createAppRouter(createMemoryHistory())
  await router.push('/')
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
})

afterEach(() => {
  wrapper.unmount()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

const title = (): string => wrapper.get('h1').text()
const primary = () => wrapper.get('.onboarding__foot .btn--primary')

describe('onboarding screens', () => {
  it('walks the three steps, replaces the app, then shows the install steps', async () => {
    expect(title()).toBe('Ghi một khoản trong 5 giây')
    expect(wrapper.find('.tabbar').exists()).toBe(false)
    expect(wrapper.find('.screen--month').exists()).toBe(false)

    await primary().trigger('click')
    expect(title()).toBe('Hai người, một cuốn sổ')
    expect(document.activeElement).toBe(wrapper.get('h1').element)

    await primary().trigger('click')
    expect(title()).toBe('Chọn màu bạn thích')
    expect(wrapper.find('.onboarding__skip').exists()).toBe(false)
    expect(primary().text()).toBe('Bắt đầu')

    await primary().trigger('click')
    await flushPromises()
    expect(wrapper.find('.onboarding').exists()).toBe(false)
    expect(wrapper.find('.screen--month').exists()).toBe(true)
    expect(document.body.textContent).toContain('Cài Sổ Nhà vào máy')
  })

  it('applies a colour as soon as its dot is tapped, and by arrow keys', async () => {
    await primary().trigger('click')
    await primary().trigger('click')
    const dots = wrapper.findAll('.color-dots__btn')
    expect(dots).toHaveLength(6)

    await dots[2]?.trigger('click')
    expect(document.documentElement.getAttribute('data-preset')).toBe('violet')
    expect(dots[2]?.attributes('aria-checked')).toBe('true')
    expect(dots[2]?.attributes('tabindex')).toBe('0')

    await wrapper.get('.color-dots').trigger('keydown', { key: 'ArrowRight' })
    expect(document.documentElement.getAttribute('data-preset')).toBe('orange')
  })

  it('"Bỏ qua" leaves at once and still offers the install steps', async () => {
    await wrapper.get('.onboarding__skip').trigger('click')
    await flushPromises()
    expect(wrapper.find('.onboarding').exists()).toBe(false)
    expect(document.body.textContent).toContain('Cài Sổ Nhà vào máy')
    expect(localStorage.getItem('sonha.onboarding')).toBe('done')
  })
})
