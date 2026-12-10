import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository } from '../data/memoryRepository'
import { createFakeClock, createIdSequence, makeTransaction } from '../test/ledgerFixtures'
import { BUDGET_MESSAGES, useBudgetStore } from './budgets'
import { useLedgerStore } from './ledger'

let repo: MemoryRepository

interface Setup {
  budgets: ReturnType<typeof useBudgetStore>
  ledger: ReturnType<typeof useLedgerStore>
  idOf: (name: string) => string
}

async function setup(): Promise<Setup> {
  setActivePinia(createPinia())
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  const ledger = useLedgerStore()
  await ledger.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  const idOf = (name: string): string => {
    const found = ledger.categories.find((c) => c.name === name)
    if (!found) throw new Error(`no category ${name}`)
    return found.id
  }
  return { budgets: useBudgetStore(), ledger, idOf }
}

beforeEach(() => {
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
})

afterEach(() => {
  repo.close()
})

describe('useBudgetStore', () => {
  it('starts empty with every expense category unset', async () => {
    const { budgets, ledger } = await setup()
    expect(budgets.isEmpty).toBe(true)
    expect(budgets.total).toBeNull()
    expect(budgets.unsetCategories).toHaveLength(ledger.expenseCategories.length)
    expect(budgets.monthLabel).toBe('Tháng 12, 2026')
  })

  it('sets, changes and clears a category limit', async () => {
    const { budgets, idOf } = await setup()
    const cafe = idOf('Cà phê')

    expect(await budgets.setLimit(cafe, 90_000)).toMatchObject({ ok: true })
    expect(budgets.categoryStatuses.map((s) => s.limitVnd)).toEqual([90_000])
    expect(budgets.unsetCategories.some((c) => c.id === cafe)).toBe(false)

    await budgets.setLimit(cafe, 120_000)
    expect(budgets.categoryStatuses).toHaveLength(1)
    expect(budgets.categoryStatuses[0]?.limitVnd).toBe(120_000)

    expect(await budgets.clearLimit(cafe)).toMatchObject({ ok: true, budget: null })
    expect(budgets.categoryStatuses).toHaveLength(0)
    expect(budgets.unsetCategories.some((c) => c.id === cafe)).toBe(true)
  })

  it('sets and clears the household total', async () => {
    const { budgets } = await setup()
    await budgets.setLimit(null, 7_000_000)
    expect(budgets.total?.limitVnd).toBe(7_000_000)
    await budgets.clearLimit(null)
    expect(budgets.total).toBeNull()
  })

  it('rejects bad limits with a Vietnamese message and writes nothing', async () => {
    const { budgets, idOf, ledger } = await setup()
    const cafe = idOf('Cà phê')
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(await budgets.setLimit(cafe, bad)).toEqual({
        ok: false,
        message: BUDGET_MESSAGES.invalidLimit,
      })
    }
    expect(await budgets.setLimit(cafe, 1_000_000_000_000)).toEqual({
      ok: false,
      message: BUDGET_MESSAGES.tooLarge,
    })
    expect(budgets.error).toBe(BUDGET_MESSAGES.tooLarge)
    expect(ledger.budgets).toHaveLength(0)
  })

  it('rejects unknown and income categories', async () => {
    const { budgets, idOf } = await setup()
    expect(await budgets.setLimit('nope', 1_000)).toEqual({
      ok: false,
      message: BUDGET_MESSAGES.noCategory,
    })
    expect(await budgets.setLimit(idOf('Lương'), 1_000)).toEqual({
      ok: false,
      message: BUDGET_MESSAGES.notExpense,
    })
  })

  it('clears the previous error on the next success', async () => {
    const { budgets, idOf } = await setup()
    await budgets.setLimit(idOf('Cà phê'), 0)
    expect(budgets.error).not.toBeNull()
    await budgets.setLimit(idOf('Cà phê'), 1_000)
    expect(budgets.error).toBeNull()
  })

  it('refuses to write before the ledger is ready', async () => {
    setActivePinia(createPinia())
    const budgets = useBudgetStore()
    expect(await budgets.setLimit(null, 1_000)).toEqual({
      ok: false,
      message: BUDGET_MESSAGES.notReady,
    })
  })

  it('reacts to a new transaction through the ledger', async () => {
    const { budgets, ledger, idOf } = await setup()
    const cafe = idOf('Cà phê')
    await budgets.setLimit(cafe, 100_000)
    await budgets.setLimit(null, 1_000_000)
    expect(budgets.alertList).toEqual([])

    await ledger.addTransaction({
      kind: 'expense',
      amountVnd: 85_000,
      categoryId: cafe,
      occurredOn: '2026-12-09',
      note: '',
    })
    expect(budgets.alertList.map((s) => s.state)).toEqual(['warning'])
    expect(budgets.total?.spentVnd).toBe(85_000)

    await ledger.addTransaction({
      kind: 'expense',
      amountVnd: 20_000,
      categoryId: cafe,
      occurredOn: '2026-12-10',
      note: '',
    })
    expect(budgets.alertList[0]).toMatchObject({ state: 'over', spentVnd: 105_000 })
  })

  it('reacts to a deleted transaction and to its undo', async () => {
    const { budgets, ledger, idOf } = await setup()
    const cafe = idOf('Cà phê')
    await budgets.setLimit(cafe, 100_000)
    const row = await ledger.addTransaction({
      kind: 'expense',
      amountVnd: 150_000,
      categoryId: cafe,
      occurredOn: '2026-12-09',
      note: '',
    })
    expect(budgets.alertList).toHaveLength(1)
    const undo = await ledger.deleteTransaction(row.id)
    expect(budgets.alertList).toHaveLength(0)
    await undo()
    expect(budgets.alertList).toHaveLength(1)
  })

  it('reacts to rows applied from outside the store (remote changes)', async () => {
    const { budgets, idOf, ledger } = await setup()
    const cafe = idOf('Cà phê')
    await budgets.setLimit(cafe, 50_000)
    await repo.createTransaction(makeTransaction(cafe, { amountVnd: 60_000 }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    await ledger.setMonth('2026-12')
    expect(budgets.alertList[0]?.state).toBe('over')
  })

  it('follows the selected month and shows only that month spending', async () => {
    const { budgets, ledger, idOf } = await setup()
    const cafe = idOf('Cà phê')
    await budgets.setLimit(cafe, 100_000)
    await ledger.addTransaction({
      kind: 'expense',
      amountVnd: 150_000,
      categoryId: cafe,
      occurredOn: '2026-11-30',
      note: '',
    })
    expect(budgets.alertList).toHaveLength(0)

    await budgets.shiftMonth(-1)
    expect(budgets.month).toBe('2026-11')
    expect(budgets.monthLabel).toBe('Tháng 11, 2026')
    expect(budgets.alertList[0]).toMatchObject({ state: 'over', spentVnd: 150_000 })
    expect(budgets.isMonthLoading).toBe(false)

    await budgets.shiftMonth(1)
    expect(budgets.month).toBe('2026-12')
    expect(budgets.alertList).toHaveLength(0)
  })

  it('orders category budgets worst first', async () => {
    const { budgets, ledger, idOf } = await setup()
    const [food, cafe, shop] = [idOf('Ăn uống'), idOf('Cà phê'), idOf('Mua sắm')]
    for (const id of [food, cafe, shop]) await budgets.setLimit(id, 100_000)
    const spend = async (categoryId: string, amountVnd: number): Promise<void> => {
      await ledger.addTransaction({
        kind: 'expense',
        amountVnd,
        categoryId,
        occurredOn: '2026-12-09',
        note: '',
      })
    }
    await spend(food, 10_000)
    await spend(cafe, 120_000)
    await spend(shop, 90_000)
    expect(budgets.categoryStatuses.map((s) => s.category?.name)).toEqual([
      'Cà phê',
      'Mua sắm',
      'Ăn uống',
    ])
  })

  it('hides a budget when its category becomes hidden but keeps spending in the total', async () => {
    const { budgets, ledger, idOf } = await setup()
    const cafe = idOf('Cà phê')
    await budgets.setLimit(cafe, 100_000)
    await budgets.setLimit(null, 1_000_000)
    await ledger.addTransaction({
      kind: 'expense',
      amountVnd: 150_000,
      categoryId: cafe,
      occurredOn: '2026-12-09',
      note: '',
    })
    await ledger.setCategoryHidden(cafe, true)
    expect(budgets.categoryStatuses).toHaveLength(0)
    expect(budgets.total?.spentVnd).toBe(150_000)
  })
})
