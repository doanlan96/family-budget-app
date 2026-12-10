import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { CategorySlice, MonthTotals } from '@/domain/reports'
import { monthLong, monthShort, niceScale } from './chartKit'
import DonutChart from './DonutChart.vue'
import MonthBars from './MonthBars.vue'
import TrendLine from './TrendLine.vue'

const fmt = (n: number): string => `${n.toLocaleString('en-US')} d`

function slice(
  key: string,
  name: string,
  amountVnd: number,
  sharePct: number,
  color = 1,
): CategorySlice {
  return {
    key,
    categoryId: key,
    name,
    icon: '',
    color,
    amountVnd,
    sharePct,
    isOther: false,
    categoryCount: 1,
  }
}
function month(m: string, incomeVnd: number, expenseVnd: number): MonthTotals {
  return { month: m, incomeVnd, expenseVnd, netVnd: incomeVnd - expenseVnd, count: 1 }
}

describe('chartKit', () => {
  it('niceScale always contains 0 and the data', () => {
    expect(niceScale(0, 0).ticks).toEqual([0, 1])
    const s = niceScale(0, 9_300_000)
    expect(s.min).toBe(0)
    expect(s.max).toBeGreaterThanOrEqual(9_300_000)
    expect(s.ticks.length).toBeLessThanOrEqual(6)
    const neg = niceScale(-400, 200)
    expect(neg.min).toBeLessThanOrEqual(-400)
    expect(neg.ticks).toContain(0)
    const huge = niceScale(0, 9e15)
    expect(huge.ticks.length).toBeLessThanOrEqual(6)
  })
  it('formats months', () => {
    expect(monthShort('2026-12')).toBe('T12')
    expect(monthShort('2027-01')).toBe('T1')
    expect(monthLong('2027-01')).toBe('Tháng 1/2027')
  })
})

describe('DonutChart', () => {
  const slices = [slice('a', 'Ăn uống', 600, 60, 1), slice('b', 'Tiền nhà', 400, 40, 2)]

  it('draws one arc per slice and a legend with name, percent and formatted amount', () => {
    const w = mount(DonutChart, { props: { slices, total: 1000, formatValue: fmt } })
    expect(w.findAll('.donut__seg')).toHaveLength(2)
    expect(w.find('.donut__seg').classes()).toContain('chart-cat-1')
    const rows = w.findAll('.legend__row')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('Ăn uống')
    expect(rows[0]?.text()).toContain('60%')
    expect(rows[0]?.text()).toContain('600 d')
    const svg = w.find('svg.donut')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toContain('tổng 1,000 d')
    expect(svg.attributes('aria-label')).toContain('Ăn uống 60%')
    expect(w.find('.donut__t2').text()).toBe('1,000 d')
  })

  it('highlights and dims on legend click, emits update:selected, toggles off', async () => {
    const w = mount(DonutChart, { props: { slices, total: 1000, formatValue: fmt } })
    await w.findAll('.legend__row')[1]?.trigger('click')
    const segs = w.findAll('.donut__seg')
    expect(segs[1]?.classes()).toContain('is-sel')
    expect(segs[0]?.classes()).toContain('is-dim')
    expect(w.findAll('.legend__row')[1]?.attributes('aria-pressed')).toBe('true')
    expect(w.find('.donut__t1').text()).toBe('Tiền nhà')
    expect(w.find('.donut__t3').text()).toBe('40%')
    await w.findAll('.legend__row')[1]?.trigger('click')
    expect(w.findAll('.is-sel')).toHaveLength(0)
    expect(w.emitted('update:selected')).toEqual([['b'], [null]])
  })

  it('lets a slice tap select too', async () => {
    const w = mount(DonutChart, { props: { slices, total: 1000, formatValue: fmt } })
    await w.findAll('.donut__seg')[0]?.trigger('click')
    expect(w.emitted('update:selected')?.[0]).toEqual(['a'])
  })

  it('single slice is a full ring without a gap', () => {
    const w = mount(DonutChart, {
      props: { slices: [slice('a', 'Ăn uống', 50, 100)], total: 50, formatValue: fmt },
    })
    const seg = w.find('.donut__seg')
    const [dash, rest] = (seg.attributes('stroke-dasharray') ?? '').split(' ').map(Number)
    expect((dash ?? 0) + (rest ?? 0)).toBeCloseTo(2 * Math.PI * 66, 1)
    expect(dash).toBeCloseTo(2 * Math.PI * 66, 1)
    expect(w.find('.legend__pct').text()).toBe('100%')
  })

  it('shows the empty text (expense and income) and no legend', () => {
    const e = mount(DonutChart, { props: { slices: [], total: 0, formatValue: fmt } })
    expect(e.text()).toContain('Chưa có chi tiêu trong khoảng này')
    expect(e.find('.legend').exists()).toBe(false)
    expect(e.find('svg').attributes('aria-hidden')).toBe('true')
    const i = mount(DonutChart, {
      props: { slices: [], total: 0, kind: 'income', formatValue: fmt },
    })
    expect(i.text()).toContain('Chưa có khoản thu')
  })

  it('accepts label overrides', () => {
    const w = mount(DonutChart, {
      props: { slices: [], total: 0, formatValue: fmt, labels: { emptyExpense: 'Nothing here' } },
    })
    expect(w.text()).toContain('Nothing here')
  })
})

