/**
 * Budgets of the month the user is looking at. It owns no data: it composes the ledger store
 * (budgets, categories and the loaded month's transactions), so it reacts on its own to a new
 * transaction, a month change and rows applied by sync. Writes go through `ledger.setBudget`.
 *
 * The ledger only loads the selected month, so "the month of the budgets" IS `ledger.month`.
 * Use `shiftMonth` here (or `ledger.setMonth`) to change it.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { toDataError } from '../data/errors'
import type { Budget, Uuid } from '../data/types'
import {
  alerts,
  type BudgetStatus,
  budgetStatuses,
  categoriesWithoutBudget,
  sortBySeverity,
} from '../domain/budget'
import { formatMonthLabel } from '../domain/dates'
import { formatVnd, MAX_AMOUNT_VND } from '../domain/money'
import { useLedgerStore } from './ledger'

/** What the actions answer with: the UI shows `message` as is, nothing is thrown at it. */
export type BudgetResult = { ok: true; budget: Budget | null } | { ok: false; message: string }

export const BUDGET_MESSAGES = {
  invalidLimit: 'Nhập hạn mức là số tiền lớn hơn 0.',
  tooLarge: `Hạn mức tối đa ${formatVnd(MAX_AMOUNT_VND)}.`,
  noCategory: 'Không tìm thấy danh mục này.',
  notExpense: 'Chỉ đặt hạn mức cho danh mục chi.',
  notReady: 'Dữ liệu chưa sẵn sàng, thử lại sau giây lát.',
} as const

export const useBudgetStore = defineStore('budgets', () => {
  const ledger = useLedgerStore()

  /** The last failure of a write or month change, for the screen to show. `null` when fine. */
  const error = ref<string | null>(null)
  const isSaving = ref(false)
  /** Month changes still waiting for their transactions (taps can overlap). */
  const pendingMonthLoads = ref(0)
  /** True from the moment the month changes until its transactions are in. */
  const isMonthLoading = computed(() => pendingMonthLoads.value > 0)

  const month = computed(() => ledger.month)
  const monthLabel = computed(() => formatMonthLabel(ledger.month))
  const isReady = computed(() => ledger.ready && !isMonthLoading.value)

  /** Household total first (when set), then categories in category order. */
  const statuses = computed<BudgetStatus[]>(() =>
    budgetStatuses(ledger.budgets, ledger.transactions, ledger.categories, ledger.month),
  )
  /** The household total limit, or `null` when none is set. */
  const total = computed<BudgetStatus | null>(
    () => statuses.value.find((status) => status.category === null) ?? null,
  )
  /** Category budgets, worst first. */
  const categoryStatuses = computed<BudgetStatus[]>(() =>
    sortBySeverity(statuses.value.filter((status) => status.category !== null)),
  )
  /** Visible expense categories without a limit, for the "Chưa đặt hạn mức" group. */
  const unsetCategories = computed(() => categoriesWithoutBudget(ledger.budgets, ledger.categories))
  /** Warning and over statuses (total included), worst first. */
  const alertList = computed<BudgetStatus[]>(() => alerts(statuses.value))
  /** Every expense of the viewed month, with or without a limit (for the total card). */
  const monthExpenseVnd = computed(() => ledger.monthSummary.expenseVnd)
  /** Nothing to show yet: no total and no category limit. */
  const isEmpty = computed(() => statuses.value.length === 0)

  function fail(message: string): BudgetResult {
    error.value = message
    return { ok: false, message }
  }

  function checkLimit(limitVnd: number): string | null {
    if (!Number.isSafeInteger(limitVnd) || limitVnd <= 0) return BUDGET_MESSAGES.invalidLimit
    if (limitVnd > MAX_AMOUNT_VND) return BUDGET_MESSAGES.tooLarge
    return null
  }

  function checkScope(categoryId: Uuid | null): string | null {
    if (!ledger.ready) return BUDGET_MESSAGES.notReady
    if (categoryId === null) return null
    const category = ledger.categories.find((c) => c.id === categoryId)
    if (!category) return BUDGET_MESSAGES.noCategory
    return category.kind === 'expense' ? null : BUDGET_MESSAGES.notExpense
  }

  async function write(categoryId: Uuid | null, limitVnd: number | null): Promise<BudgetResult> {
    isSaving.value = true
    error.value = null
    try {
      const budget = await ledger.setBudget(categoryId, limitVnd)
      return { ok: true, budget }
    } catch (cause) {
      return fail(toDataError(cause).message)
    } finally {
      isSaving.value = false
    }
  }

  /**
   * Sets or changes the limit of a category, or of the household total when `categoryId` is
   * `null`. `limitVnd` must be a whole number of dong from 1 to `MAX_AMOUNT_VND`.
   */
  async function setLimit(categoryId: Uuid | null, limitVnd: number): Promise<BudgetResult> {
    error.value = null
    const problem = checkScope(categoryId) ?? checkLimit(limitVnd)
    if (problem) return fail(problem)
    return write(categoryId, limitVnd)
  }

  /** Removes the limit. Clearing a limit that does not exist is fine. */
  async function clearLimit(categoryId: Uuid | null): Promise<BudgetResult> {
    error.value = null
    const problem = checkScope(categoryId)
    if (problem) return fail(problem)
    return write(categoryId, null)
  }

  /** Moves the viewed month by `delta` (the ledger reloads its transactions). */
  async function shiftMonth(delta: number): Promise<void> {
    pendingMonthLoads.value += 1
    error.value = null
    try {
      await ledger.shiftMonth(delta)
    } catch (cause) {
      error.value = toDataError(cause).message
    } finally {
      pendingMonthLoads.value -= 1
    }
  }

  function clearError(): void {
    error.value = null
  }

  return {
    error,
    isSaving,
    isMonthLoading,
    isReady,
    month,
    monthLabel,
    statuses,
    total,
    categoryStatuses,
    unsetCategories,
    alertList,
    monthExpenseVnd,
    isEmpty,
    setLimit,
    clearLimit,
    shiftMonth,
    clearError,
  }
})
