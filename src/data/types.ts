/**
 * The data contract of Sổ Nhà. Everything above this file (stores, screens) and everything
 * below it (IndexedDB now, sync with Supabase in phase 2) is written against these types.
 * Design: docs/DATA-LAYER.md.
 *
 * Local-first: the UI only ever reads and writes the LOCAL store. The sync engine (phase 2) moves
 * rows between the local store and Supabase in the background. A feature never talks to Supabase.
 *
 * Rows use camelCase here; `src/data/remote/mapping.ts` (phase 2) converts to the snake_case rows
 * in `src/types/database.ts`.
 */

export type Uuid = string
/** 'YYYY-MM-DD' in the user's local calendar (Asia/Ho_Chi_Minh in practice). */
export type IsoDate = string
/** 'YYYY-MM' */
export type YearMonth = string
/** ISO-8601 timestamp, UTC. */
export type IsoTimestamp = string

export type Kind = 'expense' | 'income'
export type Frequency = 'weekly' | 'monthly' | 'yearly'

/** Fields every synced row has. */
export interface SyncMeta {
  /** Set by the local store on every write; the server's stamp replaces it on pull. */
  updatedAt: IsoTimestamp
  /** Soft delete. Deleted rows stay in the store so the delete can sync; reads hide them. */
  deletedAt: IsoTimestamp | null
}

export type SavingsEntryKind = 'opening' | 'move'

export interface Category extends SyncMeta {
  id: Uuid
  kind: Kind
  name: string
  /** Icon key from the icon set (see design prototype js/icons.js). */
  icon: string
  /** Colour slot 1..10, the design token --cat-N. */
  color: number
  sortOrder: number
  hidden: boolean
}

export interface Transaction extends SyncMeta {
  id: Uuid
  kind: Kind
  /** Whole dong, always > 0. The sign comes from `kind`. */
  amountVnd: number
  categoryId: Uuid
  occurredOn: IsoDate
  /** At most 200 characters. */
  note: string
  /**
   * Who entered it. `null` means "the owner of this device, before login": the sync engine
   * fills in the real user id when it first pushes the row.
   */
  createdBy: Uuid | null
  createdAt: IsoTimestamp
  /** Set when a recurring rule generated this row; (rule, date) is unique. */
  recurringRuleId: Uuid | null
  recurringDate: IsoDate | null
}

export interface Budget extends SyncMeta {
  id: Uuid
  /** `null` = the household total limit. */
  categoryId: Uuid | null
  limitVnd: number
}

export interface RecurringRule extends SyncMeta {
  id: Uuid
  kind: Kind
  amountVnd: number
  categoryId: Uuid
  note: string
  frequency: Frequency
  startOn: IsoDate
  endOn: IsoDate | null
  /** Nothing is generated before this date (set when a schedule is changed). */
  generateFrom?: IsoDate | null
  active: boolean
  createdBy: Uuid | null
}

/** A fund that earmarks part of the total saved (docs/SAVINGS.md). */
export interface SavingsGoal extends SyncMeta {
  id: Uuid
  name: string
  /** Icon key from the icon set. */
  icon: string
  /** Colour slot 1..10, the design token --cat-N. */
  color: number
  /** Whole dong, always > 0. */
  targetVnd: number
  targetDate: IsoDate | null
}

/**
 * `opening`: money held before the ledger started (`goalId` null, amount >= 0). `move`: money put
 * into (positive) or taken out of (negative) a goal; it never creates a transaction.
 */
export interface SavingsEntry extends SyncMeta {
  id: Uuid
  kind: SavingsEntryKind
  goalId: Uuid | null
  amountVnd: number
  occurredOn: IsoDate
  /** At most 200 characters. */
  note: string
  /** `null` = the owner of this device, before login (see `Transaction.createdBy`). */
  createdBy: Uuid | null
  createdAt: IsoTimestamp
  /**
   * When the person last set these values. Unlike `updatedAt` it is not replaced by the server's
   * push time, so it says which of two opening amounts is newer.
   */
  editedAt?: IsoTimestamp
}

