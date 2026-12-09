/**
 * In-memory repository: the fallback when IndexedDB is unavailable, the phase-1 UI work store and
 * the test double. Same semantics as IndexedDB because both are `LedgerCore` over a `Backend`.
 *
 * A write works on a staging overlay that is merged into the tables only when the work
 * completes, so a failed write leaves nothing behind.
 */
import { type Backend, type BackendTx, type DirtyRec, type Rec, TABLES } from './backend'
import { LedgerCore, type LedgerCoreOptions } from './ledgerCore'
import type { DateRange, IsoDate, TableName, Uuid } from './types'

type TableMap<T extends TableName> = Map<Uuid, Rec<T>>

type Tables = { [T in TableName]: TableMap<T> }

function createTables(): Tables {
  return {
    categories: new Map(),
    transactions: new Map(),
    budgets: new Map(),
    recurring_rules: new Map(),
  }
}

/** Copies on the way in and out so callers can never mutate stored records. */
function copy<R extends object>(rec: R): R {
  return { ...rec }
}

class MemoryBackend implements Backend {
  private tables = createTables()
  private meta = new Map<string, string>()

  async run<R>(mode: 'read' | 'write', work: (tx: BackendTx) => Promise<R>): Promise<R> {
    const staged = createTables()
    const stagedMeta = new Map<string, string>()
    const result = await work(this.createTx(staged, stagedMeta))
    if (mode === 'write') this.commit(staged, stagedMeta)
    return result
  }

  close(): void {}

  private commit(staged: Tables, stagedMeta: Map<string, string>): void {
    for (const table of TABLES) {
      for (const [id, rec] of staged[table]) {
        // Table-wise assignment keeps the per-table record type.
        ;(this.tables[table] as Map<Uuid, typeof rec>).set(id, rec)
      }
    }
    for (const [key, value] of stagedMeta) this.meta.set(key, value)
  }

  private createTx(staged: Tables, stagedMeta: Map<string, string>): BackendTx {
    const merged = <T extends TableName>(table: T): Rec<T>[] => {
      const view = new Map<Uuid, Rec<T>>(this.tables[table] as TableMap<T>)
      for (const [id, rec] of staged[table] as TableMap<T>) view.set(id, rec)
      return [...view.values()]
    }
    return {
      get: async (table, id) => {
        const rec = (staged[table].get(id) ?? this.tables[table].get(id)) as
          | Rec<typeof table>
          | undefined
        return rec ? copy(rec) : undefined
      },
      getAll: async (table) => merged(table).map(copy),
      transactionsBetween: async (range: DateRange) =>
        merged('transactions')
          .filter((rec) => rec.occurredOn >= range.from && rec.occurredOn <= range.to)
          .map(copy),
      findOccurrence: async (ruleId: Uuid, date: IsoDate) => {
        const found = merged('transactions').find(
          (rec) => rec.recurringRuleId === ruleId && rec.recurringDate === date,
        )
        return found ? copy(found) : undefined
      },
      dirty: async () => {
        const out: DirtyRec[] = []
        for (const table of TABLES) {
          for (const rec of merged(table)) if (rec._dirty === 1) out.push({ table, rec: copy(rec) })
        }
        return out
      },
      put: async (table, rec) => {
        ;(staged[table] as Map<Uuid, typeof rec>).set(rec.id, copy(rec))
      },
      getMeta: async (key) => stagedMeta.get(key) ?? this.meta.get(key),
      setMeta: async (key, value) => {
        stagedMeta.set(key, value)
      },
    }
  }
}

export class MemoryRepository extends LedgerCore {
  constructor(options: LedgerCoreOptions = {}) {
    super(new MemoryBackend(), options)
  }
}
