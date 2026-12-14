import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { useToast } from '@/components/ledger/useToast'
import MoveSheet from '@/components/savings/MoveSheet.vue'
import { makeGoal } from '@/test/ledgerFixtures'
import SavingsGoalView from './SavingsGoalView.vue'
import { createSavingsWorld, type SavingsWorld } from './savingsTestKit'

let world: SavingsWorld
let wrapper: VueWrapper | null = null
let goalId = ''
const { toast } = useToast()

beforeEach(async () => {
  vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'back').mockImplementation(() => {
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  world = await createSavingsWorld()
  await world.savings.setOpening(10_000_000, '2026-12-01')
  goalId = (await world.savings.saveGoal(makeGoal())).id
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  world.repo.close()
  vi.restoreAllMocks()
})

async function mountView(id = goalId): Promise<VueWrapper> {
  await world.router.push(`/savings/goals/${id}`)
  await world.router.isReady()
  wrapper = mount(SavingsGoalView, { global: { plugins: [world.pinia, world.router] } })
  await flushPromises()
  return wrapper
}

function footerButton(view: VueWrapper, label: string) {
  const button = view.findAll('.action-bar button').find((b) => b.text() === label)
  if (!button) throw new Error(`no button ${label}`)
  return button
}

async function move(view: VueWrapper, label: string, amount: string, note = ''): Promise<void> {
  await footerButton(view, label).trigger('click')
  await flushPromises()
  const sheet = view.getComponent(MoveSheet)
  await sheet.get('input[inputmode="numeric"]').setValue(amount)
  if (note) await sheet.get('input[enterkeyhint="done"]').setValue(note)
  await sheet.get('form').trigger('submit')
  await flushPromises()
}

async function runToastAction(): Promise<void> {
  await toast.value?.action?.run()
  await flushPromises()
}

describe('SavingsGoalView', () => {
  it('deposits and withdraws without creating a transaction', async () => {
    const view = await mountView()
    expect(footerButton(view, 'Rút ra').attributes('disabled')).toBeDefined()

    await move(view, 'Gửi vào', '3000000', 'Lương tháng 12')
    expect(view.get('.goal-hero__amt').text()).toContain('3.000.000')
    await move(view, 'Rút ra', '1000000')

    expect(world.savings.goals[0]?.balanceVnd).toBe(2_000_000)
    expect(world.savings.total).toBe(10_000_000)
    expect(await world.repo.listTransactions({ from: '2000-01-01', to: '2100-01-01' })).toEqual([])
    const rows = view.findAll('.goal-move')
    expect(rows).toHaveLength(2)
    expect(view.text()).toContain('Lương tháng 12')
  })

  it('shows the message when a withdrawal is more than the goal holds', async () => {
    await world.savings.move(goalId, 500_000, '2026-12-09', '')
    const view = await mountView()
    await move(view, 'Rút ra', '600000')
    expect(view.getComponent(MoveSheet).get('[role="alert"]').text()).toBe(
      'Số dư của mục tiêu không đủ.',
    )
    expect(world.savings.goals[0]?.balanceVnd).toBe(500_000)
  })

  it('deletes a history row and undoes it', async () => {
    await world.savings.move(goalId, 500_000, '2026-12-09', '')
    const view = await mountView()
    await view.get('.goal-move__delete').trigger('click')
    await flushPromises()
    expect(view.findAll('.goal-move')).toHaveLength(0)

    await runToastAction()
    expect(view.findAll('.goal-move')).toHaveLength(1)
    expect(world.savings.goals[0]?.balanceVnd).toBe(500_000)
  })

  it('says why a deposit that was already withdrawn cannot be deleted', async () => {
    await world.savings.move(goalId, 500_000, '2026-12-08', '')
    await world.savings.move(goalId, -400_000, '2026-12-09', '')
    const view = await mountView()
    // newest first: the deposit is the second row
    await view.findAll('.goal-move__delete')[1]?.trigger('click')
    await flushPromises()
    expect(toast.value).toMatchObject({
      kind: 'error',
      message: 'Chưa xoá được. Số dư của mục tiêu không đủ.',
    })
    expect(view.findAll('.goal-move')).toHaveLength(2)
  })

  it('says why an undo is refused', async () => {
    await world.savings.move(goalId, 500_000, '2026-12-09', '')
    await world.savings.move(goalId, -100_000, '2026-12-09', '')
    const view = await mountView()
    // both are dated today and created at the same instant: pick the row by what it says
    const row = view.findAll('.goal-move').find((r) => r.text().includes('Rút ra'))
    await row?.get('.goal-move__delete').trigger('click')
    await flushPromises()
    const undo = toast.value?.action
    await world.savings.move(goalId, -500_000, '2026-12-09', '')
    await undo?.run()
    await flushPromises()
    expect(toast.value).toMatchObject({
      kind: 'error',
      message: 'Chưa hoàn tác được. Số dư của mục tiêu không đủ.',
    })
  })

  it('deletes the goal after confirming, and undo brings it back', async () => {
    await world.savings.move(goalId, 500_000, '2026-12-09', '')
    const view = await mountView()
    view.getComponent(ConfirmDialog).vm.$emit('confirm')
    await flushPromises()
    await vi.waitFor(() => expect(toast.value?.message).toBe('Đã xoá mục tiêu Du lịch'))
    expect(world.savings.goals).toEqual([])
    expect(world.savings.unallocated).toBe(10_000_000)

    await runToastAction()
    expect(world.savings.goals[0]?.balanceVnd).toBe(500_000)
  })

  it('says the goal is gone for an unknown id', async () => {
    const view = await mountView('nope')
    expect(view.text()).toContain('Không tìm thấy mục tiêu')
    expect(view.find('.action-bar').exists()).toBe(false)
  })
})
