/** What happens when the two phones (or their clocks) disagree. */
import { describe, expect, it, vi } from 'vitest'
import { makeRule, makeTransaction } from '../../test/ledgerFixtures'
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
  WIDE,
  type World,
} from '../../test/syncKit'
import type { RecurringRule, Transaction } from '../types'

const DATE = '2026-12-01'

async function expenseCategory(phone: Phone): Promise<string> {
  const found = (await phone.repo.listCategories()).find((c) => c.name === 'Ăn uống')
  if (!found) throw new Error('no category')
  return found.id
}

async function rowOn(phone: Phone, id: string): Promise<Transaction> {
  const rows = await phone.repo.listTransactions(WIDE, { includeDeleted: true })
  const found = rows.find((r) => r.id === id)
  if (!found) throw new Error('no row')
  return found
}

function serverRow(world: World, phone: Phone): Transaction {
  const [row] = world.server.rows('transactions', phone.scope?.householdId ?? '')
  if (!row) throw new Error('no server row')
  return row
}

async function sharedRow(world: World): Promise<{ a: Phone; b: Phone; id: string }> {
  const { a, b } = await createCouple(world)
  await syncBoth(a, b)
  const tx = await a.repo.createTransaction(makeTransaction(await expenseCategory(a)))
  await syncBoth(a, b)
  return { a, b, id: tx.id }
}

describe('phone clocks that disagree with the server', () => {
  it.each([
    ['5 minutes ahead', 300_000, 0],
    ['a day ahead', 86_400_000, -3_600_000],
    ['a day behind', -86_400_000, 300_000],
  ])('a clock %s does not hide the other phone', async (_label, skewA, skewB) => {
    const world = createWorld()
    const a = await createPhone(world, 'a', { skewMs: skewA })
    const b = await createPhone(world, 'b', { skewMs: skewB })
    const code = await signUpAndCreateHousehold(a, 'a@example.com')
    await signUpAndJoin(b, 'b@example.com', code)
    await onboard(a)
    await onboard(b)
    createEngine(a)
    createEngine(b)
    await syncBoth(a, b)

    const tx = await a.repo.createTransaction(makeTransaction(await expenseCategory(a)))
    await syncBoth(a, b)
    world.clock.advance(60_000)
    await b.repo.updateTransaction(tx.id, { amountVnd: 999 })
    await syncBoth(b, a)
    expect((await rowOn(a, tx.id)).amountVnd).toBe(999)

    world.clock.advance(60_000)
    await a.repo.updateTransaction(tx.id, { amountVnd: 111 })
    await syncBoth(a, b)
    expect((await rowOn(b, tx.id)).amountVnd).toBe(111)
  })
})

describe('deletes are sticky', () => {
  it('a long-offline edit does not revive a row the other phone deleted', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    await b.repo.updateTransaction(id, { note: 'sửa khi offline' })
    await a.repo.remove('transactions', id)
    await a.engine?.syncNow()
    await b.engine?.syncNow()
    expect(serverRow(world, a).deletedAt).not.toBeNull()
    expect((await rowOn(b, id)).deletedAt).not.toBeNull()
    expect(await b.repo.pendingChanges()).toEqual([])
  })

  it('undoing a delete on this phone revives the row, also after an edit', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    await a.repo.remove('transactions', id)
    await syncBoth(a, b)
    await a.repo.restore('transactions', id)
    await a.repo.updateTransaction(id, { note: 'giữ lại' })
    await syncBoth(a, b)
    expect(serverRow(world, a).deletedAt).toBeNull()
    expect((await rowOn(b, id)).deletedAt).toBeNull()
    expect((await rowOn(b, id)).note).toBe('giữ lại')
  })

  it('an undo that was already pushed is not replayed by a later edit', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    await a.repo.remove('transactions', id)
    await a.repo.restore('transactions', id)
    await syncBoth(a, b)
    await b.repo.remove('transactions', id)
    await b.engine?.syncNow()
    await a.repo.updateTransaction(id, { note: 'muộn' })
    await a.engine?.syncNow()
    expect(serverRow(world, a).deletedAt).not.toBeNull()
  })
})

