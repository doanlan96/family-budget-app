import { compareTransactions } from '../data/sorting'
import type { IsoDate, Transaction } from '../data/types'

export interface DayGroup {
  date: IsoDate
  /** Newest entered first. */
  transactions: Transaction[]
  incomeVnd: number
  expenseVnd: number
  /** income minus expense */
  netVnd: number
}

export interface MonthSummary {
  incomeVnd: number
  expenseVnd: number
  /** income minus expense; negative when the month is overspent */
  balanceVnd: number
  /** Newest day first. Days without transactions are not listed. */
  days: DayGroup[]
}

/**
 * Totals and per-day groups of already-loaded transactions (soft-deleted rows are skipped, so
 * the result is right even if the caller passes `includeDeleted` data). Input order does not
 * matter. Sums are plain numbers: the amount cap (see `MAX_AMOUNT_VND`) keeps them far below 2^53.
 */
export function summarizeMonth(transactions: readonly Transaction[]): MonthSummary {
  const byDate = new Map<IsoDate, Transaction[]>()
  for (const row of transactions) {
    if (row.deletedAt !== null) continue
    const group = byDate.get(row.occurredOn)
    if (group) group.push(row)
    else byDate.set(row.occurredOn, [row])
  }

  const days: DayGroup[] = [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, rows]) => {
      rows.sort(compareTransactions)
      const incomeVnd = sumKind(rows, 'income')
      const expenseVnd = sumKind(rows, 'expense')
      return { date, transactions: rows, incomeVnd, expenseVnd, netVnd: incomeVnd - expenseVnd }
    })

  const incomeVnd = days.reduce((total, day) => total + day.incomeVnd, 0)
  const expenseVnd = days.reduce((total, day) => total + day.expenseVnd, 0)
  return { incomeVnd, expenseVnd, balanceVnd: incomeVnd - expenseVnd, days }
}

function sumKind(rows: readonly Transaction[], kind: Transaction['kind']): number {
  return rows.reduce((total, row) => (row.kind === kind ? total + row.amountVnd : total), 0)
}
