import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataError } from '../data/errors'
import { MemoryRepository } from '../data/memoryRepository'
import {
  createFakeClock,
  createIdSequence,
  type FakeClock,
  makeEntry,
  makeGoal,
} from '../test/ledgerFixtures'
import { useLedgerStore } from './ledger'
import { useSavingsStore } from './savings'

let repo: MemoryRepository
let fake: FakeClock

async function setup() {
  setActivePinia(createPinia())
  const ledger = useLedgerStore()
  const savings = useSavingsStore()
  await savings.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  const categoryOf = (kind: 'income' | 'expense'): string =>
    ledger.categories.find((c) => c.kind === kind)?.id ?? ''
  const earn = (amountVnd: number, occurredOn = '2026-12-09') =>
    ledger.addTransaction({
      kind: 'income',
      categoryId: categoryOf('income'),
      amountVnd,
      occurredOn,
      note: '',
    })
  const spend = (amountVnd: number, occurredOn = '2026-12-09') =>
    ledger.addTransaction({
      kind: 'expense',
      categoryId: categoryOf('expense'),
      amountVnd,
      occurredOn,
      note: '',
    })
  return { ledger, savings, earn, spend }
}

beforeEach(() => {
  fake = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
})

afterEach(() => {
  repo.close()
})

describe('useSavingsStore', () => {
  it('starts empty', async () => {
    const { savings } = await setup()
    expect(savings.ready).toBe(true)
    expect(savings.total).toBe(0)
    expect(savings.unallocated).toBe(0)
    expect(savings.opening).toBeNull()
    expect(savings.goals).toEqual([])
    expect(savings.monthly).toEqual([])
  })

  it('is not ready and rejects writes before init', async () => {
    setActivePinia(createPinia())
    const savings = useSavingsStore()
    expect(savings.ready).toBe(false)
    await expect(savings.setOpening(1, '2026-12-01')).rejects.toMatchObject({ code: 'not_ready' })
    expect(savings.error).not.toBeNull()
  })

  it('follows ledger writes of every month', async () => {
    const { savings, earn, spend } = await setup()
    await earn(1_000_000, '2026-10-05')
    await spend(200_000)
    await earn(9_000_000, '2026-12-20')
    await vi.waitFor(() => expect(savings.total).toBe(800_000))
    expect(savings.monthly).toEqual([
      { month: '2026-10', totalVnd: 1_000_000 },
      { month: '2026-11', totalVnd: 1_000_000 },
      { month: '2026-12', totalVnd: 800_000 },
    ])
  })

  it('creates the opening once, then edits it', async () => {
    const { savings, earn } = await setup()
    await earn(100, '2026-11-01')
    await savings.setOpening(5_000, '2026-12-01')
    expect(savings.opening).toEqual({ amountVnd: 5_000, date: '2026-12-01' })
    expect(savings.total).toBe(5_000)
    await savings.setOpening(7_000, '2026-10-01')
    expect(savings.total).toBe(7_100)
    expect(await repo.listSavingsEntries()).toHaveLength(1)
  })

  it('earmarks money without creating a transaction', async () => {
    const { savings, spend } = await setup()
    await savings.setOpening(1_000, '2026-12-01')
    const goal = await savings.saveGoal(makeGoal({ targetVnd: 800 }))
    await savings.move(goal.id, 600, '2026-12-09', 'Đợt 1')
    fake.advance(1000)
    await savings.move(goal.id, -200, '2026-12-09', '')

    expect(savings.total).toBe(1_000)
    expect(savings.unallocated).toBe(600)
    expect(savings.goals).toMatchObject([{ id: goal.id, balanceVnd: 400, progress: 0.5 }])
    expect(savings.entriesOf(goal.id).map((e) => e.amountVnd)).toEqual([-200, 600])
    expect(await repo.listTransactions({ from: '2000-01-01', to: '2100-01-01' })).toEqual([])

    await spend(900)
    await vi.waitFor(() => expect(savings.unallocated).toBe(-300))
  })

  it('refuses to withdraw more than the goal holds, with a Vietnamese message', async () => {
    const { savings } = await setup()
    const goal = await savings.saveGoal(makeGoal())
    const failure = savings.move(goal.id, -1, '2026-12-09', '')
    await expect(failure).rejects.toBeInstanceOf(DataError)
    expect(savings.error).toBe('Số dư của mục tiêu không đủ.')
    savings.clearError()
    expect(savings.error).toBeNull()
  })

  it('updates a goal, keeping the target date unless it is passed', async () => {
    const { savings } = await setup()
    const goal = await savings.saveGoal(makeGoal({ targetDate: '2027-01-01' }))
    const { targetDate: _omitted, ...input } = makeGoal({ name: 'Mới' })
    await savings.saveGoal({ ...input, id: goal.id })
    expect(savings.goals).toMatchObject([{ name: 'Mới', targetDate: '2027-01-01' }])
    await savings.saveGoal({ ...input, id: goal.id, targetDate: null })
    expect(savings.goals).toMatchObject([{ targetDate: null }])
  })

  it('returns the money of a deleted goal and takes it back on undo', async () => {
    const { savings } = await setup()
    await savings.setOpening(1_000, '2026-12-01')
    const goal = await savings.saveGoal(makeGoal())
    await savings.move(goal.id, 400, '2026-12-09', '')
    await savings.deleteGoal(goal.id)
    expect(savings.goals).toEqual([])
    expect(savings.unallocated).toBe(1_000)
    await savings.restoreGoal(goal.id)
    expect(savings.unallocated).toBe(600)
  })

  it('removes and restores an entry', async () => {
    const { savings } = await setup()
    const goal = await savings.saveGoal(makeGoal())
    const entry = await savings.move(goal.id, 400, '2026-12-09', '')
    await savings.removeEntry(entry.id)
    expect(savings.goals[0]?.balanceVnd).toBe(0)
    expect(savings.entriesOf(goal.id)).toEqual([])
    await savings.restoreEntry(entry.id)
    expect(savings.goals[0]?.balanceVnd).toBe(400)
  })

  it('refreshes when sync applies remote rows', async () => {
    const { savings } = await setup()
    await repo.applyRemote('savings_entries', [
      {
        ...makeEntry(null, { amountVnd: 42 }),
        id: 'remote-1',
        updatedAt: '2026-12-09T04:00:00.000Z',
        deletedAt: null,
      },
    ])
    await vi.waitFor(() => expect(savings.total).toBe(42))
  })

  it('moves today forward when the app comes back to the foreground', async () => {
    const { savings, earn } = await setup()
    await earn(500, '2026-12-10')
    expect(savings.total).toBe(0)
    fake.set('2026-12-10T03:00:00.000Z')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(savings.total).toBe(500))
  })
})
