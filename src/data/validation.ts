/**
 * Pure row validators. They mirror the server constraints in supabase/migrations so a row that is
 * accepted locally is never rejected by the database later: amount > 0, note <= 200, name 1..40,
 * icon 1..32, colour 1..10, category kind equal to the row kind, end_on >= start_on.
 */
import { isIsoDate } from '../domain/dates'
import { DataError } from './errors'
import type {
  Budget,
  Category,
  Frequency,
  Kind,
  RecurringRule,
  SavingsEntry,
  SavingsGoal,
  Transaction,
} from './types'

export const MAX_NOTE_LENGTH = 200
export const MAX_CATEGORY_NAME_LENGTH = 40
export const MAX_ICON_LENGTH = 32
export const COLOR_SLOTS = 10
const FREQUENCIES: readonly Frequency[] = ['weekly', 'monthly', 'yearly']

export function isKind(value: unknown): value is Kind {
  return value === 'expense' || value === 'income'
}

export function checkAmount(value: unknown, field = 'amountVnd'): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new DataError('invalid_amount', { field })
  }
}

export function checkNote(note: unknown): void {
  if (typeof note !== 'string') throw new DataError('invalid_row', { field: 'note' })
  if (note.length > MAX_NOTE_LENGTH) throw new DataError('note_too_long', { field: 'note' })
}

export function checkDate(value: unknown, field: string): void {
  if (typeof value !== 'string' || !isIsoDate(value)) throw new DataError('invalid_date', { field })
}

export function checkKind(value: unknown): void {
  if (!isKind(value)) throw new DataError('invalid_kind', { field: 'kind' })
}

/** A category a new or moved row points at: it must exist, be live, and match the row kind. */
export function checkCategoryRef(category: Category | undefined, kind: Kind): void {
  if (!category || category.deletedAt !== null) {
    throw new DataError('category_missing', { field: 'categoryId' })
  }
  if (category.kind !== kind) throw new DataError('category_kind_mismatch', { field: 'categoryId' })
}

/** The name, icon and colour shared by categories and savings goals. */
function checkAppearance(row: Pick<Category, 'name' | 'icon' | 'color'>): void {
  const length = row.name.trim().length
  if (length < 1 || length > MAX_CATEGORY_NAME_LENGTH) {
    throw new DataError('invalid_name', { field: 'name' })
  }
  if (row.icon.length < 1 || row.icon.length > MAX_ICON_LENGTH) {
    throw new DataError('invalid_icon', { field: 'icon' })
  }
  if (!Number.isInteger(row.color) || row.color < 1 || row.color > COLOR_SLOTS) {
    throw new DataError('invalid_color', { field: 'color' })
  }
}

export function validateCategory(row: Category): void {
  checkKind(row.kind)
  checkAppearance(row)
  if (!Number.isInteger(row.sortOrder)) throw new DataError('invalid_row', { field: 'sortOrder' })
}

export function validateTransaction(row: Transaction): void {
  checkKind(row.kind)
  checkAmount(row.amountVnd)
  checkNote(row.note)
  checkDate(row.occurredOn, 'occurredOn')
  const hasRule = row.recurringRuleId !== null
  if (hasRule !== (row.recurringDate !== null)) {
    throw new DataError('invalid_recurrence', { field: 'recurringDate' })
  }
  if (row.recurringDate !== null) checkDate(row.recurringDate, 'recurringDate')
}

export function validateBudget(row: Budget): void {
  checkAmount(row.limitVnd, 'limitVnd')
}

export function validateRule(row: RecurringRule): void {
  checkKind(row.kind)
  checkAmount(row.amountVnd)
  checkNote(row.note)
  if (!FREQUENCIES.includes(row.frequency)) {
    throw new DataError('invalid_frequency', { field: 'frequency' })
  }
  checkDate(row.startOn, 'startOn')
  if (row.generateFrom) checkDate(row.generateFrom, 'startOn')
  if (row.endOn === null) return
  checkDate(row.endOn, 'endOn')
  if (row.endOn < row.startOn) throw new DataError('invalid_range', { field: 'endOn' })
}

export function validateSavingsGoal(row: SavingsGoal): void {
  checkAppearance(row)
  checkAmount(row.targetVnd, 'targetVnd')
  if (row.targetDate !== null) checkDate(row.targetDate, 'targetDate')
}

export function validateSavingsEntry(row: SavingsEntry): void {
  checkNote(row.note)
  checkDate(row.occurredOn, 'occurredOn')
  const isWhole = Number.isSafeInteger(row.amountVnd)
  if (row.kind === 'opening') {
    if (row.goalId !== null) throw new DataError('invalid_row', { field: 'goalId' })
    if (!isWhole || row.amountVnd < 0) {
      throw new DataError('invalid_opening', { field: 'amountVnd' })
    }
    return
  }
  if (row.kind !== 'move') throw new DataError('invalid_kind', { field: 'kind' })
  if (row.goalId === null) throw new DataError('goal_missing', { field: 'goalId' })
  if (!isWhole || row.amountVnd === 0) throw new DataError('invalid_amount', { field: 'amountVnd' })
}