describe('MonthBars', () => {
  const months = [month('2026-11', 1000, 400), month('2026-12', 2000, 2500)]

  it('draws an income and an expense bar per month with hatch overlay and labels', () => {
    const w = mount(MonthBars, { props: { months, formatValue: fmt } })
    expect(w.findAll('.barg')).toHaveLength(2)
    expect(w.findAll('.bar--income')).toHaveLength(2)
    expect(w.findAll('.bar--expense')).toHaveLength(2)
    expect(w.findAll('.bar--hatch')).toHaveLength(2)
    expect(w.findAll('.chart__axis--m').map((t) => t.text())).toEqual(['T11', 'T12'])
    const g = w.find('.barg')
    expect(g.attributes('aria-label')).toBe('Tháng 11/2026: thu 1,000 d, chi 400 d')
    expect(w.find('svg.chart').attributes('aria-label')).toContain(
      'Tổng thu 3,000 d, tổng chi 2,900 d',
    )
  })

  it('highlights the latest month by default and selects on click and key', async () => {
    const w = mount(MonthBars, { props: { months, formatValue: fmt } })
    expect(w.findAll('.barg')[1]?.classes()).toContain('is-sel')
    expect(w.find('.chart-readout').text()).toContain('Tháng 12/2026')
    expect(w.find('.chart-readout').text()).toContain('+2,000 d')
    expect(w.find('.chart-readout').text()).toContain('−2,500 d')
    await w.findAll('.barg')[0]?.trigger('click')
    await w.findAll('.barg')[1]?.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:selected')).toEqual([['2026-11'], ['2026-12']])
  })

  it('has a data table fallback and uses the axis formatter for ticks', () => {
    const w = mount(MonthBars, {
      props: { months, formatValue: fmt, formatAxis: (n: number) => `${n}!` },
    })
    expect(w.findAll('.chart-sr tbody tr')).toHaveLength(2)
    expect(w.findAll('.chart__axis').some((t) => t.text().endsWith('!'))).toBe(true)
  })

  it('renders 12 months and survives one huge value', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      month(
        `${i < 1 ? 2026 : 2027}-${String(((i + 11) % 12) + 1).padStart(2, '0')}`,
        i === 3 ? 9e12 : 1000,
        500,
      ),
    )
    const w = mount(MonthBars, { props: { months: many, formatValue: fmt } })
    expect(w.findAll('.barg')).toHaveLength(12)
    const heights = w.findAll('.bar--income').map((b) => Number(b.attributes('height')))
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(2)
    expect(Math.max(...heights)).toBeLessThanOrEqual(152)
  })

  it('thins the month labels when 12 months do not fit, keeping the latest', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      month(`2026-${String(i + 1).padStart(2, '0')}`, 10, 5),
    )
    const w = mount(MonthBars, { props: { months: many, formatValue: fmt } })
    const labels = w.findAll('.chart__axis--m').map((t) => t.text())
    expect(labels.length).toBeLessThan(12)
    expect(labels.at(-1)).toBe('T12')
  })

  it('non-selectable mode is a plain img with no buttons', () => {
    const w = mount(MonthBars, { props: { months, formatValue: fmt, selectable: false } })
    expect(w.find('svg.chart').attributes('role')).toBe('img')
    expect(w.find('[role=button]').exists()).toBe(false)
  })

  it('shows the empty state for no months and for all-zero months', () => {
    expect(mount(MonthBars, { props: { months: [], formatValue: fmt } }).text()).toContain(
      'Chưa có dữ liệu',
    )
    const zero = mount(MonthBars, { props: { months: [month('2026-12', 0, 0)], formatValue: fmt } })
    expect(zero.find('svg').exists()).toBe(false)
  })
})

