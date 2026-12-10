import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { makeRule } from '@/test/ledgerFixtures'
import { categoryNamed, type Harness, mountApp } from './recurringTestKit'

let harness: Harness | null = null

afterEach(() => {
  harness?.wrapper.unmount()
  harness = null
  document.body.innerHTML = ''
})

async function open(options: { init?: boolean } = {}): Promise<Harness> {
  harness = await mountApp('/recurring', options)
  return harness
}

describe('RecurringView', () => {
  it('shows a loading state until the ledger is ready', async () => {
    const h = await open({ init: false })
    expect(h.wrapper.find('.rec-skeleton').exists()).toBe(true)
    expect(h.wrapper.find('.rec-actionbar').exists()).toBe(false)
  })

  it('shows the empty state with an add button', async () => {
    const h = await open()
    expect(h.wrapper.text()).toContain('Chưa có khoản định kỳ')
    const add = h.wrapper.find('a[href="/recurring/new"]')
    expect(add.exists()).toBe(true)
    expect(add.text()).toContain('Thêm khoản định kỳ')
  })

  it('lists a rule with title, frequency, kind marker, signed amount and next date', async () => {
    const h = await open()
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const salary = categoryNamed(h.ledger, 'Lương')
    await h.repo.createRecurringRule(
      makeRule(rent.id, { note: 'Tiền nhà', startOn: '2026-12-31', amountVnd: 8_500_000 }),
    )
    await h.repo.createRecurringRule(
      makeRule(salary.id, {
        kind: 'income',
        note: '',
        startOn: '2026-12-05',
        amountVnd: 20_000_000,
      }),
    )
    await flushPromises()
    const rows = h.wrapper.findAll('.rec-row')
    expect(rows).toHaveLength(2)
    // sorted by next date: rent (Dec 31) comes before salary (Jan 5)
    expect(rows[0]?.text()).toContain('Tiền nhà')
    expect(rows[0]?.text()).toContain('Hằng tháng, ngày 31')
    expect(rows[0]?.text()).toContain('Chi')
    expect(rows[0]?.text()).toContain('−8.500.000')
    expect(rows[0]?.text()).toContain('Lần tới: Thứ Năm, 31 tháng 12')
    // empty note falls back to the category name; income carries a "Thu" marker and a plus sign
    expect(rows[1]?.text()).toContain('Lương')
    expect(rows[1]?.text()).toContain('Thu')
    expect(rows[1]?.text()).toContain('+20.000.000')
    expect(rows[0]?.find('a').attributes('href')).toMatch(/^\/recurring\/.+/)
  })

  it('switches a rule off and shows it as off', async () => {
    const h = await open()
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(
      makeRule(rent.id, { note: 'Tiền nhà', startOn: '2026-12-31' }),
    )
    await flushPromises()
    const toggle = h.wrapper.find('button[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('true')
    await toggle.trigger('click')
    await flushPromises()
    expect(h.ledger.rules.find((r) => r.id === rule.id)?.active).toBe(false)
    expect(h.wrapper.find('button[role="switch"]').attributes('aria-checked')).toBe('false')
    expect(h.wrapper.find('.rec-row').text()).toContain('Đang tắt')
    expect(h.wrapper.find('.rec-row').classes()).toContain('is-off')
  })

  it('asks before switching a rule back on when occurrences came due while it was off', async () => {
    const h = await open()
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(
      makeRule(rent.id, { note: 'Tiền nhà', startOn: '2026-10-05', active: false }),
    )
    await flushPromises()
    await h.wrapper.find('button[role="switch"]').trigger('click')
    await flushPromises()
    const sheet = h.wrapper.find('.rec-confirm')
    expect(sheet.exists()).toBe(true)
    expect(sheet.text()).toContain('3 kỳ đã đến hạn')
    expect(h.ledger.rules.find((r) => r.id === rule.id)?.active).toBe(false)

    await sheet.find('.rec-confirm__ok').trigger('click')
    await flushPromises()
    expect(h.ledger.rules.find((r) => r.id === rule.id)?.active).toBe(true)
    const rows = await h.repo.listTransactions({ from: '2026-01-01', to: '2026-12-31' })
    expect(rows).toHaveLength(3)
    expect(h.recurring.notice).toContain('3 giao dịch')
  })

  it('switches on straight away when nothing is due', async () => {
    const h = await open()
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    await h.repo.createRecurringRule(makeRule(rent.id, { startOn: '2027-01-05', active: false }))
    await flushPromises()
    await h.wrapper.find('button[role="switch"]').trigger('click')
    await flushPromises()
    expect(h.wrapper.find('.rec-confirm').exists()).toBe(false)
    expect(h.wrapper.find('button[role="switch"]').attributes('aria-checked')).toBe('true')
  })

  it('surfaces a rule whose category is gone, and the notice after a run', async () => {
    const h = await open()
    const cafe = categoryNamed(h.ledger, 'Cà phê')
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    await h.repo.createRecurringRule(makeRule(cafe.id, { note: 'Hỏng', startOn: '2026-12-01' }))
    await h.repo.createRecurringRule(makeRule(rent.id, { note: 'Ổn', startOn: '2026-12-01' }))
    await h.ledger.deleteCategory(cafe.id)
    await h.recurring.runDue()
    await flushPromises()
    expect(h.wrapper.find('.rec-row__issue').text()).toContain('Danh mục của khoản này đã bị xoá')
    expect(h.wrapper.find('.rec-notice').text()).toContain('Đã tự thêm 1 giao dịch')
    await h.wrapper.find('.rec-notice button').trigger('click')
    expect(h.wrapper.find('.rec-notice').exists()).toBe(false)
  })

  it('shows an error from the store', async () => {
    const h = await open()
    h.recurring.error = 'Không lưu được dữ liệu trên thiết bị.'
    await flushPromises()
    expect(h.wrapper.find('.rec-alert').text()).toContain('Không lưu được')
  })

  it('hides a deleted rule', async () => {
    const h = await open()
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(makeRule(rent.id, { startOn: '2026-12-31' }))
    await flushPromises()
    expect(h.wrapper.findAll('.rec-row')).toHaveLength(1)
    await h.ledger.deleteRule(rule.id)
    await flushPromises()
    expect(h.wrapper.findAll('.rec-row')).toHaveLength(0)
    expect(h.wrapper.text()).toContain('Chưa có khoản định kỳ')
  })
})
