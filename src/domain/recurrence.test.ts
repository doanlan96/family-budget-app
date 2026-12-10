import { describe, expect, it } from 'vitest'
import {
  describeFrequency,
  dueDates,
  MAX_BACKFILL,
  MAX_OCCURRENCES,
  nextRun,
  nextRuns,
  occurrenceAt,
  occurrencesBetween,
  type RecurrenceRule,
} from './recurrence'

function rule(overrides: Partial<RecurrenceRule> = {}): RecurrenceRule {
  return { frequency: 'monthly', startOn: '2026-01-05', endOn: null, active: true, ...overrides }
}

describe('monthly', () => {
  it('keeps the day of the month', () => {
    expect(occurrencesBetween(rule(), '2026-01-01', '2026-04-30')).toEqual([
      '2026-01-05',
      '2026-02-05',
      '2026-03-05',
      '2026-04-05',
    ])
  })

  it('clamps the 31st to the last day of shorter months without drifting, over a full year', () => {
    const r = rule({ startOn: '2026-01-31' })
    expect(occurrencesBetween(r, '2026-01-01', '2026-12-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-30',
      '2026-12-31',
    ])
  })

  it('uses Feb 29 in a leap year and Feb 28 otherwise', () => {
    const r = rule({ startOn: '2027-12-31' })
    expect(occurrencesBetween(r, '2028-01-01', '2028-03-01')).toEqual(['2028-01-31', '2028-02-29'])
    expect(occurrencesBetween(r, '2029-02-01', '2029-02-28')).toEqual(['2029-02-28'])
  })

  it('clamps the 29th and the 30th too', () => {
    expect(occurrencesBetween(rule({ startOn: '2026-01-30' }), '2026-02-01', '2026-03-31')).toEqual(
      ['2026-02-28', '2026-03-30'],
    )
    expect(occurrencesBetween(rule({ startOn: '2028-01-29' }), '2028-02-01', '2028-02-29')).toEqual(
      ['2028-02-29'],
    )
  })

  it('crosses the year boundary', () => {
    const r = rule({ startOn: '2026-11-15' })
    expect(occurrencesBetween(r, '2026-12-01', '2027-02-28')).toEqual([
      '2026-12-15',
      '2027-01-15',
      '2027-02-15',
    ])
  })

  it('starting on the last day of a short month still reaches the 31st later', () => {
    // Started on Feb 28 means "the 28th": it does not become the 31st.
    expect(occurrencesBetween(rule({ startOn: '2026-02-28' }), '2026-03-01', '2026-04-30')).toEqual(
      ['2026-03-28', '2026-04-28'],
    )
  })
})

describe('weekly', () => {
  it('repeats on the weekday of startOn', () => {
    // 2026-12-07 is a Monday
    expect(
      occurrencesBetween(
        rule({ frequency: 'weekly', startOn: '2026-12-07' }),
        '2026-12-01',
        '2027-01-05',
      ),
    ).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04'])
  })

  it('starts from the first occurrence inside a window that opens mid-series', () => {
    const r = rule({ frequency: 'weekly', startOn: '2026-01-01' })
    expect(occurrencesBetween(r, '2026-06-10', '2026-06-30')).toEqual([
      '2026-06-11',
      '2026-06-18',
      '2026-06-25',
    ])
  })
})

describe('yearly', () => {
  it('repeats on the same month and day', () => {
    expect(
      occurrencesBetween(
        rule({ frequency: 'yearly', startOn: '2024-03-05' }),
        '2024-01-01',
        '2027-12-31',
      ),
    ).toEqual(['2024-03-05', '2025-03-05', '2026-03-05', '2027-03-05'])
  })

  it('moves Feb 29 to Feb 28 in non-leap years and back to Feb 29 in leap years', () => {
    const r = rule({ frequency: 'yearly', startOn: '2024-02-29' })
    expect(occurrencesBetween(r, '2024-01-01', '2028-12-31')).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ])
  })
})

describe('bounds', () => {
  it('treats from, to and endOn as inclusive', () => {
    const r = rule({ endOn: '2026-03-05' })
    expect(occurrencesBetween(r, '2026-01-05', '2026-12-31')).toEqual([
      '2026-01-05',
      '2026-02-05',
      '2026-03-05',
    ])
    expect(occurrencesBetween(rule(), '2026-02-05', '2026-02-05')).toEqual(['2026-02-05'])
  })

  it('returns nothing before startOn, after endOn, or for an inverted range', () => {
    expect(occurrencesBetween(rule({ startOn: '2026-06-05' }), '2026-01-01', '2026-05-31')).toEqual(
      [],
    )
    expect(occurrencesBetween(rule({ endOn: '2026-01-31' }), '2026-02-01', '2026-12-31')).toEqual(
      [],
    )
    expect(occurrencesBetween(rule(), '2026-12-31', '2026-01-01')).toEqual([])
  })

  it('a rule whose startOn is in the future produces nothing up to today', () => {
    expect(occurrencesBetween(rule({ startOn: '2027-01-01' }), '2026-01-01', '2026-12-09')).toEqual(
      [],
    )
    expect(dueDates(rule({ startOn: '2027-01-01' }), '2026-12-09')).toEqual([])
  })

  it('an endOn equal to startOn makes a single occurrence', () => {
    const r = rule({ startOn: '2026-05-05', endOn: '2026-05-05' })
    expect(occurrencesBetween(r, '2026-01-01', '2030-01-01')).toEqual(['2026-05-05'])
  })

  it('an inactive rule produces nothing, whatever the call', () => {
    const r = rule({ active: false })
    expect(occurrencesBetween(r, '2026-01-01', '2026-12-31')).toEqual([])
    expect(nextRun(r, '2026-01-01')).toBeNull()
    expect(nextRuns(r, '2026-01-01', 3)).toEqual([])
    expect(dueDates(r, '2026-12-31')).toEqual([])
  })

  it('invalid dates produce nothing instead of throwing', () => {
    expect(occurrencesBetween(rule({ startOn: '2026-02-30' }), '2026-01-01', '2026-12-31')).toEqual(
      [],
    )
    expect(occurrencesBetween(rule(), 'x', '2026-12-31')).toEqual([])
    expect(nextRun(rule({ startOn: 'nope' }), '2026-01-01')).toBeNull()
    expect(occurrenceAt(rule({ startOn: 'nope' }), 0)).toBeNull()
  })
})

