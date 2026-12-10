import { afterEach, describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  compareIso,
  daysInMonth,
  formatDayLabel,
  formatMonthLabel,
  isIsoDate,
  isYearMonth,
  monthOf,
  monthRange,
  parseIsoDate,
  today,
  toIsoDate,
  weekdayOf,
} from './dates'

const originalTz = process.env.TZ

function withTimeZone(zone: string): void {
  process.env.TZ = zone
}

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

describe('toIsoDate / today (local calendar)', () => {
  it('uses the local date, not the UTC date, in Vietnam just after midnight', () => {
    withTimeZone('Asia/Ho_Chi_Minh')
    // 17:30Z on the 9th is 00:30 on the 10th in Vietnam.
    const instant = new Date('2026-12-09T17:30:00Z')
    expect(instant.toISOString().slice(0, 10)).toBe('2026-12-09')
    expect(toIsoDate(instant)).toBe('2026-12-10')
    expect(today(() => instant)).toBe('2026-12-10')
  })

  it('does not roll over a minute before local midnight', () => {
    withTimeZone('Asia/Ho_Chi_Minh')
    expect(toIsoDate(new Date('2026-12-09T16:59:59Z'))).toBe('2026-12-09')
    expect(toIsoDate(new Date('2026-12-09T17:00:00Z'))).toBe('2026-12-10')
  })

  it('is the local date west of UTC too (the other side of the pitfall)', () => {
    withTimeZone('America/Los_Angeles')
    const instant = new Date('2026-12-10T03:00:00Z')
    expect(instant.toISOString().slice(0, 10)).toBe('2026-12-10')
    expect(toIsoDate(instant)).toBe('2026-12-09')
  })

  it('handles the new year boundary', () => {
    withTimeZone('Asia/Ho_Chi_Minh')
    expect(toIsoDate(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01')
    expect(monthOf(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01')
  })
})

describe('calendar arithmetic is time zone independent', () => {
  it.each(['Asia/Ho_Chi_Minh', 'America/Los_Angeles', 'Pacific/Auckland', 'UTC'])(
    'in %s',
    (zone) => {
      withTimeZone(zone)
      expect(addDays('2026-03-08', 1)).toBe('2026-03-09')
      expect(addDays('2026-03-29', 1)).toBe('2026-03-30')
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
      expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
      expect(weekdayOf('2026-12-09')).toBe(3)
      expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    },
  )
})

describe('parse and validate', () => {
  it('parses real dates only', () => {
    expect(parseIsoDate('2026-12-09')).toEqual({ year: 2026, month: 12, day: 9 })
    for (const bad of [
      '2026-02-30',
      '2026-13-01',
      '2026-00-10',
      '2026-12-00',
      '26-12-09',
      '',
      '2026-1-9',
    ]) {
      expect(isIsoDate(bad)).toBe(false)
    }
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2027-02-29')).toBe(false)
  })

  it('validates year-months', () => {
    expect(isYearMonth('2026-12')).toBe(true)
    expect(isYearMonth('2026-13')).toBe(false)
    expect(isYearMonth('2026-1')).toBe(false)
  })

  it('throws on an invalid month where a value is required', () => {
    expect(() => daysInMonth('2026-13')).toThrow(RangeError)
    expect(() => addDays('nope', 1)).toThrow(RangeError)
  })
})

describe('months', () => {
  it('knows month lengths and leap years', () => {
    expect(daysInMonth('2026-01')).toBe(31)
    expect(daysInMonth('2026-04')).toBe(30)
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2100-02')).toBe(28)
    expect(daysInMonth('2000-02')).toBe(29)
  })

  it('builds inclusive ranges', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('adds months across year boundaries', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-06', 0)).toBe('2026-06')
    expect(addMonths('2026-06', 18)).toBe('2027-12')
    expect(addMonths('2026-06', -18)).toBe('2024-12')
    expect(addMonths('2026-12', -12)).toBe('2025-12')
  })

  it('monthOf takes an ISO date', () => {
    expect(monthOf('2026-12-09')).toBe('2026-12')
  })
})

describe('compare and weekday', () => {
  it('orders ISO strings', () => {
    expect(compareIso('2026-12-09', '2026-12-10')).toBeLessThan(0)
    expect(compareIso('2027-01-01', '2026-12-31')).toBeGreaterThan(0)
    expect(compareIso('2026-12-09', '2026-12-09')).toBe(0)
    expect(['2026-12-10', '2026-01-05', '2025-12-31'].sort(compareIso)).toEqual([
      '2025-12-31',
      '2026-01-05',
      '2026-12-10',
    ])
  })

  it('finds the weekday', () => {
    expect(weekdayOf('2026-12-06')).toBe(0)
    expect(weekdayOf('2026-12-09')).toBe(3)
    expect(weekdayOf('2026-12-12')).toBe(6)
  })
})

describe('Vietnamese labels', () => {
  const now = '2026-12-09'

  it('says Hôm nay and Hôm qua', () => {
    expect(formatDayLabel('2026-12-09', now)).toBe('Hôm nay')
    expect(formatDayLabel('2026-12-08', now)).toBe('Hôm qua')
    expect(formatDayLabel('2026-12-31', '2027-01-01')).toBe('Hôm qua')
  })

  it('writes weekday, day and month otherwise', () => {
    expect(formatDayLabel('2026-12-01', now)).toBe('Thứ Ba, 1 tháng 12')
    expect(formatDayLabel('2026-12-06', now)).toBe('Chủ nhật, 6 tháng 12')
    expect(formatDayLabel('2026-12-12', now)).toBe('Thứ Bảy, 12 tháng 12')
    expect(formatDayLabel('2026-12-10', now)).toBe('Thứ Năm, 10 tháng 12')
  })

  it('adds the year when it is not the current one', () => {
    expect(formatDayLabel('2025-12-09', now)).toBe('Thứ Ba, 9 tháng 12, 2025')
  })

  it('labels months', () => {
    expect(formatMonthLabel('2026-12')).toBe('Tháng 12, 2026')
    expect(formatMonthLabel('2027-01')).toBe('Tháng 1, 2027')
  })
})
