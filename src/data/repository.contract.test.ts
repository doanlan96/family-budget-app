/**
 * One behaviour suite, two implementations: the memory repository and the IndexedDB repository
 * (on fake-indexeddb) must be indistinguishable through `LedgerStorage`.
 */
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createFakeClock,
  createIdSequence,
  type FakeClock,
  makeBudget,
  makeCategory,
  makeRule,
  makeTransaction,
} from '../test/ledgerFixtures'
import { DataError, type DataErrorCode } from './errors'
import { IndexedDbRepository } from './indexedDbRepository'
import { MemoryRepository } from './memoryRepository'
import type { LedgerStorage } from './storage'
import type { Category, ChangeEvent, Transaction } from './types'

interface Harness {
  repo: LedgerStorage
  fake: FakeClock
}

interface Implementation {
  name: string
  create: () => Promise<Harness>
}

const open: LedgerStorage[] = []
let dbCounter = 0

async function make(kind: 'memory' | 'indexeddb'): Promise<Harness> {
  const fake = createFakeClock()
  const options = { clock: fake.clock, newId: createIdSequence() }
  dbCounter += 1
  const repo =
    kind === 'memory'
      ? new MemoryRepository(options)
      : await IndexedDbRepository.open({
          ...options,
          dbName: `contract-${dbCounter}`,
          isBroadcastEnabled: false,
        })
  open.push(repo)
  return { repo, fake }
}

const implementations: Implementation[] = [
  { name: 'MemoryRepository', create: () => make('memory') },
  { name: 'IndexedDbRepository', create: () => make('indexeddb') },
]

afterEach(() => {
  for (const repo of open.splice(0)) repo.close()
})

async function expectCode(promise: Promise<unknown>, code: DataErrorCode): Promise<void> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(DataError)
  expect((error as DataError).code).toBe(code)
}

function record(repo: LedgerStorage): ChangeEvent[] {
  const events: ChangeEvent[] = []
  repo.subscribe((event) => events.push(event))
  return events
}

async function seedFood(repo: LedgerStorage): Promise<Category> {
  return repo.createCategory(makeCategory())
}

