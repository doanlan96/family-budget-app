import { describe, expect, it } from 'vitest'
import type { Category, Kind, Transaction } from '@/data/types'
import {
  categoryTotals,
  monthlyTotals,
  monthsBetween,
  periodTotals,
  reportRange,
  shiftMonth,
  splitPercent,
  trend,
} from './reports'

const NOW = '2026-12-09T00:00:00.000Z'

function cat(id: string, name: string, over: Partial<Category> = {}): Category {
  return {
    id,
    kind: 'expense',
    name,
    icon: 'food',
    color: 1,
    sortOrder: 0,
    hidden: false,
    updatedAt: NOW,
    deletedAt: null,
    ...over,
  }
}

let seq = 0
function tx(
  categoryId: string,
  amountVnd: number,
  occurredOn = '2026-12-01',
  kind: Kind = 'expense',
  over: Partial<Transaction> = {},
): Transaction {
  seq++
  return {
    id: `t${seq}`,
    kind,
    amountVnd,
    categoryId,
    occurredOn,
    note: '',
    createdBy: null,
    createdAt: NOW,
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: NOW,
    deletedAt: null,
    ...over,
  }
}

describe('splitPercent', () => {
  it('sums to exactly 100 (largest remainder)', () => {
    const p = splitPercent([1n, 1n, 1n])
    expect(p.reduce((a, b) => a + b, 0)).toBe(100)
    expect(p).toEqual([34, 33, 33])
  })
  it('handles zero and empty', () => {
    expect(splitPercent([])).toEqual([])
    expect(splitPercent([0n, 0n])).toEqual([0, 0])
  })
  it('never rounds the biggest share up past its neighbours unfairly', () => {
    expect(splitPercent([505n, 495n])).toEqual([51, 49])
  })
})

