import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeRule } from '@/test/ledgerFixtures'
import { categoryNamed, type Harness, mountApp } from './recurringTestKit'

let harness: Harness | null = null

afterEach(() => {
  harness?.wrapper.unmount()
  harness = null
  document.body.innerHTML = ''
})

async function open(path: string, options: { init?: boolean } = {}): Promise<Harness> {
  harness = await mountApp(path, options)
  return harness
}

async function fillAmount(h: Harness, value: string): Promise<void> {
  await h.wrapper.find('input[inputmode="numeric"]').setValue(value)
}

async function pick(h: Harness, name: string): Promise<void> {
  const chip = h.wrapper.findAll('.rec-cat').find((c) => c.text() === name)
  if (!chip) throw new Error(`no chip ${name}`)
  await chip.trigger('click')
}

async function submit(h: Harness): Promise<void> {
  await h.wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('RecurringEditView (new)', () => {
  it('starts with sensible defaults and a preview of the next three dates', async () => {
    const h = await open('/recurring/new')
    expect(h.wrapper.find('h1').text()).toBe('Khoản định kỳ mới')
    const start = h.wrapper.findAll('input[type="date"]')[0]
    expect((start?.element as HTMLInputElement | undefined)?.value).toBe('2026-12-09')
    // monthly from today: today (it is generated on save), then Jan 9 and Feb 9
    const preview = h.wrapper.findAll('.rec-preview__list li').map((li) => li.text())
    expect(preview).toEqual(['Hôm nay', 'Thứ Bảy, 9 tháng 1, 2027', 'Thứ Ba, 9 tháng 2, 2027'])
    expect(h.wrapper.find('button.rec-btn--danger-plain').exists()).toBe(false)
  })

  it('explains what is wrong instead of saving an incomplete form', async () => {
    const h = await open('/recurring/new')
    expect(h.wrapper.find('.rec-error').exists()).toBe(false)
    await submit(h)
    expect(h.wrapper.find('.rec-error').text()).toBe('Nhập số tiền lớn hơn 0.')
    expect(h.wrapper.find('input[inputmode="numeric"]').attributes('aria-invalid')).toBe('true')
    expect(h.ledger.rules).toHaveLength(0)
    // the message goes away live once fixed
    await fillAmount(h, '8500000')
    expect(h.wrapper.find('.rec-error').exists()).toBe(false)
  })

  it('pins Lưu in a footer below the scrolling form, not on top of it', async () => {
    const h = await open('/recurring/new')
    expect(h.wrapper.find('.scroll button[type="submit"]').exists()).toBe(false)
    const submitButton = h.wrapper.get('footer.action-bar button[type="submit"]')
    expect(submitButton.attributes('form')).toBe(h.wrapper.get('form').attributes('id'))
    await fillAmount(h, '1000')
    ;(submitButton.element as HTMLButtonElement).click()
    await flushPromises()
    expect(h.ledger.rules).toHaveLength(1)
  })

  it('formats the amount while typing', async () => {
    const h = await open('/recurring/new')
    await fillAmount(h, '8500000')
    expect((h.wrapper.find('input[inputmode="numeric"]').element as HTMLInputElement).value).toBe(
      '8.500.000',
    )
  })

  it('rejects an end date before the start date and a start date years ago', async () => {
    const h = await open('/recurring/new')
    await fillAmount(h, '1000')
    const [start, end] = h.wrapper.findAll('input[type="date"]')
    await start?.setValue('2026-12-20')
    await end?.setValue('2026-12-10')
    await submit(h)
    expect(h.wrapper.text()).toContain('Ngày kết thúc phải cùng ngày hoặc sau ngày bắt đầu.')
    await start?.setValue('2019-01-01')
    expect(h.wrapper.text()).toContain('không được quá 5 năm trước')
    expect(h.ledger.rules).toHaveLength(0)
  })

  it('saves a rule starting today, creates today at once and goes back to the list', async () => {
    const h = await open('/recurring/new')
    await fillAmount(h, '8500000')
    await pick(h, 'Nhà cửa')
    await h.wrapper.find('input[type="text"]:not([inputmode])').setValue('Tiền nhà')
    await submit(h)
    expect(h.ledger.rules).toHaveLength(1)
    expect(h.ledger.rules[0]).toMatchObject({
      amountVnd: 8_500_000,
      note: 'Tiền nhà',
      frequency: 'monthly',
      startOn: '2026-12-09',
      endOn: null,
      active: true,
    })
    const rows = await h.repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.recurringDate).toBe('2026-12-09')
    await vi.waitFor(() => expect(h.router.currentRoute.value.path).toBe('/recurring'))
  })

  it('confirms how many transactions a past start creates, and can be cancelled', async () => {
    const h = await open('/recurring/new')
    await fillAmount(h, '8500000')
    await h.wrapper.findAll('input[type="date"]')[0]?.setValue('2026-10-05')
    await submit(h)
    const sheet = h.wrapper.find('.rec-confirm')
    expect(sheet.exists()).toBe(true)
    expect(sheet.text()).toContain('thêm ngay 3 giao dịch')
    expect(sheet.find('.rec-confirm__ok').text()).toBe('Lưu và thêm 3 giao dịch')
    expect(h.ledger.rules).toHaveLength(0)

    await sheet.findAll('button')[1]?.trigger('click')
    await flushPromises()
    expect(h.ledger.rules).toHaveLength(0)
    expect(h.router.currentRoute.value.path).toBe('/recurring/new')

    await submit(h)
    await h.wrapper.find('.rec-confirm__ok').trigger('click')
    await flushPromises()
    expect(h.ledger.rules).toHaveLength(1)
    const rows = await h.repo.listTransactions({ from: '2026-10-01', to: '2026-12-31' })
    expect(rows.map((r) => r.occurredOn).sort()).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    await vi.waitFor(() => expect(h.router.currentRoute.value.path).toBe('/recurring'))
  })

  it('moves to a category of the other kind when the kind is switched', async () => {
    const h = await open('/recurring/new')
    await pick(h, 'Ăn uống')
    await h.wrapper.findAll('.seg__btn')[1]?.trigger('click')
    await flushPromises()
    expect(h.wrapper.find('.rec-cat.is-on').text()).toBe('Lương')
  })

  it('does not offer hidden categories', async () => {
    const h = await open('/recurring/new')
    expect(h.wrapper.findAll('.rec-cat').map((c) => c.text())).not.toContain('Du lịch')
  })
})

