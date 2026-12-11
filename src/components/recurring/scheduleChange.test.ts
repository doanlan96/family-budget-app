import { describe, expect, it } from 'vitest'
import { dueDates, nextRuns } from '@/domain/recurrence'
import { isScheduleChanged } from './scheduleChange'

const monthly = { frequency: 'monthly', endOn: null, active: true } as const

describe('isScheduleChanged', () => {
  const rule = { ...monthly, startOn: '2026-01-05', endOn: '2026-06-05' }

  it('is true for a new start, a new frequency, or a later or removed end', () => {
    expect(isScheduleChanged({ ...rule, startOn: '2026-01-06' }, rule)).toBe(true)
    expect(isScheduleChanged({ ...rule, frequency: 'weekly' }, rule)).toBe(true)
    expect(isScheduleChanged({ ...rule, endOn: '2026-07-05' }, rule)).toBe(true)
    expect(isScheduleChanged({ ...rule, endOn: null }, rule)).toBe(true)
  })

  it('is false when nothing new can come due', () => {
    expect(isScheduleChanged({ ...rule, endOn: '2026-05-05' }, rule)).toBe(false)
  })
})

describe('a rescheduled rule (generateFrom)', () => {
  const rescheduled = { ...monthly, startOn: '2026-01-31', generateFrom: '2027-02-10' }

  it('keeps the 31st and does not skip the short month', () => {
    expect(nextRuns(rescheduled, '2027-02-09', 3)).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ])
  })

  it('creates nothing before the date', () => {
    expect(dueDates(rescheduled, '2027-03-31')).toEqual(['2027-02-28', '2027-03-31'])
  })
})