describe('categoryTotals', () => {
  const food = cat('food', 'Ăn uống', { color: 1, sortOrder: 1 })
  const rent = cat('rent', 'Tiền nhà', { color: 2, sortOrder: 2 })

  it('returns an empty result for empty input', () => {
    expect(categoryTotals([], [food], 'expense')).toEqual({
      kind: 'expense',
      totalVnd: 0,
      slices: [],
    })
  })

  it('handles a single transaction as one 100% slice', () => {
    const r = categoryTotals([tx('food', 50_000)], [food, rent], 'expense')
    expect(r.totalVnd).toBe(50_000)
    expect(r.slices).toHaveLength(1)
    expect(r.slices[0]).toMatchObject({ key: 'food', name: 'Ăn uống', sharePct: 100, color: 1 })
  })

  it('treats one category with many transactions as 100%', () => {
    const r = categoryTotals([tx('food', 10), tx('food', 20), tx('food', 30)], [food], 'expense')
    expect(r.slices).toEqual([expect.objectContaining({ amountVnd: 60, sharePct: 100 })])
  })

  it('filters by kind, ignores soft-deleted and invalid amounts', () => {
    const r = categoryTotals(
      [
        tx('food', 100),
        tx('food', 900, '2026-12-01', 'income'),
        tx('food', 500, '2026-12-01', 'expense', { deletedAt: NOW }),
        tx('food', 0),
        tx('food', Number.NaN),
      ],
      [food],
      'expense',
    )
    expect(r.totalVnd).toBe(100)
  })

  it('applies an optional date range', () => {
    const r = categoryTotals(
      [tx('food', 100, '2026-11-30'), tx('food', 50, '2026-12-01')],
      [food],
      'expense',
      {
        range: { from: '2026-12-01', to: '2026-12-31' },
      },
    )
    expect(r.totalVnd).toBe(50)
  })

  it('sorts descending and breaks ties by sortOrder, then name', () => {
    const a = cat('a', 'B', { sortOrder: 2 })
    const b = cat('b', 'A', { sortOrder: 2 })
    const c = cat('c', 'C', { sortOrder: 1 })
    const r = categoryTotals(
      [tx('a', 10), tx('b', 10), tx('c', 10), tx('food', 30)],
      [a, b, c, food],
      'expense',
    )
    expect(r.slices.map((s) => s.key)).toEqual(['food', 'c', 'b', 'a'])
  })

  it('keeps shares summing to 100 with awkward splits', () => {
    const cats = ['a', 'b', 'c'].map((id) => cat(id, id))
    const r = categoryTotals([tx('a', 1), tx('b', 1), tx('c', 1)], cats, 'expense')
    expect(r.slices.map((s) => s.sharePct).reduce((x, y) => x + y, 0)).toBe(100)
  })

  it('counts soft-deleted and hidden categories under their own name', () => {
    const old = cat('old', 'Cũ', { deletedAt: NOW, hidden: true })
    const r = categoryTotals([tx('old', 70), tx('food', 30)], [food, old], 'expense')
    expect(r.slices.map((s) => [s.name, s.sharePct])).toEqual([
      ['Cũ', 70],
      ['Ăn uống', 30],
    ])
  })

  it('files a missing category under "Không rõ"', () => {
    const r = categoryTotals([tx('ghost', 5)], [], 'expense')
    expect(r.slices[0]).toMatchObject({ key: 'unknown', name: 'Không rõ', color: 10 })
  })

  describe('"Khác" bucket', () => {
    const cats = Array.from({ length: 9 }, (_, i) =>
      cat(`c${i}`, `Nhóm ${i}`, { color: (i % 10) + 1 }),
    )
    const txs = cats.map((c, i) => tx(c.id, (9 - i) * 1000))

    it('merges everything past maxSlices (default 6) and puts it last', () => {
      const r = categoryTotals(txs, cats, 'expense')
      expect(r.slices).toHaveLength(7)
      const other = r.slices[6]
      expect(other).toMatchObject({ key: 'other', name: 'Khác', isOther: true, categoryCount: 3 })
      expect(other?.amountVnd).toBe(3000 + 2000 + 1000)
      expect(r.slices.reduce((s, x) => s + x.sharePct, 0)).toBe(100)
      expect(r.slices.reduce((s, x) => s + x.amountVnd, 0)).toBe(r.totalVnd)
    })

    it('is configurable', () => {
      const r = categoryTotals(txs, cats, 'expense', { maxSlices: 2 })
      expect(r.slices.map((s) => s.key)).toEqual(['c0', 'c1', 'other'])
    })

    it('does not make a one-item "Khác": exactly maxSlices + 1 categories stay separate', () => {
      const r = categoryTotals(txs.slice(0, 7), cats, 'expense')
      expect(r.slices).toHaveLength(7)
      expect(r.slices.some((s) => s.isOther)).toBe(false)
    })

    it('keeps "Khác" last even when it is the biggest', () => {
      const many = Array.from({ length: 10 }, (_, i) => cat(`m${i}`, `M${i}`))
      const r = categoryTotals(
        many.map((c) => tx(c.id, 10)),
        many,
        'expense',
        { maxSlices: 1 },
      )
      expect(r.slices.at(-1)?.isOther).toBe(true)
      expect(r.slices.at(-1)?.sharePct).toBe(90)
    })
  })

  it('stays exact near Number.MAX_SAFE_INTEGER', () => {
    const big = Number.MAX_SAFE_INTEGER
    const half = Math.floor(big / 2)
    const r = categoryTotals([tx('food', half), tx('rent', half)], [food, rent], 'expense')
    expect(r.slices.map((s) => s.sharePct)).toEqual([50, 50])
    const one = categoryTotals([tx('food', big)], [food], 'expense')
    expect(one.totalVnd).toBe(big)
    expect(one.slices[0]?.sharePct).toBe(100)
  })
})

