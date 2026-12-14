/** Builders shared by the data-layer and store tests. */

import type { IdGenerator } from '../data/ids'
import type {
  Budget,
  Category,
  NewRow,
  RecurringRule,
  SavingsEntry,
  SavingsGoal,
  Transaction,
} from '../data/types'
import type { Clock } from '../domain/dates'

/** A clock the test moves by hand. */
export interface FakeClock {
  clock: Clock
  set: (value: string | number | Date) => void
  advance: (ms: number) => void
}

export function createFakeClock(start: string | number = '2026-12-09T03:00:00.000Z'): FakeClock {
  let now = new Date(start).getTime()
  return {
    clock: () => new Date(now),
    set: (value) => {
      now = new Date(value).getTime()
    },
    advance: (ms) => {
      now += ms
    },
  }
}

/** Ids `00000000-0000-4000-8000-000000000001`, `...02`, ... */
export function createIdSequence(prefix = '00000000-0000-4000-8000-'): IdGenerator {
  let n = 0
  return () => {
    n += 1
    return `${prefix}${String(n).padStart(12, '0')}`
  }
}

export function makeCategory(overrides: Partial<NewRow<Category>> = {}): NewRow<Category> {
  return {
    kind: 'expense',
    name: 'Ăn uống',
    icon: 'utensils',
    color: 1,
    sortOrder: 1,
    hidden: false,
    ...overrides,
  }
}

export function makeTransaction(
  categoryId: string,
  overrides: Partial<NewRow<Transaction>> = {},
): NewRow<Transaction> {
  return {
    kind: 'expense',
    amountVnd: 45_000,
    categoryId,
    occurredOn: '2026-12-09',
    note: 'Cà phê sáng',
    createdBy: null,
    createdAt: '2026-12-09T01:00:00.000Z',
    recurringRuleId: null,
    recurringDate: null,
    ...overrides,
  }
}

export function makeBudget(
  categoryId: string | null,
  overrides: Partial<NewRow<Budget>> = {},
): NewRow<Budget> {
  return { categoryId, limitVnd: 1_000_000, ...overrides }
}

export function makeRule(
  categoryId: string,
  overrides: Partial<NewRow<RecurringRule>> = {},
): NewRow<RecurringRule> {
  return {
    kind: 'expense',
    amountVnd: 8_500_000,
    categoryId,
    note: 'Tiền nhà',
    frequency: 'monthly',
    startOn: '2026-01-01',
    endOn: null,
    active: true,
    createdBy: null,
    ...overrides,
  }
}

export function makeGoal(overrides: Partial<NewRow<SavingsGoal>> = {}): NewRow<SavingsGoal> {
  return {
    name: 'Du lịch',
    icon: 'gift',
    color: 2,
    targetVnd: 10_000_000,
    targetDate: null,
    ...overrides,
  }
}

/** A deposit into `goalId`, or the opening row when `goalId` is null. */
export function makeEntry(
  goalId: string | null,
  overrides: Partial<NewRow<SavingsEntry>> = {},
): NewRow<SavingsEntry> {
  return {
    kind: goalId === null ? 'opening' : 'move',
    goalId,
    amountVnd: 500_000,
    occurredOn: '2026-12-09',
    note: '',
    createdBy: null,
    createdAt: '2026-12-09T01:00:00.000Z',
    ...overrides,
  }
}
