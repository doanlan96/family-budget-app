/**
 * The storage seam under `LedgerCore`. A backend only stores and fetches records; every rule
 * (validation, stamping, soft delete, last-write-wins) lives once in `LedgerCore`, so the memory
 * and IndexedDB repositories cannot drift apart.
 */
import type { DateRange, IsoDate, RowOf, TableName, Uuid } from './types'

export const TABLES = [
  'categories',
  'transactions',
  'budgets',
  'recurring_rules',
  // Parents before children: also the tie-break order of `pendingChanges`.
  'savings_goals',
  'savings_entries',
] as const satisfies readonly TableName[]

/**
 * Sync flags kept on the stored record only. `_dirty` is 0/1 because IndexedDB cannot index
 * booleans. `_restored`: the user undid a delete and it has not been pushed. `_generated`: a
 * recurring item nobody has changed. `_noEdit`: a delete (or its undo) of a row that held no
 * unpushed edit, so its values are only a copy of the server's. All vanish on any plain `toRec`
 * (push, pull, user edit), except that `LedgerCore.save` carries `_restored` over.
 */
export interface SyncFlags {
  _dirty: 0 | 1
  _restored?: 1
  _generated?: 1
  _noEdit?: 1
}

export type Rec<T extends TableName = TableName> = RowOf[T] & SyncFlags

export interface DirtyRec {
  table: TableName
  rec: Rec
}

/** One atomic unit of work: everything done through it commits together or not at all. */
export interface BackendTx {
  get<T extends TableName>(table: T, id: Uuid): Promise<Rec<T> | undefined>
  getAll<T extends TableName>(table: T): Promise<Rec<T>[]>
  /** Both ends inclusive; unsorted, includes soft-deleted rows. */
  transactionsBetween(range: DateRange): Promise<Rec<'transactions'>[]>
  findOccurrence(ruleId: Uuid, date: IsoDate): Promise<Rec<'transactions'> | undefined>
  dirty(): Promise<DirtyRec[]>
  put<T extends TableName>(table: T, rec: Rec<T>): Promise<void>
  /** Hard delete. Only the sync engine uses it (discarding a local duplicate). No-op when absent. */
  delete(table: TableName, id: Uuid): Promise<void>
  getMeta(key: string): Promise<string | undefined>
  setMeta(key: string, value: string): Promise<void>
}

export interface Backend {
  /**
   * Runs `work` in one transaction. If it throws, nothing it wrote is kept. `work` must only await
   * calls on the `BackendTx` (an IndexedDB transaction closes when the event loop goes idle).
   */
  run<R>(mode: 'read' | 'write', work: (tx: BackendTx) => Promise<R>): Promise<R>
  close(): void
}

export function toRec<T extends TableName>(row: RowOf[T], dirty: 0 | 1): Rec<T> {
  return { ...row, _dirty: dirty }
}

/** Strips the sync flags: they are never exposed on domain rows. */
export function toRow<T extends TableName>(rec: Rec<T>): RowOf[T] {
  const { _dirty, _restored, _generated, _noEdit, ...row } = rec
  return row as unknown as RowOf[T]
}
