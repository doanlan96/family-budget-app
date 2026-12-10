import { describe, expect, it } from 'vitest'
import type { Budget, Category, Transaction } from '../data/types'
import {
  alerts,
  type BudgetStatus,
  budgetStatuses,
  categoriesWithoutBudget,
  sortBySeverity,
  stateOf,
} from './budget'

const STAMP = '2026-12-01T00:00:00.000Z'

function category(id: string, overrides: Partial<Category> = {}): Category {
  return {
    id,
    kind: 'expense',
    name: id,
    icon: 'tag',
    color: 1,
    sortOrder: 1,
    hidden: false,
    updatedAt: STAMP,
    deletedAt: null,
    ...overrides,
  }
}

function tx(
  categoryId: string,
  amountVnd: number,
  overrides: Partial<Transaction> = {},
): Transaction {
  return {
    id: `t-${Math.random()}`,
    kind: 'expense',
    amountVnd,
    categoryId,
    occurredOn: '2026-12-10',
    note: '',
    createdBy: null,
    createdAt: STAMP,
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: STAMP,
    deletedAt: null,
    ...overrides,
  }
}

function budget(
  categoryId: string | null,
  limitVnd: number,
  overrides: Partial<Budget> = {},
): Budget {
  return {
    id: `b-${categoryId ?? 'total'}`,
    categoryId,
    limitVnd,
    updatedAt: STAMP,
    deletedAt: null,
    ...overrides,
  }
}

const CAFE = category('cafe', { name: 'Cà phê', sortOrder: 1 })
const FOOD = category('food', { name: 'Ăn uống', sortOrder: 2 })

describe('stateOf boundaries', () => {
  it.each([
    [0, 100, 'ok'],
    [79, 100, 'ok'],
    [79_999, 100_000, 'ok'],
    [80, 100, 'warning'],
    [80_000, 100_000, 'warning'],
    [99, 100, 'warning'],
    [100, 100, 'warning'],
    [101, 100, 'over'],
    [100_001, 100_000, 'over'],
  ] as const)('%i of %i is %s', (spent, limit, expected) => {
    expect(stateOf(spent, limit)).toBe(expected)
  })

  it('stays exact for amounts near the 1000 billion cap', () => {
    const limit = 999_999_999_999
    expect(stateOf(limit, limit)).toBe('warning')
    expect(stateOf(limit + 1, limit)).toBe('over')
    expect(stateOf(799_999_999_999, limit)).toBe('ok')
    expect(stateOf(800_000_000_000, limit)).toBe('warning')
  })

  it('does not overflow when the limit is beyond the safe range', () => {
    const limit = Number.MAX_SAFE_INTEGER
    expect(stateOf(limit, limit)).toBe('warning')
    expect(stateOf(Math.floor(limit * 0.5), limit)).toBe('ok')
  })
})

