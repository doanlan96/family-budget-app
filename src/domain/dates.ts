/**
 * Local-calendar date helpers.
 *
 * Dates cross the app as `YYYY-MM-DD` strings in the user's local calendar. The pitfall these
 * helpers avoid: `date.toISOString().slice(0, 10)` is the UTC date, which is "yesterday" for a
 * user in Vietnam (UTC+7) between 00:00 and 07:00. Only `toIsoDate` and `today` read the machine
 * time zone (local getters); all other arithmetic works on the calendar components through
 * `Date.UTC`, so it is independent of the time zone and of daylight-saving changes.
 */
import type { IsoDate, YearMonth } from '../data/types'

/** Source of "now". Injected so tests (and the store) never depend on the wall clock. */
export type Clock = () => Date

export const systemClock: Clock = () => new Date()

export interface MonthBounds {
  from: IsoDate
  to: IsoDate
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const YEAR_MONTH_PATTERN = /^(\d{4})-(\d{2})$/
const MIN_YEAR = 1000

const WEEKDAY_LABELS = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
] as const

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0')
}

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day))
}

/** `Date` (local calendar) to `YYYY-MM-DD`. */
export function toIsoDate(date: Date): IsoDate {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The user's today, from the injected clock. */
export function today(clock: Clock = systemClock): IsoDate {
  return toIsoDate(clock())
}

export interface DateParts {
  year: number
  month: number
  day: number
}

/** Parses a real calendar date; `null` for bad shapes and impossible dates such as 2026-02-30. */
export function parseIsoDate(value: string): DateParts | null {
  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < MIN_YEAR || month < 1 || month > 12 || day < 1) return null
  const check = utcDate(year, month, day)
  if (check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null
  return { year, month, day }
}

export function isIsoDate(value: string): boolean {
  return parseIsoDate(value) !== null
}

export function isYearMonth(value: string): boolean {
  const match = YEAR_MONTH_PATTERN.exec(value)
  if (!match) return false
  const month = Number(match[2])
  return Number(match[1]) >= MIN_YEAR && month >= 1 && month <= 12
}

function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const match = YEAR_MONTH_PATTERN.exec(ym)
  if (!isYearMonth(ym) || !match) throw new RangeError(`Invalid year-month: ${ym}`)
  return { year: Number(match[1]), month: Number(match[2]) }
}

/** Month of an ISO date, or of a `Date` in the local calendar. */
export function monthOf(date: IsoDate | Date): YearMonth {
  if (typeof date === 'string') return date.slice(0, 7)
  return toIsoDate(date).slice(0, 7)
}

export function daysInMonth(ym: YearMonth): number {
  const { year, month } = parseYearMonth(ym)
  return utcDate(year, month + 1, 0).getUTCDate()
}

/** First and last day of the month, both inclusive. */
export function monthRange(ym: YearMonth): MonthBounds {
  return { from: `${ym}-01`, to: `${ym}-${pad(daysInMonth(ym))}` }
}

export function addMonths(ym: YearMonth, delta: number): YearMonth {
  const { year, month } = parseYearMonth(ym)
  const total = year * 12 + (month - 1) + delta
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`
}

export function addDays(date: IsoDate, delta: number): IsoDate {
  const parts = parseIsoDate(date)
  if (!parts) throw new RangeError(`Invalid date: ${date}`)
  const moved = utcDate(parts.year, parts.month, parts.day + delta)
  return `${pad(moved.getUTCFullYear(), 4)}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: IsoDate): number {
  const parts = parseIsoDate(date)
  if (!parts) throw new RangeError(`Invalid date: ${date}`)
  return utcDate(parts.year, parts.month, parts.day).getUTCDay()
}

/** Sorts ISO dates (and year-months): negative when `a` is earlier. */
export function compareIso(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

/** `Thứ Ba, 9 tháng 12`; the year is appended when it differs from today's. */
export function formatDayLabel(date: IsoDate, todayDate: IsoDate): string {
  if (date === todayDate) return 'Hôm nay'
  if (date === addDays(todayDate, -1)) return 'Hôm qua'
  const parts = parseIsoDate(date)
  if (!parts) return date
  const weekday = WEEKDAY_LABELS[weekdayOf(date)]
  const base = `${weekday}, ${parts.day} tháng ${parts.month}`
  const todayYear = parseIsoDate(todayDate)?.year
  return todayYear === parts.year ? base : `${base}, ${parts.year}`
}

/** `Tháng 12, 2026`. */
export function formatMonthLabel(ym: YearMonth): string {
  const { year, month } = parseYearMonth(ym)
  return `Tháng ${month}, ${year}`
}

/** `Thứ Tư, 9 tháng 12, 2026`: always spelled out with the year, never `Hôm nay`. */
export function formatFullDate(date: IsoDate): string {
  const parts = parseIsoDate(date)
  if (!parts) return date
  return `${WEEKDAY_LABELS[weekdayOf(date)]}, ${parts.day} tháng ${parts.month}, ${parts.year}`
}
