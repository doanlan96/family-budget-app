import { describe, expect, it } from 'vitest'
import type { SavingsEntry, Transaction } from '../data/types'
import { addMonths } from './dates'
import {
  effectiveOpening,
  goalBalances,
  goalProgress,
  MAX_TREND_MONTHS,
  savingsByMonth,
  totalSaved,
} from './savings'

function tx(kind: 'income' | 'expense', amountVnd: number, occurredOn: string): Transaction {
  return {
    id: `${kind}-${occurredOn}-${amountVnd}`,
    kind,
    amountVnd,
    categoryId: 'c',
    occurredOn,
    note: '',
    createdBy: null,
    createdAt: `${occurredOn}T00:00:00.000Z`,
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: `${occurredOn}T00:00:00.000Z`,
    deletedAt: null,
  }
}

function entry(overrides: Partial<SavingsEntry> = {}): SavingsEntry {
  return {
    id: 'e1',
    kind: 'move',
    goalId: 'g1',
    amountVnd: 100,
    occurredOn: '2026-12-01',
    note: '',
    createdBy: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

const opening = (overrides: Partial<SavingsEntry>): SavingsEntry =>
  entry({ kind: 'opening', goalId: null, ...overrides })

describe('effectiveOpening', () => {
  it('takes the live row with the latest updatedAt, whatever the offset format', () => {
    const rows = [
      opening({ id: 'a', updatedAt: '2026-12-01T03:00:00.000Z' }),
      opening({ id: 'b', updatedAt: '2026-12-01T09:00:00+07:00' }),
      opening({
        id: 'c',
        updatedAt: '2026-12-05T00:00:00.000Z',
        deletedAt: '2026-12-05T00:00:00.000Z',
      }),
      entry({ id: 'm', updatedAt: '2026-12-09T00:00:00.000Z' }),
    ]
    expect(effectiveOpening(rows)?.id).toBe('a')
  })

  it('breaks a tie by id, in either order', () => {
    const rows = [opening({ id: 'b' }), opening({ id: 'a' })]
    expect(effectiveOpening(rows)?.id).toBe('b')
    expect(effectiveOpening([...rows].reverse())?.id).toBe('b')
  })

  it('is null without a live opening', () => {
    expect(effectiveOpening([entry()])).toBeNull()
  })
})

describe('goal balances and progress', () => {
  it('sums live moves per goal, withdrawals included', () => {
    const balances = goalBalances([
      entry({ id: '1', amountVnd: 500 }),
      entry({ id: '2', amountVnd: -200 }),
      entry({ id: '3', amountVnd: 999, deletedAt: '2026-12-02T00:00:00.000Z' }),
      entry({ id: '4', goalId: 'g2', amountVnd: 50 }),
      opening({ id: '5', amountVnd: 1000 }),
    ])
    expect([...balances]).toEqual([
      ['g1', 300],
      ['g2', 50],
    ])
  })

  it('clamps progress to 0..1', () => {
    expect(goalProgress(250, 1000)).toBe(0.25)
    expect(goalProgress(2000, 1000)).toBe(1)
    expect(goalProgress(-5, 1000)).toBe(0)
    expect(goalProgress(5, 0)).toBe(0)
  })
})

describe('totalSaved', () => {
  const transactions = [
    tx('income', 1000, '2026-10-31'),
    tx('income', 500, '2026-11-01'),
    tx('expense', 200, '2026-12-09'),
    tx('income', 7000, '2026-12-10'),
    { ...tx('income', 9000, '2026-12-01'), deletedAt: '2026-12-02T00:00:00.000Z' },
  ]

  it('adds the opening to the live rows from its date to today, both inclusive', () => {
    const total = totalSaved({
      transactions,
      opening: { amountVnd: 10_000, date: '2026-11-01' },
      today: '2026-12-09',
    })
    expect(total).toBe(10_000 + 500 - 200)
  })

  it('counts everything up to today without an opening', () => {
    expect(totalSaved({ transactions, opening: null, today: '2026-12-09' })).toBe(1300)
  })
})

describe('savingsByMonth', () => {
  it('is empty with neither an opening nor a transaction', () => {
    expect(savingsByMonth({ transactions: [], opening: null, today: '2026-12-09' })).toEqual([])
  })

  it('gives running month-end totals from the opening month, quiet months included', () => {
    const months = savingsByMonth({
      transactions: [
        tx('income', 999, '2026-09-30'),
        tx('income', 300, '2026-10-20'),
        tx('expense', 100, '2026-12-01'),
        tx('income', 5000, '2026-12-31'),
      ],
      opening: { amountVnd: 1000, date: '2026-10-15' },
      today: '2026-12-09',
    })
    expect(months).toEqual([
      { month: '2026-10', totalVnd: 1300 },
      { month: '2026-11', totalVnd: 1300 },
      { month: '2026-12', totalVnd: 1200 },
    ])
  })

  it('starts at the first transaction without an opening', () => {
    const months = savingsByMonth({
      transactions: [tx('expense', 100, '2026-11-02'), tx('income', 400, '2026-12-02')],
      opening: null,
      today: '2026-12-09',
    })
    expect(months).toEqual([
      { month: '2026-11', totalVnd: -100 },
      { month: '2026-12', totalVnd: 300 },
    ])
  })

  it('keeps the latest 24 months but still sums what came before', () => {
    const months = savingsByMonth({
      transactions: [tx('income', 100, '2023-01-05')],
      opening: null,
      today: '2026-12-09',
    })
    expect(months).toHaveLength(MAX_TREND_MONTHS)
    expect(months[0]).toEqual({ month: addMonths('2026-12', -23), totalVnd: 100 })
    expect(months.at(-1)).toEqual({ month: '2026-12', totalVnd: 100 })
  })

  it('shows the current month for an opening dated in the future', () => {
    const months = savingsByMonth({
      transactions: [],
      opening: { amountVnd: 10, date: '2027-02-01' },
      today: '2026-12-09',
    })
    expect(months).toEqual([{ month: '2026-12', totalVnd: 10 }])
  })
})
