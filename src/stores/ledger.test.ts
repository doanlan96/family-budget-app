import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataError, type DataErrorCode } from '../data/errors'
import { MemoryRepository } from '../data/memoryRepository'
import type { Category, Transaction } from '../data/types'
import { createFakeClock, createIdSequence, type FakeClock } from '../test/ledgerFixtures'
import { useLedgerStore } from './ledger'
import type { TransactionInput } from './ledgerTypes'

let fake: FakeClock
let repo: MemoryRepository

function newStore(): ReturnType<typeof useLedgerStore> {
  setActivePinia(createPinia())
  return useLedgerStore()
}

async function readyStore(): Promise<ReturnType<typeof useLedgerStore>> {
  const store = newStore()
  await store.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  return store
}

function expense(
  store: ReturnType<typeof useLedgerStore>,
  overrides: Partial<TransactionInput> = {},
): TransactionInput {
  const category = store.expenseCategories[0]
  return {
    kind: 'expense',
    amountVnd: 45_000,
    categoryId: category?.id ?? '',
    occurredOn: '2026-12-09',
    note: 'Cà phê',
    ...overrides,
  }
}

async function expectCode(promise: Promise<unknown>, code: DataErrorCode): Promise<void> {
  const caught = await promise.then(
    () => null,
    (error: unknown) => error,
  )
  expect(caught).toBeInstanceOf(DataError)
  expect((caught as DataError).code).toBe(code)
}

beforeEach(() => {
  fake = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
})

afterEach(() => {
  repo.close()
})

describe('init', () => {
  it('seeds the default categories once and loads the current month', async () => {
    const store = await readyStore()
    expect(store.ready).toBe(true)
    expect(store.month).toBe('2026-12')
    expect(store.categories).toHaveLength(19)
    expect(store.expenseCategories).toHaveLength(13)
    expect(store.incomeCategories).toHaveLength(5)
    expect(store.expenseCategories.map((c) => c.name).slice(0, 2)).toEqual(['Ăn uống', 'Đi chợ'])
    expect(store.expenseCategories.some((c) => c.name === 'Du lịch')).toBe(false)
    expect(store.categories.some((c) => c.name === 'Du lịch')).toBe(true)
    expect(store.transactions).toEqual([])
    expect(store.error).toBeNull()
    expect(store.persistent).toBe(true)
  })

  it('does not seed twice when init runs twice', async () => {
    const store = newStore()
    const options = { repository: repo, clock: fake.clock }
    const first = store.init(options)
    const second = store.init(options)
    await Promise.all([first, second])
    await store.init(options)
    expect(await repo.listCategories()).toHaveLength(19)
  })

  it('does not seed twice when two tabs (two stores) init at the same time', async () => {
    const first = newStore()
    const second = (() => {
      setActivePinia(createPinia())
      return useLedgerStore()
    })()
    await Promise.all([
      first.init({ repository: repo, clock: fake.clock }),
      second.init({ repository: repo, clock: fake.clock }),
    ])
    expect(await repo.listCategories()).toHaveLength(19)
    expect(first.categories).toHaveLength(19)
    expect(second.categories).toHaveLength(19)
  })

  it('does not reseed on the next launch', async () => {
    const store = await readyStore()
    const food = store.categories[0]
    await store.deleteCategory(food?.id ?? '')
    store.dispose()
    const again = await readyStore()
    expect(again.categories).toHaveLength(18)
  })

  it('records the failure, rethrows a DataError, and can be retried', async () => {
    const store = newStore()
    const spy = vi.spyOn(repo, 'listBudgets').mockRejectedValue(new Error('disk gone'))
    await expectCode(store.init({ repository: repo, clock: fake.clock }), 'storage_failed')
    expect(store.ready).toBe(false)
    expect(store.error).toBe('Không lưu được dữ liệu trên thiết bị.')
    spy.mockRestore()
    await store.init({ repository: repo, clock: fake.clock })
    expect(store.ready).toBe(true)
    expect(store.error).toBeNull()
  })

  it('opens IndexedDB by default and reports persistent', async () => {
    const store = newStore()
    await store.init({ clock: fake.clock })
    expect(store.ready).toBe(true)
    expect(store.persistent).toBe(true)
    expect(store.categories).toHaveLength(19)
    store.dispose()
  })

  it('exposes persistent false for a memory-only repository', async () => {
    const store = newStore()
    await store.init({ repository: repo, persistent: false })
    expect(store.persistent).toBe(false)
  })

  it('rejects actions before init with not_ready', async () => {
    const store = newStore()
    await expectCode(store.addTransaction(expense(store)), 'not_ready')
    expect(store.error).toBe('Dữ liệu chưa sẵn sàng.')
  })
})

