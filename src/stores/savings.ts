/**
 * Savings: total saved, opening amount, goals and their moves (docs/SAVINGS.md). Like the ledger
 * store it holds no business rules: validation lives in the repository and the maths in
 * `domain/savings.ts`. It reads through the ledger's repository and reloads after every committed
 * change, local or from sync.
 */
import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { toDataError } from '../data/errors'
import type { LedgerStorage } from '../data/storage'
import type { IsoDate, SavingsEntry, SavingsGoal, Transaction, Uuid } from '../data/types'
import { today } from '../domain/dates'
import {
  effectiveOpening,
  goalBalances,
  goalProgress,
  type OpeningBalance,
  savingsByMonth,
  totalSaved,
} from '../domain/savings'
import { useLedgerStore } from './ledger'
import type { GoalInput, LedgerInitOptions, SavingsGoalView } from './ledgerTypes'

export type { OpeningBalance, SavingsMonth } from '../domain/savings'
export type { GoalInput, SavingsGoalView } from './ledgerTypes'

const ALL_DATES = { from: '0000-01-01', to: '9999-12-31' } as const

type Snapshot = {
  goals: SavingsGoal[]
  entries: SavingsEntry[]
  transactions: Transaction[]
  today: IsoDate
}

const EMPTY: Snapshot = { goals: [], entries: [], transactions: [], today: '' }

