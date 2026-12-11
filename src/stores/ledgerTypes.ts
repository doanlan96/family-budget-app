import type { IdGenerator } from '../data/ids'
import type { LedgerStorage } from '../data/storage'
import type { Frequency, IsoDate, Kind, SavingsGoal, Uuid } from '../data/types'
import type { Clock } from '../domain/dates'

/** What the add and edit screens send: ids, stamps and the author are filled in by the store. */
export interface TransactionInput {
  kind: Kind
  amountVnd: number
  categoryId: Uuid
  occurredOn: IsoDate
  note: string
}

/** Create when `id` is missing or unknown, update when it matches a live category. */
export interface CategoryInput {
  id?: Uuid
  kind: Kind
  name: string
  icon: string
  /** Colour slot 1..10. */
  color: number
  /** Defaults to the end of the list for new categories. */
  sortOrder?: number
  hidden?: boolean
}

/** Create when `id` is missing or unknown, update when it matches a live rule. */
export interface RuleInput {
  id?: Uuid
  kind: Kind
  amountVnd: number
  categoryId: Uuid
  note: string
  frequency: Frequency
  startOn: IsoDate
  endOn: IsoDate | null
  /** Omit to keep what the rule has. */
  generateFrom?: IsoDate | null
  active?: boolean
}

/** Everything is optional: production calls `init()` bare, tests inject a `MemoryRepository`. */
export interface LedgerInitOptions {
  /** Use this repository instead of `openLedgerRepository()`. The caller keeps ownership. */
  repository?: LedgerStorage
  /** Only meaningful with `repository`. Defaults to true. */
  persistent?: boolean
  clock?: Clock
  newId?: IdGenerator
}

/** Create when `id` is missing or unknown, update when it matches a live savings goal. */
export interface GoalInput {
  id?: Uuid
  name: string
  icon: string
  /** Colour slot 1..10. */
  color: number
  targetVnd: number
  /** Omit to keep what the goal has; `null` clears it. */
  targetDate?: IsoDate | null
}

/** A live goal with what it holds. */
export type SavingsGoalView = SavingsGoal & {
  balanceVnd: number
  /** `balanceVnd / targetVnd`, clamped to 0..1. */
  progress: number
}