describe('transactions', () => {
  it('adds a transaction, refreshes the summary and returns the row', async () => {
    const store = await readyStore()
    const row = await store.addTransaction(expense(store))
    expect(row).toMatchObject({ amountVnd: 45_000, createdBy: null, kind: 'expense' })
    expect(store.transactions).toEqual([row])
    expect(store.monthSummary).toMatchObject({
      expenseVnd: 45_000,
      incomeVnd: 0,
      balanceVnd: -45_000,
    })
    expect(store.monthSummary.days[0]).toMatchObject({ date: '2026-12-09', netVnd: -45_000 })
  })

  it('stamps createdAt from the injected clock', async () => {
    const store = await readyStore()
    const row = await store.addTransaction(expense(store))
    expect(row.createdAt).toBe('2026-12-09T03:00:00.000Z')
  })

  it.each<[Partial<TransactionInput>, DataErrorCode]>([
    [{ amountVnd: 0 }, 'invalid_amount'],
    [{ amountVnd: 1.5 }, 'invalid_amount'],
    [{ note: 'x'.repeat(201) }, 'note_too_long'],
    [{ categoryId: 'nope' }, 'category_missing'],
    [{ kind: 'income' }, 'category_kind_mismatch'],
    [{ occurredOn: '2026-02-30' }, 'invalid_date'],
  ])('rejects %j with %s and keeps state', async (overrides, code) => {
    const store = await readyStore()
    await expectCode(store.addTransaction(expense(store, overrides)), code)
    expect(store.error).toBeTruthy()
    expect(store.transactions).toEqual([])
    await store.addTransaction(expense(store))
    expect(store.error).toBeNull()
  })

  it('updates a transaction', async () => {
    const store = await readyStore()
    const row = await store.addTransaction(expense(store))
    const updated = await store.updateTransaction(row.id, { amountVnd: 50_000, note: 'Trà' })
    expect(updated).toMatchObject({ amountVnd: 50_000, note: 'Trà' })
    expect(store.transactions[0]?.amountVnd).toBe(50_000)
    await expectCode(store.updateTransaction(row.id, { amountVnd: -1 }), 'invalid_amount')
    expect(store.transactions[0]?.amountVnd).toBe(50_000)
    await expectCode(store.updateTransaction('nope', { note: 'x' }), 'not_found')
  })

  it('deletes softly and undoes', async () => {
    const store = await readyStore()
    const row = await store.addTransaction(expense(store))
    const undo = await store.deleteTransaction(row.id)
    expect(store.transactions).toEqual([])
    expect(store.monthSummary.expenseVnd).toBe(0)
    expect(
      await repo.listTransactions(
        { from: '2026-12-01', to: '2026-12-31' },
        { includeDeleted: true },
      ),
    ).toHaveLength(1)
    await undo()
    expect(store.transactions.map((t) => t.id)).toEqual([row.id])
    await undo()
    expect(store.transactions).toHaveLength(1)
  })

  it('only shows the selected month, and follows setMonth and shiftMonth', async () => {
    const store = await readyStore()
    await store.addTransaction(expense(store, { occurredOn: '2026-12-31' }))
    await store.addTransaction(expense(store, { occurredOn: '2027-01-01', amountVnd: 9 }))
    expect(store.transactions).toHaveLength(1)
    await store.shiftMonth(1)
    expect(store.month).toBe('2027-01')
    expect(store.transactions.map((t) => t.amountVnd)).toEqual([9])
    await store.shiftMonth(-2)
    expect(store.month).toBe('2026-11')
    expect(store.transactions).toEqual([])
    await store.setMonth('2026-12')
    expect(store.transactions).toHaveLength(1)
  })

  it('rejects an invalid month and ignores the current one', async () => {
    const store = await readyStore()
    await expectCode(store.setMonth('2026-13'), 'invalid_date')
    expect(store.month).toBe('2026-12')
    await store.setMonth('2026-12')
    expect(store.month).toBe('2026-12')
  })

  it('lets setMonth be called before init and loads it on init', async () => {
    const store = newStore()
    await store.setMonth('2026-05')
    await store.init({ repository: repo, clock: fake.clock })
    // init with a clock resets to the clock's month: the first screen is always "this month".
    expect(store.month).toBe('2026-12')
  })
})

