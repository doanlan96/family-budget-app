/**
 * The sync engine: moves rows between the local store (`LedgerStorage`) and the server
 * (`RemotePort`). The UI never talks to it directly; `useSyncStore` mirrors its state.
 *
 * Rules (docs/DATA-LAYER.md "Sync (phase 2)"):
 * - Push first, then pull. Dirty rows go oldest first, but parents before children (categories,
 *   rules, budgets, transactions, savings goals, then savings entries) so foreign keys hold.
 * - New rows are inserted with `ignoreDuplicates`; a row the server already has is updated (the
 *   whole row: last PUSH wins). Deletes are updates of `deletedAt`, and only an explicit undo on
 *   this phone clears it again.
 * - Pull is per table, from the stored cursor MINUS a safety overlap, paged by (updatedAt, id), so
 *   equal timestamps are never skipped. `applyRemote` keeps dirty rows and is idempotent, so
 *   re-reading the overlap is harmless.
 * - One cycle at a time (single flight). Requests that arrive meanwhile collapse into one rerun.
 * - Failures never touch data: a row stays dirty until the server confirms it. Offline and
 *   transient errors back off exponentially with jitter; a row the server refuses for good is
 *   skipped and reported, it does not block the others.
 */
import {
  type ChangeSignal,
  isRemoteError,
  type PullQuery,
  type RemoteError,
  RemoteError as RemoteErrorClass,
  type RemotePort,
  type RemoteScope,
  type RowUpdate,
} from '../remote/types'
import type { LedgerStorage } from '../storage'
import { compareTimestamps } from '../timestamps'
import type {
  Budget,
  IsoTimestamp,
  PendingChange,
  RowOf,
  TableName,
  Transaction,
  Uuid,
} from '../types'
import { type BackoffOptions, backoffDelay, DEFAULT_BACKOFF } from './backoff'
import {
  browserEnv,
  type EngineEnv,
  type SyncIssue,
  type SyncOutcome,
  type SyncState,
} from './types'

/** Parents before children. */
const PUSH_ORDER: readonly TableName[] = [
  'categories',
  'recurring_rules',
  'budgets',
  'transactions',
  'savings_goals',
  'savings_entries',
]
const PULL_ORDER: readonly TableName[] = PUSH_ORDER

export interface SyncEngineOptions {
  store: LedgerStorage
  remote: RemotePort
  scope: RemoteScope
  onState?: (state: SyncState) => void
  /** Extra per-cycle work after the pull (the theme). Only `offline` errors from it matter. */
  afterPull?: () => Promise<void>
  /** Realtime hints the engine does not handle itself (`members`). */
  onSignal?: (signal: ChangeSignal) => void
  /** The server refused our credentials for good: ask the user to sign in again. */
  onAuthLost?: (issue: SyncIssue) => void
  env?: EngineEnv
  now?: () => number
  random?: () => number
  debounceMs?: number
  /** Periodic pull while visible. */
  pollMs?: number
  /** Periodic pull while visible when realtime is not connected. */
  fastPollMs?: number
  pageSize?: number
  /** Re-read this much before the cursor to catch rows committed slightly out of order. */
  overlapMs?: number
  backoff?: BackoffOptions
}

const DEFAULTS = {
  debounceMs: 800,
  pollMs: 60_000,
  fastPollMs: 15_000,
  pageSize: 500,
  overlapMs: 5_000,
}

const REALTIME_DELAY_MS = 150

function keyOf(table: TableName, id: Uuid): string {
  return `${table}:${id}`
}

function toRemoteError(error: unknown): RemoteError {
  return isRemoteError(error) ? error : new RemoteErrorClass('fatal', 'unknown', { cause: error })
}

function isOccurrence(table: TableName, row: RowOf[TableName]): row is Transaction {
  const tx = row as Transaction
  return table === 'transactions' && tx.recurringRuleId !== null && tx.recurringDate !== null
}

type CycleResult =
  | { type: 'ok'; rejected: number }
  | { type: 'failed'; error: RemoteError }
  | { type: 'stopped' }

export class SyncEngine {
  private readonly opts: Required<
    Pick<SyncEngineOptions, 'debounceMs' | 'pollMs' | 'fastPollMs' | 'pageSize' | 'overlapMs'>
  > &
    SyncEngineOptions
  private readonly env: EngineEnv
  private readonly now: () => number
  private readonly random: () => number
  private readonly backoff: BackoffOptions
  private readonly known = new Set<string>()
  private readonly cleanups: (() => void)[] = []