export type TableName =
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'recurring_rules'
  | 'savings_goals'
  | 'savings_entries'

export interface RowOf {
  categories: Category
  transactions: Transaction
  budgets: Budget
  recurring_rules: RecurringRule
  savings_goals: SavingsGoal
  savings_entries: SavingsEntry
}

/** What a caller passes to create a row: ids and sync fields are filled in by the store. */
export type NewRow<T extends SyncMeta & { id: Uuid }> = Omit<
  T,
  'id' | 'updatedAt' | 'deletedAt'
> & {
  /** Optional: callers that need a known id (generated recurring items, tests) may supply one. */
  id?: Uuid
}

export interface DateRange {
  /** inclusive */
  from: IsoDate
  /** inclusive */
  to: IsoDate
}

export interface ChangeEvent {
  table: TableName
  ids: Uuid[]
  /** 'local' for the user's own writes, 'remote' for rows applied by the sync engine. */
  origin: 'local' | 'remote'
}

/**
 * The only thing screens and stores use to read and write data. Implementations: IndexedDB
 * (production), in memory (tests). Reads hide soft-deleted rows unless `includeDeleted`.
 * Writes are atomic per call, stamp `updatedAt` from the clock, and mark the row dirty for sync.
 */
export interface LedgerRepository {
  listCategories(opts?: { includeDeleted?: boolean }): Promise<Category[]>
  /** Sorted by occurredOn desc, then createdAt desc, then id. */
  listTransactions(range: DateRange, opts?: { includeDeleted?: boolean }): Promise<Transaction[]>
  getTransaction(id: Uuid): Promise<Transaction | null>
  listBudgets(): Promise<Budget[]>
  listRecurringRules(opts?: { includeDeleted?: boolean }): Promise<RecurringRule[]>
  /** Sorted by target date (none last), then name, then id. */
  listSavingsGoals(opts?: { includeDeleted?: boolean }): Promise<SavingsGoal[]>
  /** Opening and move rows, newest first: occurredOn desc, then createdAt desc, then id. */
  listSavingsEntries(opts?: { includeDeleted?: boolean }): Promise<SavingsEntry[]>

  createCategory(input: NewRow<Category>): Promise<Category>
  updateCategory(id: Uuid, patch: Partial<Omit<Category, 'id' | 'kind'>>): Promise<Category>
  createTransaction(input: NewRow<Transaction>): Promise<Transaction>
  updateTransaction(
    id: Uuid,
    patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>,
  ): Promise<Transaction>
  createBudget(input: NewRow<Budget>): Promise<Budget>
  updateBudget(id: Uuid, patch: Partial<Omit<Budget, 'id'>>): Promise<Budget>
  createRecurringRule(input: NewRow<RecurringRule>): Promise<RecurringRule>
  updateRecurringRule(id: Uuid, patch: Partial<Omit<RecurringRule, 'id'>>): Promise<RecurringRule>
  createSavingsGoal(input: NewRow<SavingsGoal>): Promise<SavingsGoal>
  updateSavingsGoal(id: Uuid, patch: Partial<Omit<SavingsGoal, 'id'>>): Promise<SavingsGoal>
  /**
   * A move needs a live goal. No local write (create, update, `remove`, `restore`) may push a
   * goal's balance below zero; rows applied by sync are not checked.
   */
  createSavingsEntry(input: NewRow<SavingsEntry>): Promise<SavingsEntry>
  /** `kind`, `goalId` and `createdBy` are immutable. */
  updateSavingsEntry(
    id: Uuid,
    patch: Partial<Pick<SavingsEntry, 'amountVnd' | 'occurredOn' | 'note'>>,
  ): Promise<SavingsEntry>