describe('budgetStatuses', () => {
  it('computes spent, remaining, ratio, percent and state per category', () => {
    const [status] = budgetStatuses(
      [budget('cafe', 90_000)],
      [tx('cafe', 100_000)],
      [CAFE],
      '2026-12',
    )
    expect(status).toMatchObject({
      spentVnd: 100_000,
      limitVnd: 90_000,
      remainingVnd: -10_000,
      state: 'over',
      percent: 112,
    })
    expect(status?.ratio).toBeCloseTo(1.111, 3)
    expect(status?.category?.id).toBe('cafe')
  })

  it('counts only expenses of that category', () => {
    const [status] = budgetStatuses(
      [budget('cafe', 100_000)],
      [tx('cafe', 30_000), tx('cafe', 500_000, { kind: 'income' }), tx('food', 70_000)],
      [CAFE, FOOD],
      '2026-12',
    )
    expect(status?.spentVnd).toBe(30_000)
    expect(status?.state).toBe('ok')
  })

  it('excludes soft-deleted transactions', () => {
    const [status] = budgetStatuses(
      [budget('cafe', 100_000)],
      [tx('cafe', 90_000, { deletedAt: STAMP }), tx('cafe', 10_000)],
      [CAFE],
      '2026-12',
    )
    expect(status?.spentVnd).toBe(10_000)
  })

  it('includes the last day of the month and excludes neighbouring months', () => {
    const [status] = budgetStatuses(
      [budget('cafe', 1_000)],
      [
        tx('cafe', 1, { occurredOn: '2026-11-30' }),
        tx('cafe', 10, { occurredOn: '2026-12-01' }),
        tx('cafe', 100, { occurredOn: '2026-12-31' }),
        tx('cafe', 1_000, { occurredOn: '2027-01-01' }),
      ],
      [CAFE],
      '2026-12',
    )
    expect(status?.spentVnd).toBe(110)
  })

  it('handles a leap-day month end', () => {
    const [status] = budgetStatuses(
      [budget('cafe', 1_000)],
      [tx('cafe', 5, { occurredOn: '2028-02-29' }), tx('cafe', 7, { occurredOn: '2028-03-01' })],
      [CAFE],
      '2028-02',
    )
    expect(status?.spentVnd).toBe(5)
  })

  it('puts the household total first and counts all expenses, budgeted or not', () => {
    const statuses = budgetStatuses(
      [budget('cafe', 100_000), budget(null, 1_000_000)],
      [
        tx('cafe', 50_000),
        tx('food', 450_000),
        tx('gone', 100_000),
        tx('cafe', 9, { kind: 'income' }),
      ],
      [CAFE, FOOD],
      '2026-12',
    )
    expect(statuses.map((s) => s.category?.id ?? null)).toEqual([null, 'cafe'])
    expect(statuses[0]).toMatchObject({ spentVnd: 600_000, limitVnd: 1_000_000, state: 'ok' })
  })

  it('shows a total budget even with no category budgets', () => {
    const statuses = budgetStatuses([budget(null, 500)], [], [CAFE], '2026-12')
    expect(statuses).toHaveLength(1)
    expect(statuses[0]).toMatchObject({
      spentVnd: 0,
      remainingVnd: 500,
      ratio: 0,
      percent: 0,
      state: 'ok',
    })
  })

  it('hides budgets of hidden, deleted, unknown and income categories but still counts their spending in the total', () => {
    const hidden = category('hidden', { hidden: true })
    const removed = category('removed', { deletedAt: STAMP })
    const salary = category('salary', { kind: 'income' })
    const statuses = budgetStatuses(
      [
        budget(null, 1_000),
        budget('hidden', 100),
        budget('removed', 100),
        budget('salary', 100),
        budget('unknown', 100),
      ],
      [tx('hidden', 400), tx('removed', 100)],
      [hidden, removed, salary],
      '2026-12',
    )
    expect(statuses).toHaveLength(1)
    expect(statuses[0]).toMatchObject({ spentVnd: 500, state: 'ok' })
  })

  it('ignores zero, negative and non-finite limits and soft-deleted budgets', () => {
    const statuses = budgetStatuses(
      [
        budget('cafe', 0),
        budget('food', -5),
        budget(null, Number.NaN),
        budget('gone', 100, { deletedAt: STAMP }),
      ],
      [tx('cafe', 10)],
      [CAFE, FOOD, category('gone')],
      '2026-12',
    )
    expect(statuses).toEqual([])
  })

  it('lets the newest budget of a scope win when sync left duplicates', () => {
    const [status] = budgetStatuses(
      [
        budget('cafe', 100, { id: 'old', updatedAt: '2026-12-01T00:00:00.000Z' }),
        budget('cafe', 200, { id: 'new', updatedAt: '2026-12-02T00:00:00.000+00:00' }),
      ],
      [],
      [CAFE],
      '2026-12',
    )
    expect(status?.limitVnd).toBe(200)
    expect(status?.budget.id).toBe('new')
  })

  it('exactly 100% is a warning with nothing left, one dong more is over', () => {
    const at = budgetStatuses([budget('cafe', 90_000)], [tx('cafe', 90_000)], [CAFE], '2026-12')[0]
    expect(at).toMatchObject({ state: 'warning', remainingVnd: 0, percent: 100 })
    const past = budgetStatuses(
      [budget('cafe', 90_000)],
      [tx('cafe', 90_001)],
      [CAFE],
      '2026-12',
    )[0]
    expect(past).toMatchObject({ state: 'over', remainingVnd: -1, percent: 101 })
  })

  it('never shows a percent that disagrees with the state', () => {
    const run = (spent: number): BudgetStatus | undefined =>
      budgetStatuses([budget('cafe', 1_000)], [tx('cafe', spent)], [CAFE], '2026-12')[0]
    expect(run(799)).toMatchObject({ state: 'ok', percent: 79 })
    expect(run(800)).toMatchObject({ state: 'warning', percent: 80 })
    expect(run(1_004)).toMatchObject({ state: 'over', percent: 101 })
  })

  it('copes with huge totals', () => {
    const big = 999_999_999_999
    const [status] = budgetStatuses(
      [budget(null, big)],
      [tx('cafe', big), tx('cafe', big)],
      [CAFE],
      '2026-12',
    )
    expect(status).toMatchObject({ spentVnd: 2 * big, state: 'over', percent: 200 })
  })
})

describe('alerts and sorting', () => {
  const statuses = budgetStatuses(
    [
      budget('cafe', 90_000),
      budget('food', 100_000),
      budget(null, 10_000_000),
      budget('other', 100),
    ],
    [tx('cafe', 100_000), tx('food', 90_000), tx('other', 10)],
    [CAFE, FOOD, category('other')],
    '2026-12',
  )

  it('lists only warning and over, over first then highest ratio', () => {
    const list = alerts(statuses)
    expect(list.map((s) => s.category?.id)).toEqual(['cafe', 'food'])
    expect(list.map((s) => s.state)).toEqual(['over', 'warning'])
  })

  it('returns an empty list when everything is ok', () => {
    expect(alerts(statuses.filter((s) => s.state === 'ok'))).toEqual([])
  })

  it('puts a lower-ratio over budget before a higher-ratio warning', () => {
    const list = alerts(
      budgetStatuses(
        [budget('cafe', 100_000), budget('food', 100_000)],
        [tx('cafe', 101_000), tx('food', 99_000)],
        [CAFE, FOOD],
        '2026-12',
      ),
    )
    expect(list.map((s) => s.category?.id)).toEqual(['cafe', 'food'])
  })

  it('sortBySeverity does not mutate its input', () => {
    const before = statuses.map((s) => s.category?.id)
    sortBySeverity(statuses)
    expect(statuses.map((s) => s.category?.id)).toEqual(before)
  })
})

describe('categoriesWithoutBudget', () => {
  it('lists visible expense categories that have no usable budget', () => {
    const list = categoriesWithoutBudget(
      [budget('cafe', 100), budget('food', 0)],
      [
        CAFE,
        FOOD,
        category('hidden', { hidden: true }),
        category('gone', { deletedAt: STAMP }),
        category('salary', { kind: 'income' }),
      ],
    )
    expect(list.map((c) => c.id)).toEqual(['food'])
  })
})
