import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OpeningSheet from '@/components/savings/OpeningSheet.vue'
import { makeGoal } from '@/test/ledgerFixtures'
import SavingsGoalEditView from './SavingsGoalEditView.vue'
import SavingsView from './SavingsView.vue'
import { createSavingsWorld, type SavingsWorld } from './savingsTestKit'

let world: SavingsWorld
let wrapper: VueWrapper | null = null

beforeEach(() => {
  vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  world.repo.close()
  vi.restoreAllMocks()
})

async function mountAt(path: string, view = SavingsView): Promise<VueWrapper> {
  await world.router.push(path)
  await world.router.isReady()
  wrapper = mount(view, { global: { plugins: [world.pinia, world.router] } })
  await flushPromises()
  return wrapper
}

describe('SavingsView', () => {
  it('invites the household to set the opening amount, explaining what it is', async () => {
    world = await createSavingsWorld()
    const view = await mountAt('/savings')
    expect(view.get('.savings-invite').text()).toContain('vào một ngày')
    expect(view.find('.savings-total__opening').exists()).toBe(false)
    expect(view.text()).toContain('Chưa có mục tiêu nào')
  })

  it('saves the opening amount from the sheet, zero included', async () => {
    world = await createSavingsWorld()
    const view = await mountAt('/savings')
    await view.get('.savings-invite button').trigger('click')
    await flushPromises()
    const sheet = view.getComponent(OpeningSheet)
    const form = sheet.get('form')

    await form.trigger('submit')
    expect(sheet.text()).toContain('Nhập số tiền')
    expect(world.savings.opening).toBeNull()

    await sheet.get('input[inputmode="numeric"]').setValue('0')
    await form.trigger('submit')
    await flushPromises()
    expect(world.savings.opening).toEqual({ amountVnd: 0, date: '2026-12-09' })
    expect(view.find('.savings-invite').exists()).toBe(false)
  })

  it('shows the total, the unallocated rest and goal progress', async () => {
    world = await createSavingsWorld()
    await world.savings.setOpening(10_000_000, '2026-12-01')
    const goal = await world.savings.saveGoal(makeGoal())
    await world.savings.move(goal.id, 2_500_000, '2026-12-09', '')
    const view = await mountAt('/savings')

    expect(view.get('.savings-total__amount').text()).toContain('10.000.000')
    expect(view.get('.savings-shares__free').text()).toContain('7.500.000')
    expect(view.findAll('.savings-split__part')).toHaveLength(2)
    expect(view.get('.goal-row').text()).toContain('Du lịch')
    expect(view.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('25')
    expect(view.get('.goal-row').attributes('href')).toBe(`/savings/goals/${goal.id}`)
    expect(view.text()).toContain('không tính là chi tiêu')
    expect(view.find('.savings-warn').exists()).toBe(false)
  })

  it('warns when goals hold more than there is', async () => {
    world = await createSavingsWorld()
    await world.savings.setOpening(1_000_000, '2026-12-01')
    const goal = await world.savings.saveGoal(makeGoal())
    await world.savings.move(goal.id, 1_000_000, '2026-12-09', '')
    await world.spend(400_000)
    const view = await mountAt('/savings')

    expect(view.get('.savings-shares__free').classes()).toContain('is-over')
    expect(view.get('.savings-warn').text()).toContain('400.000')
  })

  it('does not warn about goals when plain spending makes the total negative', async () => {
    world = await createSavingsWorld()
    await world.spend(45_000)
    const view = await mountAt('/savings')
    expect(view.get('.savings-total__amount').classes()).toContain('is-negative')
    expect(view.find('.savings-warn').exists()).toBe(false)
  })

  it('offers a retry when the ledger cannot be opened', async () => {
    world = await createSavingsWorld({ init: false })
    vi.spyOn(world.ledger, 'init').mockRejectedValue(new Error('blocked'))
    const view = await mountAt('/savings')
    expect(view.text()).toContain('Chưa xem được tiết kiệm')
    expect(view.get('.ledger-empty button').text()).toContain('Thử lại')
  })
})

describe('SavingsGoalEditView', () => {
  it('asks for a name and a target, then creates the goal', async () => {
    world = await createSavingsWorld()
    const view = await mountAt('/savings/goals/new', SavingsGoalEditView)
    await view.get('form').trigger('submit')
    expect(view.text()).toContain('Nhập tên mục tiêu.')
    expect(view.text()).toContain('Nhập số tiền cần để dành.')
    expect(world.savings.goals).toHaveLength(0)

    await view.get('#goal-name').setValue('  Quỹ khẩn cấp  ')
    await view.get('input[inputmode="numeric"]').setValue('50000000')
    await view.get('#goal-date').setValue('2027-06-30')
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(world.savings.goals).toMatchObject([
      { name: 'Quỹ khẩn cấp', targetVnd: 50_000_000, targetDate: '2027-06-30', balanceVnd: 0 },
    ])
  })

  it('fills the form from the goal and can clear its target date', async () => {
    world = await createSavingsWorld()
    const goal = await world.savings.saveGoal(makeGoal({ targetDate: '2027-01-01' }))
    const view = await mountAt(`/savings/goals/${goal.id}/edit`, SavingsGoalEditView)
    expect((view.get('#goal-name').element as HTMLInputElement).value).toBe('Du lịch')
    await view.get('.savings-sheet__chip').trigger('click')
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(world.savings.goals[0]?.targetDate).toBeNull()
  })
})
