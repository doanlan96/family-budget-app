/**
 * Editing the schedule of an existing rule must never create past occurrences. `runDue` fills in
 * everything from `startOn`, so the rule is re-anchored: its `startOn` moves forward to the first
 * occurrence from today on. Stored in the rule itself, so it holds on the other phone too.
 */
import type { IsoDate } from '@/data/types'
import { addDays } from '@/domain/dates'
import { nextRuns, type RecurrenceRule } from '@/domain/recurrence'

type Schedule = Pick<RecurrenceRule, 'frequency' | 'startOn' | 'endOn'>

/** Enough monthly occurrences to get past a month that is too short for the day. */
const LOOKAHEAD = 3

/** A new start or frequency, or an end date moved later or removed. */
export function isScheduleChanged(next: Schedule, previous: Schedule): boolean {
  if (next.startOn !== previous.startOn || next.frequency !== previous.frequency) return true
  if (previous.endOn === null) return false
  return next.endOn === null || next.endOn > previous.endOn
}

/**
 * The `startOn` that keeps the rule's rhythm without anything before `todayDate`. A monthly rule
 * keeps its day of month (the 31st does not become the 28th), skipping a short month if needed.
 * `null` when the rule has no occurrence left. A paused rule is treated like an active one.
 */
export function startFromToday(rule: RecurrenceRule, todayDate: IsoDate): IsoDate | null {
  if (rule.startOn >= todayDate) return rule.startOn
  const upcoming = nextRuns({ ...rule, active: true }, addDays(todayDate, -1), LOOKAHEAD)
  const day = rule.startOn.slice(-2)
  const sameDay =
    rule.frequency === 'monthly' ? upcoming.find((date) => date.endsWith(day)) : undefined
  return sameDay ?? upcoming[0] ?? null
}
