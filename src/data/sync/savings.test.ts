/** Savings between two phones: mapping, push order, conflicts, delete and undo, first login. */
import { describe, expect, it } from 'vitest'
import { effectiveOpening, goalBalances } from '../../domain/savings'
import { makeEntry, makeGoal } from '../../test/ledgerFixtures'
import {
  createCouple,
  createEngine,
  createPhone,
  createWorld,
  onboard,
  type Phone,
  signUpAndCreateHousehold,
  signUpAndJoin,
  syncBoth,
} from '../../test/syncKit'
import { RemoteError } from '../remote/types'

async function couple() {
  const world = createWorld()
  const pair = await createCouple(world)
  await syncBoth(pair.a, pair.b)
  return { world, ...pair }
}

async function goalWithDeposit(phone: Phone) {
  const goal = await phone.repo.createSavingsGoal(makeGoal({ targetDate: '2027-06-01' }))
  const entry = await phone.repo.createSavingsEntry(makeEntry(goal.id, { note: 'Thưởng' }))
  return { goal, entry }
}

describe('savings sync', () => {
  it('carries goals and entries to the other phone, goals first', async () => {
    const { a, b } = await couple()
    const { goal, entry } = await goalWithDeposit(a)
    await a.repo.createSavingsEntry(makeEntry(null, { amountVnd: 5_000_000 }))
    a.remote.calls.length = 0
    await syncBoth(a, b)

    expect(a.remote.callsOf('pushNew').map((call) => call.table)).toEqual([
      'savings_goals',
      'savings_entries',
      'savings_entries',
    ])
    expect(await a.repo.pendingChanges()).toEqual([])
    const [received] = await b.repo.listSavingsGoals()
    expect(received).toMatchObject({
      id: goal.id,
      name: goal.name,
      icon: goal.icon,
      color: goal.color,
      targetVnd: goal.targetVnd,
      targetDate: '2027-06-01',
    })
    const entries = await b.repo.listSavingsEntries()
    expect(entries.find((e) => e.id === entry.id)).toMatchObject({
      kind: 'move',
      goalId: goal.id,
      amountVnd: entry.amountVnd,
      occurredOn: entry.occurredOn,
      note: 'Thưởng',
      createdBy: a.user?.id,
      createdAt: entry.createdAt,
    })
    expect(effectiveOpening(entries)).toMatchObject({ goalId: null, amountVnd: 5_000_000 })
  })

  it('syncs an edit by the spouse and keeps the author', async () => {
    const { a, b } = await couple()
    await a.repo.createSavingsEntry(makeEntry(null, { amountVnd: 1_000 }))
    await syncBoth(a, b)
    const [opening] = await b.repo.listSavingsEntries()
    await b.repo.updateSavingsEntry(opening?.id ?? '', { amountVnd: 2_000 })
    await syncBoth(b, a)
    expect(await a.repo.listSavingsEntries()).toMatchObject([
      { amountVnd: 2_000, createdBy: a.user?.id },
    ])
  })

  it('keeps both openings set offline and agrees on one', async () => {
    const { world, a, b } = await couple()
    await a.repo.createSavingsEntry(makeEntry(null, { amountVnd: 1 }))
    world.clock.advance(1000)
    await b.repo.createSavingsEntry(makeEntry(null, { amountVnd: 2 }))
    await syncBoth(a, b, a)
    for (const phone of [a, b]) {
      const entries = await phone.repo.listSavingsEntries()
      expect(entries).toHaveLength(2)
      expect(effectiveOpening(entries)?.amountVnd).toBe(2)
    }
  })

  it('takes the opening set last, even when it is pushed first', async () => {
    const { world, a, b } = await couple()
    await a.repo.createSavingsEntry(makeEntry(null, { amountVnd: 1 }))
    world.clock.advance(86_400_000)
    await b.repo.createSavingsEntry(makeEntry(null, { amountVnd: 2 }))
    await syncBoth(b, a, b)
    for (const phone of [a, b]) {
      expect(effectiveOpening(await phone.repo.listSavingsEntries())?.amountVnd).toBe(2)
    }
  })

  it('does not let an opening made before signing in beat a newer one', async () => {
    const world = createWorld()
    const a = await createPhone(world, 'a')
    const b = await createPhone(world, 'b')
    await b.repo.createSavingsEntry(makeEntry(null, { amountVnd: 3 }))
    world.clock.advance(60_000)
    const code = await signUpAndCreateHousehold(a, 'a@example.com')
    await onboard(a)
    createEngine(a)
    await a.repo.createSavingsEntry(makeEntry(null, { amountVnd: 80 }))
    await a.engine?.syncNow()
    world.clock.advance(86_400_000)
    await signUpAndJoin(b, 'b@example.com', code)
    await onboard(b)
    createEngine(b)
    await syncBoth(b, a)
    for (const phone of [a, b]) {
      expect(effectiveOpening(await phone.repo.listSavingsEntries())?.amountVnd).toBe(80)
    }
  })

  it('syncs a goal delete and its undo', async () => {
    const { a, b } = await couple()
    const { goal } = await goalWithDeposit(a)
    await syncBoth(a, b)
    await a.repo.remove('savings_goals', goal.id)
    await syncBoth(a, b)
    expect(await b.repo.listSavingsGoals()).toEqual([])
    await a.repo.restore('savings_goals', goal.id)
    await syncBoth(a, b)
    expect(await b.repo.listSavingsGoals()).toHaveLength(1)
    expect(goalBalances(await b.repo.listSavingsEntries()).get(goal.id)).toBe(500_000)
  })

  it('does not block the other tables when the server refuses savings rows', async () => {
    const { a } = await couple()
    await goalWithDeposit(a)
    a.remote.failNext(
      'pushNew',
      new RemoteError('fatal', 'unknown'),
      2,
      (detail) => detail.table === 'savings_goals' || detail.table === 'savings_entries',
    )
    expect(await a.engine?.syncNow()).toBe('failed')
    expect(await a.repo.pendingChanges()).toHaveLength(2)
    expect(await a.engine?.syncNow()).toBe('ok')
    expect(await a.repo.pendingChanges()).toEqual([])
  })

  it('stamps savings entered before login with the user who logs in', async () => {
    const world = createWorld()
    const phone = await createPhone(world, 'a')
    const { goal } = await goalWithDeposit(phone)
    await signUpAndCreateHousehold(phone, 'a@example.com')
    await onboard(phone)
    createEngine(phone)
    await phone.engine?.syncNow()

    const householdId = phone.scope?.householdId ?? ''
    expect(world.server.rows('savings_goals', householdId).map((g) => g.id)).toEqual([goal.id])
    expect(world.server.rows('savings_entries', householdId).map((e) => e.createdBy)).toEqual([
      phone.user?.id,
    ])
  })
})