describe('caps', () => {
  it('returns at most 366 dates per call', () => {
    const r = rule({ frequency: 'weekly', startOn: '2000-01-03' })
    const dates = occurrencesBetween(r, '2000-01-01', '2026-12-31')
    expect(dates).toHaveLength(MAX_OCCURRENCES)
    expect(dates[0]).toBe('2000-01-03')
    expect(dates[1]).toBe('2000-01-10')
  })

  it('honours a smaller limit', () => {
    expect(occurrencesBetween(rule(), '2026-01-01', '2030-12-31', 2)).toHaveLength(2)
  })

  it('dueDates walks past 366 in chunks without gaps or repeats, up to MAX_BACKFILL', () => {
    const r = rule({ frequency: 'weekly', startOn: '2015-01-05' })
    const dates = dueDates(r, '2026-12-09')
    expect(dates.length).toBeGreaterThan(MAX_OCCURRENCES)
    expect(new Set(dates).size).toBe(dates.length)
    expect(dates[0]).toBe('2015-01-05')
    expect(dates[dates.length - 1]).toBe('2026-12-07')
    for (let i = 1; i < dates.length; i += 1) {
      expect((dates[i] as string) > (dates[i - 1] as string)).toBe(true)
    }
    const huge = dueDates(rule({ frequency: 'weekly', startOn: '1990-01-01' }), '2026-12-09')
    expect(huge).toHaveLength(MAX_BACKFILL)
  })
})

describe('nextRun', () => {
  it('is strictly after the given date', () => {
    expect(nextRun(rule(), '2026-03-04')).toBe('2026-03-05')
    expect(nextRun(rule(), '2026-03-05')).toBe('2026-04-05')
  })

  it('before startOn it is startOn', () => {
    expect(nextRun(rule({ startOn: '2027-02-01' }), '2026-12-09')).toBe('2027-02-01')
  })

  it('is null once endOn has passed', () => {
    expect(nextRun(rule({ endOn: '2026-03-05' }), '2026-03-05')).toBeNull()
    expect(nextRun(rule({ endOn: '2026-03-06' }), '2026-03-04')).toBe('2026-03-05')
  })

  it('clamps at month end and does not drift', () => {
    const r = rule({ startOn: '2026-01-31' })
    expect(nextRun(r, '2026-01-31')).toBe('2026-02-28')
    expect(nextRun(r, '2026-02-28')).toBe('2026-03-31')
    expect(nextRun(r, '2026-02-01')).toBe('2026-02-28')
  })

  it('weekly and yearly', () => {
    expect(nextRun(rule({ frequency: 'weekly', startOn: '2026-12-07' }), '2026-12-09')).toBe(
      '2026-12-14',
    )
    expect(nextRun(rule({ frequency: 'yearly', startOn: '2024-02-29' }), '2026-12-09')).toBe(
      '2027-02-28',
    )
  })

  it('nextRuns lists several and stops at endOn', () => {
    expect(nextRuns(rule(), '2026-12-09', 3)).toEqual(['2027-01-05', '2027-02-05', '2027-03-05'])
    expect(nextRuns(rule({ endOn: '2027-02-10' }), '2026-12-09', 3)).toEqual([
      '2027-01-05',
      '2027-02-05',
    ])
    expect(nextRuns(rule(), '2026-12-09', 0)).toEqual([])
  })

  it('agrees with occurrencesBetween on a dense sweep', () => {
    const rules: RecurrenceRule[] = [
      rule({ startOn: '2026-01-31' }),
      rule({ startOn: '2024-02-29', frequency: 'yearly' }),
      rule({ startOn: '2026-03-03', frequency: 'weekly', endOn: '2026-09-01' }),
    ]
    for (const r of rules) {
      const all = occurrencesBetween(r, '2024-01-01', '2030-12-31')
      for (let i = 0; i < all.length - 1; i += 1) {
        expect(nextRun(r, all[i] as string)).toBe(all[i + 1])
      }
    }
  })
})

describe('describeFrequency', () => {
  it('words each frequency', () => {
    expect(describeFrequency(rule({ startOn: '2026-01-05' }))).toBe('Hằng tháng, ngày 5')
    expect(describeFrequency(rule({ frequency: 'weekly', startOn: '2026-12-07' }))).toBe(
      'Hằng tuần, thứ Hai',
    )
    expect(describeFrequency(rule({ frequency: 'weekly', startOn: '2026-12-06' }))).toBe(
      'Hằng tuần, Chủ nhật',
    )
    expect(describeFrequency(rule({ frequency: 'yearly', startOn: '2026-03-05' }))).toBe(
      'Hằng năm, ngày 5 tháng 3',
    )
  })
})