export const useSavingsStore = defineStore('savings', () => {
  const ledger = useLedgerStore()

  const ready = ref(false)
  const error = ref<string | null>(null)
  /** Swapped as a whole, so totals, goals and history always agree. */
  const snapshot = shallowRef<Snapshot>(EMPTY)

  let initPromise: Promise<void> | null = null
  let stopListening: (() => void) | null = null
  let queued: Promise<void> | null = null
  let tail: Promise<unknown> = Promise.resolve()

  // ---------------------------------------------------------------- getters
  const opening = computed<OpeningBalance | null>(() => {
    const entry = effectiveOpening(snapshot.value.entries)
    return entry ? { amountVnd: entry.amountVnd, date: entry.occurredOn } : null
  })
  const moneyInput = computed(() => ({
    transactions: snapshot.value.transactions,
    opening: opening.value,
    today: snapshot.value.today,
  }))
  const total = computed(() => (ready.value ? totalSaved(moneyInput.value) : 0))
  const monthly = computed(() => (ready.value ? savingsByMonth(moneyInput.value) : []))

  const goals = computed<SavingsGoalView[]>(() => {
    const balances = goalBalances(snapshot.value.entries)
    return snapshot.value.goals.map((goal) => {
      const balanceVnd = balances.get(goal.id) ?? 0
      return { ...goal, balanceVnd, progress: goalProgress(balanceVnd, goal.targetVnd) }
    })
  })
  /** Total minus what live goals hold. Negative when money was spent after earmarking it. */
  const unallocated = computed(
    () => total.value - goals.value.reduce((sum, goal) => sum + goal.balanceVnd, 0),
  )
  /** Live moves of one goal, newest first. */
  const entriesOf = computed(() => {
    const { entries } = snapshot.value
    return (goalId: Uuid): SavingsEntry[] => entries.filter((entry) => entry.goalId === goalId)
  })

  // ---------------------------------------------------------------- loading
  /** Throws `not_ready` until the ledger is open. */
  function repository(): LedgerStorage {
    return ledger.getRepository()
  }

  async function load(): Promise<void> {
    const repo = repository()
    const [goalRows, entries, transactions] = await Promise.all([
      repo.listSavingsGoals(),
      repo.listSavingsEntries(),
      repo.listTransactions(ALL_DATES),
    ])
    snapshot.value = { goals: goalRows, entries, transactions, today: today(ledger.getClock()) }
  }

  /** Loads run one at a time; calls made before the next one starts share it. */
  function refresh(): Promise<void> {
    if (queued) return queued
    const run = tail.then(() => {
      queued = null
      return load()
    })
    queued = run
    tail = run.catch(() => undefined)
    return run
  }

  function refreshInBackground(): void {
    refresh().catch((cause: unknown) => {
      error.value = toDataError(cause).message
    })
  }

  // ---------------------------------------------------------------- actions
  /** Clears the previous error, runs `work`, and on failure records the message and rethrows. */
  async function guarded<R>(work: () => Promise<R>): Promise<R> {
    error.value = null
    try {
      return await work()
    } catch (cause) {
      const dataError = toDataError(cause)
      error.value = dataError.message
      throw dataError
    }
  }

  /** Writes, then reloads so the state is current when the action resolves. */
  function commit<R>(work: (repo: LedgerStorage) => Promise<R>): Promise<R> {
    return guarded(async () => {
      const result = await work(repository())
      await refresh()
      return result
    })
  }

  async function openAndLoad(options: LedgerInitOptions): Promise<void> {
    await ledger.init(options)
    const unsubscribe = repository().subscribe(refreshInBackground)
    // An installed app stays alive for days, and the totals depend on today.
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') refreshInBackground()
    }
    document.addEventListener('visibilitychange', onVisibility)
    stopListening = () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisibility)
    }
    await refresh()
    ready.value = true
  }

  /** Opens the ledger if needed and loads the savings. Safe to call twice. */
  function init(options: LedgerInitOptions = {}): Promise<void> {
    if (!initPromise) {
      initPromise = guarded(() => openAndLoad(options)).catch((cause: unknown) => {
        dispose()
        throw cause
      })
    }
    return initPromise
  }

  function dispose(): void {
    stopListening?.()
    stopListening = null
    initPromise = null
    ready.value = false
  }

  onScopeDispose(dispose)

  function clearError(): void {
    error.value = null
  }

  /** Edits the effective opening row; creates the first one. */
  function setOpening(amountVnd: number, date: IsoDate): Promise<SavingsEntry> {
    return commit(async (repo) => {
      const current = effectiveOpening(await repo.listSavingsEntries())
      if (current) {
        return repo.updateSavingsEntry(current.id, { amountVnd, occurredOn: date })
      }
      return repo.createSavingsEntry({
        kind: 'opening',
        goalId: null,
        amountVnd,
        occurredOn: date,
        note: '',
        createdBy: null,
        createdAt: ledger.getClock()().toISOString(),
      })
    })
  }

  /** Creates the goal when `id` is missing or unknown, otherwise updates that live goal. */
  function saveGoal(input: GoalInput): Promise<SavingsGoal> {
    return commit(async (repo) => {
      const existing = (await repo.listSavingsGoals()).find((goal) => goal.id === input.id)
      const fields = {
        name: input.name,
        icon: input.icon,
        color: input.color,
        targetVnd: input.targetVnd,
      }
      return existing
        ? repo.updateSavingsGoal(existing.id, { ...fields, targetDate: input.targetDate })
        : repo.createSavingsGoal({
            ...fields,
            id: input.id,
            targetDate: input.targetDate ?? null,
          })
    })
  }

  /** Soft delete: the money held by the goal counts as unallocated again. */
  function deleteGoal(id: Uuid): Promise<void> {
    return commit((repo) => repo.remove('savings_goals', id))
  }

  function restoreGoal(id: Uuid): Promise<void> {
    return commit((repo) => repo.restore('savings_goals', id))
  }

  /** Positive puts money into the goal, negative takes it out. Never creates a transaction. */
  function move(
    goalId: Uuid,
    signedAmountVnd: number,
    date: IsoDate,
    note: string,
  ): Promise<SavingsEntry> {
    return commit((repo) =>
      repo.createSavingsEntry({
        kind: 'move',
        goalId,
        amountVnd: signedAmountVnd,
        occurredOn: date,
        note,
        createdBy: null,
        createdAt: ledger.getClock()().toISOString(),
      }),
    )
  }

  function removeEntry(id: Uuid): Promise<void> {
    return commit((repo) => repo.remove('savings_entries', id))
  }

  function restoreEntry(id: Uuid): Promise<void> {
    return commit((repo) => repo.restore('savings_entries', id))
  }

  return {
    ready,
    error,
    total,
    unallocated,
    opening,
    goals,
    monthly,
    entriesOf,
    init,
    dispose,
    clearError,
    setOpening,
    saveGoal,
    deleteGoal,
    restoreGoal,
    move,
    removeEntry,
    restoreEntry,
  }
})
