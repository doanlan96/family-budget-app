/**
 * Recurrence maths for recurring rules (phase 4): pure functions, no Vue, no IO.
 *
 * Dates are local-calendar `YYYY-MM-DD` strings; all arithmetic runs on calendar components
 * (`Date.UTC`), so it never depends on the machine time zone or on daylight-saving changes.
 *
 * The n-th occurrence of a rule is computed from `startOn` and `n`, never from the previous
 * occurrence. That is what stops month-end drift: a rule starting on Jan 31 runs
 * Jan 31, Feb 28, Mar 31 (not Mar 28), Apr 30, May 31, ...
 *
 *   weekly   startOn + 7n days (same weekday as startOn)
 *   monthly  same day of month as startOn, clamped to the last day of a shorter month
 *   yearly   same month and day as startOn; Feb 29 becomes Feb 28 in a non-leap year
 *
 * `generateFrom`, when set, hides everything before it without changing the rhythm of `startOn`.
 *
 * `endOn` is inclusive. An inactive rule produces nothing. Every list is capped (see
 * `MAX_OCCURRENCES`) so a typo such as a start date in year 1000 cannot freeze the app.
 */
import type { Frequency, IsoDate, RecurringRule } from '../data/types'
import { addDays, compareIso, daysInMonth, isIsoDate, parseIsoDate, weekdayOf } from './dates'

/** The part of a rule the maths needs; a form draft satisfies it too. */
export type RecurrenceRule = Pick<
  RecurringRule,
  'frequency' | 'startOn' | 'endOn' | 'active' | 'generateFrom'
>

/** At most this many dates come back from one `occurrencesBetween` call. */
export const MAX_OCCURRENCES = 366
/** Backfill ceiling for one rule (`dueDates`): about 23 years of a weekly rule. */
export const MAX_BACKFILL = 1_200

const MS_PER_DAY = 86_400_000
const DAYS_PER_WEEK = 7
const MONTHS_PER_YEAR = 12

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0')
}

function dayNumber(date: IsoDate): number {
  const parts = parseIsoDate(date)
  if (!parts) return Number.NaN
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / MS_PER_DAY)
}

