/**
 * Shared, pure helpers for the SVG charts: axis scale, month labels and the default Vietnamese
 * strings. The app has no i18n layer yet, so every chart takes an optional `labels` prop that is
 * merged over these defaults; when `t()` lands, pass its strings through that prop.
 */

export type MoneyFormatter = (value: number) => string

export interface AxisScale {
  min: number
  max: number
  step: number
  ticks: number[]
}

/** 1, 2, 2.5, 5 x 10^k: the first "nice" step that is at least `raw`. */
function niceStep(raw: number): number {
  const exp = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * exp >= raw) return m * exp
  }
  return 10 * exp
}

/**
 * A readable axis that always contains 0 and every value. Aims for `maxTicks` intervals at most
 * (default 4), so a huge value does not produce dozens of lines and a flat or empty series still
 * gets a sane scale.
 */
export function niceScale(lowest: number, highest: number, intervals = 4): AxisScale {
  const lo = Math.min(0, Number.isFinite(lowest) ? lowest : 0)
  const hi = Math.max(0, Number.isFinite(highest) ? highest : 0)
  if (hi === 0 && lo === 0) return { min: 0, max: 1, step: 1, ticks: [0, 1] }
  const step = niceStep((hi - lo) / intervals)
  const min = Math.floor(lo / step) * step
  const max = Math.ceil(hi / step) * step
  const ticks: number[] = []
  const count = Math.round((max - min) / step)
  for (let i = 0; i <= count; i++) ticks.push(min + i * step)
  return { min, max, step, ticks }
}

/** 'YYYY-MM' -> 'T12' */
export function monthShort(month: string): string {
  return `T${Number(month.slice(5, 7))}`
}

/** 'YYYY-MM' -> 'Tháng 12/2026' */
export function monthLong(month: string): string {
  return `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`
}

/** Rough pixel width of a tick label, used to size the left margin of an axis. */
export function tickLabelWidth(labels: readonly string[], charWidth = 6.4): number {
  const longest = labels.reduce((m, s) => Math.max(m, s.length), 1)
  return Math.min(72, Math.max(24, Math.ceil(longest * charWidth) + 10))
}

export const MIN_VISIBLE_BAR = 2

export interface TrendPoint {
  month: string
  value: string
}

/** What a screen reader hears about one line of the trend chart, already formatted. */
export interface TrendSpoken {
  label: string
  latest: TrendPoint
  /** Against the month before. `null` when there is only one month. */
  change: { direction: 'up' | 'down' | 'same'; value: string } | null
  highest: TrendPoint
  lowest: TrendPoint
}

export interface ChartLabels {
  income: string
  expense: string
  net: string
  month: string
  total: string
  totalExpense: string
  totalIncome: string
  emptyExpense: string
  emptyIncome: string
  emptyMonths: string
  other: string
  donutTitle: (kind: 'expense' | 'income', total: string, parts: string) => string
  barsTitle: (months: number, income: string, expense: string) => string
  barLabel: (month: string, income: string, expense: string) => string
  trendTitle: (months: number, parts: string) => string
  trendPart: (series: TrendSpoken) => string
  tableCategory: string
  tableAmount: string
  tableShare: string
  tableCaptionBars: string
  tableCaptionTrend: string
  legendLabel: string
  selectedReadout: string
}

export const DEFAULT_LABELS: ChartLabels = {
  income: 'Thu',
  expense: 'Chi',
  net: 'Để dành',
  month: 'Tháng',
  total: 'Tổng',
  totalExpense: 'Tổng chi',
  totalIncome: 'Tổng thu',
  emptyExpense: 'Chưa có chi tiêu trong khoảng này',
  emptyIncome: 'Chưa có khoản thu trong khoảng này',
  emptyMonths: 'Chưa có dữ liệu để vẽ biểu đồ',
  other: 'Khác',
  donutTitle: (kind, total, parts) =>
    `Biểu đồ tròn ${kind === 'income' ? 'thu' : 'chi'} theo danh mục, tổng ${total}. ${parts}`,
  barsTitle: (months, income, expense) =>
    `Biểu đồ cột thu và chi ${months} tháng. Tổng thu ${income}, tổng chi ${expense}.`,
  barLabel: (month, income, expense) => `${month}: thu ${income}, chi ${expense}`,
  trendTitle: (months, parts) => `Xu hướng ${months} tháng. ${parts}`,
  trendPart: ({ label, latest, change, highest, lowest }) => {
    const now = `${label}: ${latest.month} là ${latest.value}`
    if (!change) return `${now}.`
    const word = change.direction === 'up' ? 'tăng' : 'giảm'
    const delta =
      change.direction === 'same'
        ? 'không đổi so với tháng trước'
        : `${word} ${change.value} so với tháng trước`
    return `${now}, ${delta}. Cao nhất ${highest.value} (${highest.month}), thấp nhất ${lowest.value} (${lowest.month}).`
  },
  tableCategory: 'Danh mục',
  tableAmount: 'Số tiền',
  tableShare: 'Tỷ lệ',
  tableCaptionBars: 'Thu và chi theo tháng',
  tableCaptionTrend: 'Xu hướng theo tháng',
  legendLabel: 'Chi tiết theo danh mục',
  selectedReadout: 'Tháng đang chọn',
}

export function mergeLabels(extra: Partial<ChartLabels> | undefined): ChartLabels {
  return extra ? { ...DEFAULT_LABELS, ...extra } : DEFAULT_LABELS
}

export interface TrendSeries {
  id: string
  /** Decides colour, line style and marker shape (never colour alone). */
  kind: 'income' | 'expense' | 'net'
  /** Overrides the default label for the kind ("Thu", "Chi", "Để dành"). */
  label?: string
  /** Tint the area under this line. Default: only when it is the single series (two overlapping areas turn muddy). */
  area?: boolean
  /** One value per month, same order and length as the chart's `months`. */
  values: readonly number[]
}
