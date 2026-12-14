import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import App from '@/App.vue'
import { createAppRouter, routes } from './index'
import { ADD_ROUTE, TABS_LEFT, TABS_RIGHT } from './tabs'

const fakeQuery = {
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
}

async function mountAt(path: string): Promise<VueWrapper> {
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
  await flushPromises()
  return wrapper
}

const screens = routes.filter((r) => r.name !== undefined)

/** Screens that are built: only the ones still showing "Sắp có" are checked for it. */
const BUILT_SCREENS = new Set([
  'settings',
  'theme',
  'month',
  'add',
  'transaction',
  'transaction-edit',
  'categories',
  'category-new',
  'category-edit',
  'budget',
  'savings',
  'savings-goal-new',
  'savings-goal',
  'savings-goal-edit',
  'reports',
  'recurring',
  'recurring-new',
  'recurring-edit',
  'household',
  'login',
  'signup',
  'invite',
  'household-setup',
])
/** The sign-in screen is headed by the app name, as designed. */
const HEADINGS: Record<string, string> = { login: 'Sổ Nhà' }
const MONTH_HEADING = /^Tháng \d{1,2}, \d{4}$/

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', () => fakeQuery)
})

describe('app shell', () => {
  it('has a route for every main area', () => {
    const names = screens.map((r) => r.name)
    for (const name of [
      'month',
      'reports',
      'add',
      'budget',
      'savings',
      'settings',
      'theme',
      'categories',
      'recurring',
      'household',
      'login',
      'signup',
      'invite',
      'household-setup',
    ]) {
      expect(names).toContain(name)
    }
  })

  it('renders the tab bar with the five tabs and the Thêm button', async () => {
    const wrapper = await mountAt('/')
    const labels = wrapper.findAll('.tab').map((t) => t.text())
    expect(labels).toEqual(['Tháng', 'Báo cáo', 'Ngân sách', 'Tiết kiệm', 'Cài đặt'])
    expect(labels).toEqual([...TABS_LEFT, ...TABS_RIGHT].map((t) => t.label))
    const add = wrapper.get('a.tab-add')
    expect(add.attributes('href')).toBe(ADD_ROUTE)
    expect(add.attributes('aria-label')).toBe('Thêm giao dịch')
    expect(wrapper.get('.tabbar').attributes('aria-label')).toBe('Điều hướng chính')
    // visual order: 3 tabs, Thêm, 2 tabs
    const order = wrapper.get('.tabbar').element.children
    expect(order[3]?.classList.contains('tab-add')).toBe(true)
  })

  for (const route of screens) {
    it(`route ${String(route.name)} (${route.path}) resolves and renders its heading`, async () => {
      const wrapper = await mountAt(route.path)
      const title = HEADINGS[String(route.name)] ?? route.meta?.title
      // Tháng titles itself with the month on show ("Tháng 12, 2026")
      if (route.name === 'month') expect(wrapper.get('main h1').text()).toMatch(MONTH_HEADING)
      else expect(wrapper.get('main h1').text()).toBe(title)
      const hasTab = route.meta?.tab !== undefined
      expect(wrapper.find('.tabbar').exists()).toBe(hasTab)
      if (BUILT_SCREENS.has(String(route.name))) return
      expect(wrapper.text()).toContain('Sắp có')
    })
  }

  it('highlights the tab of the current screen, including pushed screens under Cài đặt', async () => {
    const wrapper = await mountAt('/settings/theme')
    const active = wrapper.findAll('.tab.is-active')
    expect(active).toHaveLength(1)
    expect(active[0]?.text()).toBe('Cài đặt')
    expect(active[0]?.attributes('aria-current')).toBe('page')
  })

  it('shows a visible back button on pushed screens and a close button on Thêm', async () => {
    expect(
      (await mountAt('/settings/theme')).get('.appbar .icon-btn').attributes('aria-label'),
    ).toBe('Quay lại')
    expect((await mountAt('/categories')).find('.appbar .icon-btn').exists()).toBe(true)
    expect((await mountAt('/add')).get('.appbar .icon-btn').attributes('aria-label')).toBe('Đóng')
    expect((await mountAt('/')).find('.appbar').exists()).toBe(false)
  })

  it('redirects unknown paths to the month screen', async () => {
    const wrapper = await mountAt('/does-not-exist')
    expect(wrapper.get('main h1').text()).toMatch(MONTH_HEADING)
  })

  it('updates the document title per route', async () => {
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports')
    expect(document.title).toBe('Báo cáo · Sổ Nhà')
    await router.push('/')
    expect(document.title).toBe('Sổ Nhà')
  })
})

