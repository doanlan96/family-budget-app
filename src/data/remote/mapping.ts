/**
 * snake_case server rows <-> camelCase local rows, plus the explicit column lists. The sync client
 * never uses `select('*')` (docs/DATABASE.md, "Notes for the sync client": `invites` forbids it and
 * explicit lists keep us honest about what we read).
 */
import type {
  BudgetRow,
  CategoryRow,
  RecurringRuleRow,
  SavingsEntryRow,
  SavingsGoalRow,
  TransactionRow,
} from '../../types/database'
import type {
  Budget,
  Category,
  RecurringRule,
  RowOf,
  SavingsEntry,
  SavingsGoal,
  TableName,
  Transaction,
} from '../types'
import { RemoteError, type RemoteScope, type RowUpdate } from './types'

export const TABLE_COLUMNS: Record<TableName, string> = {
  categories:
    'id,household_id,kind,name,icon,color,sort_order,hidden,created_at,updated_at,deleted_at',
  transactions:
    'id,household_id,kind,amount_vnd,category_id,occurred_on,note,created_by,created_at,updated_at,deleted_at,recurring_rule_id,recurring_date',
  budgets: 'id,household_id,category_id,limit_vnd,created_at,updated_at,deleted_at',
  recurring_rules:
    'id,household_id,kind,amount_vnd,category_id,note,frequency,start_on,end_on,generate_from,active,created_by,created_at,updated_at,deleted_at',
  savings_goals:
    'id,household_id,name,icon,color,target_vnd,target_date,created_at,updated_at,deleted_at',
  savings_entries:
    'id,household_id,kind,goal_id,amount_vnd,occurred_on,note,created_by,created_at,updated_at,edited_at,deleted_at',
}

export const INVITE_COLUMNS = 'id,household_id,created_by,created_at,expires_at,used_by,used_at'

type Payload = Record<string, unknown>

function asNumber(value: unknown): number {
  return typeof value === 'number' ? value : Number(value)
}

function assertShape(raw: unknown): asserts raw is Payload {
  const hasShape =
    typeof raw === 'object' &&
    raw !== null &&
    typeof (raw as Payload).id === 'string' &&
    typeof (raw as Payload).updated_at === 'string'
  if (!hasShape) throw new RemoteError('fatal', 'unknown', { cause: new Error('bad row shape') })
}

