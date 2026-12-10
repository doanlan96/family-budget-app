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
] as const satisfies readonly TableName[]

/** A stored row: the domain row plus the sync flag. The flag is 0/1 because IndexedDB cannot index booleans. */
export type Rec<T extends TableName = TableName> = RowOf[T] & { _dirty: 0 | 1 }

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

/** Strips the sync flag: it is never exposed on domain rows. */
export function toRow<T extends TableName>(rec: Rec<T>): RowOf[T] {
  const { _dirty, ...row } = rec
  return row as unknown as RowOf[T]
}