  private state: SyncState = {
    status: 'idle',
    pending: 0,
    lastSyncedAt: null,
    issue: null,
    nextRetryAt: null,
  }
  private generation = 0
  private isStarted = false
  private isStopped = false
  private isRealtimeUp = false
  private inflight: Promise<SyncOutcome> | null = null
  private isRerunRequested = false
  private failures = 0
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private isPendingRefreshQueued = false

  constructor(options: SyncEngineOptions) {
    this.opts = { ...DEFAULTS, ...options }
    this.env = options.env ?? browserEnv()
    this.now = options.now ?? Date.now
    this.random = options.random ?? Math.random
    this.backoff = options.backoff ?? DEFAULT_BACKOFF
  }

  // ------------------------------------------------------------- lifecycle

  getState(): SyncState {
    return this.state
  }

  /** Subscribes to local writes, realtime, network and visibility, then runs a first cycle. */
  start(): void {
    if (this.isStarted || this.isStopped) return
    this.isStarted = true
    const { store, remote, scope } = this.opts
    this.cleanups.push(
      store.subscribe((event) => {
        if (event.origin !== 'local') return
        this.queuePendingRefresh()
        this.schedule(this.opts.debounceMs)
      }),
      remote.subscribeChanges(
        scope,
        (signal) => this.onSignal(signal),
        (channel) => {
          this.isRealtimeUp = channel === 'connected'
          this.schedulePoll()
        },
      ),
      this.env.listen('online', () => this.onOnline()),
      this.env.listen('offline', () => this.onOffline()),
      this.env.listen('visibilitychange', () => this.onVisibility()),
    )
    this.queuePendingRefresh()
    this.schedulePoll()
    this.schedule(0)
  }

  /**
   * Cancels everything: timers, listeners, the retry loop. Resolves when a cycle that was already
   * in flight has settled (it stops at its next row boundary and writes no state afterwards).
   */
  async stop(): Promise<void> {
    this.isStopped = true
    this.generation += 1
    this.clearTimers()
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    const running = this.inflight
    if (running) await running.catch(() => undefined)
  }

  // -------------------------------------------------------------- triggers

  /** Runs a cycle now. While one is running, returns it and queues exactly one rerun. */
  syncNow(): Promise<SyncOutcome> {
    if (this.isStopped) return Promise.resolve('stopped')
    this.clearTimer('debounce')
    if (this.inflight) {
      this.isRerunRequested = true
      return this.inflight
    }
    const run = this.runLoop().finally(() => {
      this.inflight = null
    })
    this.inflight = run
    return run
  }

