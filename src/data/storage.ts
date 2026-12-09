/**
 * What the app gets back from `openLedgerRepository()`: the repository contract plus the sync
 * port, and two operations that are not part of the contract but belong to a concrete store.
 */
import type { Category, LedgerRepository, NewRow, SyncPort } from './types'

export interface LedgerStorage extends LedgerRepository, SyncPort {
  /**
   * First-run seeding, atomic and idempotent: inside ONE transaction it checks a persistent
   * `seeded` flag and the table, and inserts only when both say "never seeded, empty". Safe when
   * `init()` runs twice or in two tabs. Resolves `true` when it inserted.
   */
  seedDefaultCategories(categories: NewRow<Category>[]): Promise<boolean>
  /** Releases the connection and listeners. */
  close(): void
}

export type FallbackReason = 'unavailable' | 'open_failed' | 'timeout'

export interface OpenedLedger {
  repository: LedgerStorage
  /** `false` when data lives in memory only (Safari private mode, blocked storage): tell the user. */
  persistent: boolean
  /** Why it is not persistent, for diagnostics. */
  fallbackReason: FallbackReason | null
}
