import { describe, expect, it } from 'vitest'
import { startFromToday } from './scheduleChange'

const monthly = { frequency: 'monthly', endOn: null, active: true } as const

describe('startFromToday', () => {
  it('keeps a start date that is not in the past', () => {
    expect(startFromToday({ ...monthly, startOn: '2026-12-20' }, '2026-12-09')).toBe('2026-12-20')
  })

  it('moves a past start to the next occurrence, today included', () => {
    expect(startFromToday({ ...monthly, startOn: '2026-01-09' }, '2026-12-09')).toBe('2026-12-09')
  })

  it('keeps the day of month rather than drifting to the end of a short month', () => {
    expect(startFromToday({ ...monthly, startOn: '2026-01-31' }, '2027-02-10')).toBe('2027-03-31')
  })

  it('uses the short month when the rule ends before the next full one', () => {
    const rule = { ...monthly, startOn: '2026-01-31', endOn: '2027-03-01' }
    expect(startFromToday(rule, '2027-02-10')).toBe('2027-02-28')
  })

  it('is null when nothing is left, paused or not', () => {
    const ended = { ...monthly, active: false, startOn: '2026-01-05', endOn: '2026-06-05' }
    expect(startFromToday(ended, '2026-12-09')).toBeNull()
  })
})
