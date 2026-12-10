/**
 * Budget status: how much of each monthly limit has been used. Pure functions over rows that are
 * already loaded; nothing here reads the clock or the store.
 *
 * Decisions (all covered by budget.test.ts):
 * - Spending is the sum of EXPENSE transactions dated inside the month (both ends inclusive, so a
 *   transaction on the last day counts and the first of the next month does not). Soft-deleted
 *   transactions are skipped. Income never counts.
 * - The household total (`categoryId: null`) counts every expense of the month, including
 *   categories without a budget and hidden or deleted categories.
 * - Boundaries: `warning` from 80% used (spent * 5 >= limit * 4, integer math, so 80,000 of
 *   100,000 is a warning and 79,999 is ok); `over` only when spent is MORE than the limit.
 *   Exactly 100% is still `warning` ("used up, not exceeded"): remaining is 0.
 * - A category budget is listed only when its category is a live, visible expense category. A
 *   budget on a hidden category is not shown or alerted (hiding means "I do not want to see
 *   it"), but its spending still counts toward the total. A budget on a deleted or unknown
 *   category, or on an income category, is ignored.
 * - A budget whose limit is not a positive finite number (zero, negative, NaN: bad remote data)
 *   is ignored. "No limit" is the absence of a budget row, never a limit of 0.
 * - If sync left several live budgets for one scope, the most recently updated one wins.
 */
import { compareTimestamps } from '../data/timestamps'
import type { Budget, Category, Transaction, Uuid, YearMonth } from '../data/types'
import { monthRange } from './dates'

/** A budget is a warning from this share of the limit. */
export const WARNING_RATIO = 0.8

export type BudgetState = 'ok' | 'warning' | 'over'

export interface BudgetStatus {
  budget: Budget
  /** `null` for the household total. */
  category: Category | null
  spentVnd: number
  limitVnd: number
  /** limit minus spent; negative when over. */
  remainingVnd: number
  /** spent / limit, NOT capped (1.11 means 111%). */
  ratio: number
  /**
   * Whole percent to display, always consistent with `state`: rounded down for ok and warning
   * (so 79.6% never reads "80%"), rounded up for over (so 100.4% never reads "100%").
   */
  percent: number
  state: BudgetState
}

const STATE_RANK: Record<BudgetState, number> = { over: 0, warning: 1, ok: 2 }

/** How severe a state is: higher is worse. */
export function severityOf(state: BudgetState): number {
  return 2 - STATE_RANK[state]
}

/** The state for `spentVnd` of `limitVnd`. The limit must be a positive finite number. */
export function stateOf(spentVnd: number, limitVnd: number): BudgetState {
  if (spentVnd > limitVnd) return 'over'
  // spent <= limit here, so spent * 5 stays safe for any limit a person can type. Above that
  // size fall back to division.
  const isSafe = limitVnd <= Number.MAX_SAFE_INTEGER / 5
  const isWarning = isSafe ? spentVnd * 5 >= limitVnd * 4 : spentVnd / limitVnd >= WARNING_RATIO
  return isWarning ? 'warning' : 'ok'
}

function percentOf(ratio: number, state: BudgetState): number {
  const percent = ratio * 100
  return state === 'over' ? Math.ceil(percent) : Math.floor(percent)
}

function isUsableLimit(limitVnd: number): boolean {
  return Number.isFinite(limitVnd) && limitVnd > 0
}

/** One live budget per scope: the most recently updated wins. */
function liveBudgetsByScope(budgets: readonly Budget[]): Map<Uuid | null, Budget> {
  const byScope = new Map<Uuid | null, Budget>()
  for (const budget of budgets) {
    if (budget.deletedAt !== null) continue
    const current = byScope.get(budget.categoryId)
    if (!current || compareTimestamps(budget.updatedAt, current.updatedAt) > 0) {
      byScope.set(budget.categoryId, budget)
    }
  }
  for (const [scope, budget] of byScope) {
    if (!isUsableLimit(budget.limitVnd)) byScope.delete(scope)
  }
  return byScope
}

interface MonthSpending {
  totalVnd: number
  byCategory: Map<Uuid, number>
}

function spendingOfMonth(transactions: readonly Transaction[], month: YearMonth): MonthSpending {
  const { from, to } = monthRange(month)
  const byCategory = new Map<Uuid, number>()
  let totalVnd = 0
  for (const row of transactions) {
    if (row.kind !== 'expense' || row.deletedAt !== null) continue
    if (row.occurredOn < from || row.occurredOn > to) continue
    totalVnd += row.amountVnd
    byCategory.set(row.categoryId, (byCategory.get(row.categoryId) ?? 0) + row.amountVnd)
  }
  return { totalVnd, byCategory }
}

function buildStatus(budget: Budget, category: Category | null, spentVnd: number): BudgetStatus {
  const limitVnd = budget.limitVnd
  const ratio = spentVnd / limitVnd
  const state = stateOf(spentVnd, limitVnd)
  return {
    budget,
    category,
    spentVnd,
    limitVnd,
    remainingVnd: limitVnd - spentVnd,
    ratio,
    percent: percentOf(ratio, state),
    state,
  }
}

/**
 * Status of every usable budget for `month`. Order: the household total first (when set), then
 * category budgets in the order of `categories`. `transactions` may contain other months and
 * soft-deleted rows; `categories` should include removed ones only if you want them ignored
 * explicitly (they are: a category with `deletedAt` is skipped).
 */
export function budgetStatuses(
  budgets: readonly Budget[],
  transactions: readonly Transaction[],
  categories: readonly Category[],
  month: YearMonth,
): BudgetStatus[] {
  const byScope = liveBudgetsByScope(budgets)
  const spending = spendingOfMonth(transactions, month)
  const result: BudgetStatus[] = []

  const total = byScope.get(null)
  if (total) result.push(buildStatus(total, null, spending.totalVnd))

  for (const category of categories) {
    const budget = byScope.get(category.id)
    if (!budget) continue
    if (category.kind !== 'expense' || category.hidden || category.deletedAt !== null) continue
    result.push(buildStatus(budget, category, spending.byCategory.get(category.id) ?? 0))
  }
  return result
}

/** Worst first: over, then warning, then ok; within a state the highest ratio first. */
export function compareStatuses(a: BudgetStatus, b: BudgetStatus): number {
  return STATE_RANK[a.state] - STATE_RANK[b.state] || b.ratio - a.ratio
}

/** Statuses sorted worst first (does not mutate the input). Stable for equal ratios. */
export function sortBySeverity(statuses: readonly BudgetStatus[]): BudgetStatus[] {
  return [...statuses].sort(compareStatuses)
}

/** Only the statuses that need attention (warning or over), worst first. */
export function alerts(statuses: readonly BudgetStatus[]): BudgetStatus[] {
  return sortBySeverity(statuses.filter((status) => status.state !== 'ok'))
}

/** Active (not hidden, not deleted) expense categories that have no usable budget. */
export function categoriesWithoutBudget(
  budgets: readonly Budget[],
  categories: readonly Category[],
): Category[] {
  const byScope = liveBudgetsByScope(budgets)
  return categories.filter(
    (c) => c.kind === 'expense' && !c.hidden && c.deletedAt === null && !byScope.has(c.id),
  )
}