describe.each(implementations)('$name contract', ({ create }) => {
  describe('categories', () => {
    it('creates with generated id, stamps and soft-delete field', async () => {
      const { repo } = await create()
      const row = await repo.createCategory(makeCategory())
      expect(row.id).toMatch(/^00000000-0000-4000-8000-/)
      expect(row.updatedAt).toBe('2026-12-09T03:00:00.000Z')
      expect(row.deletedAt).toBeNull()
      expect(Object.keys(row)).not.toContain('_dirty')
    })

    it('honours a caller supplied id and rejects a duplicate id', async () => {
      const { repo } = await create()
      const row = await repo.createCategory(makeCategory({ id: 'fixed-id' }))
      expect(row.id).toBe('fixed-id')
      await expectCode(repo.createCategory(makeCategory({ id: 'fixed-id' })), 'duplicate_id')
    })

    it('lists expense before income, by sortOrder, then name', async () => {
      const { repo } = await create()
      await repo.createCategory(makeCategory({ kind: 'income', name: 'Lương', sortOrder: 1 }))
      await repo.createCategory(makeCategory({ name: 'B', sortOrder: 2 }))
      await repo.createCategory(makeCategory({ name: 'A', sortOrder: 2 }))
      await repo.createCategory(makeCategory({ name: 'Z', sortOrder: 1 }))
      const names = (await repo.listCategories()).map((c) => c.name)
      expect(names).toEqual(['Z', 'A', 'B', 'Lương'])
    })

    it('trims the name and updates fields', async () => {
      const { repo, fake } = await create()
      const row = await repo.createCategory(makeCategory({ name: '  Cà phê  ' }))
      expect(row.name).toBe('Cà phê')
      fake.advance(1000)
      const updated = await repo.updateCategory(row.id, { hidden: true, name: ' Trà ' })
      expect(updated).toMatchObject({ hidden: true, name: 'Trà', kind: 'expense' })
      expect(updated.updatedAt > row.updatedAt).toBe(true)
    })

    it('ignores attempts to change the stamp through a patch', async () => {
      const { repo } = await create()
      const row = await repo.createCategory(makeCategory())
      const updated = await repo.updateCategory(row.id, {
        updatedAt: '2000-01-01T00:00:00.000Z',
        deletedAt: '2000-01-01T00:00:00.000Z',
        name: 'Mới',
      })
      expect(updated.updatedAt > row.updatedAt).toBe(true)
      expect(updated.deletedAt).toBeNull()
    })

    it.each<[Partial<Parameters<LedgerStorage['createCategory']>[0]>, DataErrorCode]>([
      [{ name: '   ' }, 'invalid_name'],
      [{ name: 'x'.repeat(41) }, 'invalid_name'],
      [{ icon: '' }, 'invalid_icon'],
      [{ icon: 'x'.repeat(33) }, 'invalid_icon'],
      [{ color: 0 }, 'invalid_color'],
      [{ color: 11 }, 'invalid_color'],
      [{ color: 1.5 }, 'invalid_color'],
    ])('rejects invalid category %j with %s', async (overrides, code) => {
      const { repo } = await create()
      await expectCode(repo.createCategory(makeCategory(overrides)), code)
      expect(await repo.listCategories({ includeDeleted: true })).toEqual([])
    })

    it('hides soft deleted categories unless asked', async () => {
      const { repo } = await create()
      const row = await seedFood(repo)
      await repo.remove('categories', row.id)
      expect(await repo.listCategories()).toEqual([])
      const all = await repo.listCategories({ includeDeleted: true })
      expect(all).toHaveLength(1)
      expect(all[0]?.deletedAt).not.toBeNull()
      await expectCode(repo.updateCategory(row.id, { name: 'x' }), 'not_found')
    })
  })

  describe('transactions', () => {
    it('creates and reads back', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const row = await repo.createTransaction(makeTransaction(cat.id))
      expect(await repo.getTransaction(row.id)).toEqual(row)
      expect(await repo.getTransaction('missing')).toBeNull()
    })

    it('sorts by occurredOn desc, createdAt desc, id', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const a = await repo.createTransaction(
        makeTransaction(cat.id, { id: 'a', occurredOn: '2026-12-08' }),
      )
      const b = await repo.createTransaction(
        makeTransaction(cat.id, { id: 'b', createdAt: '2026-12-09T02:00:00.000Z' }),
      )
      const c = await repo.createTransaction(makeTransaction(cat.id, { id: 'c' }))
      const d = await repo.createTransaction(makeTransaction(cat.id, { id: 'd' }))
      const rows = await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
      expect(rows.map((r) => r.id)).toEqual([b.id, c.id, d.id, a.id])
    })

    it('filters a range inclusive at both ends', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      for (const day of ['2026-11-30', '2026-12-01', '2026-12-15', '2026-12-31', '2027-01-01']) {
        await repo.createTransaction(makeTransaction(cat.id, { occurredOn: day, id: day }))
      }
      const rows = await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
      expect(rows.map((r) => r.occurredOn)).toEqual(['2026-12-31', '2026-12-15', '2026-12-01'])
      expect(await repo.listTransactions({ from: '2026-12-31', to: '2026-12-01' })).toEqual([])
    })

    it('soft deletes, hides, restores', async () => {
      const { repo, fake } = await create()
      const cat = await seedFood(repo)
      const row = await repo.createTransaction(makeTransaction(cat.id))
      const range = { from: '2026-12-01', to: '2026-12-31' }
      fake.advance(5000)
      await repo.remove('transactions', row.id)
      expect(await repo.listTransactions(range)).toEqual([])
      expect(await repo.getTransaction(row.id)).toBeNull()
      const kept = await repo.listTransactions(range, { includeDeleted: true })
      expect(kept[0]?.deletedAt).toBe(kept[0]?.updatedAt)
      await repo.restore('transactions', row.id)
      const restored = await repo.getTransaction(row.id)
      expect(restored?.deletedAt).toBeNull()
      expect(restored?.updatedAt && restored.updatedAt > row.updatedAt).toBe(true)
    })

    it('deleting twice and restoring a live row are no-ops', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const row = await repo.createTransaction(makeTransaction(cat.id))
      await repo.restore('transactions', row.id)
      await repo.remove('transactions', row.id)
      const [first] = await repo.listTransactions(
        { from: '2026-12-01', to: '2026-12-31' },
        { includeDeleted: true },
      )
      const events = record(repo)
      await repo.remove('transactions', row.id)
      const [second] = await repo.listTransactions(
        { from: '2026-12-01', to: '2026-12-31' },
        { includeDeleted: true },
      )
      expect(second).toEqual(first)
      expect(events).toEqual([])
    })

    it('reports not_found for unknown ids', async () => {
      const { repo } = await create()
      await expectCode(repo.remove('transactions', 'nope'), 'not_found')
      await expectCode(repo.restore('budgets', 'nope'), 'not_found')
      await expectCode(repo.updateTransaction('nope', { note: 'x' }), 'not_found')
    })

    it.each<[number, DataErrorCode | null]>([
      [1, null],
      [Number.MAX_SAFE_INTEGER, null],
      [0, 'invalid_amount'],
      [-5, 'invalid_amount'],
      [10.5, 'invalid_amount'],
      [Number.NaN, 'invalid_amount'],
      [Number.POSITIVE_INFINITY, 'invalid_amount'],
      [Number.MAX_SAFE_INTEGER + 2, 'invalid_amount'],
    ])('amount %s', async (amount, code) => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const promise = repo.createTransaction(makeTransaction(cat.id, { amountVnd: amount }))
      if (code) await expectCode(promise, code)
      else await expect(promise).resolves.toMatchObject({ amountVnd: amount })
    })

    it('limits the note to 200 characters', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.createTransaction(makeTransaction(cat.id, { note: 'x'.repeat(200) }))
      await expectCode(
        repo.createTransaction(makeTransaction(cat.id, { note: 'x'.repeat(201) })),
        'note_too_long',
      )
    })

    it('validates the category: missing, deleted, wrong kind', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const income = await repo.createCategory(makeCategory({ kind: 'income', name: 'Lương' }))
      await expectCode(repo.createTransaction(makeTransaction('nope')), 'category_missing')
      await expectCode(
        repo.createTransaction(makeTransaction(income.id, { kind: 'expense' })),
        'category_kind_mismatch',
      )
      await repo.remove('categories', cat.id)
      await expectCode(repo.createTransaction(makeTransaction(cat.id)), 'category_missing')
    })

    it('validates dates and the rule/date pair', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await expectCode(
        repo.createTransaction(makeTransaction(cat.id, { occurredOn: '2026-02-30' })),
        'invalid_date',
      )
      await expectCode(
        repo.createTransaction(makeTransaction(cat.id, { recurringRuleId: 'r1' })),
        'invalid_recurrence',
      )
    })

    it('updates fields, keeps createdAt, re-checks category only when touched', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const income = await repo.createCategory(makeCategory({ kind: 'income', name: 'Lương' }))
      const row = await repo.createTransaction(makeTransaction(cat.id))
      await expectCode(
        repo.updateTransaction(row.id, { categoryId: income.id }),
        'category_kind_mismatch',
      )
      await expectCode(repo.updateTransaction(row.id, { kind: 'income' }), 'category_kind_mismatch')
      await expectCode(repo.updateTransaction(row.id, { amountVnd: 0 }), 'invalid_amount')
      const moved = await repo.updateTransaction(row.id, {
        kind: 'income',
        categoryId: income.id,
        amountVnd: 9,
      })
      expect(moved).toMatchObject({ kind: 'income', categoryId: income.id, amountVnd: 9 })
      expect(moved.createdAt).toBe(row.createdAt)
      // The category is deleted later: the old row can still change its note.
      await repo.remove('categories', income.id)
      const edited = await repo.updateTransaction(row.id, { note: 'sửa' })
      expect(edited.note).toBe('sửa')
    })

    it('does not let a patch change the recurring link', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const row = await repo.createTransaction(makeTransaction(cat.id))
      const updated = await repo.updateTransaction(row.id, {
        recurringRuleId: 'r',
        recurringDate: '2026-12-01',
      })
      expect(updated.recurringRuleId).toBeNull()
      expect(updated.recurringDate).toBeNull()
    })
  })

  describe('recurring occurrences', () => {
    const occurrence = (
      categoryId: string,
      date = '2026-12-01',
    ): ReturnType<typeof makeTransaction> =>
      makeTransaction(categoryId, {
        recurringRuleId: 'rule-1',
        recurringDate: date,
        occurredOn: date,
      })

    it('creates once and returns null for the same (rule, date)', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const first = await repo.createRecurringOccurrence(occurrence(cat.id))
      expect(first).not.toBeNull()
      expect(await repo.createRecurringOccurrence(occurrence(cat.id))).toBeNull()
      const other = await repo.createRecurringOccurrence(occurrence(cat.id, '2026-12-08'))
      expect(other).not.toBeNull()
      expect(await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })).toHaveLength(2)
    })

    it('stays unique after the occurrence is soft deleted', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const first = await repo.createRecurringOccurrence(occurrence(cat.id))
      await repo.remove('transactions', first?.id ?? '')
      expect(await repo.createRecurringOccurrence(occurrence(cat.id))).toBeNull()
    })

    it('makes createTransaction fail on a duplicate (rule, date)', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.createRecurringOccurrence(occurrence(cat.id))
      await expectCode(repo.createTransaction(occurrence(cat.id)), 'duplicate_occurrence')
    })

    it('requires a rule link', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await expectCode(
        repo.createRecurringOccurrence(makeTransaction(cat.id)),
        'invalid_recurrence',
      )
    })

    it('emits no event when the occurrence already existed', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.createRecurringOccurrence(occurrence(cat.id))
      const events = record(repo)
      await repo.createRecurringOccurrence(occurrence(cat.id))
      expect(events).toEqual([])
    })
  })

  describe('budgets', () => {
    it('allows one live budget per category and one total', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const other = await repo.createCategory(makeCategory({ name: 'Cà phê', sortOrder: 2 }))
      await repo.createBudget(makeBudget(cat.id))
      await repo.createBudget(makeBudget(other.id))
      await repo.createBudget(makeBudget(null))
      await expectCode(repo.createBudget(makeBudget(cat.id)), 'duplicate_budget')
      await expectCode(repo.createBudget(makeBudget(null)), 'duplicate_budget')
      expect(await repo.listBudgets()).toHaveLength(3)
    })

    it('lists the total first', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.createBudget(makeBudget(cat.id))
      await repo.createBudget(makeBudget(null))
      expect((await repo.listBudgets()).map((b) => b.categoryId)).toEqual([null, cat.id])
    })

    it('frees the slot after a soft delete, and blocks restoring into a taken slot', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const first = await repo.createBudget(makeBudget(cat.id))
      await repo.remove('budgets', first.id)
      const second = await repo.createBudget(makeBudget(cat.id))
      await expectCode(repo.restore('budgets', first.id), 'duplicate_budget')
      await repo.remove('budgets', second.id)
      await repo.restore('budgets', first.id)
      expect(await repo.listBudgets()).toHaveLength(1)
    })

    it('validates amount and category, and updates the limit', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await expectCode(repo.createBudget(makeBudget(cat.id, { limitVnd: 0 })), 'invalid_amount')
      await expectCode(repo.createBudget(makeBudget('nope')), 'category_missing')
      const row = await repo.createBudget(makeBudget(cat.id))
      const updated = await repo.updateBudget(row.id, { limitVnd: 2_000_000 })
      expect(updated.limitVnd).toBe(2_000_000)
      await expectCode(repo.updateBudget(row.id, { limitVnd: -1 }), 'invalid_amount')
    })

    it('rejects moving a budget onto a taken category', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const other = await repo.createCategory(makeCategory({ name: 'Cà phê', sortOrder: 2 }))
      await repo.createBudget(makeBudget(cat.id))
      const second = await repo.createBudget(makeBudget(other.id))
      await expectCode(repo.updateBudget(second.id, { categoryId: cat.id }), 'duplicate_budget')
    })
  })

  describe('recurring rules', () => {
    it('creates, lists, updates and validates', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const rule = await repo.createRecurringRule(makeRule(cat.id))
      expect(await repo.listRecurringRules()).toEqual([rule])
      const updated = await repo.updateRecurringRule(rule.id, {
        active: false,
        amountVnd: 9_000_000,
      })
      expect(updated).toMatchObject({ active: false, amountVnd: 9_000_000 })
      await expectCode(
        repo.createRecurringRule(makeRule(cat.id, { amountVnd: 0 })),
        'invalid_amount',
      )
      await expectCode(
        repo.createRecurringRule(makeRule(cat.id, { endOn: '2025-12-31' })),
        'invalid_range',
      )
      await expectCode(
        repo.createRecurringRule(makeRule(cat.id, { frequency: 'daily' as 'weekly' })),
        'invalid_frequency',
      )
      await expectCode(
        repo.createRecurringRule(makeRule(cat.id, { kind: 'income' })),
        'category_kind_mismatch',
      )
      await expectCode(repo.createRecurringRule(makeRule('nope')), 'category_missing')
    })

    it('soft deletes and restores', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const rule = await repo.createRecurringRule(makeRule(cat.id))
      await repo.remove('recurring_rules', rule.id)
      expect(await repo.listRecurringRules()).toEqual([])
      expect(await repo.listRecurringRules({ includeDeleted: true })).toHaveLength(1)
      await repo.restore('recurring_rules', rule.id)
      expect(await repo.listRecurringRules()).toHaveLength(1)
    })
  })

  describe('stamps and events', () => {
    it('stamps strictly increasing even when the clock repeats or goes backwards', async () => {
      const { repo, fake } = await create()
      const cat = await seedFood(repo)
      const stamps: string[] = [cat.updatedAt]
      const row = await repo.createTransaction(makeTransaction(cat.id))
      stamps.push(row.updatedAt)
      fake.set('2020-01-01T00:00:00.000Z')
      stamps.push((await repo.updateTransaction(row.id, { note: 'a' })).updatedAt)
      stamps.push((await repo.updateTransaction(row.id, { note: 'b' })).updatedAt)
      for (let i = 1; i < stamps.length; i += 1) {
        expect((stamps[i] ?? '') > (stamps[i - 1] ?? '')).toBe(true)
      }
    })

    it('emits one local event per committed write and none for a failed one', async () => {
      const { repo } = await create()
      const events = record(repo)
      const cat = await seedFood(repo)
      await expectCode(repo.createTransaction(makeTransaction('nope')), 'category_missing')
      const row = await repo.createTransaction(makeTransaction(cat.id))
      await repo.updateTransaction(row.id, { note: 'x' })
      await repo.remove('transactions', row.id)
      await repo.restore('transactions', row.id)
      expect(events).toEqual([
        { table: 'categories', ids: [cat.id], origin: 'local' },
        { table: 'transactions', ids: [row.id], origin: 'local' },
        { table: 'transactions', ids: [row.id], origin: 'local' },
        { table: 'transactions', ids: [row.id], origin: 'local' },
        { table: 'transactions', ids: [row.id], origin: 'local' },
      ])
    })

    it('unsubscribes, and a throwing listener breaks neither the write nor other listeners', async () => {
      const { repo } = await create()
      const seen: ChangeEvent[] = []
      repo.subscribe(() => {
        throw new Error('boom')
      })
      const off = repo.subscribe((event) => seen.push(event))
      await seedFood(repo)
      expect(seen).toHaveLength(1)
      off()
      off()
      await repo.createCategory(makeCategory({ name: 'Khác', sortOrder: 2 }))
      expect(seen).toHaveLength(1)
    })

    it('runs concurrent writes one after another without losing any', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const rows = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          repo.createTransaction(makeTransaction(cat.id, { note: `n${i}` })),
        ),
      )
      const stamps = new Set(rows.map((r) => r.updatedAt))
      expect(stamps.size).toBe(20)
      expect(await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })).toHaveLength(20)
    })
  })

  describe('sync port: dirty rows', () => {
    it('marks every write dirty, oldest first, without exposing the flag', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const tx = await repo.createTransaction(makeTransaction(cat.id))
      const pending = await repo.pendingChanges()
      expect(pending.map((p) => p.table)).toEqual(['categories', 'transactions'])
      expect(pending.map((p) => p.row.id)).toEqual([cat.id, tx.id])
      expect(Object.keys(pending[0]?.row ?? {})).not.toContain('_dirty')
    })

    it('includes soft deleted rows', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.remove('categories', cat.id)
      const pending = await repo.pendingChanges()
      expect(pending).toHaveLength(1)
      expect(pending[0]?.row.deletedAt).not.toBeNull()
    })

    it('markPushed clears the flag', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.markPushed('categories', cat.id, cat.updatedAt)
      expect(await repo.pendingChanges()).toEqual([])
    })

    it('markPushed does not clear a row edited again meanwhile', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const snapshot = (await repo.pendingChanges())[0]?.row.updatedAt ?? ''
      await repo.updateCategory(cat.id, { name: 'Đổi tên' })
      await repo.markPushed('categories', cat.id, snapshot)
      const pending = await repo.pendingChanges()
      expect(pending).toHaveLength(1)
      expect(pending[0]?.row).toMatchObject({ name: 'Đổi tên' })
    })

    it('markPushed ignores unknown rows and emits nothing', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const events = record(repo)
      await repo.markPushed('categories', 'nope', cat.updatedAt)
      await repo.markPushed('categories', cat.id, cat.updatedAt)
      expect(events).toEqual([])
    })

    it('a pushed row becomes dirty again on the next edit', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      await repo.markPushed('categories', cat.id, cat.updatedAt)
      await repo.updateCategory(cat.id, { hidden: true })
      expect(await repo.pendingChanges()).toHaveLength(1)
    })
  })

  describe('sync port: applyRemote', () => {
    const remoteCategory = (overrides: Partial<Category> = {}): Category => ({
      id: 'remote-1',
      kind: 'expense',
      name: 'Từ máy chủ',
      icon: 'dots',
      color: 2,
      sortOrder: 5,
      hidden: false,
      updatedAt: '2026-12-09T05:00:00.000Z',
      deletedAt: null,
      ...overrides,
    })

    it('inserts new rows as clean (not pending) and emits one remote event', async () => {
      const { repo } = await create()
      const events = record(repo)
      await repo.applyRemote('categories', [remoteCategory(), remoteCategory({ id: 'remote-2' })])
      expect(await repo.listCategories()).toHaveLength(2)
      expect(await repo.pendingChanges()).toEqual([])
      expect(events).toEqual([
        { table: 'categories', ids: ['remote-1', 'remote-2'], origin: 'remote' },
      ])
    })

    it('the server wins over a clean row, whatever the stamps say; equal is a no-op', async () => {
      const { repo } = await create()
      await repo.applyRemote('categories', [remoteCategory()])
      await repo.applyRemote('categories', [
        remoteCategory({ name: 'Cũ hơn', updatedAt: '2026-12-09T04:00:00.000Z' }),
      ])
      expect((await repo.listCategories())[0]?.name).toBe('Cũ hơn')
      await repo.applyRemote('categories', [
        remoteCategory({ name: 'Bằng nhau', updatedAt: '2026-12-09T04:00:00+00:00' }),
      ])
      expect((await repo.listCategories())[0]?.name).toBe('Cũ hơn')
      await repo.applyRemote('categories', [
        remoteCategory({ name: 'Mới hơn', updatedAt: '2026-12-09T06:00:00+00:00' }),
      ])
      expect((await repo.listCategories())[0]?.name).toBe('Mới hơn')
    })

    it('keeps a locally dirty row even when the remote one is newer', async () => {
      const { repo } = await create()
      const local = await repo.createCategory(makeCategory({ id: 'shared', name: 'Bản local' }))
      await repo.applyRemote('categories', [
        remoteCategory({ id: 'shared', name: 'Bản server', updatedAt: '2030-01-01T00:00:00.000Z' }),
      ])
      expect((await repo.listCategories())[0]?.name).toBe('Bản local')
      expect((await repo.pendingChanges())[0]?.row.id).toBe('shared')
      // Once pushed, the server version may overwrite it.
      await repo.markPushed('categories', 'shared', local.updatedAt)
      await repo.applyRemote('categories', [
        remoteCategory({ id: 'shared', name: 'Bản server', updatedAt: '2030-01-01T00:00:00.000Z' }),
      ])
      expect((await repo.listCategories())[0]?.name).toBe('Bản server')
    })

    it('emits only the ids it applied and nothing when all were kept', async () => {
      const { repo } = await create()
      await repo.applyRemote('categories', [remoteCategory()])
      const events = record(repo)
      await repo.applyRemote('categories', [remoteCategory()])
      expect(events).toEqual([])
      await repo.applyRemote('categories', [remoteCategory(), remoteCategory({ id: 'remote-2' })])
      expect(events).toEqual([{ table: 'categories', ids: ['remote-2'], origin: 'remote' }])
    })

    it('applies a remote soft delete', async () => {
      const { repo } = await create()
      await repo.applyRemote('categories', [remoteCategory()])
      await repo.applyRemote('categories', [
        remoteCategory({
          updatedAt: '2026-12-09T07:00:00.000Z',
          deletedAt: '2026-12-09T07:00:00.000Z',
        }),
      ])
      expect(await repo.listCategories()).toEqual([])
      expect(await repo.listCategories({ includeDeleted: true })).toHaveLength(1)
    })

    it('is atomic: one malformed row rolls the whole batch back', async () => {
      const { repo } = await create()
      const events = record(repo)
      await expectCode(
        repo.applyRemote('categories', [
          remoteCategory(),
          remoteCategory({ id: 'remote-2', updatedAt: 'not a date' }),
        ]),
        'invalid_row',
      )
      expect(await repo.listCategories({ includeDeleted: true })).toEqual([])
      expect(events).toEqual([])
    })

    it('does not move the local stamp (remote clocks cannot poison it)', async () => {
      const { repo } = await create()
      await repo.applyRemote('categories', [
        remoteCategory({ updatedAt: '2099-01-01T00:00:00.000Z' }),
      ])
      const cat = await repo.createCategory(makeCategory())
      expect(cat.updatedAt).toBe('2026-12-09T03:00:00.000Z')
    })
  })

  describe('sync port: pending flags and binding', () => {
    const generated = (categoryId: string) =>
      makeTransaction(categoryId, { recurringRuleId: 'rule-1', recurringDate: '2026-12-01' })

    it('marks a generated occurrence as untouched until the user changes it', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const row = await repo.createRecurringOccurrence(generated(cat.id))
      await repo.adoptLocalAuthor('user-1')
      const flagsOf = async () => (await repo.pendingChanges()).find((p) => p.row.id === row?.id)
      expect((await flagsOf())?.isUntouchedOccurrence).toBe(true)
      await repo.updateTransaction(row?.id ?? '', { note: 'x' })
      expect((await flagsOf())?.isUntouchedOccurrence).toBeUndefined()
      expect((await flagsOf())?.row).not.toHaveProperty('_generated')
    })

    it('derives the same valid UUID for the same (rule, date)', async () => {
      const first = await create()
      const second = await create()
      const ids: string[] = []
      for (const { repo } of [first, second]) {
        const cat = await seedFood(repo)
        ids.push((await repo.createRecurringOccurrence(generated(cat.id)))?.id ?? '')
      }
      expect(ids[0]).toBe(ids[1])
      expect(ids[0]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      )
    })

    it('remembers an undo until it is pushed', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const tx = await repo.createTransaction(makeTransaction(cat.id))
      await repo.remove('transactions', tx.id)
      await repo.restore('transactions', tx.id)
      const edited = await repo.updateTransaction(tx.id, { note: 'y' })
      const flagsOf = async () => (await repo.pendingChanges()).find((p) => p.row.id === tx.id)
      expect((await flagsOf())?.isRestore).toBe(true)
      await repo.markPushed('transactions', tx.id, edited.updatedAt)
      await repo.updateTransaction(tx.id, { note: 'z' })
      expect((await flagsOf())?.isRestore).toBeUndefined()
    })

    it('stores the sync binding', async () => {
      const { repo } = await create()
      expect(await repo.getBinding()).toBeNull()
      await repo.setBinding({ userId: 'u', householdId: 'h', isDone: false })
      expect(await repo.getBinding()).toEqual({ userId: 'u', householdId: 'h', isDone: false })
    })
  })

  describe('sync port: cursors and author', () => {
    it('stores one cursor per table', async () => {
      const { repo } = await create()
      expect(await repo.getCursor('categories')).toBeNull()
      await repo.setCursor('categories', '2026-12-09T05:00:00.000Z')
      await repo.setCursor('transactions', '2026-12-09T06:00:00.000Z')
      expect(await repo.getCursor('categories')).toBe('2026-12-09T05:00:00.000Z')
      await repo.setCursor('categories', '2026-12-09T08:00:00.000Z')
      expect(await repo.getCursor('categories')).toBe('2026-12-09T08:00:00.000Z')
      expect(await repo.getCursor('transactions')).toBe('2026-12-09T06:00:00.000Z')
      expect(await repo.getCursor('budgets')).toBeNull()
    })

    it('adoptLocalAuthor fills createdBy on null rows only and marks them dirty', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const mine = await repo.createTransaction(makeTransaction(cat.id))
      const theirs = await repo.createTransaction(makeTransaction(cat.id, { createdBy: 'partner' }))
      const rule = await repo.createRecurringRule(makeRule(cat.id))
      for (const row of await repo.pendingChanges()) {
        await repo.markPushed(row.table, row.row.id, row.row.updatedAt)
      }
      const events = record(repo)
      await repo.adoptLocalAuthor('user-1')
      const rows = await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
      expect(rows.find((r) => r.id === mine.id)?.createdBy).toBe('user-1')
      expect(rows.find((r) => r.id === theirs.id)?.createdBy).toBe('partner')
      expect((await repo.listRecurringRules())[0]?.createdBy).toBe('user-1')
      const pendingIds = (await repo.pendingChanges()).map((p) => p.row.id).sort()
      expect(pendingIds).toEqual([mine.id, rule.id].sort())
      expect(events.map((e) => e.table).sort()).toEqual(['recurring_rules', 'transactions'])
      events.length = 0
      await repo.adoptLocalAuthor('user-1')
      expect(events).toEqual([])
    })
  })

  describe('sync additions: discardLocal and remapCategory', () => {
    it('discardLocal hard-deletes the row, is silent for the sync flag and emits a remote event', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const tx = await repo.createTransaction(makeTransaction(cat.id))
      const events = record(repo)
      await repo.discardLocal('transactions', tx.id)
      expect(await repo.getTransaction(tx.id)).toBeNull()
      expect(
        await repo.listTransactions(
          { from: '2026-01-01', to: '2026-12-31' },
          { includeDeleted: true },
        ),
      ).toEqual([])
      expect((await repo.pendingChanges()).some((p) => p.row.id === tx.id)).toBe(false)
      expect(events).toEqual([{ table: 'transactions', ids: [tx.id], origin: 'remote' }])
    })

    it('discardLocal frees the (rule, date) slot and ignores an unknown id', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const rule = await repo.createRecurringRule(makeRule(cat.id))
      const input = makeTransaction(cat.id, {
        recurringRuleId: rule.id,
        recurringDate: '2026-12-01',
      })
      const first = await repo.createRecurringOccurrence(input)
      expect(first).not.toBeNull()
      expect(await repo.createRecurringOccurrence(input)).toBeNull()
      await repo.discardLocal('transactions', first?.id ?? '')
      await repo.discardLocal('transactions', 'does-not-exist')
      expect(await repo.createRecurringOccurrence(input)).not.toBeNull()
    })

    it('replaceUnchanged swaps in the server row only while the local one is untouched', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const tx = await repo.createTransaction(makeTransaction(cat.id))
      const server = { ...tx, note: 'server', updatedAt: '2026-12-09T10:00:00.000Z' }

      const edited = await repo.updateTransaction(tx.id, { note: 'sửa' })
      const events = record(repo)
      expect(await repo.replaceUnchanged('transactions', tx, server)).toBe(false)
      expect((await repo.getTransaction(tx.id))?.note).toBe('sửa')
      expect(events).toEqual([])

      expect(await repo.replaceUnchanged('transactions', edited, server)).toBe(true)
      expect((await repo.getTransaction(tx.id))?.note).toBe('server')
      expect((await repo.pendingChanges()).some((p) => p.row.id === tx.id)).toBe(false)
      expect(events).toEqual([{ table: 'transactions', ids: [tx.id], origin: 'remote' }])
    })

    it('remapCategory rewrites transactions, budgets and rules (deleted ones too) and marks them dirty', async () => {
      const { repo } = await create()
      const from = await seedFood(repo)
      const to = await repo.createCategory(makeCategory({ name: 'Server', sortOrder: 9 }))
      const live = await repo.createTransaction(makeTransaction(from.id))
      const gone = await repo.createTransaction(makeTransaction(from.id, { note: 'x' }))
      await repo.remove('transactions', gone.id)
      const budget = await repo.createBudget(makeBudget(from.id))
      const rule = await repo.createRecurringRule(makeRule(from.id))
      const other = await repo.createCategory(makeCategory({ name: 'Other', sortOrder: 10 }))
      const untouched = await repo.createTransaction(makeTransaction(other.id))
      for (const row of await repo.pendingChanges()) {
        await repo.markPushed(row.table, row.row.id, row.row.updatedAt)
      }
      await repo.remapCategory(from.id, to.id)
      const pending = (await repo.pendingChanges()).map((p) => p.row.id).sort()
      expect(pending).toEqual([live.id, gone.id, budget.id, rule.id].sort())
      expect((await repo.getTransaction(live.id))?.categoryId).toBe(to.id)
      expect((await repo.getTransaction(untouched.id))?.categoryId).toBe(other.id)
      expect((await repo.listBudgets())[0]?.categoryId).toBe(to.id)
      expect((await repo.listRecurringRules())[0]?.categoryId).toBe(to.id)
      const all = await repo.listTransactions(
        { from: '2026-01-01', to: '2026-12-31' },
        { includeDeleted: true },
      )
      expect(all.find((r) => r.id === gone.id)?.categoryId).toBe(to.id)
      // Idempotent: nothing left to rewrite.
      for (const row of await repo.pendingChanges()) {
        await repo.markPushed(row.table, row.row.id, row.row.updatedAt)
      }
      await repo.remapCategory(from.id, to.id)
      expect(await repo.pendingChanges()).toEqual([])
    })
  })

  describe('first-run seeding', () => {
    const seeds = [
      makeCategory({ name: 'A', sortOrder: 1 }),
      makeCategory({ name: 'B', sortOrder: 2 }),
    ]

    it('seeds exactly once, also when called concurrently', async () => {
      const { repo } = await create()
      const results = await Promise.all([
        repo.seedDefaultCategories(seeds),
        repo.seedDefaultCategories(seeds),
        repo.seedDefaultCategories(seeds),
      ])
      expect(results.filter(Boolean)).toHaveLength(1)
      expect(await repo.listCategories()).toHaveLength(2)
      expect(await repo.seedDefaultCategories(seeds)).toBe(false)
      expect((await repo.pendingChanges()).length).toBe(2)
    })

    it('does not reseed after the user deleted everything', async () => {
      const { repo } = await create()
      await repo.seedDefaultCategories(seeds)
      for (const cat of await repo.listCategories()) await repo.remove('categories', cat.id)
      expect(await repo.seedDefaultCategories(seeds)).toBe(false)
      expect(await repo.listCategories()).toEqual([])
    })

    it('does not seed over categories that already arrived (remote first) and remembers that', async () => {
      const { repo } = await create()
      await repo.applyRemote('categories', [
        {
          id: 'r',
          kind: 'expense',
          name: 'Server',
          icon: 'dots',
          color: 1,
          sortOrder: 1,
          hidden: false,
          updatedAt: '2026-12-09T05:00:00.000Z',
          deletedAt: null,
        },
      ])
      expect(await repo.seedDefaultCategories(seeds)).toBe(false)
      expect(await repo.listCategories()).toHaveLength(1)
    })

    it('is atomic: an invalid seed inserts nothing and leaves the flag unset', async () => {
      const { repo } = await create()
      await expectCode(
        repo.seedDefaultCategories([...seeds, makeCategory({ name: '', sortOrder: 3 })]),
        'invalid_name',
      )
      expect(await repo.listCategories({ includeDeleted: true })).toEqual([])
      expect(await repo.seedDefaultCategories(seeds)).toBe(true)
    })
  })

  describe('performance sanity', () => {
    it('keeps a month query fast with 2000 transactions', async () => {
      const { repo } = await create()
      const cat = await seedFood(repo)
      const rows: Transaction[] = Array.from({ length: 2000 }, (_, i) => {
        const month = String((i % 12) + 1).padStart(2, '0')
        const day = String((i % 28) + 1).padStart(2, '0')
        return {
          id: `tx-${i}`,
          kind: 'expense',
          amountVnd: 1000 + i,
          categoryId: cat.id,
          occurredOn: `2026-${month}-${day}`,
          note: '',
          createdBy: null,
          createdAt: '2026-12-09T01:00:00.000Z',
          recurringRuleId: null,
          recurringDate: null,
          updatedAt: '2026-12-09T01:00:00.000Z',
          deletedAt: null,
        }
      })
      await repo.applyRemote('transactions', rows)
      const started = performance.now()
      const december = await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
      const elapsed = performance.now() - started
      expect(december).toHaveLength(166)
      expect(elapsed).toBeLessThan(250)
    })
  })
})
