import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { type BudgetWorld, createBudgetWorld } from '@/components/budget/budgetTestKit'
import { formatVnd } from '@/domain/money'
import ReportsView from './ReportsView.vue'

let world: BudgetWorld
let wrapper: VueWrapper | null = null

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 9, 10))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  world.repo.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function mountView(options: { init?: boolean } = {}): Promise<VueWrapper> {
  world = await createBudgetWorld(options)
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/reports', component: stub },
      { path: '/add', component: stub },
    ],
  })
  await router.push('/reports')
  await router.isReady()
  wrapper = mount(ReportsView, { global: { plugins: [world.pinia, router] } })
  await flushPromises()
  return wrapper
}

async function earn(amountVnd: number, occurredOn: string): Promise<void> {
  const category = world.ledger.incomeCategories[0]
  if (!category) throw new Error('no income category')
  await world.ledger.addTransaction({
    kind: 'income',
    amountVnd,
    categoryId: category.id,
    occurredOn,
    note: '',
  })
}

async function seed(): Promise<void> {
  await world.spend('Đi chợ', 400_000, '2026-12-01')
  await world.spend('Cà phê', 100_000, '2026-12-31')
  await world.spend('Mua sắm', 900_000, '2026-11-30')
  await world.spend('Con cái', 300_000, '2026-10-01')
  await world.spend('Con cái', 700_000, '2026-07-01')
  // Outside the six months that end in December.
  await world.spend('Mua sắm', 5_000_000, '2026-06-30')
  await earn(10_000_000, '2026-12-05')
  await earn(8_000_000, '2026-11-05')
  await flushPromises()
}

const centre = (view: VueWrapper): string => view.find('.donut__t2').text()
const readout = (view: VueWrapper): string => view.find('.chart-readout').text()

async function click(view: VueWrapper, selector: string, text: string): Promise<void> {
  const target = view.findAll(selector).find((el) => el.text().trim() === text)
  if (!target) throw new Error(`no ${selector} "${text}"`)
  await target.trigger('click')
  await flushPromises()
}

/** What the month list shows for `month`: the same ledger summary the Tháng screen renders. */
async function listTotals(month: string): Promise<{ incomeVnd: number; expenseVnd: number }> {
  const viewed = world.ledger.month
  await world.ledger.setMonth(month)
  const { incomeVnd, expenseVnd } = world.ledger.monthSummary
  await world.ledger.setMonth(viewed)
  await flushPromises()
  return { incomeVnd, expenseVnd }
}