function build(year: number, month: number, day: number): IsoDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(day, daysInMonth(`${pad(year, 4)}-${pad(month)}`)))}`
}

/** The n-th occurrence (n = 0 is `startOn` itself). `null` when `startOn` is not a real date. */
export function occurrenceAt(
  rule: Pick<RecurrenceRule, 'frequency' | 'startOn'>,
  n: number,
): IsoDate | null {
  const start = parseIsoDate(rule.startOn)
  if (!start || n < 0) return null
  switch (rule.frequency) {
    case 'weekly':
      return addDays(rule.startOn, DAYS_PER_WEEK * n)
    case 'monthly': {
      const index = start.year * MONTHS_PER_YEAR + (start.month - 1) + n
      const year = Math.floor(index / MONTHS_PER_YEAR)
      return build(year, index - year * MONTHS_PER_YEAR + 1, start.day)
    }
    case 'yearly':
      return build(start.year + n, start.month, start.day)
  }
}

/** A lower bound for the smallest n whose occurrence is on or after `from` (never too high). */
function firstIndexNear(
  rule: Pick<RecurrenceRule, 'frequency' | 'startOn'>,
  from: IsoDate,
): number {
  const start = parseIsoDate(rule.startOn)
  const target = parseIsoDate(from)
  if (!start || !target) return 0
  const frequency: Frequency = rule.frequency
  let estimate = 0
  if (frequency === 'weekly') {
    estimate = Math.floor((dayNumber(from) - dayNumber(rule.startOn)) / DAYS_PER_WEEK)
  } else if (frequency === 'monthly') {
    estimate = (target.year - start.year) * MONTHS_PER_YEAR + (target.month - start.month)
  } else {
    estimate = target.year - start.year
  }
  return Math.max(0, estimate - 1)
}

/** The first occurrence index on or after `from`, scanning forward from a safe lower bound. */
function firstIndexOnOrAfter(
  rule: Pick<RecurrenceRule, 'frequency' | 'startOn'>,
  from: IsoDate,
): number {
  let n = firstIndexNear(rule, from)
  for (let guard = 0; guard < 4; guard += 1) {
    const date = occurrenceAt(rule, n)
    if (date === null || date >= from) break
    n += 1
  }
  return n
}

function laterOf(a: IsoDate, b: IsoDate): IsoDate {
  return compareIso(a, b) >= 0 ? a : b
}

/** The first date this rule may produce anything on or after. */
function notBefore(rule: RecurrenceRule, from: IsoDate): IsoDate {
  const floor = laterOf(from, rule.startOn)
  return rule.generateFrom ? laterOf(floor, rule.generateFrom) : floor
}

function isUsable(rule: RecurrenceRule): boolean {
  return rule.active && isIsoDate(rule.startOn) && (rule.endOn === null || isIsoDate(rule.endOn))
}

/**
 * Occurrence dates inside `[from, to]` (both inclusive), oldest first, at most `limit`
 * (default `MAX_OCCURRENCES`). Empty for an inactive rule or an inverted range.
 */
export function occurrencesBetween(
  rule: RecurrenceRule,
  from: IsoDate,
  to: IsoDate,
  limit: number = MAX_OCCURRENCES,
): IsoDate[] {
  if (!isUsable(rule) || !isIsoDate(from) || !isIsoDate(to)) return []
  const last = rule.endOn !== null && rule.endOn < to ? rule.endOn : to
  const first = notBefore(rule, from)
  const cap = Math.max(0, Math.min(limit, MAX_OCCURRENCES))
  const found: IsoDate[] = []
  if (first > last) return found
  let n = firstIndexOnOrAfter(rule, first)
  while (found.length < cap) {
    const date = occurrenceAt(rule, n)
    if (date === null || date > last) break
    found.push(date)
    n += 1
  }
  return found
}

/** The first occurrence strictly after `after`, or `null` (inactive, ended, or invalid). */
export function nextRun(rule: RecurrenceRule, after: IsoDate): IsoDate | null {
  return nextRuns(rule, after, 1)[0] ?? null
}

/** Up to `count` occurrences strictly after `after`, honouring `endOn`. */
export function nextRuns(rule: RecurrenceRule, after: IsoDate, count: number): IsoDate[] {
  if (!isUsable(rule) || !isIsoDate(after) || count <= 0) return []
  const from = addDays(after, 1)
  const first = notBefore(rule, from)
  const found: IsoDate[] = []
  let n = firstIndexOnOrAfter(rule, first)
  while (found.length < Math.min(count, MAX_OCCURRENCES)) {
    const date = occurrenceAt(rule, n)
    if (date === null || (rule.endOn !== null && date > rule.endOn)) break
    found.push(date)
    n += 1
  }
  return found
}

/**
 * Every occurrence from `startOn` up to `upTo` (inclusive): what `runDue` materialises. Works in
 * `MAX_OCCURRENCES` chunks so a long history is not cut off at 366, but stops at `MAX_BACKFILL`
 * dates per rule.
 */
export function dueDates(rule: RecurrenceRule, upTo: IsoDate): IsoDate[] {
  const all: IsoDate[] = []
  let cursor = rule.startOn
  while (all.length < MAX_BACKFILL) {
    const chunk = occurrencesBetween(rule, cursor, upTo)
    all.push(...chunk)
    const last = chunk[chunk.length - 1]
    if (chunk.length < MAX_OCCURRENCES || last === undefined) break
    cursor = addDays(last, 1)
  }
  return all.slice(0, MAX_BACKFILL)
}

const WEEKDAY_NAMES = [
  'Chủ nhật',
  'thứ Hai',
  'thứ Ba',
  'thứ Tư',
  'thứ Năm',
  'thứ Sáu',
  'thứ Bảy',
] as const

/** `Hằng tuần, thứ Hai`, `Hằng tháng, ngày 5`, `Hằng năm, ngày 5 tháng 3`. */
export function describeFrequency(rule: Pick<RecurrenceRule, 'frequency' | 'startOn'>): string {
  const parts = parseIsoDate(rule.startOn)
  if (!parts) return ''
  switch (rule.frequency) {
    case 'weekly': {
      return `Hằng tuần, ${WEEKDAY_NAMES[weekdayOf(rule.startOn)]}`
    }
    case 'monthly':
      return `Hằng tháng, ngày ${parts.day}`
    case 'yearly':
      return `Hằng năm, ngày ${parts.day} tháng ${parts.month}`
  }
}
