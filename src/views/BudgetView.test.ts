import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BudgetLimitSheet from '@/components/budget/BudgetLimitSheet.vue'
import { type BudgetWorld, createBudgetWorld } from '@/components/budget/budgetTestKit'
import BudgetView from './BudgetView.vue'

let world: BudgetWorld
let wrapper: VueWrapper | null = null

beforeEach(() => {
  vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  world.repo.close()
  vi.restoreAllMocks()
})

async function mountView(options: { init?: boolean } = {}): Promise<VueWrapper> {
  world = await createBudgetWorld(options)
  await world.router.push('/budget')
  await world.router.isReady()
  wrapper = mount(BudgetView, { global: { plugins: [world.pinia, world.router] } })
  await flushPromises()
  return wrapper
}

async function seedThreeStates(): Promise<void> {
  const { budgets, spend } = world
  await budgets.setLimit(world.idOf('Cà phê'), 90_000)
  await budgets.setLimit(world.idOf('Con cái'), 500_000)
  await budgets.setLimit(world.idOf('Mua sắm'), 1_500_000)
  await spend('Cà phê', 100_000)
  await spend('Con cái', 450_000)
  await spend('Mua sắm', 890_000)
}

function rowFor(view: VueWrapper, name: string): ReturnType<VueWrapper['find']> {
  const row = view.findAll('.budget-row').find((r) => r.text().includes(name))
  if (!row) throw new Error(`no row for ${name}`)
  return row
}

