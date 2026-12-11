/**
 * Editing the schedule of an existing rule must never create past occurrences. `runDue` fills in
 * everything from `startOn`, so the rule gets `generateFrom` = today. `startOn` stays as typed (a
 * rule on the 31st stays on the 31st), and both are stored, so it holds on the other phone too.
 */
import type { RecurrenceRule } from '@/domain/recurrence'

type Schedule = Pick<RecurrenceRule, 'frequency' | 'startOn' | 'endOn'>

/** A new start or frequency, or an end date moved later or removed. */
export function isScheduleChanged(next: Schedule, previous: Schedule): boolean {
  if (next.startOn !== previous.startOn || next.frequency !== previous.frequency) return true
  if (previous.endOn === null) return false
  return next.endOn === null || next.endOn > previous.endOn
}
