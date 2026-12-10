/**
 * Report maths for the Báo cáo screen: pure functions, no Vue, no IO. Design: docs/DATA-LAYER.md.
 *
 * Money is whole dong. Sums are accumulated as BigInt and converted back at the end, and the
 * percentage split is done in BigInt, so amounts near Number.MAX_SAFE_INTEGER do not lose
 * precision while being multiplied by 100.
 *
 * Dates are local-calendar strings ('YYYY-MM-DD' / 'YYYY-MM'). The helpers at the bottom are
 * private to this file because src/domain/dates.ts is owned by someone else; swap them for that
 * module when it settles.
 */
import type { Category, DateRange, IsoDate, Kind, Transaction, Uuid, YearMonth } from '@/data/types'

// ---------------------------------------------------------------------------------------------
// Category totals (donut)
// ---------------------------------------------------------------------------------------------

export const OTHER_SLICE_KEY = 'other'
export const UNKNOWN_SLICE_KEY = 'unknown'
export const OTHER_SLICE_NAME = 'Khác'
export const UNKNOWN_SLICE_NAME = 'Không rõ'
/** Colour slot (--cat-10, the neutral stone) used for "Khác" and for rows without a category. */
export const NEUTRAL_COLOR_SLOT = 10

export interface CategorySlice {
  /** Category id, or OTHER_SLICE_KEY / UNKNOWN_SLICE_KEY. Unique within one result. */
  key: string
  /** `null` for the "Khác" bucket and for rows whose category row is missing. */
  categoryId: Uuid | null
  name: string
  /** Icon key, or '' for the buckets. */
  icon: string
  /** Colour slot 1..10 (--cat-N). */
  color: number
  amountVnd: number
  /** Whole percent. The shares of all slices of one result sum to exactly 100 (or 0 when empty). */
  sharePct: number
  /** True for the "Khác" bucket. */
  isOther: boolean
  /** How many categories were merged into this slice (1 for a normal slice). */
  categoryCount: number
}

export interface CategoryTotals {
  kind: Kind
  totalVnd: number
  /** Largest first; the "Khác" bucket, when present, is always last. */
  slices: CategorySlice[]
}

export interface CategoryTotalsOptions {
  /** How many named slices to keep before the rest is merged into "Khác". Default 6. */
  maxSlices?: number
  /** Restrict to a date range (inclusive). Without it every transaction passed in counts. */
  range?: DateRange
  otherName?: string
  unknownName?: string
}

export const DEFAULT_MAX_SLICES = 6

type Bucket = {
  key: string
  category: Category | null
  amount: bigint
}

function toWhole(amount: number): bigint | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  return BigInt(Math.trunc(amount))
}

function inRange(date: IsoDate, range: DateRange | undefined): boolean {
  return !range || (date >= range.from && date <= range.to)
}

function compareBuckets(a: Bucket, b: Bucket): number {
  if (a.amount !== b.amount) return a.amount > b.amount ? -1 : 1
  // Ties: the user's own category order, then name, then id, so the order is stable.
  const sa = a.category?.sortOrder ?? Number.MAX_SAFE_INTEGER
  const sb = b.category?.sortOrder ?? Number.MAX_SAFE_INTEGER
  if (sa !== sb) return sa - sb
  const byName = (a.category?.name ?? '').localeCompare(b.category?.name ?? '', 'vi')
  if (byName !== 0) return byName
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
}

/**
 * Largest-remainder rounding of `amounts` to whole percents that sum to exactly 100.
 * Ties on the remainder go to the larger amount, then to the earlier index.
 */
export function splitPercent(amounts: readonly bigint[]): number[] {
  const total = amounts.reduce((s, a) => s + a, 0n)
  if (total <= 0n) return amounts.map(() => 0)
  const floors = amounts.map((a) => (a * 100n) / total)
  const rems = amounts.map((a) => (a * 100n) % total)
  let left = 100 - floors.reduce((s, f) => s + Number(f), 0)
  const order = amounts
    .map((_, i) => i)
    .sort((i, j) => {
      const ri = rems[i] as bigint
      const rj = rems[j] as bigint
      if (ri !== rj) return ri > rj ? -1 : 1
      const ai = amounts[i] as bigint
      const aj = amounts[j] as bigint
      if (ai !== aj) return ai > aj ? -1 : 1
      return i - j
    })
  const out = floors.map((f) => Number(f))
  for (const i of order) {
    if (left <= 0) break
    out[i] = (out[i] as number) + 1
    left--
  }
  return out
}