describe('stale loads', () => {
  it('ignores a slow load for a month the user already left', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]?.id ?? ''
    const base = {
      kind: 'expense' as const,
      categoryId: food,
      note: '',
      createdBy: null,
      recurringRuleId: null,
      recurringDate: null,
      createdAt: '2026-12-09T01:00:00.000Z',
    }
    await repo.createTransaction({ ...base, amountVnd: 11, occurredOn: '2026-11-10' })
    await repo.createTransaction({ ...base, amountVnd: 22, occurredOn: '2026-10-10' })

    const real = repo.listTransactions.bind(repo)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const spy = vi.spyOn(repo, 'listTransactions').mockImplementationOnce(async (range, opts) => {
      await gate
      return real(range, opts)
    })

    const toNovember = store.setMonth('2026-11')
    const toOctober = store.setMonth('2026-10')
    release()
    await Promise.all([toNovember, toOctober])
    spy.mockRestore()

    expect(store.month).toBe('2026-10')
    expect(store.transactions.map((t) => t.amountVnd)).toEqual([22])
  })

  it('never lets an older load overwrite a newer one', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]?.id ?? ''
    const real = repo.listTransactions.bind(repo)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    // The first load (started before the write) is slow and would return the empty month.
    vi.spyOn(repo, 'listTransactions').mockImplementationOnce(async (range, opts) => {
      const rows = await real(range, opts)
      await gate
      return rows
    })
    const slow = store.setMonth('2026-11').then(() => store.setMonth('2026-12'))
    const add = store.addTransaction({
      kind: 'expense',
      amountVnd: 5,
      categoryId: food,
      occurredOn: '2026-12-02',
      note: '',
    })
    release()
    await Promise.all([slow, add])
    expect(store.month).toBe('2026-12')
    expect(store.transactions.map((t) => t.amountVnd)).toEqual([5])
  })
})

describe('repository changes', () => {
  const remoteTx = (id: string, categoryId: string): Transaction => ({
    id,
    kind: 'expense',
    amountVnd: 70_000,
    categoryId,
    occurredOn: '2026-12-08',
    note: 'từ máy kia',
    createdBy: 'partner',
    createdAt: '2026-12-08T01:00:00.000Z',
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: '2026-12-08T01:00:00.000Z',
    deletedAt: null,
  })

  it('refreshes when a remote change is applied', async () => {
    const store = await readyStore()
    await repo.applyRemote('transactions', [remoteTx('r1', store.expenseCategories[0]?.id ?? '')])
    await vi.waitFor(() => expect(store.transactions.map((t) => t.id)).toEqual(['r1']))
    expect(store.monthSummary.expenseVnd).toBe(70_000)
  })

  it('refreshes remote category changes', async () => {
    const store = await readyStore()
    const remote: Category = {
      id: 'rc',
      kind: 'income',
      name: 'Freelance',
      icon: 'wallet',
      color: 3,
      sortOrder: 9,
      hidden: false,
      updatedAt: '2026-12-09T05:00:00.000Z',
      deletedAt: null,
    }
    await repo.applyRemote('categories', [remote])
    await vi.waitFor(() => expect(store.incomeCategories.map((c) => c.id)).toContain('rc'))
  })

  it('refreshes after a write that did not go through the store', async () => {
    const store = await readyStore()
    await repo.createTransaction({
      kind: 'expense',
      amountVnd: 1,
      categoryId: store.expenseCategories[0]?.id ?? '',
      occurredOn: '2026-12-09',
      note: '',
      createdBy: null,
      createdAt: '2026-12-09T01:00:00.000Z',
      recurringRuleId: null,
      recurringDate: null,
    })
    await vi.waitFor(() => expect(store.transactions).toHaveLength(1))
  })

  it('stops listening after dispose', async () => {
    const store = await readyStore()
    store.dispose()
    expect(store.ready).toBe(false)
    await repo.applyRemote('categories', [
      {
        id: 'late',
        kind: 'income',
        name: 'Muộn',
        icon: 'dots',
        color: 1,
        sortOrder: 1,
        hidden: false,
        updatedAt: '2026-12-09T05:00:00.000Z',
        deletedAt: null,
      },
    ])
    expect(store.categories.some((c) => c.id === 'late')).toBe(false)
  })
})

