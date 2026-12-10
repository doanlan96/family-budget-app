import { type MoneyFormatter, monthLong, type TrendPoint, type TrendSpoken } from './chartKit'

/** Latest value, its change, and the extremes of one series. `null` when there are no months. */
export function spokenTrend(series: {
  label: string
  months: readonly string[]
  values: readonly number[]
  formatValue: MoneyFormatter
}): TrendSpoken | null {
  const { label, months, values, formatValue } = series
  const latest = values.at(-1)
  if (latest === undefined) return null
  const point = (index: number): TrendPoint => ({
    month: monthLong(months[index] ?? ''),
    value: formatValue(values[index] ?? 0),
  })
  const previous = values.at(-2)
  const delta = previous === undefined ? null : latest - previous
  return {
    label,
    latest: point(values.length - 1),
    change:
      delta === null
        ? null
        : {
            direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'same',
            value: formatValue(Math.abs(delta)),
          },
    // On a tie the most recent month is named.
    highest: point(values.lastIndexOf(Math.max(...values))),
    lowest: point(values.lastIndexOf(Math.min(...values))),
  }
}