describe('Cài đặt screen', () => {
  it('links to the theme picker and the placeholder areas', async () => {
    const wrapper = await mountAt('/settings')
    const hrefs = wrapper.findAll('a.cell').map((a) => a.attributes('href'))
    expect(hrefs).toEqual(['/settings/theme', '/categories', '/budget', '/recurring'])
    expect(wrapper.text()).toContain('Cài vào Màn hình chính')
  })
})

describe('account screens when sync is not set up', () => {
  it('say so, offer no form, and never force a login', async () => {
    for (const path of [
      '/login',
      '/signup',
      '/invite',
      '/household/setup',
      '/settings/household',
    ]) {
      const wrapper = await mountAt(path)
      expect(wrapper.text()).toContain('Đồng bộ chưa được thiết lập')
      expect(wrapper.find('input').exists()).toBe(false)
    }
    expect((await mountAt('/settings')).text()).toContain('Đồng bộ chưa được thiết lập')
    expect((await mountAt('/')).find('.sync-status').exists()).toBe(false)
  })
})

describe('Màu và chế độ screen', () => {
  it('lists 6 presets plus custom, and switching a preset updates the page and persists', async () => {
    const wrapper = await mountAt('/settings/theme')
    const swatches = wrapper.findAll('.swatch')
    expect(swatches).toHaveLength(7)
    expect(swatches.map((s) => s.find('.swatch__name').text())).toEqual([
      'Xanh biển',
      'Xanh lá',
      'Tím',
      'Cam',
      'Hồng',
      'Xám than',
      'Tuỳ chỉnh',
    ])

    await swatches[1]?.trigger('click')
    expect(document.documentElement.getAttribute('data-preset')).toBe('forest')
    expect(wrapper.findAll('.swatch')[1]?.attributes('aria-checked')).toBe('true')
    expect(JSON.parse(localStorage.getItem('sonha.theme') ?? '{}').preset).toBe('forest')

    const modes = wrapper.findAll('.seg__btn')
    expect(modes.map((m) => m.text())).toEqual(['Tự động', 'Sáng', 'Tối'])
    await modes[2]?.trigger('click')
    expect(document.documentElement.getAttribute('data-scheme')).toBe('dark')
  })

  it('custom accent input switches to the custom preset and shows the contrast readout', async () => {
    const wrapper = await mountAt('/settings/theme')
    const input = wrapper.get('input[type="color"]')
    await input.setValue('#ffd60a')
    expect(document.documentElement.getAttribute('data-preset')).toBe('custom')
    expect(wrapper.findAll('.readout li')).toHaveLength(2)
    expect(wrapper.get('.readout').text()).toMatch(/\d+\.\d:1/)
  })
})

describe('radio groups keyboard support', () => {
  it('swatches: only the selected one is a tab stop; arrows, Home and End move the selection', async () => {
    const wrapper = await mountAt('/settings/theme')
    const stops = (): number[] =>
      wrapper.findAll('.swatch').flatMap((s, i) => (s.attributes('tabindex') === '0' ? [i] : []))
    expect(stops()).toEqual([0])

    const group = wrapper.get('.swatches')
    await group.trigger('keydown', { key: 'ArrowRight' })
    expect(document.documentElement.getAttribute('data-preset')).toBe('forest')
    expect(stops()).toEqual([1])
    await group.trigger('keydown', { key: 'ArrowDown' })
    expect(stops()).toEqual([2])
    await group.trigger('keydown', { key: 'End' })
    expect(document.documentElement.getAttribute('data-preset')).toBe('custom')
    await group.trigger('keydown', { key: 'ArrowRight' }) // wraps to the first
    expect(document.documentElement.getAttribute('data-preset')).toBe('ocean')
    await group.trigger('keydown', { key: 'ArrowLeft' }) // wraps to the last
    expect(document.documentElement.getAttribute('data-preset')).toBe('custom')
    await group.trigger('keydown', { key: 'Home' })
    expect(document.documentElement.getAttribute('data-preset')).toBe('ocean')
    await group.trigger('keydown', { key: 'a' })
    expect(document.documentElement.getAttribute('data-preset')).toBe('ocean')
  })

  it('mode control: arrows change the mode and the checked radio is the only tab stop', async () => {
    const wrapper = await mountAt('/settings/theme')
    const seg = wrapper.get('.seg')
    expect(wrapper.findAll('.seg__btn').map((b) => b.attributes('tabindex'))).toEqual([
      '0',
      '-1',
      '-1',
    ])
    await seg.trigger('keydown', { key: 'ArrowRight' })
    expect(document.documentElement.getAttribute('data-scheme')).toBe('light')
    expect(wrapper.findAll('.seg__btn').map((b) => b.attributes('tabindex'))).toEqual([
      '-1',
      '0',
      '-1',
    ])
    await seg.trigger('keydown', { key: 'End' })
    expect(document.documentElement.getAttribute('data-scheme')).toBe('dark')
  })
})