/**
 * Totals per category for one kind, ready for the donut.
 *
 * - Soft-deleted transactions are ignored. Soft-deleted or hidden categories still count under
 *   their own name (history must not change when a category is archived).
 * - A transaction whose category row is missing counts under "Không rõ".
 * - More than `maxSlices` categories: the top `maxSlices` stay and the rest merge into "Khác".
 *   A single leftover category is shown as itself, not as a one-item "Khác".
 */
export function categoryTotals(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  kind: Kind,
  options: CategoryTotalsOptions = {},
): CategoryTotals {
  const maxSlices = Math.max(1, Math.floor(options.maxSlices ?? DEFAULT_MAX_SLICES))
  const byId = new Map<Uuid, Category>(categories.map((c) => [c.id, c]))
  const buckets = new Map<string, Bucket>()

  for (const tx of transactions) {
    if (tx.kind !== kind || tx.deletedAt !== null || !inRange(tx.occurredOn, options.range))
      continue
    const amount = toWhole(tx.amountVnd)
    if (amount === null) continue
    const category = byId.get(tx.categoryId) ?? null
    const key = category ? category.id : UNKNOWN_SLICE_KEY
    const bucket = buckets.get(key)
    if (bucket) bucket.amount += amount
    else buckets.set(key, { key, category, amount })
  }

  const sorted = [...buckets.values()].sort(compareBuckets)
  const total = sorted.reduce((s, b) => s + b.amount, 0n)

  let kept = sorted
  let rest: Bucket[] = []
  if (sorted.length > maxSlices + 1) {
    kept = sorted.slice(0, maxSlices)
    rest = sorted.slice(maxSlices)
  }

  const rows: Array<{ slice: Omit<CategorySlice, 'sharePct'>; amount: bigint }> = kept.map((b) => ({
    amount: b.amount,
    slice: {
      key: b.key,
      categoryId: b.category?.id ?? null,
      name: b.category?.name ?? options.unknownName ?? UNKNOWN_SLICE_NAME,
      icon: b.category?.icon ?? '',
      color: b.category?.color ?? NEUTRAL_COLOR_SLOT,
      amountVnd: Number(b.amount),
      isOther: false,
      categoryCount: 1,
    },
  }))
  if (rest.length > 0) {
    const amount = rest.reduce((s, b) => s + b.amount, 0n)
    rows.push({
      amount,
      slice: {
        key: OTHER_SLICE_KEY,
        categoryId: null,
        name: options.otherName ?? OTHER_SLICE_NAME,
        icon: '',
        color: NEUTRAL_COLOR_SLOT,
        amountVnd: Number(amount),
        isOther: true,
        categoryCount: rest.length,
      },
    })
  }

  const shares = splitPercent(rows.map((r) => r.amount))
  return {
    kind,
    totalVnd: Number(total),
    slices: rows.map((r, i) => ({ ...r.slice, sharePct: shares[i] as number })),
  }
}

// ---------------------------------------------------------------------------------------------
// Per month (bars) and trend (lines)
// ---------------------------------------------------------------------------------------------

export interface MonthTotals {
  month: YearMonth
  incomeVnd: number
  expenseVnd: number
  /** income - expense; negative when the month overspent. */
  netVnd: number
  /** Number of transactions counted. */
  count: number
}

/** One entry per requested month, in the order given, zero months included. */
export function monthlyTotals(
  transactions: readonly Transaction[],
  months: readonly YearMonth[],
): MonthTotals[] {
  const acc = new Map<YearMonth, { income: bigint; expense: bigint; count: number }>()
  for (const m of months) acc.set(m, { income: 0n, expense: 0n, count: 0 })
  for (const tx of transactions) {
    if (tx.deletedAt !== null) continue
    const slot = acc.get(tx.occurredOn.slice(0, 7))
    const amount = toWhole(tx.amountVnd)
    if (!slot || amount === null) continue
    if (tx.kind === 'income') slot.income += amount
    else slot.expense += amount
    slot.count++
  }
  return months.map((month) => {
    const s = acc.get(month) as { income: bigint; expense: bigint; count: number }
    return {
      month,
      incomeVnd: Number(s.income),
      expenseVnd: Number(s.expense),
      netVnd: Number(s.income - s.expense),
      count: s.count,
    }
  })
}

export type TrendMetric = 'net' | 'expense' | 'income'

export interface TrendPoint {
  month: YearMonth
  value: number
}

export interface Trend {
  metric: TrendMetric
  points: TrendPoint[]
  /** 0 for an empty series. */
  min: number
  max: number
  /** First month holding the min / max, or null for an empty series. */
  minMonth: YearMonth | null
  maxMonth: YearMonth | null
  /** Mean of the values rounded to whole dong (0 for an empty series). */
  average: number
}