  private schedule(delayMs: number): void {
    if (this.isStopped) return
    this.clearTimer('debounce')
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.syncNow()
    }, delayMs)
  }

  private onSignal(signal: ChangeSignal): void {
    if (signal.kind === 'members') this.opts.onSignal?.(signal)
    else this.schedule(REALTIME_DELAY_MS)
  }

  private onOnline(): void {
    this.failures = 0
    this.clearTimer('retry')
    this.schedule(0)
  }

  private onOffline(): void {
    this.clearTimer('retry')
    this.patch({ status: 'offline', nextRetryAt: null })
  }

  private onVisibility(): void {
    if (!this.env.isVisible()) return
    this.schedule(0)
    this.schedulePoll()
  }

  private schedulePoll(): void {
    this.clearTimer('poll')
    if (this.isStopped) return
    const interval = this.isRealtimeUp ? this.opts.pollMs : this.opts.fastPollMs
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null
      if (this.env.isVisible()) void this.syncNow()
      this.schedulePoll()
    }, interval)
  }

  private clearTimer(which: 'debounce' | 'retry' | 'poll'): void {
    const key = `${which}Timer` as const
    const timer = this[key]
    if (timer !== null) clearTimeout(timer)
    this[key] = null
  }

  private clearTimers(): void {
    this.clearTimer('debounce')
    this.clearTimer('retry')
    this.clearTimer('poll')
  }

  // ----------------------------------------------------------------- cycle

  private async runLoop(): Promise<SyncOutcome> {
    const generation = this.generation
    let outcome: SyncOutcome = 'ok'
    do {
      this.isRerunRequested = false
      outcome = await this.cycle(generation)
    } while (this.isRerunRequested && outcome === 'ok' && this.isCurrent(generation))
    return outcome
  }

  private isCurrent(generation: number): boolean {
    return !this.isStopped && generation === this.generation
  }

  private async cycle(generation: number): Promise<SyncOutcome> {
    this.clearTimer('retry')
    if (!this.env.isOnline()) {
      this.patch({ status: 'offline', nextRetryAt: null })
      return 'offline'
    }
    this.patch({ status: 'syncing', nextRetryAt: null })
    const result = await this.attempt(generation)
    if (result.type === 'stopped' || !this.isCurrent(generation)) return 'stopped'
    await this.refreshPending()
    if (result.type === 'ok') return this.finishOk(result.rejected)
    return this.finishFailed(result.error)
  }

  private async attempt(generation: number): Promise<CycleResult> {
    try {
      const rejected = await this.push(generation)
      if (rejected === null) return { type: 'stopped' }
      if (!(await this.pull(generation))) return { type: 'stopped' }
      await this.runAfterPull()
      return { type: 'ok', rejected }
    } catch (error) {
      return { type: 'failed', error: toRemoteError(error) }
    }
  }

  private finishOk(rejected: number): SyncOutcome {
    this.failures = 0
    const issue: SyncIssue | null =
      rejected > 0 ? { kind: 'fatal', code: 'unknown', rejectedRows: rejected } : null
    this.patch({
      status: issue ? 'error' : 'idle',
      issue,
      lastSyncedAt: new Date(this.now()).toISOString(),
      nextRetryAt: null,
    })
    return issue ? 'failed' : 'ok'
  }

  private finishFailed(error: RemoteError): SyncOutcome {
    const issue: SyncIssue = { kind: error.kind, code: error.code, rejectedRows: 0 }
    if (error.kind === 'offline') {
      this.failures += 1
      this.patch({ status: 'offline', issue: null })
      this.scheduleRetry()
      return 'offline'
    }
    if (error.kind === 'auth') {
      this.patch({ status: 'error', issue, nextRetryAt: null })
      this.opts.onAuthLost?.(issue)
      return 'failed'
    }
    if (error.kind === 'fatal') {
      this.patch({ status: 'error', issue, nextRetryAt: null })
      return 'failed'
    }
    // retryable, or a conflict nobody could resolve: try again later.
    this.failures += 1
    this.patch({ status: 'error', issue })
    this.scheduleRetry()
    return 'failed'
  }

  private scheduleRetry(): void {
    if (this.isStopped) return
    const delay = backoffDelay(this.failures, this.backoff, this.random)
    this.patch({ nextRetryAt: this.now() + delay })
    this.clearTimer('retry')
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.syncNow()
    }, delay)
  }

  private async runAfterPull(): Promise<void> {
    if (!this.opts.afterPull) return
    try {
      await this.opts.afterPull()
    } catch (error) {
      // The theme must never fail a ledger sync, unless the network is gone.
      if (isRemoteError(error) && error.kind === 'offline') throw error
    }
  }

  // ------------------------------------------------------------------ push

  /** Pushes every dirty row. Returns how many the server refused, or `null` when cancelled. */
  private async push(generation: number): Promise<number | null> {
    const pending = await this.opts.store.pendingChanges()
    const ordered = [...pending].sort(
      (a, b) => PUSH_ORDER.indexOf(a.table) - PUSH_ORDER.indexOf(b.table),
    )
    let rejected = 0
    for (const change of ordered) {
      if (!this.isCurrent(generation)) return null
      try {
        await this.pushOne(change)
      } catch (error) {
        const remoteError = toRemoteError(error)
        const isRowProblem = remoteError.kind === 'fatal' || remoteError.kind === 'conflict'
        if (!isRowProblem) throw remoteError
        rejected += 1
      }
    }
    return rejected
  }

  private async pushOne(change: PendingChange): Promise<void> {
    try {
      await this.pushRow(change)
    } catch (error) {
      const isConflict = isRemoteError(error) && error.kind === 'conflict'
      if (isConflict && (await this.dropBudgetClash(change))) return
      throw error
    }
  }

  private async pushRow(change: PendingChange): Promise<void> {
    const { store } = this.opts
    const { table, row } = change
    const outcome = await this.upsertRow(change)
    if (outcome === 'discarded') return
    this.known.add(keyOf(table, row.id))
    await store.markPushed(table, row.id, row.updatedAt)
  }

  /** 'discarded': nothing of ours was sent, so there is nothing to mark as pushed. */
  private async upsertRow(change: PendingChange): Promise<'pushed' | 'discarded'> {
    const { remote, scope } = this.opts
    const { table, row, isRestore, isRestoreOnly, isUntouchedOccurrence = false } = change
    const update = { ...row, isRestore, isRestoreOnly }
    const key = keyOf(table, row.id)
    // An untouched generated item only ever inserts: it never updates what the server has.
    if (this.known.has(key) && !isUntouchedOccurrence) {
      if (await remote.pushUpdate(scope, table, update)) return 'pushed'
      this.known.delete(key)
    }
    if (isOccurrence(table, row)) {
      return this.pushOccurrence(
        { ...row, isRestore, isRestoreOnly, isUntouched: isUntouchedOccurrence },
        isUntouchedOccurrence,
      )
    }
    if (await remote.pushNew(scope, table, row)) return 'pushed'
    if (await remote.pushUpdate(scope, table, update)) return 'pushed'
    // Neither inserted nor found: the server and we disagree. Try again next cycle.
    throw new RemoteErrorClass('retryable', 'unknown')
  }

  /**
   * Another phone may have generated the same (rule, date) first, under the same id. If ours was
   * never touched, the server's row replaces it; a local edit or delete is pushed like any other,
   * including one made while this push was running (the row stays dirty for the next cycle).
   */
  private async pushOccurrence(
    row: RowUpdate<'transactions'>,
    isUntouched: boolean,
  ): Promise<'pushed' | 'discarded'> {
    const { remote, scope, store } = this.opts
    if (await remote.pushOccurrence(scope, row)) return 'pushed'
    const { recurringRuleId, recurringDate } = row
    if (recurringRuleId === null || recurringDate === null) {
      throw new RemoteErrorClass('fatal', 'unknown')
    }
    const existing = await remote.fetchOccurrence(scope, recurringRuleId, recurringDate)
    if (!existing) throw new RemoteErrorClass('retryable', 'unknown')
    if (existing.id === row.id && !isUntouched) {
      if (await remote.pushUpdate(scope, 'transactions', row)) return 'pushed'
      throw new RemoteErrorClass('retryable', 'unknown')
    }
    if (!(await store.replaceUnchanged('transactions', row, existing))) return 'discarded'
    this.known.add(keyOf('transactions', existing.id))
    return 'discarded'
  }

  /**
   * A unique violation on a plain row. For budgets the cause is the other phone having set a limit
   * for the same category: pull, keep the server's, drop ours. Returns true when ours was dropped.
   */
  private async dropBudgetClash({ table, row }: PendingChange): Promise<boolean> {
    if (table !== 'budgets') return false
    await this.pullTable('budgets', this.generation)
    const budgets = await this.opts.store.listBudgets()
    const mine = row as Budget
    const clash = budgets.find(
      (b) => b.id !== mine.id && b.categoryId === mine.categoryId && b.deletedAt === null,
    )
    if (!clash) return false
    await this.opts.store.discardLocal('budgets', mine.id)
    return true
  }

  // ------------------------------------------------------------------ pull

  /** Returns false when cancelled. */
  private async pull(generation: number): Promise<boolean> {
    for (const table of PULL_ORDER) {
      if (!this.isCurrent(generation)) return false
      await this.pullTable(table, generation)
    }
    return this.isCurrent(generation)
  }

  private async pullTable(table: TableName, generation: number): Promise<void> {
    const { store, remote, scope, pageSize, overlapMs } = this.opts
    const stored = await store.getCursor(table)
    const since = stored ? new Date(Date.parse(stored) - overlapMs).toISOString() : null
    let newest: IsoTimestamp | null = stored
    let after: PullQuery['after'] = null
    for (;;) {
      if (!this.isCurrent(generation)) return
      const rows: RowOf[TableName][] = await remote.pullChanges(scope, table, {
        since,
        after,
        limit: pageSize,
      })
      const last = rows[rows.length - 1]
      if (!last) return
      await store.applyRemote(table, rows)
      for (const row of rows) this.known.add(keyOf(table, row.id))
      after = { updatedAt: last.updatedAt, id: last.id }
      if (newest === null || compareTimestamps(last.updatedAt, newest) > 0) {
        newest = last.updatedAt
        await store.setCursor(table, newest)
      }
      if (rows.length < pageSize) return
    }
  }

  // ----------------------------------------------------------------- state

  private patch(next: Partial<SyncState>): void {
    if (this.isStopped) return
    this.state = { ...this.state, ...next }
    this.opts.onState?.(this.state)
  }

  private queuePendingRefresh(): void {
    if (this.isPendingRefreshQueued) return
    this.isPendingRefreshQueued = true
    void this.refreshPending().finally(() => {
      this.isPendingRefreshQueued = false
    })
  }

  private async refreshPending(): Promise<void> {
    try {
      const pending = (await this.opts.store.pendingChanges()).length
      if (pending !== this.state.pending) this.patch({ pending })
    } catch {
      // The count is cosmetic; the next refresh will fix it.
    }
  }
}
