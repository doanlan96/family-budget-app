/** Savings rules of the repository, run against both implementations. */
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createFakeClock, createIdSequence, makeEntry, makeGoal } from '../test/ledgerFixtures'
import { DataError, type DataErrorCode } from './errors'
import { IndexedDbRepository } from './indexedDbRepository'
import { MemoryRepository } from './memoryRepository'
import type { LedgerStorage } from './storage'

const open: LedgerStorage[] = []
let counter = 0

async function make(kind: 'memory' | 'indexeddb'): Promise<LedgerStorage> {
  const options = { clock: createFakeClock().clock, newId: createIdSequence() }
  counter += 1
  const repo =
    kind === 'memory'
      ? new MemoryRepository(options)
      : await IndexedDbRepository.open({
          ...options,
          dbName: `savings-${counter}`,
          isBroadcastEnabled: false,
        })
  open.push(repo)
  return repo
}

afterEach(() => {
  for (const repo of open.splice(0)) repo.close()
})

async function expectCode(promise: Promise<unknown>, code: DataErrorCode): Promise<void> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(DataError)
  expect((error as DataError).code).toBe(code)
}

describe.each(['memory', 'indexeddb'] as const)('%s savings', (kind) => {
  it('creates, updates, soft deletes and restores a goal', async () => {
    const repo = await make(kind)
    const goal = await repo.createSavingsGoal(makeGoal({ name: '  Xe  ' }))
    expect(goal).toMatchObject({ name: 'Xe', targetDate: null, deletedAt: null })
    const updated = await repo.updateSavingsGoal(goal.id, { targetDate: '2027-06-01' })
    expect(updated.targetDate).toBe('2027-06-01')
    expect((await repo.updateSavingsGoal(goal.id, { targetDate: null })).targetDate).toBeNull()
    await repo.remove('savings_goals', goal.id)
    expect(await repo.listSavingsGoals()).toEqual([])
    expect(await repo.listSavingsGoals({ includeDeleted: true })).toHaveLength(1)
    await repo.restore('savings_goals', goal.id)
    expect(await repo.listSavingsGoals()).toHaveLength(1)
  })

  it('validates goals', async () => {
    const repo = await make(kind)
    await expectCode(repo.createSavingsGoal(makeGoal({ name: ' ' })), 'invalid_name')
    await expectCode(repo.createSavingsGoal(makeGoal({ name: 'x'.repeat(41) })), 'invalid_name')
    await expectCode(repo.createSavingsGoal(makeGoal({ icon: '' })), 'invalid_icon')
    await expectCode(repo.createSavingsGoal(makeGoal({ color: 11 })), 'invalid_color')
    await expectCode(repo.createSavingsGoal(makeGoal({ targetVnd: 0 })), 'invalid_amount')
    await expectCode(repo.createSavingsGoal(makeGoal({ targetDate: '2027-02-30' })), 'invalid_date')
  })

  it('validates entries', async () => {
    const repo = await make(kind)
    const goal = await repo.createSavingsGoal(makeGoal())
    await repo.createSavingsEntry(makeEntry(null, { amountVnd: 0 }))
    await expectCode(repo.createSavingsEntry(makeEntry(null, { amountVnd: -1 })), 'invalid_opening')
    await expectCode(
      repo.createSavingsEntry(makeEntry(goal.id, { kind: 'opening' })),
      'invalid_row',
    )
    await expectCode(repo.createSavingsEntry(makeEntry(null, { kind: 'move' })), 'goal_missing')
    await expectCode(repo.createSavingsEntry(makeEntry('nope')), 'goal_missing')
    await expectCode(
      repo.createSavingsEntry(makeEntry(goal.id, { amountVnd: 0 })),
      'invalid_amount',
    )
    await expectCode(
      repo.createSavingsEntry(makeEntry(goal.id, { note: 'x'.repeat(201) })),
      'note_too_long',
    )
    await repo.remove('savings_goals', goal.id)
    await expectCode(repo.createSavingsEntry(makeEntry(goal.id)), 'goal_missing')
  })

  it('never lets a local write push a goal below zero', async () => {
    const repo = await make(kind)
    const goal = await repo.createSavingsGoal(makeGoal())
    const deposit = await repo.createSavingsEntry(makeEntry(goal.id, { amountVnd: 100 }))
    await expectCode(
      repo.createSavingsEntry(makeEntry(goal.id, { amountVnd: -101 })),
      'insufficient_balance',
    )
    const withdrawal = await repo.createSavingsEntry(makeEntry(goal.id, { amountVnd: -100 }))
    await expectCode(repo.remove('savings_entries', deposit.id), 'insufficient_balance')
    await expectCode(repo.updateSavingsEntry(deposit.id, { amountVnd: 99 }), 'insufficient_balance')
    await repo.remove('savings_entries', withdrawal.id)
    await repo.remove('savings_entries', deposit.id)
    await expectCode(repo.restore('savings_entries', withdrawal.id), 'insufficient_balance')
    await repo.restore('savings_entries', deposit.id)
    await repo.restore('savings_entries', withdrawal.id)
    expect(await repo.listSavingsEntries()).toHaveLength(2)
  })

  it('still allows repairing a goal that sync left negative', async () => {
    const repo = await make(kind)
    const goal = await repo.createSavingsGoal(makeGoal())
    const stamp = '2026-12-09T03:00:00.000Z'
    await repo.applyRemote('savings_entries', [
      { ...makeEntry(goal.id, { amountVnd: -50 }), id: 'r1', updatedAt: stamp, deletedAt: null },
      { ...makeEntry(goal.id, { amountVnd: -20 }), id: 'r2', updatedAt: stamp, deletedAt: null },
    ])
    await repo.createSavingsEntry(makeEntry(goal.id, { amountVnd: 10 }))
    await repo.remove('savings_entries', 'r1')
    expect(await repo.listSavingsEntries()).toHaveLength(2)
  })

  it('marks savings rows dirty, goals before entries, and adopts the local author', async () => {
    const repo = await make(kind)
    const goal = await repo.createSavingsGoal(makeGoal())
    await repo.createSavingsEntry(makeEntry(goal.id))
    expect((await repo.pendingChanges()).map((c) => c.table)).toEqual([
      'savings_goals',
      'savings_entries',
    ])
    await repo.adoptLocalAuthor('user-1')
    expect((await repo.listSavingsEntries()).map((e) => e.createdBy)).toEqual(['user-1'])
  })
})
