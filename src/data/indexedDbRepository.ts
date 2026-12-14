/**
 * IndexedDB repository (production). One object store per table (key `id`) plus `meta` for the
 * sync cursors, the last stamp and the seeded flag. The `_dirty` flag is stored on the record
 * (0/1, indexable) but stripped before a row leaves the repository.
 *
 * Schema versions (add a step per change, never edit an old one):
 *   1  categories, transactions, budgets, recurring_rules, meta. Indexes: updatedAt and _dirty on
 *      every table, occurredOn and [recurringRuleId, recurringDate] on transactions.
 *   2  savings_goals, savings_entries, with the same two indexes.
 */
import { type IDBPDatabase, type IDBPTransaction, openDB } from 'idb'
import { type Backend, type BackendTx, type DirtyRec, type Rec, TABLES } from './backend'
import { LedgerCore, type LedgerCoreOptions } from './ledgerCore'
import type { ChangeEvent, DateRange, IsoDate, TableName, Uuid } from './types'

export const DB_NAME = 'so-nha-ledger'
export const DB_VERSION = 2
/** Frozen: the stores of version 1. Later tables get their own upgrade step. */
const V1_TABLES = ['categories', 'transactions', 'budgets', 'recurring_rules'] as const
const V2_TABLES = ['savings_goals', 'savings_entries'] as const
const META_STORE = 'meta'
const ALL_STORES = [...TABLES, META_STORE]

type AnyDb = IDBPDatabase<unknown>
/** Typed as readwrite; a 'read' run simply never calls `put`. */
type AnyTx = IDBPTransaction<unknown, string[], 'readwrite'>

function createRowStore(db: AnyDb, table: TableName): void {
  const store = db.createObjectStore(table, { keyPath: 'id' })
  store.createIndex('updatedAt', 'updatedAt')
  store.createIndex('_dirty', '_dirty')
}

function upgrade(
  db: AnyDb,
  oldVersion: number,
  _newVersion: number | null,
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
): void {
  if (oldVersion < 1) {
    for (const table of V1_TABLES) createRowStore(db, table)
    tx.objectStore('transactions').createIndex('occurredOn', 'occurredOn')
    // Rows with a null rule or date are not indexed (null is not a valid key): exactly "where set".
    tx.objectStore('transactions').createIndex('rule_date', ['recurringRuleId', 'recurringDate'])
    db.createObjectStore(META_STORE)
  }
  if (oldVersion < 2) {
    for (const table of V2_TABLES) createRowStore(db, table)
  }
}

function createTx(tx: AnyTx): BackendTx {
  return {
    get: async (table, id) =>
      (await tx.objectStore(table).get(id)) as Rec<typeof table> | undefined,
    getAll: async (table) => (await tx.objectStore(table).getAll()) as Rec<typeof table>[],
    transactionsBetween: async (range: DateRange) =>
      (await tx
        .objectStore('transactions')
        .index('occurredOn')
        .getAll(IDBKeyRange.bound(range.from, range.to))) as Rec<'transactions'>[],
    findOccurrence: async (ruleId: Uuid, date: IsoDate) =>
      (await tx.objectStore('transactions').index('rule_date').get([ruleId, date])) as
        | Rec<'transactions'>
        | undefined,
    dirty: async () => {
      const out: DirtyRec[] = []
      for (const table of TABLES) {
        const recs = (await tx.objectStore(table).index('_dirty').getAll(1)) as Rec[]
        for (const rec of recs) out.push({ table, rec })
      }
      return out
    },
    put: async (table, rec) => {
      await tx.objectStore(table).put(rec)
    },
    delete: async (table, id) => {
      await tx.objectStore(table).delete(id)
    },
    getMeta: async (key) => (await tx.objectStore(META_STORE).get(key)) as string | undefined,
    setMeta: async (key, value) => {
      await tx.objectStore(META_STORE).put(value, key)
    },
  }
}

class IndexedDbBackend implements Backend {
  constructor(private readonly db: AnyDb) {}

  async run<R>(mode: 'read' | 'write', work: (tx: BackendTx) => Promise<R>): Promise<R> {
    const tx = this.db.transaction(
      ALL_STORES,
      mode === 'write' ? 'readwrite' : 'readonly',
    ) as unknown as AnyTx
    try {
      const result = await work(createTx(tx))
      await tx.done
      return result
    } catch (error) {
      try {
        tx.abort()
      } catch {
        // Already finished or aborted by the browser.
      }
      await tx.done.catch(() => undefined)
      throw error
    }
  }

  close(): void {
    this.db.close()
  }
}

export interface IndexedDbRepositoryOptions extends LedgerCoreOptions {
  dbName?: string
  /** Relay changes to other tabs of the same database (BroadcastChannel). Default true. */
  isBroadcastEnabled?: boolean
}

export class IndexedDbRepository extends LedgerCore {
  private channel: BroadcastChannel | null = null

  private constructor(backend: IndexedDbBackend, options: LedgerCoreOptions) {
    super(backend, options)
  }

  /** Opens (and upgrades) the database. Rejects when storage is unavailable or blocked. */
  static async open(options: IndexedDbRepositoryOptions = {}): Promise<IndexedDbRepository> {
    const name = options.dbName ?? DB_NAME
    const db = (await openDB(name, DB_VERSION, { upgrade })) as AnyDb
    // Another tab upgrading the schema must not be blocked by this connection.
    db.addEventListener('versionchange', () => db.close())
    const repository = new IndexedDbRepository(new IndexedDbBackend(db), options)
    if (options.isBroadcastEnabled !== false) repository.listen(name)
    return repository
  }

  override close(): void {
    this.channel?.close()
    this.channel = null
    super.close()
  }

  protected override afterCommit(events: ChangeEvent[]): void {
    for (const event of events) this.channel?.postMessage(event)
  }

  private listen(dbName: string): void {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(`${dbName}:changes`)
    channel.onmessage = (message: MessageEvent<ChangeEvent>) => {
      // Written by another tab: for this tab that is a remote change.
      this.emit({ ...message.data, origin: 'remote' })
    }
    this.channel = channel
  }
}