  /** Soft delete (sets deletedAt). Deleting twice is a no-op. */
  remove(table: TableName, id: Uuid): Promise<void>
  /** Undo a soft delete (the "Hoàn tác" toast). */
  restore(table: TableName, id: Uuid): Promise<void>

  /**
   * Insert a generated recurring occurrence unless (recurringRuleId, recurringDate) already
   * exists (deleted or not). Returns the new row, or null when it already existed.
   */
  createRecurringOccurrence(input: NewRow<Transaction>): Promise<Transaction | null>

  /** Calls the listener after every committed write, local or remote. Returns the unsubscribe. */
  subscribe(listener: (event: ChangeEvent) => void): () => void
}

/** A local row waiting to be pushed. */
export interface PendingChange<T extends TableName = TableName> {
  table: T
  row: RowOf[T]
  /** The user undid a delete on this phone: only then may a push clear `deletedAt` on the server. */
  isRestore?: boolean
  /** An undo with no edit behind it: push `deletedAt: null` and nothing else. */
  isRestoreOnly?: boolean
  /** A generated recurring item nobody touched here: it must never overwrite the server's copy. */
  isUntouchedOccurrence?: boolean
}

/** Which (user, household) the local data belongs to, and whether onboarding finished. */
export interface SyncBinding {
  userId: Uuid
  householdId: Uuid
  isDone: boolean
}

/**
 * What the sync engine needs from the local store (phase 2). Defined now so the local store is
 * built for it: every write marks the row dirty; `applyRemote` never loses a newer local edit.
 */
export interface SyncPort {
  /** Dirty rows (including soft-deleted ones), oldest first. */
  pendingChanges(): Promise<PendingChange[]>
  /** After a successful push: clear the dirty flag unless the row changed again meanwhile. */
  markPushed(table: TableName, id: Uuid, pushedUpdatedAt: IsoTimestamp): Promise<void>
  /**
   * Apply rows pulled from the server. The server is authoritative for clean rows (phone clocks are
   * never compared with it); a row that is still dirty locally is kept (it will be pushed next).
   * A clean row with the same instant is left alone. Emits a `remote` ChangeEvent.
   */
  applyRemote<T extends TableName>(table: T, rows: RowOf[T][]): Promise<void>
  getCursor(table: TableName): Promise<IsoTimestamp | null>
  setCursor(table: TableName, cursor: IsoTimestamp): Promise<void>
  /** Stored with the data, so both survive or vanish together. `null` before the first login. */
  getBinding(): Promise<SyncBinding | null>
  setBinding(binding: SyncBinding): Promise<void>
  /** Rewrites `createdBy: null` to the real user id once the user logs in. */
  adoptLocalAuthor(userId: Uuid): Promise<void>
  /**
   * Phase 2 (additive). Hard-deletes a local row without marking anything dirty and emits a
   * `remote` ChangeEvent. For a local duplicate the server already has (recurring occurrence
   * created by the other phone first, local seed category replaced by the server's). No-op when
   * the row is absent.
   */
  discardLocal(table: TableName, id: Uuid): Promise<void>
  /**
   * Phase 6 (additive). Like `discardLocal` followed by `applyRemote` of the server's row, but in
   * ONE transaction and only while the local row is still as `snapshot` saw it. Resolves `false`
   * and changes nothing when the row was edited or deleted since.
   */
  replaceUnchanged<T extends TableName>(
    table: T,
    snapshot: { id: Uuid; updatedAt: IsoTimestamp },
    row: RowOf[T],
  ): Promise<boolean>
  /**
   * Phase 2 (additive). Points every transaction, budget and recurring rule (soft-deleted ones
   * included) that references category `fromId` at `toId`, marks them dirty and bumps their
   * `updatedAt`, in one atomic write. Idempotent: a second call finds nothing to rewrite. The
   * category rows themselves are not touched.
   */
  remapCategory(fromId: Uuid, toId: Uuid): Promise<void>
}
