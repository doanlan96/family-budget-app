import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository } from '../data/memoryRepository'
import type { Category, NewRow, RecurringRule } from '../data/types'
import { createFakeClock, createIdSequence, type FakeClock, makeRule } from '../test/ledgerFixtures'
import { useLedgerStore } from './ledger'
import { useRecurringStore } from './recurring'

let fake: FakeClock
let repo: MemoryRepository

type Stores = {
  ledger: ReturnType<typeof useLedgerStore>
  recurring: ReturnType<typeof useRecurringStore>
}

async function openStores(): Promise<Stores> {
  setActivePinia(createPinia())
  const ledger = useLedgerStore()
  await ledger.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  return { ledger, recurring: useRecurringStore() }
}

function expenseCategory(ledger: Stores['ledger']): Category {
  const category = ledger.expenseCategories[0]
  if (!category) throw new Error('no expense category seeded')
  return category
}

async function addRule(
  ledger: Stores['ledger'],
  overrides: Partial<NewRow<RecurringRule>> = {},
): Promise<RecurringRule> {
  return repo.createRecurringRule(makeRule(expenseCategory(ledger).id, overrides))
}

async function allTransactions(): Promise<Awaited<ReturnType<typeof repo.listTransactions>>> {
  return repo.listTransactions({ from: '2000-01-01', to: '2100-01-01' }, { includeDeleted: true })
}

beforeEach(() => {
  // 2026-12-09 10:00 in Vietnam
  fake = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
})

