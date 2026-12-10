import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DISMISSED_KEY, sanitizeDismissed, withDismissal } from './alertDismissal'
import BudgetAlertBanner from './BudgetAlertBanner.vue'
import { type BudgetWorld, createBudgetWorld } from './budgetTestKit'

let world: BudgetWorld
let wrapper: VueWrapper | null = null

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  world.repo.close()
})

async function mountBanner(options: { init?: boolean } = {}): Promise<VueWrapper> {
  world = await createBudgetWorld(options)
  await world.router.push('/')
  await world.router.isReady()
  wrapper = mount(BudgetAlertBanner, { global: { plugins: [world.pinia, world.router] } })
  await flushPromises()
  return wrapper
}

async function overAndNear(): Promise<void> {
  await world.budgets.setLimit(world.idOf('Cà phê'), 90_000)
  await world.budgets.setLimit(world.idOf('Con cái'), 500_000)
  await world.spend('Cà phê', 100_000)
  await world.spend('Con cái', 450_000)
  await flushPromises()
}

describe('BudgetAlertBanner', () => {
  it('renders nothing when there are no alerts', async () => {
    const view = await mountBanner()
    expect(view.find('.budget-banner').exists()).toBe(false)
    await world.budgets.setLimit(world.idOf('Cà phê'), 100_000)
    await world.spend('Cà phê', 10_000)
    await flushPromises()
    expect(view.find('.budget-banner').exists()).toBe(false)
  })

  it('renders nothing before the ledger is ready', async () => {
    const view = await mountBanner({ init: false })
    expect(view.find('.budget-banner').exists()).toBe(false)
  })

  it('names the top alerts, worst first, and links to /budget', async () => {
    const view = await mountBanner()
    await overAndNear()
    const banner = view.find('.budget-banner')
    expect(banner.classes()).toContain('budget-banner--over')
    expect(banner.text()).toContain('Vượt ngân sách')
    expect(banner.text()).toContain('Cà phê vượt 10.000')
    expect(banner.text()).toContain('Con cái đã dùng 90%')
    expect(banner.text().indexOf('Cà phê')).toBeLessThan(banner.text().indexOf('Con cái'))
    expect(view.find('a').attributes('href')).toBe('/budget')
  })

  it('says "Sắp hết ngân sách" when nothing is over yet and counts the rest', async () => {
    const view = await mountBanner()
    for (const name of ['Cà phê', 'Con cái', 'Mua sắm']) {
      await world.budgets.setLimit(world.idOf(name), 100_000)
      await world.spend(name, 85_000)
    }
    await flushPromises()
    const banner = view.find('.budget-banner')
    expect(banner.classes()).toContain('budget-banner--warning')
    expect(banner.text()).toContain('Sắp hết ngân sách')
    expect(banner.text()).toContain('và 1 mục khác')
  })

  it('also alerts for the household total', async () => {
    const view = await mountBanner()
    await world.budgets.setLimit(null, 100_000)
    await world.spend('Đi chợ', 120_000)
    await flushPromises()
    expect(view.find('.budget-banner').text()).toContain('Tổng ngân sách vượt 20.000')
  })

  it('dismisses for the month, remembers it, and a fresh mount stays hidden', async () => {
    const view = await mountBanner()
    await overAndNear()
    await view.find('.budget-banner__close').trigger('click')
    expect(view.find('.budget-banner').exists()).toBe(false)
    expect(JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? '{}')).toEqual({
      '2026-12': 'over',
    })

    const again = mount(BudgetAlertBanner, { global: { plugins: [world.pinia, world.router] } })
    expect(again.find('.budget-banner').exists()).toBe(false)
    again.unmount()
  })

  it('comes back in another month and when a dismissed warning turns into over', async () => {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify({ '2026-12': 'warning' }))
    const view = await mountBanner()
    await world.budgets.setLimit(world.idOf('Cà phê'), 100_000)
    await world.spend('Cà phê', 85_000)
    await flushPromises()
    expect(view.find('.budget-banner').exists()).toBe(false)

    await world.spend('Cà phê', 30_000)
    await flushPromises()
    expect(view.find('.budget-banner').exists()).toBe(true)

    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify({ '2026-12': 'over' }))
    await world.budgets.shiftMonth(-1)
    await world.spend('Cà phê', 120_000, '2026-11-05')
    await flushPromises()
    expect(view.find('.budget-banner').exists()).toBe(true)
  })

  it('ignores corrupt stored values', async () => {
    window.localStorage.setItem(DISMISSED_KEY, '{not json')
    const view = await mountBanner()
    await overAndNear()
    expect(view.find('.budget-banner').exists()).toBe(true)
  })

  it('exposes a labelled close button and a link with a full text alternative', async () => {
    const view = await mountBanner()
    await overAndNear()
    expect(view.find('.budget-banner__close').attributes('aria-label')).toBe(
      'Ẩn cảnh báo ngân sách tháng này',
    )
    expect(view.find('a').attributes('aria-label')).toContain('Mở Ngân sách')
  })
})

describe('alertDismissal helpers', () => {
  it('sanitizes anything that is not a map of valid month to alert state', () => {
    expect(sanitizeDismissed(null)).toEqual({})
    expect(sanitizeDismissed([])).toEqual({})
    expect(sanitizeDismissed('over')).toEqual({})
    expect(
      sanitizeDismissed({ '2026-12': 'over', '2026-13': 'over', '2026-11': 'ok', abc: 'warning' }),
    ).toEqual({ '2026-12': 'over' })
  })

  it('keeps only the latest 12 months and never lowers a dismissal', () => {
    let map = {}
    for (let m = 1; m <= 12; m += 1)
      map = withDismissal(map, `2025-${String(m).padStart(2, '0')}`, 'warning')
    map = withDismissal(map, '2026-01', 'warning')
    expect(Object.keys(map)).toHaveLength(12)
    expect(Object.keys(map)).not.toContain('2025-01')
    expect(withDismissal({ '2026-01': 'over' as const }, '2026-01', 'warning')).toEqual({
      '2026-01': 'over',
    })
  })
})
