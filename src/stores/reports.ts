/**
 * Data behind the Báo cáo screen. Like the budget store, the month is `ledger.month` and the
 * categories come from the ledger store. The ledger only loads that one month, so the six-month
 * window the charts need is read here through the repository.
 *
 * The screen calls `load()` whenever the ledger changes: the ledger store reloads (and replaces
 * `transactions`) after every committed write, local or from sync, whatever month it touched.
 */
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { toDataError } from '../data/errors'
import type { Category, Kind, Transaction, YearMonth } from '../data/types'
import {
  categoryTotals,
  monthlyTotals,
  type ReportPreset,
  reportRange,
  trend,
} from '../domain/reports'
import { useLedgerStore } from './ledger'

/** Months covered by the donut. The bars and the trend always show six. */
export type ReportSpan = '1' | '3' | '6'

const SPAN_PRESETS: Record<ReportSpan, ReportPreset> = {
  '1': 'this-month',
  '3': 'last-3-months',
  '6': 'last-6-months',
}

/** Name of the bucket that holds everything after the six largest categories. */
const REST_NAME = 'Còn lại'

interface Snapshot {
  /** Last month of the window. */
  month: YearMonth
  transactions: Transaction[]
}

export const useReportsStore = defineStore('reports', () => {
  const ledger = useLedgerStore()

  const span = ref<ReportSpan>('1')
  const kind = ref<Kind>('expense')
  const error = ref<string | null>(null)
  const pending = ref(0)
  /** Month and rows are swapped together, so a new label never sits above old numbers. */
  const snapshot = shallowRef<Snapshot | null>(null)
  let latest = 0

  async function load(): Promise<void> {
    if (!ledger.ready) return
    const month = ledger.month
    const request = ++latest
    pending.value += 1
    try {
      const { from, to } = reportRange('last-6-months', `${month}-01`)
      const transactions = await ledger.getRepository().listTransactions({ from, to })
      // A newer request was started meanwhile: this answer is stale.
      if (request !== latest) return
      snapshot.value = { month, transactions }
      error.value = null
    } catch (cause) {
      if (request === latest) error.value = toDataError(cause).message
    } finally {
      pending.value -= 1
    }
  }

  const isBusy = computed(() => pending.value > 0)
  const month = computed(() => snapshot.value?.month ?? ledger.month)
  const rows = computed(() => snapshot.value?.transactions ?? [])
  /** Nothing at all in the six months on screen. */
  const isEmpty = computed(() => rows.value.length === 0)

  const monthly = computed(() =>
    monthlyTotals(rows.value, reportRange('last-6-months', `${month.value}-01`).months),
  )

  /** Soft-deleted categories included, so history keeps its names. */
  const usedCategories = computed(() => {
    const ids = new Set(rows.value.map((row) => row.categoryId))
    return [...ids]
      .map((id) => ledger.categoryById(id))
      .filter((category): category is Category => category !== null)
  })

  const donut = computed(() =>
    categoryTotals(rows.value, usedCategories.value, kind.value, {
      range: reportRange(SPAN_PRESETS[span.value], `${month.value}-01`),
      otherName: REST_NAME,
    }),
  )

  /**
   * Average of income minus expense per month, counted from the first month of the window that
   * has an entry: months before the household started writing would drag the average to zero.
   */
  const saving = computed(() => {
    const first = monthly.value.findIndex((m) => m.count > 0)
    const counted = first < 0 ? [] : monthly.value.slice(first)
    return {
      averageVnd: trend(counted, 'net').average,
      months: counted.length,
      since: counted[0]?.month ?? null,
    }
  })

  return {
    span,
    kind,
    error,
    isBusy,
    snapshot,
    month,
    isEmpty,
    monthly,
    donut,
    saving,
    load,
  }
})