describe('the same recurring occurrence on two phones', () => {
  async function generatedTwice(): Promise<{
    world: World
    a: Phone
    b: Phone
    id: string
    rule: RecurringRule
  }> {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await expenseCategory(a)
    const rule = await a.repo.createRecurringRule(makeRule(cat))
    await syncBoth(a, b)
    const input = makeTransaction(cat, { recurringRuleId: rule.id, recurringDate: DATE })
    const fromA = await a.repo.createRecurringOccurrence(input)
    const fromB = await b.repo.createRecurringOccurrence({
      ...input,
      categoryId: await expenseCategory(b),
    })
    expect(fromA?.id).toBe(fromB?.id)
    world.clock.advance(1000)
    return { world, a, b, id: fromA?.id ?? '', rule }
  }

  it('keeps a delete made before the first push', async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.engine?.syncNow()
    await b.repo.remove('transactions', id)
    await syncBoth(b, a)
    expect(serverRow(world, a).deletedAt).not.toBeNull()
    expect((await rowOn(a, id)).deletedAt).not.toBeNull()
  })

  it('keeps an edit made before the first push', async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.engine?.syncNow()
    await b.repo.updateTransaction(id, { amountVnd: 1234 })
    await syncBoth(b, a)
    expect(serverRow(world, a).amountVnd).toBe(1234)
    expect((await rowOn(a, id)).amountVnd).toBe(1234)
  })

  it('an untouched copy never overwrites what the other phone did with it', async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.repo.updateTransaction(id, { amountVnd: 777 })
    await a.engine?.syncNow()
    await b.engine?.syncNow()
    expect(serverRow(world, a).amountVnd).toBe(777)
    expect((await rowOn(b, id)).amountVnd).toBe(777)
    expect(await b.repo.pendingChanges()).toEqual([])
  })

  it('an untouched copy does not revive a deleted one, even after a failed push', async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.repo.remove('transactions', id)
    await a.engine?.syncNow()
    const { RemoteError } = await import('../remote/types')
    b.remote.failNext('pushOccurrence', new RemoteError('fatal', 'unknown'))
    await b.engine?.syncNow() // push refused, but the pull has now seen the row
    await b.engine?.syncNow()
    expect(serverRow(world, a).deletedAt).not.toBeNull()
    expect((await rowOn(b, id)).deletedAt).not.toBeNull()
  })

  it.each([
    ['edit', (phone: Phone, id: string) => phone.repo.updateTransaction(id, { amountVnd: 4321 })],
    ['delete', (phone: Phone, id: string) => phone.repo.remove('transactions', id)],
  ])('an %s made while the untouched copy is being pushed is not lost', async (kind, change) => {
    const { world, a, b, id } = await generatedTwice()
    await a.engine?.syncNow()
    const fetchOccurrence = b.remote.fetchOccurrence.bind(b.remote)
    vi.spyOn(b.remote, 'fetchOccurrence').mockImplementationOnce(async (...args) => {
      // After the engine read its pending rows, before it discards the local copy.
      await change(b, id)
      return fetchOccurrence(...args)
    })
    await syncBoth(b, b, a)
    const row = serverRow(world, a)
    if (kind === 'edit') expect(row.amountVnd).toBe(4321)
    else expect(row.deletedAt).not.toBeNull()
    expect((await rowOn(a, id)).deletedAt).toBe(row.deletedAt)
    expect(await b.repo.pendingChanges()).toEqual([])
  })

  it("an edit beats the other phone's untouched copy, even one generated later", async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.repo.updateTransaction(id, { amountVnd: 623_000 })
    world.clock.advance(3_600_000)
    const rule = (await b.repo.listRecurringRules())[0]
    await b.repo.discardLocal('transactions', id)
    await b.repo.createRecurringOccurrence(
      makeTransaction(await expenseCategory(b), {
        recurringRuleId: rule?.id ?? '',
        recurringDate: DATE,
      }),
    )
    await b.engine?.syncNow()
    await syncBoth(a, b)
    expect(serverRow(world, a).amountVnd).toBe(623_000)
    expect((await rowOn(b, id)).amountVnd).toBe(623_000)
  })

  it('an edit on one phone does not revive a delete from the other', async () => {
    const { world, a, b, id } = await generatedTwice()
    await a.repo.remove('transactions', id)
    await a.engine?.syncNow()
    await b.repo.updateTransaction(id, { amountVnd: 5 })
    await b.engine?.syncNow()
    expect(serverRow(world, a).deletedAt).not.toBeNull()
    expect((await rowOn(b, id)).deletedAt).not.toBeNull()
  })
})

describe('the newer edit wins, not the last push', () => {
  it('a phone that was offline does not overwrite a newer edit', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    world.clock.advance(60_000)
    await b.repo.updateTransaction(id, { note: 'cũ, sửa khi offline' })
    world.clock.advance(60_000)
    await a.repo.updateTransaction(id, { note: 'mới hơn' })
    await a.engine?.syncNow()
    world.clock.advance(60_000)
    await syncBoth(b, a)
    expect(serverRow(world, a).note).toBe('mới hơn')
    expect((await rowOn(a, id)).note).toBe('mới hơn')
    expect((await rowOn(b, id)).note).toBe('mới hơn')
    expect(await b.repo.pendingChanges()).toEqual([])
  })

  it('an older delete still deletes, and keeps the newer values', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    world.clock.advance(60_000)
    await b.repo.remove('transactions', id)
    world.clock.advance(60_000)
    await a.repo.updateTransaction(id, { note: 'mới hơn' })
    await a.engine?.syncNow()
    await syncBoth(b, a)
    expect(serverRow(world, a)).toMatchObject({ note: 'mới hơn' })
    expect(serverRow(world, a).deletedAt).not.toBeNull()
    expect((await rowOn(a, id)).deletedAt).not.toBeNull()
  })

  it('delete then undo on a stale phone does not bring back old values', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    world.clock.advance(60_000)
    await a.repo.updateTransaction(id, { amountVnd: 500_000 })
    await a.engine?.syncNow()
    world.clock.advance(60_000)
    await b.repo.remove('transactions', id)
    await b.repo.restore('transactions', id)
    await syncBoth(b, a)
    expect(serverRow(world, a)).toMatchObject({ amountVnd: 500_000, deletedAt: null })
    expect((await rowOn(b, id)).amountVnd).toBe(500_000)
  })

  it('an undo after the delete was pushed survives a newer edit from the other phone', async () => {
    const world = createWorld()
    const { a, b, id } = await sharedRow(world)
    await b.repo.remove('transactions', id)
    await b.engine?.syncNow()
    world.clock.advance(60_000)
    await b.repo.restore('transactions', id)
    world.clock.advance(60_000)
    await a.repo.updateTransaction(id, { note: 'a sửa' })
    await a.engine?.syncNow()
    await syncBoth(b, a)
    expect(serverRow(world, a)).toMatchObject({ note: 'a sửa', deletedAt: null })
    expect((await rowOn(b, id)).deletedAt).toBeNull()
  })
})
