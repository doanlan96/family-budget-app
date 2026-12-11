/**
 * All repository and sync semantics, written once against the `Backend` seam. `MemoryRepository`
 * and `IndexedDbRepository` are this class plus a backend.
 *
 * Writes are serialised in-process and atomic per call (one backend transaction). Every write
 * stamps `updatedAt` from the clock, strictly increasing within the store even when the clock
 * repeats (the last stamp is persisted in the `meta` store), marks the row dirty, and publishes a
 * `ChangeEvent` after the commit.
 */
import { type Clock, systemClock } from '../domain/dates'
import { goalBalances } from '../domain/savings'
import { type Backend, type BackendTx, type Rec, TABLES, toRec, toRow } from './backend'
import { DataError, toDataError } from './errors'
import { type IdGenerator, newUuid, occurrenceId } from './ids'
import {
  compareBudgets,
  compareCategories,
  compareRules,
  compareSavingsEntries,
  compareSavingsGoals,
  compareTransactions,
} from './sorting'
import type { LedgerStorage } from './storage'
import { compareTimestamps, timestampMs } from './timestamps'
import type {
  Budget,
  Category,
  ChangeEvent,
  DateRange,
  IsoTimestamp,
  NewRow,
  PendingChange,
  RecurringRule,
  RowOf,
  SavingsEntry,
  SavingsGoal,
  SyncBinding,
  TableName,
  Transaction,
  Uuid,
} from './types'
import {
  checkCategoryRef,
  validateBudget,
  validateCategory,
  validateRule,
  validateSavingsEntry,
  validateSavingsGoal,
  validateTransaction,
} from './validation'

export interface LedgerCoreOptions {
  clock?: Clock
  newId?: IdGenerator
}

type ChangeListener = (event: ChangeEvent) => void

interface WriteContext {
  tx: BackendTx
  events: ChangeEvent[]
  /** `after`: the row's current stamp, so an edit is always newer than what the person saw. */
  stamp: (after?: IsoTimestamp) => IsoTimestamp
}

const LAST_STAMP_KEY = 'lastStamp'
const SEEDED_KEY = 'seeded'
const BINDING_KEY = 'binding'

/** Fields a caller may change through `update*`. Ids, sync fields and immutable columns are not here. */
const CATEGORY_PATCH_KEYS: readonly (keyof Category)[] = [
  'name',
  'icon',
  'color',
  'sortOrder',
  'hidden',
]
const TRANSACTION_PATCH_KEYS: readonly (keyof Transaction)[] = [
  'kind',
  'amountVnd',
  'categoryId',
  'occurredOn',
  'note',
]
const BUDGET_PATCH_KEYS: readonly (keyof Budget)[] = ['categoryId', 'limitVnd']
const RULE_PATCH_KEYS: readonly (keyof RecurringRule)[] = [
  'kind',
  'amountVnd',
  'categoryId',
  'note',
  'frequency',
  'startOn',
  'endOn',
  'generateFrom',
  'active',
]
const GOAL_PATCH_KEYS: readonly (keyof SavingsGoal)[] = [
  'name',
  'icon',
  'color',
  'targetVnd',
  'targetDate',
]
const ENTRY_PATCH_KEYS: readonly (keyof SavingsEntry)[] = ['amountVnd', 'occurredOn', 'note']

function pickDefined<T extends object>(patch: Partial<T>, keys: readonly (keyof T)[]): Partial<T> {
  const picked: Record<string, unknown> = {}
  for (const key of keys) {
    const value = patch[key]
    if (value !== undefined) picked[String(key)] = value
  }
  return picked as Partial<T>
}

function assertRemoteRow(row: { id: Uuid; updatedAt: IsoTimestamp }): void {
  const hasId = typeof row.id === 'string' && row.id.length > 0
  if (!hasId || Number.isNaN(timestampMs(row.updatedAt))) throw new DataError('invalid_row')
}

