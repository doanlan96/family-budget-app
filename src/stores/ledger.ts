/**
 * The store screens use (docs/DATA-LAYER.md). It holds no business rules of its own: validation
 * lives in the repository, the store only loads the selected month, keeps state fresh after every
 * committed change (local or remote), and turns failures into `error` + a typed `DataError`.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { buildDefaultCategories } from '../data/defaultCategories'
import { DataError, toDataError } from '../data/errors'
import { type IdGenerator, newUuid } from '../data/ids'
import { openLedgerRepository } from '../data/openLedgerRepository'
import type { LedgerStorage } from '../data/storage'
import { compareTimestamps } from '../data/timestamps'
import type {
  Budget,
  Category,
  Kind,
  RecurringRule,
  Transaction,
  Uuid,
  YearMonth,
} from '../data/types'
import {
  addMonths,
  type Clock,
  isYearMonth,
  monthOf,
  monthRange,
  systemClock,
  today,
} from '../domain/dates'
import { summarizeMonth } from '../domain/summary'
import type { CategoryInput, LedgerInitOptions, RuleInput, TransactionInput } from './ledgerTypes'

export type { CategoryInput, LedgerInitOptions, RuleInput, TransactionInput } from './ledgerTypes'

export const useLedgerStore = defineStore('ledger', () => {
  // ------------------------------------------------------------------ state
  const ready = ref(false)
  const month = ref<YearMonth>(monthOf(today()))
  /** Live categories (hidden ones included), sorted. */
  const categories = ref<Category[]>([])
  /** Soft-deleted categories: old transactions still resolve their name and icon. */
  const removedCategories = ref<Category[]>([])
  const budgets = ref<Budget[]>([])
  const rules = ref<RecurringRule[]>([])
  const transactions = ref<Transaction[]>([])
  const error = ref<string | null>(null)
  /** False when data lives in memory only (storage blocked): the UI should warn. */
  const persistent = ref(true)

  // Not state: plain variables private to the store.
  let repo: LedgerStorage | null = null
  let isRepoOwned = false
  let clock: Clock = systemClock
  let newId: IdGenerator = newUuid
  let unsubscribe: (() => void) | null = null
  let initPromise: Promise<void> | null = null
  let loading: Promise<void> | null = null
  let isReloadQueued = false

  // ---------------------------------------------------------------- getters
  const expenseCategories = computed(() =>
    categories.value.filter((c) => c.kind === 'expense' && !c.hidden),
  )
  const incomeCategories = computed(() =>
    categories.value.filter((c) => c.kind === 'income' && !c.hidden),
  )

  const categoryById = computed(() => {
    const index = new Map<Uuid, Category>()
    for (const category of [...removedCategories.value, ...categories.value]) {
      index.set(category.id, category)
    }
    return (id: Uuid): Category | null => index.get(id) ?? null
  })

  const monthSummary = computed(() => summarizeMonth(transactions.value))

  /**
   * The category of the most recently ENTERED transaction of this kind in the loaded month,
   * skipping categories that are hidden or deleted now. `null` when there is none.
   */
  const lastUsedCategoryId = computed(() => {
    const usable = new Set(categories.value.filter((c) => !c.hidden).map((c) => c.id))
    return (kind: Kind): Uuid | null => {
      let best: Transaction | null = null
      for (const row of transactions.value) {
        if (row.kind !== kind || !usable.has(row.categoryId)) continue
        if (best === null || compareTimestamps(row.createdAt, best.createdAt) > 0) best = row
      }
      return best?.categoryId ?? null
    }
  })

  // ---------------------------------------------------------------- loading
  function requireRepo(): LedgerStorage {
    if (!repo) throw new DataError('not_ready')
    return repo
  }

  async function loadOnce(): Promise<void> {
    const repository = requireRepo()
    const forMonth = month.value
    const [allCategories, loadedBudgets, loadedRules, loadedTransactions] = await Promise.all([
      repository.listCategories({ includeDeleted: true }),
      repository.listBudgets(),
      repository.listRecurringRules(),
      repository.listTransactions(monthRange(forMonth)),
    ])
    // The month changed or another change arrived while loading: this result may be stale.
    if (isReloadQueued || forMonth !== month.value) return
    categories.value = allCategories.filter((c) => c.deletedAt === null)
    removedCategories.value = allCategories.filter((c) => c.deletedAt !== null)
    budgets.value = loadedBudgets
    rules.value = loadedRules
    transactions.value = loadedTransactions
  }

  async function runLoads(): Promise<void> {
    try {
      while (isReloadQueued) {
        isReloadQueued = false
        await loadOnce()
      }
    } finally {
      loading = null
    }
  }

  /**
   * Reloads state from the repository. Calls made while a load is running are coalesced into one
   * re-run, and the promise resolves only after the run that includes this caller's write.
   */
  function refresh(): Promise<void> {
    requireRepo()
    isReloadQueued = true
    if (!loading) loading = runLoads()
    return loading
  }

  function onRepositoryChange(): void {
    refresh().catch((cause: unknown) => {
      error.value = toDataError(cause).message
    })
  }

  // ---------------------------------------------------------------- actions
  /** Clears the previous error, runs `work`, and on failure records the message and rethrows a DataError. */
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

  async function openAndLoad(options: LedgerInitOptions): Promise<void> {
    clock = options.clock ?? systemClock
    newId = options.newId ?? newUuid
    if (options.clock) month.value = monthOf(today(clock))
    const opened = options.repository
      ? { repository: options.repository, persistent: options.persistent ?? true }
      : await openLedgerRepository({ clock, newId })
    repo = opened.repository
    isRepoOwned = options.repository === undefined
    persistent.value = opened.persistent
    unsubscribe = repo.subscribe(onRepositoryChange)
    // Atomic and idempotent in the repository: a second init() or a second tab seeds nothing.
    await repo.seedDefaultCategories(buildDefaultCategories(newId))
    await refresh()
    ready.value = true
  }

  /** Opens the repository, seeds default categories on first run, loads the current month. Safe to call twice. */
  function init(options: LedgerInitOptions = {}): Promise<void> {
    if (!initPromise) {
      initPromise = guarded(() => openAndLoad(options)).catch((cause: unknown) => {
        teardown()
        initPromise = null
        throw cause
      })
    }
    return initPromise
  }

  function teardown(): void {
    unsubscribe?.()
    unsubscribe = null
    if (isRepoOwned) repo?.close()
    repo = null
    ready.value = false
  }

  /** Stops listening and releases a repository the store opened itself. */
  function dispose(): void {
    teardown()
    initPromise = null
  }

  function clearError(): void {
    error.value = null
  }

  /**
   * Read access for stores that need more than the selected month (reports, recurring runs).
   * Throws `not_ready` before `init()`. Additive: nothing in this file depends on it.
   */
  function getRepository(): LedgerStorage {
    return requireRepo()
  }

  /** The clock `init()` was given (the system clock by default). */
  function getClock(): Clock {
    return clock
  }

  async function setMonth(next: YearMonth): Promise<void> {
    if (!isYearMonth(next)) throw new DataError('invalid_date')
    if (next === month.value) return
    month.value = next
    if (!repo) return
    await guarded(refresh)
  }

  function shiftMonth(delta: number): Promise<void> {
    return setMonth(addMonths(month.value, delta))
  }

  /** The live row from any month, or `null` once it is deleted. */
  function findTransaction(id: Uuid): Promise<Transaction | null> {
    return guarded(() => requireRepo().getTransaction(id))
  }

  function addTransaction(input: TransactionInput): Promise<Transaction> {
    return guarded(async () => {
      const row = await requireRepo().createTransaction({
        ...input,
        createdBy: null,
        createdAt: clock().toISOString(),
        recurringRuleId: null,
        recurringDate: null,
      })
      await refresh()
      return row
    })
  }

  function updateTransaction(id: Uuid, patch: Partial<TransactionInput>): Promise<Transaction> {
    return guarded(async () => {
      const row = await requireRepo().updateTransaction(id, patch)
      await refresh()
      return row
    })
  }

  /** Soft delete. Resolves with `undo`, which restores the row (the "Hoàn tác" toast). */
  function deleteTransaction(id: Uuid): Promise<() => Promise<void>> {
    return guarded(async () => {
      await requireRepo().remove('transactions', id)
      await refresh()
      return () =>
        guarded(async () => {
          await requireRepo().restore('transactions', id)
          await refresh()
        })
    })
  }

  function saveCategory(input: CategoryInput): Promise<Category> {
    return guarded(async () => {
      const repository = requireRepo()
      const existing = categories.value.find((c) => c.id === input.id)
      if (existing && existing.kind !== input.kind) throw new DataError('kind_immutable')
      const saved = existing
        ? await repository.updateCategory(existing.id, {
            name: input.name,
            icon: input.icon,
            color: input.color,
            sortOrder: input.sortOrder,
            hidden: input.hidden,
          })
        : await repository.createCategory({
            id: input.id,
            kind: input.kind,
            name: input.name,
            icon: input.icon,
            color: input.color,
            sortOrder: input.sortOrder ?? nextSortOrder(input.kind),
            hidden: input.hidden ?? false,
          })
      await refresh()
      return saved
    })
  }

  function nextSortOrder(kind: Kind): number {
    const orders = categories.value.filter((c) => c.kind === kind).map((c) => c.sortOrder)
    return Math.max(0, ...orders) + 1
  }

  function setCategoryHidden(id: Uuid, hidden: boolean): Promise<void> {
    return guarded(async () => {
      await requireRepo().updateCategory(id, { hidden })
      await refresh()
    })
  }

  /** Soft delete: transactions keep pointing at it and still display it (`categoryById`). */
  function deleteCategory(id: Uuid): Promise<void> {
    return guarded(async () => {
      await requireRepo().remove('categories', id)
      await refresh()
    })
  }

  /**
   * Gives the categories of `kind` the order of `orderedIds` (sortOrder 1..n). Categories not
   * listed (typically hidden ones) follow, in their current order. Rows are written one by one:
   * if a write fails the already-moved rows keep their new position.
   */
  function reorderCategories(kind: Kind, orderedIds: Uuid[]): Promise<void> {
    return guarded(async () => {
      const repository = requireRepo()
      const ofKind = categories.value.filter((c) => c.kind === kind)
      for (const id of orderedIds) {
        const found = categories.value.find((c) => c.id === id)
        if (!found) throw new DataError('category_missing')
        if (found.kind !== kind) throw new DataError('category_kind_mismatch')
      }
      const listed = [...new Set(orderedIds)]
      const rest = ofKind.filter((c) => !listed.includes(c.id)).map((c) => c.id)
      for (const [index, id] of [...listed, ...rest].entries()) {
        const current = ofKind.find((c) => c.id === id)
        if (current && current.sortOrder !== index + 1) {
          await repository.updateCategory(id, { sortOrder: index + 1 })
        }
      }
      await refresh()
    })
  }

  /**
   * Sets, changes or (with `null`) clears the limit of one category, or of the household total
   * when `categoryId` is null. If sync left two live budgets for the same scope, the newest wins
   * and the others are removed.
   */
  function setBudget(categoryId: Uuid | null, limitVnd: number | null): Promise<Budget | null> {
    return guarded(async () => {
      const repository = requireRepo()
      const matches = (await repository.listBudgets())
        .filter((b) => b.categoryId === categoryId)
        .sort((a, b) => compareTimestamps(b.updatedAt, a.updatedAt))
      const [current, ...extras] = matches
      for (const extra of extras) await repository.remove('budgets', extra.id)
      let saved: Budget | null = null
      if (limitVnd === null) {
        if (current) await repository.remove('budgets', current.id)
      } else if (current) {
        saved = await repository.updateBudget(current.id, { limitVnd })
      } else {
        saved = await repository.createBudget({ categoryId, limitVnd })
      }
      await refresh()
      return saved
    })
  }

  function saveRule(input: RuleInput): Promise<RecurringRule> {
    return guarded(async () => {
      const repository = requireRepo()
      const existing = rules.value.find((r) => r.id === input.id)
      const fields = {
        kind: input.kind,
        amountVnd: input.amountVnd,
        categoryId: input.categoryId,
        note: input.note,
        frequency: input.frequency,
        startOn: input.startOn,
        endOn: input.endOn,
        generateFrom: input.generateFrom,
        active: input.active,
      }
      const saved = existing
        ? await repository.updateRecurringRule(existing.id, fields)
        : await repository.createRecurringRule({
            ...fields,
            id: input.id,
            active: input.active ?? true,
            createdBy: null,
          })
      await refresh()
      return saved
    })
  }

  function setRuleActive(id: Uuid, active: boolean): Promise<void> {
    return guarded(async () => {
      await requireRepo().updateRecurringRule(id, { active })
      await refresh()
    })
  }

  function deleteRule(id: Uuid): Promise<void> {
    return guarded(async () => {
      await requireRepo().remove('recurring_rules', id)
      await refresh()
    })
  }

  return {
    ready,
    month,
    categories,
    budgets,
    rules,
    transactions,
    error,
    persistent,
    expenseCategories,
    incomeCategories,
    categoryById,
    monthSummary,
    lastUsedCategoryId,
    init,
    dispose,
    clearError,
    getRepository,
    getClock,
    setMonth,
    shiftMonth,
    findTransaction,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    saveCategory,
    setCategoryHidden,
    deleteCategory,
    reorderCategories,
    setBudget,
    saveRule,
    setRuleActive,
    deleteRule,
  }
})