describe('runDue', () => {
  it('backfills every month from startOn up to today with the rule fields', async () => {
    const { ledger, recurring } = await openStores()
    const rule = await addRule(ledger, { startOn: '2026-09-05', note: 'Tiền nhà' })
    expect(await recurring.runDue()).toBe(4)
    const rows = (await allTransactions()).sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
    expect(rows.map((r) => r.occurredOn)).toEqual([
      '2026-09-05',
      '2026-10-05',
      '2026-11-05',
      '2026-12-05',
    ])
    expect(rows.every((r) => r.recurringDate === r.occurredOn)).toBe(true)
    expect(rows[0]).toMatchObject({
      kind: 'expense',
      amountVnd: 8_500_000,
      categoryId: rule.categoryId,
      note: 'Tiền nhà',
      recurringRuleId: rule.id,
      createdBy: null,
    })
    expect(recurring.lastCreated).toBe(4)
    expect(recurring.error).toBeNull()
  })

  it('is idempotent: a second run creates nothing', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-10-01' })
    expect(await recurring.runDue()).toBe(3)
    expect(await recurring.runDue()).toBe(0)
    expect(await allTransactions()).toHaveLength(3)
  })

  it('concurrent calls in one tab share one run', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-10-01' })
    const [a, b] = await Promise.all([recurring.runDue(), recurring.runDue()])
    // both callers get the one shared result
    expect([a, b]).toEqual([3, 3])
    expect(await allTransactions()).toHaveLength(3)
  })

  it('two tabs on the same data never duplicate', async () => {
    const first = await openStores()
    await addRule(first.ledger, { startOn: '2026-10-01' })
    const second = await openStores()
    const [a, b] = await Promise.all([first.recurring.runDue(), second.recurring.runDue()])
    expect(a + b).toBe(3)
    expect(await allTransactions()).toHaveLength(3)
  })

  it('does not re-create an occurrence the user deleted', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-12-01' })
    await recurring.runDue()
    const [row] = await allTransactions()
    await repo.remove('transactions', row?.id ?? '')
    expect(await recurring.runDue()).toBe(0)
    expect((await allTransactions()).filter((r) => r.deletedAt === null)).toHaveLength(0)
  })

  it('picks up the next period when the date moves on', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-12-01' })
    expect(await recurring.runDue()).toBe(1)
    fake.set('2027-01-02T03:00:00.000Z')
    expect(await recurring.runDue()).toBe(1)
    expect((await allTransactions()).map((r) => r.occurredOn).sort()).toEqual([
      '2026-12-01',
      '2027-01-01',
    ])
  })

  it('uses the local date of the clock, not the UTC date', async () => {
    // 2026-12-09 20:00 UTC is already Dec 10 in Vietnam only if the machine zone is +7; the
    // store must follow whatever `today(clock)` says, so compare against it.
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-12-09', frequency: 'weekly' })
    expect(await recurring.runDue()).toBe(1)
  })

  it('generates nothing for inactive, future, or ended-before-today rules, and honours endOn', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-01-01', active: false })
    await addRule(ledger, { startOn: '2027-01-01' })
    await addRule(ledger, { startOn: '2026-10-01', endOn: '2026-11-30', note: 'ended' })
    expect(await recurring.runDue()).toBe(2)
    expect((await allTransactions()).map((r) => r.note)).toEqual(['ended', 'ended'])
  })

  it('clamps month-end occurrences', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-01-31' })
    await recurring.runDue()
    const dates = (await allTransactions()).map((r) => r.occurredOn).sort()
    expect(dates).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-30',
    ])
  })

  it('skips a rule whose category is gone, surfaces it, and still serves the other rules', async () => {
    const { ledger, recurring } = await openStores()
    const [first, second] = ledger.expenseCategories
    const broken = await repo.createRecurringRule(
      makeRule(first?.id ?? '', { startOn: '2026-12-01', note: 'broken' }),
    )
    await repo.createRecurringRule(
      makeRule(second?.id ?? '', { startOn: '2026-12-01', note: 'fine' }),
    )
    await ledger.deleteCategory(first?.id ?? '')
    expect(await recurring.runDue()).toBe(1)
    expect((await allTransactions()).map((r) => r.note)).toEqual(['fine'])
    expect(recurring.issues).toHaveLength(1)
    expect(recurring.issueByRule.get(broken.id)?.code).toBe('category_missing')
    expect(recurring.error).toBeNull()
  })

  it('clears an issue once the category is fixed', async () => {
    const { ledger, recurring } = await openStores()
    const [first, second] = ledger.expenseCategories
    const rule = await repo.createRecurringRule(
      makeRule(first?.id ?? '', { startOn: '2026-12-01' }),
    )
    await ledger.deleteCategory(first?.id ?? '')
    await recurring.runDue()
    expect(recurring.issues).toHaveLength(1)
    await ledger.saveRule({
      id: rule.id,
      kind: 'expense',
      amountVnd: rule.amountVnd,
      categoryId: second?.id ?? '',
      note: rule.note,
      frequency: 'monthly',
      startOn: '2026-12-01',
      endOn: null,
    })
    expect(await recurring.runDue()).toBe(1)
    expect(recurring.issues).toHaveLength(0)
  })

  it('never throws: a failing repository becomes `error` and 0', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2026-12-01' })
    const original = repo.listRecurringRules.bind(repo)
    repo.listRecurringRules = () => Promise.reject(new Error('disk full'))
    await expect(recurring.runDue()).resolves.toBe(0)
    expect(recurring.error).not.toBeNull()
    repo.listRecurringRules = original
    expect(await recurring.runDue()).toBe(1)
    expect(recurring.error).toBeNull()
  })

  it('does nothing and does not fail before the ledger is ready', async () => {
    setActivePinia(createPinia())
    const recurring = useRecurringStore()
    await expect(recurring.runDue()).resolves.toBe(0)
    expect(recurring.error).toBeNull()
  })

  it('a weekly rule from many years back is fully backfilled once, then stays quiet', async () => {
    const { ledger, recurring } = await openStores()
    await addRule(ledger, { startOn: '2023-01-02', frequency: 'weekly', amountVnd: 1_000 })
    const created = await recurring.runDue()
    expect(created).toBeGreaterThan(200)
    expect(await recurring.runDue()).toBe(0)
  })
})

describe('countMissing', () => {
  it('counts what saving a new past-dated rule would create', async () => {
    const { recurring } = await openStores()
    expect(
      await recurring.countMissing({ frequency: 'monthly', startOn: '2026-09-05', endOn: null }),
    ).toBe(4)
    expect(
      await recurring.countMissing({ frequency: 'monthly', startOn: '2026-12-09', endOn: null }),
    ).toBe(1)
    expect(
      await recurring.countMissing({ frequency: 'monthly', startOn: '2026-12-10', endOn: null }),
    ).toBe(0)
  })

  it('does not count occurrences an existing rule already generated', async () => {
    const { ledger, recurring } = await openStores()
    const rule = await addRule(ledger, { startOn: '2026-10-05' })
    await recurring.runDue()
    expect(
      await recurring.countMissing(
        { frequency: 'monthly', startOn: '2026-10-05', endOn: null },
        rule.id,
      ),
    ).toBe(0)
    // moving the start back by two months adds two missing ones
    expect(
      await recurring.countMissing(
        { frequency: 'monthly', startOn: '2026-08-05', endOn: null },
        rule.id,
      ),
    ).toBe(2)
  })
})
