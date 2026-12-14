import { compareTimestamps } from './timestamps'
import type {
  Budget,
  Category,
  RecurringRule,
  SavingsEntry,
  SavingsGoal,
  Transaction,
} from './types'

function compareText(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

/** occurredOn desc, then createdAt desc, then id: stable and the same everywhere. */
export function compareTransactions(a: Transaction, b: Transaction): number {
  return (
    compareText(b.occurredOn, a.occurredOn) ||
    compareTimestamps(b.createdAt, a.createdAt) ||
    compareText(a.id, b.id)
  )
}

/** Expense before income, then `sortOrder`, then name, then id. */
export function compareCategories(a: Category, b: Category): number {
  const kindOrder = Number(a.kind === 'income') - Number(b.kind === 'income')
  return (
    kindOrder || a.sortOrder - b.sortOrder || compareText(a.name, b.name) || compareText(a.id, b.id)
  )
}

/** The household total first, then by category id (stable; the UI sorts by category order). */
export function compareBudgets(a: Budget, b: Budget): number {
  const total = Number(b.categoryId === null) - Number(a.categoryId === null)
  return total || compareText(a.categoryId ?? '', b.categoryId ?? '') || compareText(a.id, b.id)
}

/** startOn asc, then id. */
export function compareRules(a: RecurringRule, b: RecurringRule): number {
  return compareText(a.startOn, b.startOn) || compareText(a.id, b.id)
}

/** Soonest target date first (none last), then name, then id. */
export function compareSavingsGoals(a: SavingsGoal, b: SavingsGoal): number {
  const undated = Number(a.targetDate === null) - Number(b.targetDate === null)
  return (
    undated ||
    compareText(a.targetDate ?? '', b.targetDate ?? '') ||
    a.name.localeCompare(b.name, 'vi') ||
    compareText(a.id, b.id)
  )
}

/** Same order as transactions: occurredOn desc, then createdAt desc, then id. */
export function compareSavingsEntries(a: SavingsEntry, b: SavingsEntry): number {
  return (
    compareText(b.occurredOn, a.occurredOn) ||
    compareTimestamps(b.createdAt, a.createdAt) ||
    compareText(a.id, b.id)
  )
}