describe('ReportsView', () => {
  it('shows a skeleton until the ledger is ready', async () => {
    const view = await mountView({ init: false })
    expect(view.find('.report-skeleton').attributes('aria-busy')).toBe('true')
    expect(view.find('.report-card--category').exists()).toBe(false)
  })

  it('shows one empty state with a way to add when six months have nothing', async () => {
    const view = await mountView()
    expect(view.text()).toContain('Chưa có gì để báo cáo')
    expect(view.find('a[href="/add"]').exists()).toBe(true)
    expect(view.find('.report-card').exists()).toBe(false)
  })

  it('shows donut and bar totals equal to the month list totals', async () => {
    const view = await mountView()
    await seed()

    const december = await listTotals('2026-12')
    expect(december.expenseVnd).toBe(500_000)
    expect(centre(view)).toBe(formatVnd(december.expenseVnd))
    expect(readout(view)).toContain(`+${formatVnd(december.incomeVnd)}`)
    expect(readout(view)).toContain(`−${formatVnd(december.expenseVnd)}`)

    await click(view, '[role="radio"]', 'Thu')
    expect(centre(view)).toBe(formatVnd(december.incomeVnd))
  })

  it('shows every month of the bars equal to that month list', async () => {
    const view = await mountView()
    await seed()
    const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
    const expected: Array<{ incomeVnd: number; expenseVnd: number }> = []
    for (const month of months) expected.push(await listTotals(month))

    const columns = view.findAll('.barg')
    expect(columns).toHaveLength(6)
    for (const [index, totals] of expected.entries()) {
      await columns[index]?.trigger('click')
      expect(readout(view)).toContain(`+${formatVnd(totals.incomeVnd)}`)
      expect(readout(view)).toContain(`−${formatVnd(totals.expenseVnd)}`)
    }
  })

  it('widens the donut to 3 and 6 months, matching the sum of the month lists', async () => {
    const view = await mountView()
    await seed()

    await click(view, '[role="radio"]', '3 tháng')
    expect(centre(view)).toBe(formatVnd(1_700_000))
    expect(view.find('.report-card__period').text()).toBe('3 tháng, đến tháng 12, 2026')

    await click(view, '[role="radio"]', '6 tháng')
    expect(centre(view)).toBe(formatVnd(2_400_000))
  })

  it('lists categories as buttons, highlights one, and forgets it when it disappears', async () => {
    const view = await mountView()
    await seed()
    const rows = view.findAll('button.legend__row')
    expect(rows.map((r) => r.find('.legend__name').text())).toEqual(['Đi chợ', 'Cà phê'])

    await rows[1]?.trigger('click')
    expect(rows[1]?.attributes('aria-pressed')).toBe('true')
    expect(centre(view)).toBe(formatVnd(100_000))

    await click(view, '[role="radio"]', 'Thu')
    expect(view.find('.donut__seg.is-dim').exists()).toBe(false)
    expect(centre(view)).toBe(formatVnd(10_000_000))
  })

  it('merges small categories into "Còn lại" and keeps the total', async () => {
    const view = await mountView()
    const names = world.ledger.expenseCategories.slice(0, 9).map((c) => c.name)
    for (const [index, name] of names.entries()) await world.spend(name, (index + 1) * 10_000)
    await flushPromises()
    const rows = view.findAll('.legend__row')
    expect(rows).toHaveLength(7)
    expect(rows[6]?.find('.legend__name').text()).toBe('Còn lại')
    expect(centre(view)).toBe(formatVnd(world.ledger.monthSummary.expenseVnd))
  })

  it('keeps the name of a deleted category', async () => {
    const view = await mountView()
    await world.spend('Cà phê', 50_000, '2026-11-02')
    await world.spend('Đi chợ', 10_000)
    await world.ledger.deleteCategory(world.idOf('Cà phê'))
    await flushPromises()
    await click(view, '[role="radio"]', '3 tháng')
    expect(view.findAll('.legend__name').map((n) => n.text())).toEqual(['Cà phê', 'Đi chợ'])
  })

  it('averages the saving from the first month that has entries', async () => {
    const view = await mountView()
    await earn(3_000_000, '2026-11-05')
    await world.spend('Đi chợ', 1_000_000, '2026-12-01')
    await flushPromises()
    const note = view.find('.report-saving').text()
    expect(note).toContain(`để dành trung bình ${formatVnd(1_000_000)}`)
    expect(note).toContain('Tính từ tháng 11/2026')
  })

  it('says so when spending is higher than income', async () => {
    const view = await mountView()
    await world.spend('Đi chợ', 200_000)
    await flushPromises()
    expect(view.find('.report-saving').text()).toContain(
      `chi nhiều hơn thu trung bình ${formatVnd(200_000)}`,
    )
  })

  it('steps through months, never past the current one', async () => {
    const view = await mountView()
    await seed()
    const next = view.find('button[aria-label="Tháng sau"]')
    expect(next.attributes('disabled')).toBeDefined()

    await view.find('button[aria-label="Tháng trước"]').trigger('click')
    await flushPromises()
    expect(view.find('.budget-month__label').text()).toBe('Tháng 11, 2026')
    expect(centre(view)).toBe(formatVnd(world.ledger.monthSummary.expenseVnd))
    expect(centre(view)).toBe(formatVnd(900_000))
    expect(next.attributes('disabled')).toBeUndefined()
  })

  it('refreshes when a change to an earlier month reaches the repository', async () => {
    const view = await mountView()
    await world.spend('Đi chợ', 100_000)
    await flushPromises()
    await click(view, '[role="radio"]', '3 tháng')

    // Written behind the store's back, the way sync applies rows.
    await world.repo.createTransaction({
      kind: 'expense',
      amountVnd: 250_000,
      categoryId: world.idOf('Đi chợ'),
      occurredOn: '2026-10-15',
      note: '',
      createdBy: null,
      createdAt: '2026-10-15T01:00:00.000Z',
      recurringRuleId: null,
      recurringDate: null,
    })
    await flushPromises()
    expect(centre(view)).toBe(formatVnd(350_000))
  })

  it('offers a retry when the transactions cannot be read', async () => {
    const view = await mountView({ init: false })
    const original = world.repo.listTransactions.bind(world.repo)
    vi.spyOn(world.repo, 'listTransactions').mockImplementation((range, opts) =>
      // The ledger reads one month, the report reads six: fail only the report.
      range.from.slice(0, 7) === range.to.slice(0, 7)
        ? original(range, opts)
        : Promise.reject(new Error('disk')),
    )
    await world.ledger.init({ repository: world.repo })
    await flushPromises()
    expect(view.text()).toContain('Chưa xem được báo cáo')

    vi.mocked(world.repo.listTransactions).mockImplementation(original)
    await click(view, 'button', 'Thử lại')
    expect(view.text()).toContain('Chưa có gì để báo cáo')
  })
})