describe('BudgetView', () => {
  it('shows a skeleton until the ledger is ready', async () => {
    const view = await mountView({ init: false })
    expect(view.find('.budget-skeleton').exists()).toBe(true)
    expect(view.find('.budget-skeleton').attributes('aria-busy')).toBe('true')
    expect(view.find('.budget-total').exists()).toBe(false)
  })

  it('shows the empty state, the total call to action and every category under "Chưa đặt hạn mức"', async () => {
    const view = await mountView()
    expect(view.text()).toContain('Chưa đặt hạn mức nào')
    expect(view.text()).toContain('Đặt hạn mức chung')
    expect(view.text()).toContain('Chưa đặt hạn mức')
    expect(view.findAll('.budget-row--unset')).toHaveLength(world.ledger.expenseCategories.length)
    expect(view.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('renders ok, warning and over rows, worst first, with words, icons and progress semantics', async () => {
    const view = await mountView()
    await seedThreeStates()
    await flushPromises()

    const rows = view.findAll('li.budget-row[data-state]')
    expect(rows.map((r) => r.attributes('data-state'))).toEqual(['over', 'warning', 'ok'])
    expect(rows.map((r) => r.find('.budget-row__title').text())).toEqual([
      'Cà phê',
      'Con cái',
      'Mua sắm',
    ])

    const cafe = rowFor(view, 'Cà phê')
    expect(cafe.find('.budget-msg').text()).toContain('Vượt 10.000')
    expect(cafe.find('.budget-pct').text()).toBe('112%')
    const cafeBar = cafe.find('[role="progressbar"]')
    expect(cafeBar.attributes('aria-valuemin')).toBe('0')
    expect(cafeBar.attributes('aria-valuemax')).toBe('100')
    expect(cafeBar.attributes('aria-valuenow')).toBe('100')
    expect(cafeBar.attributes('aria-valuetext')).toContain('Đã dùng 112% ngân sách Cà phê')
    expect(cafeBar.attributes('aria-valuetext')).toContain('đã vượt')

    const kids = rowFor(view, 'Con cái')
    expect(kids.find('.budget-msg').text()).toContain('Sắp hết, còn 50.000')
    expect(kids.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('90')

    const shop = rowFor(view, 'Mua sắm')
    expect(shop.find('.budget-msg').text()).toContain('Còn 610.000')
    expect(shop.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('59')

    // each state has its own icon shape: not colour alone
    const shapes = rows.map((r) => r.find('.budget-msg svg').html())
    expect(new Set(shapes).size).toBe(3)
    // rows are buttons with 48px targets named after what they do
    expect(cafe.find('button').attributes('aria-label')).toBe('Sửa hạn mức Cà phê')
  })

  it('moves a category from "Chưa đặt hạn mức" to the list when its limit is set', async () => {
    const view = await mountView()
    const before = view.findAll('.budget-row--unset').length
    await world.budgets.setLimit(world.idOf('Cà phê'), 90_000)
    await flushPromises()
    expect(view.findAll('.budget-row--unset')).toHaveLength(before - 1)
    expect(view.text()).toContain('Theo danh mục')
  })

  it('sets a limit from the sheet and confirms with a toast', async () => {
    const view = await mountView()
    await rowFor(view, 'Cà phê').find('button').trigger('click')
    await flushPromises()
    expect(view.find('.budget-sheet').exists()).toBe(true)
    expect(view.text()).toContain('Hạn mức Cà phê')
    expect(view.text()).not.toContain('Xoá hạn mức')

    const input = view.find<HTMLInputElement>('.budget-field__input')
    await input.setValue('1500000')
    expect(input.element.value).toBe('1.500.000')
    await view.find('.budget-quick__btn').trigger('click')
    expect(input.element.value).toBe('1.600.000')

    await view.find('.budget-sheet').trigger('submit')
    await flushPromises()
    const status = world.budgets.categoryStatuses.find((s) => s.category?.name === 'Cà phê')
    expect(status?.limitVnd).toBe(1_600_000)
    expect(view.find('.toast').text()).toContain('Đã lưu hạn mức')
  })

  it('shows an inline error for an empty or zero limit and writes nothing', async () => {
    const view = await mountView()
    await rowFor(view, 'Cà phê').find('button').trigger('click')
    await flushPromises()
    await view.find('.budget-sheet').trigger('submit')
    await flushPromises()
    const alert = view.find('.budget-sheet [role="alert"]')
    expect(alert.text()).toBe('Nhập hạn mức là số tiền lớn hơn 0.')
    expect(view.find('.budget-field__input').attributes('aria-invalid')).toBe('true')
    expect(world.ledger.budgets).toHaveLength(0)
    await view.find<HTMLInputElement>('.budget-field__input').setValue('0')
    await view.find('.budget-sheet').trigger('submit')
    await flushPromises()
    expect(world.ledger.budgets).toHaveLength(0)
  })

  it('changes an existing limit with the field prefilled, then clears it with "Xoá hạn mức"', async () => {
    const view = await mountView()
    await world.budgets.setLimit(world.idOf('Cà phê'), 90_000)
    await flushPromises()

    await rowFor(view, 'Cà phê').find('button').trigger('click')
    await flushPromises()
    const input = view.find<HTMLInputElement>('.budget-field__input')
    expect(input.element.value).toBe('90.000')
    await input.setValue('120000')
    await view.find('.budget-sheet').trigger('submit')
    await flushPromises()
    expect(world.budgets.categoryStatuses[0]?.limitVnd).toBe(120_000)

    await rowFor(view, 'Cà phê').find('button').trigger('click')
    await flushPromises()
    const remove = view.findAll('.budget-sheet button').find((b) => b.text() === 'Xoá hạn mức')
    expect(remove).toBeDefined()
    await remove?.trigger('click')
    await flushPromises()
    expect(world.budgets.categoryStatuses).toHaveLength(0)
    expect(view.find('.toast').text()).toContain('Đã xoá hạn mức')
    expect(view.findAll('.budget-row--unset').length).toBe(world.ledger.expenseCategories.length)
  })

  it('sets, edits and clears the household total, which counts every expense', async () => {
    const view = await mountView()
    await world.spend('Cà phê', 100_000)
    await world.spend('Đi chợ', 400_000)
    await flushPromises()
    expect(view.find('.budget-total').text()).toContain('500.000')

    await view.find('.budget-total__edit').trigger('click')
    await flushPromises()
    expect(view.text()).toContain('Hạn mức chung cả nhà')
    await view.find<HTMLInputElement>('.budget-field__input').setValue('550000')
    await view.find('.budget-sheet').trigger('submit')
    await flushPromises()

    const total = view.find('.budget-total')
    expect(total.text()).toContain('550.000')
    expect(total.text()).toContain('Sắp hết, còn 50.000')
    expect(total.find('[role="progressbar"]').attributes('aria-valuetext')).toContain(
      'Đã dùng 90% ngân sách Tổng ngân sách',
    )
    expect(view.text()).toContain('Sửa hạn mức chung')
  })

  it('switches month and shows that month spending', async () => {
    const view = await mountView()
    await world.budgets.setLimit(world.idOf('Cà phê'), 100_000)
    await world.spend('Cà phê', 150_000, '2026-11-20')
    await flushPromises()
    expect(view.find('li.budget-row[data-state]').attributes('data-state')).toBe('ok')
    expect(view.find('.budget-month__label').text()).toBe('Tháng 12, 2026')

    await view.find('button[aria-label="Tháng trước"]').trigger('click')
    await flushPromises()
    expect(view.find('.budget-month__label').text()).toBe('Tháng 11, 2026')
    expect(view.find('li.budget-row[data-state]').attributes('data-state')).toBe('over')
  })

  it('opens the sheet as a labelled dialog and closes it on Android back', async () => {
    const view = await mountView()
    await rowFor(view, 'Cà phê').find('button').trigger('click')
    await flushPromises()
    expect(view.find('.van-popup').attributes('aria-label')).toBe('Hạn mức Cà phê')
    expect(view.findComponent(BudgetLimitSheet).props('show')).toBe(true)
    window.dispatchEvent(new PopStateEvent('popstate'))
    await flushPromises()
    expect(view.findComponent(BudgetLimitSheet).props('show')).toBe(false)
  })
})