async function createStamper(
  tx: BackendTx,
  clock: Clock,
): Promise<{ next: WriteContext['stamp']; flush: () => Promise<void> }> {
  const stored = Number(await tx.getMeta(LAST_STAMP_KEY))
  let last = Number.isFinite(stored) ? stored : 0
  let isTouched = false
  return {
    next(after) {
      // A row pulled from the server may be ahead of a slow phone clock.
      const seen = after ? timestampMs(after) : Number.NaN
      last = Math.max(clock().getTime(), last + 1, Number.isNaN(seen) ? 0 : seen + 1)
      isTouched = true
      return new Date(last).toISOString()
    },
    async flush() {
      if (isTouched) await tx.setMeta(LAST_STAMP_KEY, String(last))
    },
  }
}

export class LedgerCore implements LedgerStorage {
  private readonly listeners = new Set<ChangeListener>()
  private readonly clock: Clock
  private readonly newId: IdGenerator
  private tail: Promise<void> = Promise.resolve()

  constructor(
    private readonly backend: Backend,
    options: LedgerCoreOptions = {},
  ) {
    this.clock = options.clock ?? systemClock
    this.newId = options.newId ?? newUuid
  }

  // ---------------------------------------------------------------- reads

  listCategories(opts: { includeDeleted?: boolean } = {}): Promise<Category[]> {
    return this.read(async (tx) => {
      const recs = await tx.getAll('categories')
      return recs
        .filter((rec) => opts.includeDeleted || rec.deletedAt === null)
        .map(toRow)
        .sort(compareCategories)
    })
  }

  listTransactions(
    range: DateRange,
    opts: { includeDeleted?: boolean } = {},
  ): Promise<Transaction[]> {
    return this.read(async (tx) => {
      if (range.from > range.to) return []
      const recs = await tx.transactionsBetween(range)
      return recs
        .filter((rec) => opts.includeDeleted || rec.deletedAt === null)
        .map(toRow)
        .sort(compareTransactions)
    })
  }

  getTransaction(id: Uuid): Promise<Transaction | null> {
    return this.read(async (tx) => {
      const rec = await tx.get('transactions', id)
      return rec && rec.deletedAt === null ? toRow(rec) : null
    })
  }

  listBudgets(): Promise<Budget[]> {
    return this.read(async (tx) => {
      const recs = await tx.getAll('budgets')
      return recs
        .filter((rec) => rec.deletedAt === null)
        .map(toRow)
        .sort(compareBudgets)
    })
  }

  listRecurringRules(opts: { includeDeleted?: boolean } = {}): Promise<RecurringRule[]> {
    return this.read(async (tx) => {
      const recs = await tx.getAll('recurring_rules')
      return recs
        .filter((rec) => opts.includeDeleted || rec.deletedAt === null)
        .map(toRow)
        .sort(compareRules)
    })
  }

  listSavingsGoals(opts: { includeDeleted?: boolean } = {}): Promise<SavingsGoal[]> {
    return this.read(async (tx) => {
      const recs = await tx.getAll('savings_goals')
      return recs
        .filter((rec) => opts.includeDeleted || rec.deletedAt === null)
        .map(toRow)
        .sort(compareSavingsGoals)
    })
  }

  listSavingsEntries(opts: { includeDeleted?: boolean } = {}): Promise<SavingsEntry[]> {
    return this.read(async (tx) => {
      const recs = await tx.getAll('savings_entries')
      return recs
        .filter((rec) => opts.includeDeleted || rec.deletedAt === null)
        .map(toRow)
        .sort(compareSavingsEntries)
    })
  }

  // --------------------------------------------------------------- writes