describe('categories', () => {
  it('creates at the end of its kind, then updates by id', async () => {
    const store = await readyStore()
    const created = await store.saveCategory({
      kind: 'expense',
      name: 'Thú cưng',
      icon: 'paw',
      color: 3,
    })
    expect(created.sortOrder).toBe(15)
    expect(store.expenseCategories.at(-1)?.name).toBe('Thú cưng')
    const updated = await store.saveCategory({
      id: created.id,
      kind: 'expense',
      name: 'Chó mèo',
      icon: 'paw',
      color: 4,
    })
    expect(updated).toMatchObject({ id: created.id, name: 'Chó mèo', color: 4, sortOrder: 15 })
    expect(store.categories.filter((c) => c.id === created.id)).toHaveLength(1)
  })

  it('refuses to change the kind and validates fields', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]
    await expectCode(
      store.saveCategory({ id: food?.id, kind: 'income', name: 'x', icon: 'a', color: 1 }),
      'kind_immutable',
    )
    await expectCode(
      store.saveCategory({ kind: 'expense', name: '', icon: 'a', color: 1 }),
      'invalid_name',
    )
    await expectCode(
      store.saveCategory({ kind: 'expense', name: 'ok', icon: 'a', color: 11 }),
      'invalid_color',
    )
  })

  it('hides and shows a category', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]?.id ?? ''
    await store.setCategoryHidden(food, true)
    expect(store.expenseCategories.some((c) => c.id === food)).toBe(false)
    expect(store.categoryById(food)?.hidden).toBe(true)
    await store.setCategoryHidden(food, false)
    expect(store.expenseCategories.some((c) => c.id === food)).toBe(true)
  })

  it('keeps resolving deleted and hidden categories for old transactions', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]
    await store.addTransaction(expense(store))
    await store.deleteCategory(food?.id ?? '')
    expect(store.categories.some((c) => c.id === food?.id)).toBe(false)
    expect(store.categoryById(food?.id ?? '')?.name).toBe('Ăn uống')
    expect(store.categoryById('unknown')).toBeNull()
    expect(store.transactions).toHaveLength(1)
  })

  it('reorders within a kind and keeps unlisted ones after', async () => {
    const store = await readyStore()
    const names = (): string[] =>
      store.categories.filter((c) => c.kind === 'expense').map((c) => c.name)
    const ids = store.expenseCategories.map((c) => c.id)
    await store.reorderCategories('expense', [...ids].reverse())
    expect(names().slice(0, 3)).toEqual(['Khác', 'Học tập', 'Quà tặng'])
    expect(names().at(-1)).toBe('Du lịch')
    expect(store.categories.filter((c) => c.kind === 'expense').map((c) => c.sortOrder)).toEqual(
      Array.from({ length: 14 }, (_, i) => i + 1),
    )
  })

  it('rejects reordering with unknown or foreign ids', async () => {
    const store = await readyStore()
    const income = store.incomeCategories[0]?.id ?? ''
    await expectCode(store.reorderCategories('expense', ['nope']), 'category_missing')
    await expectCode(store.reorderCategories('expense', [income]), 'category_kind_mismatch')
  })
})

