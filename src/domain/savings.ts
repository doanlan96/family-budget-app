/**
 * Savings maths (docs/SAVINGS.md): pure functions, no Vue, no IO. Soft-deleted rows are skipped,
 * so callers may pass `includeDeleted` data. Sums are plain numbers, like `summary.ts`.
 */
import { compareTimestamps } from '../data/timestamps'
import type { IsoDate, SavingsEntry, Transaction, Uuid, YearMonth } from '../data/types'
import { monthOf, monthRange } from './dates'
import { monthsBetween } from './reports'

/** How many month-end totals the trend shows at most. */
export const MAX_TREND_MONTHS = 24

/** The opening amount in force: how much there was, and since when the ledger counts. */
export type OpeningBalance = {
  amountVnd: number
  date: IsoDate
}

export type SavingsMonth = {
  month: YearMonth
  totalVnd: number
}

export type SavingsInput = {
  transactions: readonly Transaction[]
  opening: OpeningBalance | null
  today: IsoDate
}

function isLater(entry: SavingsEntry, other: SavingsEntry): boolean {
  const order = compareTimestamps(
    entry.editedAt ?? entry.updatedAt,
    other.editedAt ?? other.updatedAt,
  )
  return order > 0 || (order === 0 && entry.id > other.id)
}

/** Of the live `opening` rows, the one set last (`editedAt`; ties: the greatest id). */
export function effectiveOpening(entries: readonly SavingsEntry[]): SavingsEntry | null {
  let best: SavingsEntry | null = null
  for (const entry of entries) {
    if (entry.kind !== 'opening' || entry.deletedAt !== null) continue
    if (best === null || isLater(entry, best)) best = entry
  }
  return best
}

/** Balance per goal: the sum of its live moves. Goals without moves are not listed. */
export function goalBalances(entries: readonly SavingsEntry[]): Map<Uuid, number> {
  const balances = new Map<Uuid, number>()
  for (const entry of entries) {
    if (entry.kind !== 'move' || entry.goalId === null || entry.deletedAt !== null) continue
    balances.set(entry.goalId, (balances.get(entry.goalId) ?? 0) + entry.amountVnd)
  }
  return balances
}

/** Share of the target reached, clamped to 0..1. */
export function goalProgress(balanceVnd: number, targetVnd: number): number {
  if (targetVnd <= 0) return 0
  return Math.min(1, Math.max(0, balanceVnd / targetVnd))
}

/** `[date, income positive / expense negative]` of live rows from the opening date to today. */
function countedAmounts({ transactions, opening, today }: SavingsInput): [IsoDate, number][] {
  const from = opening?.date ?? ''
  return transactions
    .filter((t) => t.deletedAt === null && t.occurredOn >= from && t.occurredOn <= today)
    .map((t) => [t.occurredOn, t.kind === 'income' ? t.amountVnd : -t.amountVnd])
}

/** Opening amount + (income - expense) from the opening date to today, both inclusive. */
export function totalSaved(input: SavingsInput): number {
  return countedAmounts(input).reduce(
    (sum, [, amount]) => sum + amount,
    input.opening?.amountVnd ?? 0,
  )
}

/**
 * The total at the end of each month (today for the current one), oldest first, from the month of
 * the opening (without one: of the first transaction) to the current month. The latest
 * `MAX_TREND_MONTHS` only. Empty when there is neither an opening nor a transaction.
 */
export function savingsByMonth(input: SavingsInput): SavingsMonth[] {
  const amounts = countedAmounts(input).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const startDate = input.opening?.date ?? amounts[0]?.[0]
  if (startDate === undefined) return []
  const current = monthOf(input.today)
  // An opening dated in the future still shows today's total.
  const [first = current] = [monthOf(startDate), current].sort()
  let total = input.opening?.amountVnd ?? 0
  let next = 0
  const months = monthsBetween(first, current).map((month) => {
    const { to } = monthRange(month)
    for (let row = amounts[next]; row && row[0] <= to; row = amounts[next]) {
      total += row[1]
      next += 1
    }
    return { month, totalVnd: total }
  })
  return months.slice(-MAX_TREND_MONTHS)
}