describe('RecurringEditView (edit)', () => {
  async function openExisting(): Promise<{ h: Harness; id: string }> {
    const h = await open('/recurring')
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(
      makeRule(rent.id, { note: 'Tiền nhà', startOn: '2026-12-05' }),
    )
    await h.recurring.runDue()
    await flushPromises()
    await h.router.push(`/recurring/${rule.id}`)
    await flushPromises()
    return { h, id: rule.id }
  }

  it('is prefilled and offers delete', async () => {
    const { h } = await openExisting()
    expect(h.wrapper.find('h1').text()).toBe('Sửa khoản định kỳ')
    expect((h.wrapper.find('input[inputmode="numeric"]').element as HTMLInputElement).value).toBe(
      '8.500.000',
    )
    expect(h.wrapper.find('.rec-cat.is-on').text()).toBe('Nhà cửa')
    expect(h.wrapper.find('button.rec-btn--danger-plain').exists()).toBe(true)
  })

  it('saving without a past change does not ask again and keeps generated rows', async () => {
    const { h, id } = await openExisting()
    await fillAmount(h, '9000000')
    await submit(h)
    expect(h.wrapper.find('.rec-confirm').exists()).toBe(false)
    expect(h.ledger.rules.find((r) => r.id === id)?.amountVnd).toBe(9_000_000)
    const rows = await h.repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.amountVnd).toBe(8_500_000)
  })

  async function allDates(h: Harness): Promise<string[]> {
    const rows = await h.repo.listTransactions({ from: '2020-01-01', to: '2030-12-31' })
    return rows.map((r) => r.occurredOn).sort()
  }

  async function confirmSheet(h: Harness): Promise<string> {
    const sheet = h.wrapper.find('.rec-confirm')
    const text = sheet.text()
    await sheet.find('.rec-confirm__ok').trigger('click')
    await flushPromises()
    return text
  }

  it('moving the start date back never re-generates history', async () => {
    const { h, id } = await openExisting()
    await h.wrapper.findAll('input[type="date"]')[0]?.setValue('2026-01-05')
    await submit(h)
    const text = await confirmSheet(h)
    expect(text).toContain('Lưu lịch mới?')
    expect(text).toContain('không thêm lại các khoản trong quá khứ')
    expect(text).toContain('tính từ thứ ba, 5 tháng 1, 2027')
    // The typed start date stays; only generation is held back.
    expect(h.ledger.rules.find((r) => r.id === id)).toMatchObject({
      startOn: '2026-01-05',
      generateFrom: '2026-12-09',
    })
    await h.recurring.runDue()
    expect(await allDates(h)).toEqual(['2026-12-05'])
  })

  it('changing the frequency only generates from today on, also on later runs', async () => {
    const h = await open('/recurring')
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(makeRule(rent.id, { startOn: '2026-10-07' }))
    await h.recurring.runDue()
    await h.router.push(`/recurring/${rule.id}`)
    await flushPromises()
    await h.wrapper
      .findAll('.seg__btn')
      .find((el) => el.text() === 'Tuần')
      ?.trigger('click')
    await flushPromises()
    await submit(h)
    const text = await confirmSheet(h)
    expect(text).toContain('Lưu và thêm 1 giao dịch')
    expect(h.ledger.rules[0]).toMatchObject({
      frequency: 'weekly',
      startOn: '2026-10-07',
      generateFrom: '2026-12-09',
    })
    h.fake.advance(7 * 24 * 60 * 60 * 1000)
    await h.recurring.runDue()
    expect(await allDates(h)).toEqual([
      '2026-10-07',
      '2026-11-07',
      '2026-12-07',
      '2026-12-09',
      '2026-12-16',
    ])
  })

  it('extending an ended rule does not fill the gap', async () => {
    const h = await open('/recurring')
    const rent = categoryNamed(h.ledger, 'Nhà cửa')
    const rule = await h.repo.createRecurringRule(
      makeRule(rent.id, { startOn: '2026-08-05', endOn: '2026-09-30' }),
    )
    await h.recurring.runDue()
    await h.router.push(`/recurring/${rule.id}`)
    await flushPromises()
    await h.wrapper.findAll('input[type="date"]')[1]?.setValue('2027-12-31')
    await submit(h)
    await confirmSheet(h)
    await h.recurring.runDue()
    expect(await allDates(h)).toEqual(['2026-08-05', '2026-09-05'])
  })

  it('refuses a new schedule that has no date left from today on', async () => {
    const { h, id } = await openExisting()
    const [start, end] = h.wrapper.findAll('input[type="date"]')
    await start?.setValue('2026-01-05')
    await end?.setValue('2026-06-05')
    await submit(h)
    expect(h.wrapper.find('.rec-alert').text()).toContain('không còn lần nào từ hôm nay')
    expect(h.ledger.rules.find((r) => r.id === id)?.startOn).toBe('2026-12-05')
    expect(await allDates(h)).toEqual(['2026-12-05'])
  })

  it('delete explains that generated transactions stay, then removes only the rule', async () => {
    const { h, id } = await openExisting()
    await h.wrapper.find('button.rec-btn--danger-plain').trigger('click')
    await flushPromises()
    const sheet = h.wrapper.find('.rec-confirm')
    expect(sheet.text()).toContain('vẫn nằm trong sổ')
    await sheet.find('.rec-confirm__ok').trigger('click')
    await flushPromises()
    expect(h.ledger.rules.find((r) => r.id === id)).toBeUndefined()
    const rows = await h.repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })
    expect(rows).toHaveLength(1)
    await vi.waitFor(() => expect(h.router.currentRoute.value.path).toBe('/recurring'))
  })

  it('shows a message for an unknown rule id', async () => {
    const h = await open('/recurring/does-not-exist')
    expect(h.wrapper.text()).toContain('Không tìm thấy khoản định kỳ này')
    expect(h.wrapper.find('form').exists()).toBe(false)
  })

  it('shows a loading state before the ledger is ready', async () => {
    const h = await open('/recurring/new', { init: false })
    expect(h.wrapper.find('.rec-skeleton').exists()).toBe(true)
  })
})
