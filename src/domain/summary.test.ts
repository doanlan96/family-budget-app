import { describe, expect, it } from 'vitest'
import type { Transaction } from '../data/types'
import { MAX_AMOUNT_VND } from './money'
import { summarizeMonth } from './summary'

let counter = 0

function tx(overrides: Partial<Transaction>): Transaction {
  counter += 1
  return {
    id: `t${String(counter).padStart(3, '0')}`,
    kind: 'expense',
    amountVnd: 1000,
    categoryId: 'c',
    occurredOn: '2026-12-09',
    note: '',
    createdBy: null,
    createdAt: '2026-12-09T01:00:00.000Z',
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: '2026-12-09T01:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

describe('summarizeMonth', () => {
  it('handles an empty month', () => {
    expect(summarizeMonth([])).toEqual({ incomeVnd: 0, expenseVnd: 0, balanceVnd: 0, days: [] })
  })

  it('totals income, expense and balance, and groups days newest first', () => {
    const summary = summarizeMonth([
      tx({ amountVnd: 45_000, occurredOn: '2026-12-09' }),
      tx({ amountVnd: 25_000_000, kind: 'income', occurredOn: '2026-12-05' }),
      tx({ amountVnd: 85_000, occurredOn: '2026-12-09' }),
      tx({ amountVnd: 60_000, occurredOn: '2026-12-08' }),
    ])
    expect(summary.incomeVnd).toBe(25_000_000)
    expect(summary.expenseVnd).toBe(190_000)
    expect(summary.balanceVnd).toBe(24_810_000)
    expect(summary.days.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-08', '2026-12-05'])
    expect(summary.days[0]).toMatchObject({ expenseVnd: 130_000, incomeVnd: 0, netVnd: -130_000 })
    expect(summary.days[2]).toMatchObject({
      incomeVnd: 25_000_000,
      expenseVnd: 0,
      netVnd: 25_000_000,
    })
  })

  it('computes a per-day net with both kinds', () => {
    const summary = summarizeMonth([tx({ amountVnd: 500, kind: 'income' }), tx({ amountVnd: 200 })])
    expect(summary.days[0]).toMatchObject({ incomeVnd: 500, expenseVnd: 200, netVnd: 300 })
  })

  it('orders within a day by createdAt desc then id, whatever the input order', () => {
    const early = tx({ id: 'b', createdAt: '2026-12-09T01:00:00.000Z' })
    const late = tx({ id: 'a', createdAt: '2026-12-09T05:00:00.000Z' })
    const tieB = tx({ id: 'z', createdAt: '2026-12-09T01:00:00.000Z' })
    const ids = (rows: Transaction[]): string[] =>
      summarizeMonth(rows).days[0]?.transactions.map((t) => t.id) ?? []
    expect(ids([early, late, tieB])).toEqual(['a', 'b', 'z'])
    expect(ids([tieB, late, early])).toEqual(['a', 'b', 'z'])
  })

  it('skips soft deleted rows and does not mutate the input', () => {
    const live = tx({})
    const gone = tx({ deletedAt: '2026-12-09T02:00:00.000Z', amountVnd: 999 })
    const input = [gone, live]
    const summary = summarizeMonth(input)
    expect(summary.expenseVnd).toBe(1000)
    expect(summary.days[0]?.transactions).toEqual([live])
    expect(input).toEqual([gone, live])
  })

  it('keeps month boundary days in their own groups', () => {
    const summary = summarizeMonth([
      tx({ occurredOn: '2026-12-31' }),
      tx({ occurredOn: '2026-12-01' }),
    ])
    expect(summary.days.map((d) => d.date)).toEqual(['2026-12-31', '2026-12-01'])
  })

  it('stays exact with huge amounts across thousands of rows', () => {
    const rows = Array.from({ length: 2000 }, () => tx({ amountVnd: MAX_AMOUNT_VND }))
    const summary = summarizeMonth(rows)
    expect(summary.expenseVnd).toBe(MAX_AMOUNT_VND * 2000)
    expect(Number.isSafeInteger(summary.expenseVnd)).toBe(true)
    expect(summary.balanceVnd).toBe(-MAX_AMOUNT_VND * 2000)
  })
})