describe('monthlyTotals', () => {
  const months = ['2026-11', '2026-12', '2027-01']

  it('includes zero months and keeps the given order', () => {
    const r = monthlyTotals([], months)
    expect(r.map((m) => m.month)).toEqual(months)
    expect(r.every((m) => m.incomeVnd === 0 && m.expenseVnd === 0 && m.netVnd === 0)).toBe(true)
  })

  it('splits income and expense across a year boundary', () => {
    const r = monthlyTotals(
      [
        tx('x', 100, '2026-12-31'),
        tx('x', 1000, '2026-12-15', 'income'),
        tx('x', 40, '2027-01-01'),
        tx('x', 5, '2025-12-31'),
        tx('x', 7, '2026-12-02', 'expense', { deletedAt: NOW }),
      ],
      months,
    )
    expect(r[0]).toMatchObject({ incomeVnd: 0, expenseVnd: 0, count: 0 })
    expect(r[1]).toMatchObject({ incomeVnd: 1000, expenseVnd: 100, netVnd: 900, count: 2 })
    expect(r[2]).toMatchObject({ incomeVnd: 0, expenseVnd: 40, netVnd: -40, count: 1 })
  })

  it('handles a single transaction and huge amounts', () => {
    const r = monthlyTotals([tx('x', Number.MAX_SAFE_INTEGER, '2026-12-01', 'income')], ['2026-12'])
    expect(r[0]?.incomeVnd).toBe(Number.MAX_SAFE_INTEGER)
    expect(r[0]?.netVnd).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('trend', () => {
  const monthly = monthlyTotals(
    [
      tx('x', 300, '2026-10-01', 'income'),
      tx('x', 100, '2026-10-02'),
      tx('x', 50, '2026-11-02'),
      tx('x', 400, '2026-12-02'),
    ],
    ['2026-10', '2026-11', '2026-12'],
  )

  it('builds a net series with min, max and average', () => {
    const t = trend(monthly)
    expect(t.points.map((p) => p.value)).toEqual([200, -50, -400])
    expect(t).toMatchObject({
      min: -400,
      max: 200,
      minMonth: '2026-12',
      maxMonth: '2026-10',
      average: -83,
    })
  })

  it('supports expense and income', () => {
    expect(trend(monthly, 'expense').points.map((p) => p.value)).toEqual([100, 50, 400])
    expect(trend(monthly, 'income').max).toBe(300)
  })

  it('handles empty and single-point input', () => {
    expect(trend([])).toMatchObject({ points: [], min: 0, max: 0, minMonth: null, average: 0 })
    const one = trend(monthly.slice(0, 1), 'expense')
    expect(one).toMatchObject({ min: 100, max: 100, minMonth: '2026-10', maxMonth: '2026-10' })
  })

  it('takes the first month on ties (flat series)', () => {
    const flat = monthlyTotals(
      [tx('x', 5, '2026-10-01'), tx('x', 5, '2026-11-01')],
      ['2026-10', '2026-11'],
    )
    expect(trend(flat, 'expense')).toMatchObject({
      min: 5,
      max: 5,
      minMonth: '2026-10',
      maxMonth: '2026-10',
    })
  })
})

describe('periodTotals', () => {
  it('sums everything or a range, ignoring deleted rows', () => {
    const list = [
      tx('x', 10, '2026-12-01'),
      tx('x', 90, '2026-12-02', 'income'),
      tx('x', 1, '2026-11-30'),
      tx('x', 5, '2026-12-03', 'expense', { deletedAt: NOW }),
    ]
    expect(periodTotals(list)).toEqual({ incomeVnd: 90, expenseVnd: 11, netVnd: 79, count: 3 })
    expect(periodTotals(list, { from: '2026-12-01', to: '2026-12-31' })).toEqual({
      incomeVnd: 90,
      expenseVnd: 10,
      netVnd: 80,
      count: 2,
    })
    expect(periodTotals([])).toEqual({ incomeVnd: 0, expenseVnd: 0, netVnd: 0, count: 0 })
  })
})

describe('reportRange', () => {
  it('this-month and last-month', () => {
    expect(reportRange('this-month', '2026-12-09')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      months: ['2026-12'],
    })
    expect(reportRange('last-month', '2026-12-09')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      months: ['2026-11'],
    })
  })

  it('last-month crosses the year boundary, February in leap and common years', () => {
    expect(reportRange('last-month', '2027-01-15')).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(reportRange('this-month', '2028-02-10').to).toBe('2028-02-29')
    expect(reportRange('this-month', '2027-02-10').to).toBe('2027-02-28')
    expect(reportRange('this-month', '2100-02-10').to).toBe('2100-02-28')
    expect(reportRange('this-month', '2000-02-10').to).toBe('2000-02-29')
  })

  it('last-3-months and last-6-months include the current month and span years', () => {
    const r3 = reportRange('last-3-months', '2027-01-20')
    expect(r3.months).toEqual(['2026-11', '2026-12', '2027-01'])
    expect(r3).toMatchObject({ from: '2026-11-01', to: '2027-01-31' })
    const r6 = reportRange('last-6-months', '2026-12-09')
    expect(r6.months).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
  })

  it('this-year runs from January to the current month', () => {
    const r = reportRange('this-year', '2026-03-31')
    expect(r).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
      months: ['2026-01', '2026-02', '2026-03'],
    })
  })

  it('reads a Date with its local getters', () => {
    expect(reportRange('this-month', new Date(2026, 11, 31, 23, 59)).months).toEqual(['2026-12'])
    expect(reportRange('this-month', new Date(2026, 0, 1, 0, 0)).months).toEqual(['2026-01'])
  })
})

describe('month helpers', () => {
  it('shiftMonth walks across years in both directions', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-06', -18)).toBe('2024-12')
  })
  it('monthsBetween is inclusive and empty when reversed', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ])
    expect(monthsBetween('2026-12', '2026-11')).toEqual([])
  })
})