function categoryFromRemote(row: CategoryRow): Category {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    icon: row.icon,
    color: asNumber(row.color),
    sortOrder: asNumber(row.sort_order),
    hidden: row.hidden,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function transactionFromRemote(row: TransactionRow): Transaction {
  return {
    id: row.id,
    kind: row.kind,
    amountVnd: asNumber(row.amount_vnd),
    categoryId: row.category_id,
    occurredOn: row.occurred_on,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    recurringRuleId: row.recurring_rule_id,
    recurringDate: row.recurring_date,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function budgetFromRemote(row: BudgetRow): Budget {
  return {
    id: row.id,
    categoryId: row.category_id,
    limitVnd: asNumber(row.limit_vnd),
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function ruleFromRemote(row: RecurringRuleRow): RecurringRule {
  return {
    id: row.id,
    kind: row.kind,
    amountVnd: asNumber(row.amount_vnd),
    categoryId: row.category_id,
    note: row.note,
    frequency: row.frequency,
    startOn: row.start_on,
    endOn: row.end_on,
    generateFrom: row.generate_from,
    active: row.active,
    createdBy: row.created_by,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function goalFromRemote(row: SavingsGoalRow): SavingsGoal {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: asNumber(row.color),
    targetVnd: asNumber(row.target_vnd),
    targetDate: row.target_date,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function entryFromRemote(row: SavingsEntryRow): SavingsEntry {
  return {
    id: row.id,
    kind: row.kind,
    goalId: row.goal_id,
    amountVnd: asNumber(row.amount_vnd),
    occurredOn: row.occurred_on,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    editedAt: row.edited_at,
    deletedAt: row.deleted_at,
  }
}

/** Server row (untrusted JSON) -> local row. Throws a fatal `RemoteError` on a malformed row. */
export function fromRemote<T extends TableName>(table: T, raw: unknown): RowOf[T] {
  assertShape(raw)
  switch (table) {
    case 'categories':
      return categoryFromRemote(raw as unknown as CategoryRow) as RowOf[T]
    case 'transactions':
      return transactionFromRemote(raw as unknown as TransactionRow) as RowOf[T]
    case 'budgets':
      return budgetFromRemote(raw as unknown as BudgetRow) as RowOf[T]
    case 'recurring_rules':
      return ruleFromRemote(raw as unknown as RecurringRuleRow) as RowOf[T]
    case 'savings_goals':
      return goalFromRemote(raw as unknown as SavingsGoalRow) as RowOf[T]
    default:
      return entryFromRemote(raw as unknown as SavingsEntryRow) as RowOf[T]
  }
}

/** Older than any edit a person made: a generated item must never beat one. */
const NEVER_EDITED = new Date(0).toISOString()

/**
 * Columns for an INSERT of a row this client authored. `created_by` is always the signed-in user
 * (the insert policy demands it; a local `null` means "before login"). `updated_at` is never sent:
 * the server stamps it.
 */
export function toInsert<T extends TableName>(
  table: T,
  row: RowOf[T],
  scope: RemoteScope,
): Payload {
  const base = {
    id: row.id,
    household_id: scope.householdId,
    deleted_at: row.deletedAt,
    // A dirty row's `updatedAt` is when this phone made the edit.
    edited_at: (row as RowUpdate<T>).isUntouched ? NEVER_EDITED : row.updatedAt,
  }
  switch (table) {
    case 'categories': {
      const c = row as Category
      return {
        ...base,
        kind: c.kind,
        name: c.name,
        icon: c.icon,
        color: c.color,
        sort_order: c.sortOrder,
        hidden: c.hidden,
      }
    }
    case 'transactions': {
      const t = row as Transaction
      return {
        ...base,
        kind: t.kind,
        amount_vnd: t.amountVnd,
        category_id: t.categoryId,
        occurred_on: t.occurredOn,
        note: t.note,
        created_by: scope.userId,
        created_at: t.createdAt,
        recurring_rule_id: t.recurringRuleId,
        recurring_date: t.recurringDate,
      }
    }
    case 'budgets': {
      const b = row as Budget
      return { ...base, category_id: b.categoryId, limit_vnd: b.limitVnd }
    }
    case 'savings_goals': {
      const g = row as SavingsGoal
      return {
        ...base,
        name: g.name,
        icon: g.icon,
        color: g.color,
        target_vnd: g.targetVnd,
        target_date: g.targetDate,
      }
    }
    case 'savings_entries': {
      const e = row as SavingsEntry
      return {
        ...base,
        // Not `updatedAt`: signing in restamps rows made before it, which must not look newer.
        edited_at: e.editedAt ?? e.updatedAt,
        kind: e.kind,
        goal_id: e.goalId,
        amount_vnd: e.amountVnd,
        occurred_on: e.occurredOn,
        note: e.note,
        created_by: scope.userId,
        created_at: e.createdAt,
      }
    }
    default: {
      const r = row as RecurringRule
      return {
        ...base,
        kind: r.kind,
        amount_vnd: r.amountVnd,
        category_id: r.categoryId,
        note: r.note,
        frequency: r.frequency,
        start_on: r.startOn,
        end_on: r.endOn,
        generate_from: r.generateFrom ?? null,
        active: r.active,
        created_by: scope.userId,
      }
    }
  }
}

/**
 * Columns for an UPDATE of an existing row. Immutable columns are left out on purpose:
 * `id`, `household_id`, `created_by`, a category's `kind`, a transaction's recurring columns, a
 * savings entry's `kind` and `goal_id`.
 * Sending any of them would be rejected by the database (and `created_by` could never match when
 * the row was authored by the spouse).
 *
 * `edited_at` lets the server ignore an edit older than the one it already has.
 *
 * `deleted_at` is sent to delete, or to undo a delete the user made on this phone. A live row
 * pushed for any other reason leaves it out, so it cannot revive what the other phone deleted.
 */
export function toUpdate<T extends TableName>(table: T, row: RowUpdate<T>): Payload {
  // No `edited_at` either: the server keeps its own values and only revives the row.
  if (row.isRestoreOnly) return { deleted_at: null }
  const isDeletionSent = row.deletedAt !== null || row.isRestore === true
  const payload = { ...updateColumns(table, row), edited_at: row.updatedAt }
  return isDeletionSent ? { ...payload, deleted_at: row.deletedAt } : payload
}

function updateColumns<T extends TableName>(table: T, row: RowOf[T]): Payload {
  switch (table) {
    case 'categories': {
      const c = row as Category
      return {
        name: c.name,
        icon: c.icon,
        color: c.color,
        sort_order: c.sortOrder,
        hidden: c.hidden,
      }
    }
    case 'transactions': {
      const t = row as Transaction
      return {
        kind: t.kind,
        amount_vnd: t.amountVnd,
        category_id: t.categoryId,
        occurred_on: t.occurredOn,
        note: t.note,
      }
    }
    case 'budgets': {
      const b = row as Budget
      return { category_id: b.categoryId, limit_vnd: b.limitVnd }
    }
    case 'savings_goals': {
      const g = row as SavingsGoal
      return {
        name: g.name,
        icon: g.icon,
        color: g.color,
        target_vnd: g.targetVnd,
        target_date: g.targetDate,
      }
    }
    case 'savings_entries': {
      const e = row as SavingsEntry
      return { amount_vnd: e.amountVnd, occurred_on: e.occurredOn, note: e.note }
    }
    default: {
      const r = row as RecurringRule
      return {
        kind: r.kind,
        amount_vnd: r.amountVnd,
        category_id: r.categoryId,
        note: r.note,
        frequency: r.frequency,
        start_on: r.startOn,
        end_on: r.endOn,
        // Left out when this phone has never heard of the field, so it cannot erase it.
        ...(r.generateFrom === undefined ? {} : { generate_from: r.generateFrom }),
        active: r.active,
      }
    }
  }
}