describe('lastUsedCategoryId', () => {
  it('is null with no transactions', async () => {
    const store = await readyStore()
    expect(store.lastUsedCategoryId('expense')).toBeNull()
    expect(store.lastUsedCategoryId('income')).toBeNull()
  })

  it('follows the most recently entered transaction of that kind', async () => {
    const store = await readyStore()
    const [a, b] = store.expenseCategories
    await store.addTransaction(
      expense(store, { categoryId: a?.id ?? '', occurredOn: '2026-12-09' }),
    )
    fake.advance(60_000)
    // Entered later but dated earlier: "last used" is about entry order.
    await store.addTransaction(
      expense(store, { categoryId: b?.id ?? '', occurredOn: '2026-12-01' }),
    )
    expect(store.lastUsedCategoryId('expense')).toBe(b?.id)
    expect(store.lastUsedCategoryId('income')).toBeNull()
  })

  it('skips a category that is hidden now', async () => {
    const store = await readyStore()
    const [a, b] = store.expenseCategories
    await store.addTransaction(expense(store, { categoryId: a?.id ?? '' }))
    fake.advance(60_000)
    await store.addTransaction(expense(store, { categoryId: b?.id ?? '' }))
    await store.setCategoryHidden(b?.id ?? '', true)
    expect(store.lastUsedCategoryId('expense')).toBe(a?.id)
  })
})

describe('budgets', () => {
  it('sets, changes and clears a category budget and the total', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]?.id ?? ''
    const created = await store.setBudget(food, 3_000_000)
    expect(created?.limitVnd).toBe(3_000_000)
    await store.setBudget(null, 20_000_000)
    expect(store.budgets).toHaveLength(2)
    const changed = await store.setBudget(food, 3_500_000)
    expect(changed?.id).toBe(created?.id)
    expect(store.budgets.find((b) => b.categoryId === food)?.limitVnd).toBe(3_500_000)
    expect(await store.setBudget(food, null)).toBeNull()
    expect(store.budgets.map((b) => b.categoryId)).toEqual([null])
    expect(await store.setBudget(food, null)).toBeNull()
  })

  it('validates', async () => {
    const store = await readyStore()
    await expectCode(store.setBudget(store.expenseCategories[0]?.id ?? '', 0), 'invalid_amount')
    await expectCode(store.setBudget('nope', 100), 'category_missing')
  })

  it('heals duplicates left by sync: the newest wins, the others are removed', async () => {
    const store = await readyStore()
    const food = store.expenseCategories[0]?.id ?? ''
    await repo.applyRemote('budgets', [
      {
        id: 'b-old',
        categoryId: food,
        limitVnd: 1,
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
      },
      {
        id: 'b-new',
        categoryId: food,
        limitVnd: 2,
        updatedAt: '2026-12-02T00:00:00.000Z',
        deletedAt: null,
      },
    ])
    await vi.waitFor(() => expect(store.budgets).toHaveLength(2))
    const saved = await store.setBudget(food, 9)
    expect(saved?.id).toBe('b-new')
    expect(store.budgets.map((b) => b.id)).toEqual(['b-new'])
  })
})

describe('recurring rules', () => {
  const rule = (
    categoryId: string,
  ): Parameters<ReturnType<typeof useLedgerStore>['saveRule']>[0] => ({
    kind: 'expense',
    amountVnd: 8_500_000,
    categoryId,
    note: 'Tiền nhà',
    frequency: 'monthly',
    startOn: '2026-01-01',
    endOn: null,
  })

  it('creates, updates, toggles and deletes', async () => {
    const store = await readyStore()
    const home = store.expenseCategories[4]?.id ?? ''
    const created = await store.saveRule(rule(home))
    expect(created).toMatchObject({ active: true, createdBy: null })
    expect(store.rules).toHaveLength(1)
    const updated = await store.saveRule({ ...rule(home), id: created.id, amountVnd: 9_000_000 })
    expect(updated.amountVnd).toBe(9_000_000)
    expect(store.rules).toHaveLength(1)
    await store.setRuleActive(created.id, false)
    expect(store.rules[0]?.active).toBe(false)
    await store.deleteRule(created.id)
    expect(store.rules).toEqual([])
  })

  it('validates', async () => {
    const store = await readyStore()
    const home = store.expenseCategories[4]?.id ?? ''
    await expectCode(store.saveRule({ ...rule(home), amountVnd: 0 }), 'invalid_amount')
    await expectCode(store.saveRule({ ...rule(home), endOn: '2025-01-01' }), 'invalid_range')
    await expectCode(store.saveRule({ ...rule('nope') }), 'category_missing')
  })
})