export function trend(monthly: readonly MonthTotals[], metric: TrendMetric = 'net'): Trend {
  const points: TrendPoint[] = monthly.map((m) => ({
    month: m.month,
    value: metric === 'net' ? m.netVnd : metric === 'expense' ? m.expenseVnd : m.incomeVnd,
  }))
  const first = points[0]
  if (!first) {
    return { metric, points, min: 0, max: 0, minMonth: null, maxMonth: null, average: 0 }
  }
  let min = first
  let max = first
  let sum = 0n
  for (const p of points) {
    if (p.value < min.value) min = p
    if (p.value > max.value) max = p
    sum += BigInt(Math.trunc(p.value))
  }
  const average = Number(sum / BigInt(points.length))
  return {
    metric,
    points,
    min: min.value,
    max: max.value,
    minMonth: min.month,
    maxMonth: max.month,
    average,
  }
}

export interface PeriodTotals {
  incomeVnd: number
  expenseVnd: number
  netVnd: number
  count: number
}

/** Income, expense and net over every transaction passed in, or only those inside `range`. */
export function periodTotals(
  transactions: readonly Transaction[],
  range?: DateRange,
): PeriodTotals {
  let income = 0n
  let expense = 0n
  let count = 0
  for (const tx of transactions) {
    if (tx.deletedAt !== null || !inRange(tx.occurredOn, range)) continue
    const amount = toWhole(tx.amountVnd)
    if (amount === null) continue
    if (tx.kind === 'income') income += amount
    else expense += amount
    count++
  }
  return {
    incomeVnd: Number(income),
    expenseVnd: Number(expense),
    netVnd: Number(income - expense),
    count,
  }
}

// ---------------------------------------------------------------------------------------------
// Range presets
// ---------------------------------------------------------------------------------------------

export const REPORT_PRESETS = [
  'this-month',
  'last-month',
  'last-3-months',
  'last-6-months',
  'this-year',
] as const
export type ReportPreset = (typeof REPORT_PRESETS)[number]

export interface ReportRange extends DateRange {
  /** Every month the range touches, oldest first. */
  months: YearMonth[]
}

/**
 * The window for a range-selector preset. `today` is a local-calendar date ('YYYY-MM-DD') or a
 * Date read with its local getters (default: now).
 *
 * - this-month / last-month: that calendar month.
 * - last-3-months / last-6-months: the current month and the 2 / 5 before it, ending at the end
 *   of the current month.
 * - this-year: January to the current month (not the 12 months, so the bars have no empty future).
 *
 * `to` is always the last day of the last month, never "today", so the range is stable all month.
 */
export function reportRange(preset: ReportPreset, today: Date | IsoDate = new Date()): ReportRange {
  const current = currentMonth(today)
  let first: YearMonth
  let last: YearMonth
  switch (preset) {
    case 'this-month':
      first = last = current
      break
    case 'last-month':
      first = last = shiftMonth(current, -1)
      break
    case 'last-3-months':
      first = shiftMonth(current, -2)
      last = current
      break
    case 'last-6-months':
      first = shiftMonth(current, -5)
      last = current
      break
    case 'this-year':
      first = `${current.slice(0, 4)}-01`
      last = current
      break
  }
  return {
    from: `${first}-01`,
    to: `${last}-${pad2(daysInMonth(last))}`,
    months: monthsBetween(first, last),
  }
}

// ---------------------------------------------------------------------------------------------
// Private local-calendar helpers (no Date/timezone arithmetic, so DST and UTC offsets are moot)
// ---------------------------------------------------------------------------------------------

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function currentMonth(today: Date | IsoDate): YearMonth {
  if (typeof today === 'string') return today.slice(0, 7)
  return `${String(today.getFullYear()).padStart(4, '0')}-${pad2(today.getMonth() + 1)}`
}

function parseMonth(month: YearMonth): { y: number; m: number } {
  return { y: Number(month.slice(0, 4)), m: Number(month.slice(5, 7)) }
}

export function shiftMonth(month: YearMonth, delta: number): YearMonth {
  const { y, m } = parseMonth(month)
  const index = y * 12 + (m - 1) + delta
  const year = Math.floor(index / 12)
  return `${String(year).padStart(4, '0')}-${pad2(index - year * 12 + 1)}`
}

function daysInMonth(month: YearMonth): number {
  const { y, m } = parseMonth(month)
  if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31
}

/** Inclusive list of months from `first` to `last` (empty when `last` is before `first`). */
export function monthsBetween(first: YearMonth, last: YearMonth): YearMonth[] {
  const out: YearMonth[] = []
  for (let m = first; m <= last && out.length < 1200; m = shiftMonth(m, 1)) out.push(m)
  return out
}