  createCategory(input: NewRow<Category>): Promise<Category> {
    return this.write(async (ctx) => {
      const row: Category = {
        id: input.id ?? this.newId(),
        kind: input.kind,
        name: input.name.trim(),
        icon: input.icon,
        color: input.color,
        sortOrder: input.sortOrder,
        hidden: input.hidden,
        updatedAt: ctx.stamp(),
        deletedAt: null,
      }
      validateCategory(row)
      return this.insert(ctx, 'categories', row)
    })
  }

  updateCategory(id: Uuid, patch: Partial<Omit<Category, 'id' | 'kind'>>): Promise<Category> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'categories', id)
      const next: Category = {
        ...current,
        ...pickDefined<Category>(patch, CATEGORY_PATCH_KEYS),
        updatedAt: ctx.stamp(current.updatedAt),
      }
      next.name = next.name.trim()
      validateCategory(next)
      return this.save(ctx, 'categories', next)
    })
  }

  createTransaction(input: NewRow<Transaction>): Promise<Transaction> {
    return this.write(async (ctx) => {
      const row = this.buildTransaction(ctx, input)
      validateTransaction(row)
      await this.checkCategory(ctx.tx, row.categoryId, row.kind)
      if (await this.occurrenceExists(ctx.tx, row)) throw new DataError('duplicate_occurrence')
      return this.insert(ctx, 'transactions', row)
    })
  }

  updateTransaction(
    id: Uuid,
    patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>,
  ): Promise<Transaction> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'transactions', id)
      const changes = pickDefined<Transaction>(patch, TRANSACTION_PATCH_KEYS)
      const next: Transaction = { ...current, ...changes, updatedAt: ctx.stamp(current.updatedAt) }
      validateTransaction(next)
      // Only re-check the category when the patch touches it: an old row whose category was
      // deleted since must stay editable (note, date, amount).
      if ('categoryId' in changes || 'kind' in changes) {
        await this.checkCategory(ctx.tx, next.categoryId, next.kind)
      }
      return this.save(ctx, 'transactions', next)
    })
  }

  createBudget(input: NewRow<Budget>): Promise<Budget> {
    return this.write(async (ctx) => {
      const row: Budget = {
        id: input.id ?? this.newId(),
        categoryId: input.categoryId,
        limitVnd: input.limitVnd,
        updatedAt: ctx.stamp(),
        deletedAt: null,
      }
      await this.validateBudgetRow(ctx.tx, row)
      return this.insert(ctx, 'budgets', row)
    })
  }

  updateBudget(id: Uuid, patch: Partial<Omit<Budget, 'id'>>): Promise<Budget> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'budgets', id)
      const next: Budget = {
        ...current,
        ...pickDefined<Budget>(patch, BUDGET_PATCH_KEYS),
        updatedAt: ctx.stamp(current.updatedAt),
      }
      await this.validateBudgetRow(ctx.tx, next)
      return this.save(ctx, 'budgets', next)
    })
  }

  createRecurringRule(input: NewRow<RecurringRule>): Promise<RecurringRule> {
    return this.write(async (ctx) => {
      const row: RecurringRule = {
        id: input.id ?? this.newId(),
        kind: input.kind,
        amountVnd: input.amountVnd,
        categoryId: input.categoryId,
        note: input.note,
        frequency: input.frequency,
        startOn: input.startOn,
        endOn: input.endOn,
        generateFrom: input.generateFrom ?? null,
        active: input.active,
        createdBy: input.createdBy,
        updatedAt: ctx.stamp(),
        deletedAt: null,
      }
      validateRule(row)
      await this.checkCategory(ctx.tx, row.categoryId, row.kind)
      return this.insert(ctx, 'recurring_rules', row)
    })
  }

  updateRecurringRule(id: Uuid, patch: Partial<Omit<RecurringRule, 'id'>>): Promise<RecurringRule> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'recurring_rules', id)
      const changes = pickDefined<RecurringRule>(patch, RULE_PATCH_KEYS)
      const next: RecurringRule = {
        ...current,
        ...changes,
        updatedAt: ctx.stamp(current.updatedAt),
      }
      validateRule(next)
      if ('categoryId' in changes || 'kind' in changes) {
        await this.checkCategory(ctx.tx, next.categoryId, next.kind)
      }
      return this.save(ctx, 'recurring_rules', next)
    })
  }

  createSavingsGoal(input: NewRow<SavingsGoal>): Promise<SavingsGoal> {
    return this.write(async (ctx) => {
      const row: SavingsGoal = {
        id: input.id ?? this.newId(),
        name: input.name.trim(),
        icon: input.icon,
        color: input.color,
        targetVnd: input.targetVnd,
        targetDate: input.targetDate,
        updatedAt: ctx.stamp(),
        deletedAt: null,
      }
      validateSavingsGoal(row)
      return this.insert(ctx, 'savings_goals', row)
    })
  }

  updateSavingsGoal(id: Uuid, patch: Partial<Omit<SavingsGoal, 'id'>>): Promise<SavingsGoal> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'savings_goals', id)
      const next: SavingsGoal = {
        ...current,
        ...pickDefined<SavingsGoal>(patch, GOAL_PATCH_KEYS),
        updatedAt: ctx.stamp(current.updatedAt),
      }
      next.name = next.name.trim()
      validateSavingsGoal(next)
      return this.save(ctx, 'savings_goals', next)
    })
  }

  createSavingsEntry(input: NewRow<SavingsEntry>): Promise<SavingsEntry> {
    return this.write(async (ctx) => {
      const stamp = ctx.stamp()
      const row: SavingsEntry = {
        id: input.id ?? this.newId(),
        kind: input.kind,
        goalId: input.goalId,
        amountVnd: input.amountVnd,
        occurredOn: input.occurredOn,
        note: input.note,
        createdBy: input.createdBy,
        createdAt: input.createdAt,
        updatedAt: stamp,
        editedAt: stamp,
        deletedAt: null,
      }
      validateSavingsEntry(row)
      if (row.goalId !== null) await this.checkGoal(ctx.tx, row.goalId)
      await this.assertGoalCovers(ctx.tx, row, undefined)
      return this.insert(ctx, 'savings_entries', row)
    })
  }

  updateSavingsEntry(
    id: Uuid,
    patch: Partial<Pick<SavingsEntry, 'amountVnd' | 'occurredOn' | 'note'>>,
  ): Promise<SavingsEntry> {
    return this.write(async (ctx) => {
      const current = await this.requireLive(ctx.tx, 'savings_entries', id)
      const stamp = ctx.stamp(current.updatedAt)
      const next: SavingsEntry = {
        ...current,
        ...pickDefined<SavingsEntry>(patch, ENTRY_PATCH_KEYS),
        updatedAt: stamp,
        editedAt: stamp,
      }
      validateSavingsEntry(next)
      await this.assertGoalCovers(ctx.tx, next, current)
      return this.save(ctx, 'savings_entries', next)
    })
  }

  remove(table: TableName, id: Uuid): Promise<void> {
    return this.write(async (ctx) => {
      const rec = await ctx.tx.get(table, id)
      if (!rec) throw new DataError('not_found')
      if (rec.deletedAt !== null) return
      const stamp = ctx.stamp(rec.updatedAt)
      const next = { ...toRow(rec), updatedAt: stamp, deletedAt: stamp }
      if (table === 'savings_entries') {
        await this.assertGoalCovers(ctx.tx, next as SavingsEntry, toRow(rec) as SavingsEntry)
      }
      const isUnedited = rec._dirty === 0 || rec._noEdit === 1
      await ctx.tx.put(table, { ...toRec(next, 1), ...(isUnedited ? { _noEdit: 1 } : {}) })
      ctx.events.push({ table, ids: [id], origin: 'local' })
    })
  }

  restore(table: TableName, id: Uuid): Promise<void> {
    return this.write(async (ctx) => {
      const rec = await ctx.tx.get(table, id)
      if (!rec) throw new DataError('not_found')
      if (rec.deletedAt === null) return
      const restored = { ...toRow(rec), updatedAt: ctx.stamp(rec.updatedAt), deletedAt: null }
      if (table === 'budgets') await this.assertSingleBudget(ctx.tx, restored as Budget)
      if (table === 'savings_entries') {
        await this.assertGoalCovers(ctx.tx, restored as SavingsEntry, toRow(rec) as SavingsEntry)
      }
      // Nothing but the delete to undo: the push must not send this phone's old values.
      const isUnedited = rec._dirty === 0 || rec._noEdit === 1
      await ctx.tx.put(table, {
        ...toRec(restored, 1),
        _restored: 1,
        ...(isUnedited ? { _noEdit: 1 } : {}),
      })
      ctx.events.push({ table, ids: [id], origin: 'local' })
    })
  }

  createRecurringOccurrence(input: NewRow<Transaction>): Promise<Transaction | null> {
    return this.write(async (ctx) => {
      const { recurringRuleId: ruleId, recurringDate: date } = input
      // Both phones give the same occurrence the same id, so ordinary conflict handling applies.
      const derived = ruleId && date ? occurrenceId(ruleId, date) : undefined
      const row = this.buildTransaction(ctx, { ...input, id: input.id ?? derived })
      validateTransaction(row)
      if (row.recurringRuleId === null) {
        throw new DataError('invalid_recurrence', { field: 'recurringRuleId' })
      }
      if (await this.occurrenceExists(ctx.tx, row)) return null
      await this.checkCategory(ctx.tx, row.categoryId, row.kind)
      if (await ctx.tx.get('transactions', row.id)) throw new DataError('duplicate_id')
      await ctx.tx.put('transactions', { ...toRec<'transactions'>(row, 1), _generated: 1 })
      ctx.events.push({ table: 'transactions', ids: [row.id], origin: 'local' })
      return row
    })
  }

  subscribe(listener: (event: ChangeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async seedDefaultCategories(categories: NewRow<Category>[]): Promise<boolean> {
    return this.write(async (ctx) => {
      if ((await ctx.tx.getMeta(SEEDED_KEY)) !== undefined) return false
      await ctx.tx.setMeta(SEEDED_KEY, '1')
      if ((await ctx.tx.getAll('categories')).length > 0) return false
      const ids: Uuid[] = []
      for (const input of categories) {
        const row: Category = {
          id: input.id ?? this.newId(),
          kind: input.kind,
          name: input.name.trim(),
          icon: input.icon,
          color: input.color,
          sortOrder: input.sortOrder,
          hidden: input.hidden,
          updatedAt: ctx.stamp(),
          deletedAt: null,
        }
        validateCategory(row)
        await ctx.tx.put('categories', toRec(row, 1))
        ids.push(row.id)
      }
      ctx.events.push({ table: 'categories', ids, origin: 'local' })
      return true
    })
  }

  close(): void {
    this.listeners.clear()
    this.backend.close()
  }

  // ------------------------------------------------------------- SyncPort

  pendingChanges(): Promise<PendingChange[]> {
    return this.read(async (tx) => {
      const dirty = await tx.dirty()
      const order = (table: TableName): number => TABLES.indexOf(table)
      return dirty
        .map(({ table, rec }) => toPendingChange(table, rec))
        .sort(
          (a, b) =>
            compareTimestamps(a.row.updatedAt, b.row.updatedAt) ||
            order(a.table) - order(b.table) ||
            (a.row.id < b.row.id ? -1 : 1),
        )
    })
  }

  markPushed(table: TableName, id: Uuid, pushedUpdatedAt: IsoTimestamp): Promise<void> {
    return this.write(async (ctx) => {
      const rec = await ctx.tx.get(table, id)
      // A row edited again since the push snapshot has a newer updatedAt: it stays dirty.
      if (!rec || rec._dirty === 0) return
      if (compareTimestamps(rec.updatedAt, pushedUpdatedAt) !== 0) return
      await ctx.tx.put(table, toRec(toRow(rec), 0))
    })
  }

  applyRemote<T extends TableName>(table: T, rows: RowOf[T][]): Promise<void> {
    return this.write(async (ctx) => {
      const applied: Uuid[] = []
      for (const row of rows) {
        if (await this.applyIn(ctx, table, row)) applied.push(row.id)
      }
      // Nothing applied (all kept) means nothing changed: no event, no needless refresh.
      if (applied.length > 0) ctx.events.push({ table, ids: applied, origin: 'remote' })
    })
  }

  getCursor(table: TableName): Promise<IsoTimestamp | null> {
    return this.read(async (tx) => (await tx.getMeta(`cursor:${table}`)) ?? null)
  }

  setCursor(table: TableName, cursor: IsoTimestamp): Promise<void> {
    return this.write((ctx) => ctx.tx.setMeta(`cursor:${table}`, cursor))
  }

  getBinding(): Promise<SyncBinding | null> {
    return this.read(async (tx) => parseBinding(await tx.getMeta(BINDING_KEY)))
  }

  setBinding(binding: SyncBinding): Promise<void> {
    return this.write((ctx) => ctx.tx.setMeta(BINDING_KEY, JSON.stringify(binding)))
  }

  adoptLocalAuthor(userId: Uuid): Promise<void> {
    return this.write(async (ctx) => {
      await this.adoptIn(ctx, 'transactions', userId)
      await this.adoptIn(ctx, 'recurring_rules', userId)
      await this.adoptIn(ctx, 'savings_entries', userId)
    })
  }

  discardLocal(table: TableName, id: Uuid): Promise<void> {
    return this.write(async (ctx) => {
      if ((await ctx.tx.get(table, id)) === undefined) return
      await ctx.tx.delete(table, id)
      ctx.events.push({ table, ids: [id], origin: 'remote' })
    })
  }

  replaceUnchanged<T extends TableName>(
    table: T,
    snapshot: { id: Uuid; updatedAt: IsoTimestamp },
    row: RowOf[T],
  ): Promise<boolean> {
    return this.write(async (ctx) => {
      const current = await ctx.tx.get(table, snapshot.id)
      // Every local write bumps `updatedAt`, so a different stamp means an edit or a delete.
      if (current && compareTimestamps(current.updatedAt, snapshot.updatedAt) !== 0) return false
      if (current) await ctx.tx.delete(table, snapshot.id)
      const isApplied = await this.applyIn(ctx, table, row)
      const ids = new Set<Uuid>(current ? [snapshot.id] : [])
      if (isApplied) ids.add(row.id)
      if (ids.size > 0) ctx.events.push({ table, ids: [...ids], origin: 'remote' })
      return true
    })
  }

  remapCategory(fromId: Uuid, toId: Uuid): Promise<void> {
    return this.write(async (ctx) => {
      if (fromId === toId) return
      await this.remapIn(ctx, 'transactions', fromId, toId)
      await this.remapIn(ctx, 'budgets', fromId, toId)
      await this.remapIn(ctx, 'recurring_rules', fromId, toId)
    })
  }

  // ------------------------------------------------------------- internals

  /** Writes a server row unless the local one is dirty or already at that instant. */
  private async applyIn<T extends TableName>(
    ctx: WriteContext,
    table: T,
    row: RowOf[T],
  ): Promise<boolean> {
    assertRemoteRow(row)
    const existing = await ctx.tx.get(table, row.id)
    // Server stamps and phone clocks are not comparable: an older stamp still wins here.
    const isKept =
      existing !== undefined &&
      (existing._dirty === 1 || compareTimestamps(existing.updatedAt, row.updatedAt) === 0)
    if (isKept) return false
    await ctx.tx.put(table, toRec<T>(row, 0))
    return true
  }

  private async remapIn(
    ctx: WriteContext,
    table: 'transactions' | 'budgets' | 'recurring_rules',
    fromId: Uuid,
    toId: Uuid,
  ): Promise<void> {
    const ids: Uuid[] = []
    for (const rec of await ctx.tx.getAll(table)) {
      if (rec.categoryId !== fromId) continue
      await ctx.tx.put(table, { ...rec, categoryId: toId, updatedAt: ctx.stamp(), _dirty: 1 })
      ids.push(rec.id)
    }
    if (ids.length > 0) ctx.events.push({ table, ids, origin: 'local' })
  }

  /** Called after a commit with the events it produced. Subclasses may relay them (other tabs). */
  protected afterCommit(_events: ChangeEvent[]): void {}

  /** Delivers an event to this instance's subscribers; a throwing listener never breaks a write. */
  protected emit(event: ChangeEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event)
      } catch {
        // A faulty subscriber must not affect the writer or the other subscribers.
      }
    }
  }

  private async adoptIn(
    ctx: WriteContext,
    table: 'transactions' | 'recurring_rules' | 'savings_entries',
    userId: Uuid,
  ): Promise<void> {
    const ids: Uuid[] = []
    // Oldest first, so the new stamps keep the order: the latest opening stays the latest.
    const recs = await ctx.tx.getAll(table)
    recs.sort((a, b) => compareTimestamps(a.updatedAt, b.updatedAt))
    for (const rec of recs) {
      if (rec.createdBy !== null) continue
      await ctx.tx.put(table, { ...rec, createdBy: userId, updatedAt: ctx.stamp(), _dirty: 1 })
      ids.push(rec.id)
    }
    if (ids.length > 0) ctx.events.push({ table, ids, origin: 'local' })
  }

  private read<R>(work: (tx: BackendTx) => Promise<R>): Promise<R> {
    return this.backend.run('read', work).catch((error: unknown) => {
      throw toDataError(error)
    })
  }

  private write<R>(work: (ctx: WriteContext) => Promise<R>): Promise<R> {
    const job = async (): Promise<R> => {
      const events: ChangeEvent[] = []
      const result = await this.backend
        .run('write', async (tx) => {
          const stamper = await createStamper(tx, this.clock)
          const value = await work({ tx, events, stamp: stamper.next })
          await stamper.flush()
          return value
        })
        .catch((error: unknown) => {
          throw toDataError(error)
        })
      this.publish(events)
      return result
    }
    const run = this.tail.then(job, job)
    this.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private publish(events: ChangeEvent[]): void {
    if (events.length === 0) return
    for (const event of events) this.emit(event)
    this.afterCommit(events)
  }

  private async insert<T extends TableName>(
    ctx: WriteContext,
    table: T,
    row: RowOf[T],
  ): Promise<RowOf[T]> {
    if (await ctx.tx.get(table, row.id)) throw new DataError('duplicate_id')
    return this.save(ctx, table, row)
  }

  private async save<T extends TableName>(
    ctx: WriteContext,
    table: T,
    row: RowOf[T],
  ): Promise<RowOf[T]> {
    const isRestored = (await ctx.tx.get(table, row.id))?._restored === 1
    const rec = toRec<T>(row, 1)
    // An edit after an undo must not forget the undo before it has been pushed.
    await ctx.tx.put(table, isRestored ? { ...rec, _restored: 1 } : rec)
    ctx.events.push({ table, ids: [row.id], origin: 'local' })
    return row
  }

  private async requireLive<T extends TableName>(
    tx: BackendTx,
    table: T,
    id: Uuid,
  ): Promise<RowOf[T]> {
    const rec = await tx.get(table, id)
    if (!rec || rec.deletedAt !== null) throw new DataError('not_found')
    return toRow(rec)
  }

  private buildTransaction(ctx: WriteContext, input: NewRow<Transaction>): Transaction {
    return {
      id: input.id ?? this.newId(),
      kind: input.kind,
      amountVnd: input.amountVnd,
      categoryId: input.categoryId,
      occurredOn: input.occurredOn,
      note: input.note,
      createdBy: input.createdBy,
      createdAt: input.createdAt,
      recurringRuleId: input.recurringRuleId,
      recurringDate: input.recurringDate,
      updatedAt: ctx.stamp(),
      deletedAt: null,
    }
  }

  private async checkCategory(
    tx: BackendTx,
    categoryId: Uuid,
    kind: Category['kind'],
  ): Promise<void> {
    checkCategoryRef(toOptionalRow(await tx.get('categories', categoryId)), kind)
  }

  private async occurrenceExists(tx: BackendTx, row: Transaction): Promise<boolean> {
    if (row.recurringRuleId === null || row.recurringDate === null) return false
    return (await tx.findOccurrence(row.recurringRuleId, row.recurringDate)) !== undefined
  }

  private async validateBudgetRow(tx: BackendTx, row: Budget): Promise<void> {
    validateBudget(row)
    if (row.categoryId !== null) {
      const category = toOptionalRow(await tx.get('categories', row.categoryId))
      if (!category || category.deletedAt !== null) {
        throw new DataError('category_missing', { field: 'categoryId' })
      }
    }
    await this.assertSingleBudget(tx, row)
  }

  private async checkGoal(tx: BackendTx, goalId: Uuid): Promise<void> {
    const goal = await tx.get('savings_goals', goalId)
    if (!goal || goal.deletedAt !== null) throw new DataError('goal_missing', { field: 'goalId' })
  }

  /**
   * A local action may not push a goal below zero. Only a change that lowers the balance is
   * refused, so a goal that sync left negative can still be repaired.
   */
  private async assertGoalCovers(
    tx: BackendTx,
    next: SavingsEntry,
    previous: SavingsEntry | undefined,
  ): Promise<void> {
    if (next.goalId === null) return
    const before = previous && previous.deletedAt === null ? previous.amountVnd : 0
    const after = next.deletedAt === null ? next.amountVnd : 0
    if (after >= before) return
    const others = (await tx.getAll('savings_entries')).filter((rec) => rec.id !== next.id)
    const balance = goalBalances(others).get(next.goalId) ?? 0
    if (balance + after < 0) throw new DataError('insufficient_balance', { field: 'amountVnd' })
  }

  /** At most one live budget per category and one live total (the server's two partial indexes). */
  private async assertSingleBudget(tx: BackendTx, row: Budget): Promise<void> {
    const others = await tx.getAll('budgets')
    const isTaken = others.some(
      (other) =>
        other.id !== row.id && other.deletedAt === null && other.categoryId === row.categoryId,
    )
    if (isTaken) throw new DataError('duplicate_budget', { field: 'categoryId' })
  }
}

function toOptionalRow(rec: Rec<'categories'> | undefined): Category | undefined {
  return rec ? toRow(rec) : undefined
}

function toPendingChange(table: TableName, rec: Rec): PendingChange {
  const change: PendingChange = { table, row: toRow(rec) }
  if (rec._restored === 1) change.isRestore = true
  if (rec._restored === 1 && rec._noEdit === 1) change.isRestoreOnly = true
  if (rec._generated === 1) change.isUntouchedOccurrence = true
  return change
}

function parseBinding(raw: string | undefined): SyncBinding | null {
  if (raw === undefined) return null
  try {
    const { userId, householdId, isDone } = JSON.parse(raw) as Partial<SyncBinding>
    const isValid =
      typeof userId === 'string' && typeof householdId === 'string' && typeof isDone === 'boolean'
    return isValid ? { userId, householdId, isDone } : null
  } catch {
    return null
  }
}