describe('TrendLine', () => {
  const months = ['2026-10', '2026-11', '2026-12']
  const series = [
    { id: 'i', kind: 'income' as const, values: [100, 200, 300] },
    { id: 'e', kind: 'expense' as const, values: [50, 60, 70] },
  ]

  it('draws a line and a marker per point for each series, area included', () => {
    const w = mount(TrendLine, { props: { months, series, formatValue: fmt } })
    expect(w.findAll('path.trend')).toHaveLength(2)
    // two overlapping areas look muddy: none by default, the series can opt in
    expect(w.findAll('path.trend__area')).toHaveLength(0)
    expect(w.findAll('.mk--income')).toHaveLength(3)
    expect(w.findAll('.mk--expense')).toHaveLength(3)
    const svg = w.find('svg.chart')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toContain(
      'Thu: Tháng 12/2026 là 300 d, tăng 100 d so với tháng trước. Cao nhất 300 d (Tháng 12/2026), thấp nhất 100 d (Tháng 10/2026).',
    )
    expect(svg.attributes('aria-label')).toContain('Chi: Tháng 12/2026 là 70 d')
    expect(w.findAll('.chart-sr tbody tr')).toHaveLength(3)
  })

  it('speaks a peak in the middle, a fall and a flat month, not just both ends', () => {
    const values = [
      { id: 'e', kind: 'expense' as const, values: [50, 900, 50] },
      { id: 'i', kind: 'income' as const, values: [10, 300, 300] },
    ]
    const label =
      mount(TrendLine, { props: { months, series: values, formatValue: fmt } })
        .find('svg.chart')
        .attributes('aria-label') ?? ''
    expect(label).toContain('giảm 850 d so với tháng trước')
    expect(label).toContain('Cao nhất 900 d (Tháng 11/2026)')
    expect(label).toContain('không đổi so với tháng trước')
  })

  it('tints the area for a single series, per-series opt-in, and the master switch turns it off', () => {
    const one = [{ id: 'n', kind: 'net' as const, values: [1, 2, 3] }]
    expect(
      mount(TrendLine, { props: { months, series: one, formatValue: fmt } }).findAll(
        'path.trend__area',
      ),
    ).toHaveLength(1)
    const opt = [{ ...series[0], area: true }, series[1]] as typeof series
    expect(
      mount(TrendLine, { props: { months, series: opt, formatValue: fmt } }).findAll(
        'path.trend__area',
      ),
    ).toHaveLength(1)
    expect(
      mount(TrendLine, { props: { months, series: one, formatValue: fmt, area: false } })
        .find('.trend__area')
        .exists(),
    ).toBe(false)
  })

  it('a single point has markers but no line or area', () => {
    const w = mount(TrendLine, {
      props: {
        months: ['2026-12'],
        series: [{ id: 'n', kind: 'net', values: [500] }],
        formatValue: fmt,
      },
    })
    expect(w.find('path.trend').exists()).toBe(false)
    expect(w.find('path.trend__area').exists()).toBe(false)
    expect(w.findAll('.mk--net')).toHaveLength(1)
  })

  it('draws a flat series as a horizontal line', () => {
    const w = mount(TrendLine, {
      props: {
        months,
        series: [{ id: 'e', kind: 'expense', values: [5, 5, 5] }],
        formatValue: fmt,
      },
    })
    const d = w.find('path.trend').attributes('d') ?? ''
    const ys = [...d.matchAll(/ (\d+(?:\.\d+)?)/g)].map((m) => m[1])
    expect(new Set(ys).size).toBe(1)
  })

  it('handles negative net values (line goes below the zero line)', () => {
    const w = mount(TrendLine, {
      props: {
        months,
        series: [{ id: 'n', kind: 'net', values: [100, -50, -400] }],
        formatValue: fmt,
      },
    })
    const ys = w.findAll('.mk--net').map((m) => Number(m.attributes('y')))
    expect(ys[2]).toBeGreaterThan(ys[0] as number)
    expect(w.find('.chart__baseline').attributes('y1')).toBeDefined()
  })

  it('shows the empty state without data', () => {
    expect(
      mount(TrendLine, { props: { months: [], series: [], formatValue: fmt } }).text(),
    ).toContain('Chưa có dữ liệu')
    const zeros = mount(TrendLine, {
      props: {
        months,
        series: [{ id: 'e', kind: 'expense', values: [0, 0, 0] }],
        formatValue: fmt,
      },
    })
    expect(zeros.find('svg').exists()).toBe(false)
  })
})
