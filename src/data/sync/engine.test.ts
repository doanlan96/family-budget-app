import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeBudget, makeRule, makeTransaction } from '../../test/ledgerFixtures'
import {
  createCouple,
  createEngine,
  createPhone,
  createWorld,
  onboard,
  type Phone,
  signUpAndCreateHousehold,
  syncBoth,
  WIDE,
} from '../../test/syncKit'
import { RemoteError } from '../remote/types'

async function firstExpenseCategory(phone: Phone): Promise<string> {
  const cats = await phone.repo.listCategories()
  const found = cats.find((c) => c.kind === 'expense' && c.name === 'Ăn uống')
  if (!found) throw new Error('no category')
  return found.id
}

async function txOf(
  phone: Phone,
): Promise<{ id: string; note: string; amountVnd: number; deletedAt: string | null }[]> {
  const rows = await phone.repo.listTransactions(WIDE, { includeDeleted: true })
  return rows.map((r) => ({
    id: r.id,
    note: r.note,
    amountVnd: r.amountVnd,
    deletedAt: r.deletedAt,
  }))
}

afterEach(() => {
  vi.useRealTimers()
})

describe('two phones converge', () => {
  it('create, update and delete flow in both directions', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b) // both pull the server's categories

    const catA = await firstExpenseCategory(a)
    const created = await a.repo.createTransaction(makeTransaction(catA, { note: 'từ A' }))
    world.clock.advance(1000)
    await syncBoth(a, b)
    expect((await txOf(b)).map((t) => t.note)).toEqual(['từ A'])

    // B edits, A sees it
    world.clock.advance(1000)
    await b.repo.updateTransaction(created.id, { note: 'B sửa', amountVnd: 99_000 })
    await syncBoth(b, a)
    expect(await txOf(a)).toEqual([
      { id: created.id, note: 'B sửa', amountVnd: 99_000, deletedAt: null },
    ])

    // B creates, A deletes it, B sees the delete
    world.clock.advance(1000)
    const fromB = await b.repo.createTransaction(
      makeTransaction(await firstExpenseCategory(b), { note: 'từ B' }),
    )
    await syncBoth(b, a)
    expect((await txOf(a)).map((t) => t.note).sort()).toEqual(['B sửa', 'từ B'])
    world.clock.advance(1000)
    await a.repo.remove('transactions', fromB.id)
    await syncBoth(a, b)
    const onB = await txOf(b)
    expect(onB.find((t) => t.id === fromB.id)?.deletedAt).not.toBeNull()
    expect(await a.repo.pendingChanges()).toEqual([])
    expect(await b.repo.pendingChanges()).toEqual([])
    // Nothing duplicated: one server row per id.
    const server = world.server.rows('transactions', a.scope?.householdId ?? '')
    expect(server.map((r) => r.id).sort()).toEqual([created.id, fromB.id].sort())
  })

  it('offline edits queue up and go out on reconnect, without loss or duplicates', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    a.remote.isOffline = true
    a.env.setOnline(false)
    const cat = await firstExpenseCategory(a)
    for (const note of ['1', '2', '3']) {
      world.clock.advance(1000)
      await a.repo.createTransaction(makeTransaction(cat, { note }))
    }
    expect(await a.engine?.syncNow()).toBe('offline')
    expect(a.engine?.getState().status).toBe('offline')
    expect((await a.repo.pendingChanges()).length).toBe(3)

    a.remote.isOffline = false
    a.env.setOnline(true)
    await a.engine?.syncNow()
    await b.engine?.syncNow()
    expect((await txOf(b)).map((t) => t.note).sort()).toEqual(['1', '2', '3'])
    expect(await a.repo.pendingChanges()).toEqual([])
    await a.engine?.syncNow()
    expect(world.server.rows('transactions', a.scope?.householdId ?? '')).toHaveLength(3)
  })

  it('simultaneous edits: last push wins and both phones converge', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const tx = await a.repo.createTransaction(makeTransaction(cat, { note: 'gốc' }))
    await syncBoth(a, b)
    world.clock.advance(1000)
    await a.repo.updateTransaction(tx.id, { note: 'A' })
    world.clock.advance(1000)
    await b.repo.updateTransaction(tx.id, { note: 'B' })
    await syncBoth(a, b) // a pushes 'A', b pushes 'B' last
    await syncBoth(a, b)
    expect((await txOf(a))[0]?.note).toBe('B')
    expect((await txOf(b))[0]?.note).toBe('B')
  })

  it('a dirty row survives a pull', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const tx = await a.repo.createTransaction(makeTransaction(cat, { note: 'gốc' }))
    await syncBoth(a, b)
    await b.repo.updateTransaction(tx.id, { note: 'B sửa' })
    await b.engine?.syncNow()
    // A edits locally while offline, then a pull (via the failing push path) must not clobber it.
    await a.repo.updateTransaction(tx.id, { note: 'A sửa dở' })
    a.remote.failNext('pushUpdate', new RemoteError('retryable', 'server_error'))
    a.remote.failNext('pushNew', new RemoteError('retryable', 'server_error'))
    await a.engine?.syncNow()
    expect((await txOf(a))[0]?.note).toBe('A sửa dở')
    expect((await a.repo.pendingChanges()).length).toBe(1)
    await a.engine?.syncNow()
    expect(world.server.rows('transactions', a.scope?.householdId ?? '')[0]?.note).toBe('A sửa dở')
  })

  it('syncs budgets and recurring rules, parents before children', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const custom = await a.repo.createCategory({
      kind: 'expense',
      name: 'Thú cưng',
      icon: 'heart',
      color: 3,
      sortOrder: 50,
      hidden: false,
    })
    const rule = await a.repo.createRecurringRule(makeRule(custom.id))
    await a.repo.createBudget(makeBudget(custom.id))
    await a.repo.createTransaction(
      makeTransaction(custom.id, { recurringRuleId: rule.id, recurringDate: '2026-12-01' }),
    )
    // Would violate the foreign keys if pushed in updatedAt order only.
    await a.engine?.syncNow()
    expect(a.engine?.getState().status).toBe('idle')
    await b.engine?.syncNow()
    expect((await b.repo.listBudgets()).map((x) => x.categoryId)).toEqual([custom.id])
    expect((await b.repo.listRecurringRules()).map((x) => x.id)).toEqual([rule.id])
    expect(await txOf(b)).toHaveLength(1)
  })
})

describe('pull pagination', () => {
  it('does not skip rows that share an updated_at across page boundaries', async () => {
    const world = createWorld({ strictlyIncreasing: false })
    const phone = await createPhone(world, 'p')
    await signUpAndCreateHousehold(phone, 'p@example.com')
    await onboard(phone, phone.user?.id ?? '')
    const householdId = phone.scope?.householdId ?? ''
    const cats = world.server.rows('categories', householdId)
    const cat = cats[0]
    if (!cat) throw new Error('no cat')
    const rows = Array.from({ length: 11 }, (_, i) => ({
      ...makeTransaction(cat.id, { note: `n${i}` }),
      id: `70000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      createdBy: phone.user?.id ?? null,
      updatedAt: '',
      deletedAt: null,
    }))
    world.server.seed('transactions', householdId, rows as never, phone.user?.id)
    const engine = createEngine(phone, { pageSize: 3 })
    await engine.syncNow()
    const got = await txOf(phone)
    expect(got.map((t) => t.note).sort()).toEqual(rows.map((r) => r.note).sort())
    const calls = phone.remote.callsOf('pullChanges').filter((c) => c.table === 'transactions')
    expect(calls.length).toBe(4) // 3 + 3 + 3 + 2
  })

  it('re-reads the overlap so a row committed slightly out of order is not missed', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const early = await a.repo.createTransaction(makeTransaction(cat, { note: 'sớm' }))
    await a.engine?.syncNow()
    await b.engine?.syncNow() // B's cursor is now at 'sớm'
    // The server stamps a row with an updated_at slightly BEFORE the cursor (long transaction).
    const householdId = a.scope?.householdId ?? ''
    const [stored] = world.server.rows('transactions', householdId)
    if (!stored) throw new Error('missing')
    world.server.seed(
      'transactions',
      householdId,
      [
        { ...stored, id: '71000000-0000-4000-8000-000000000001', note: 'muộn', updatedAt: '' },
      ] as never,
      a.user?.id,
    )
    // seed() stamps "now"; rewind its stamp by 2s to simulate the out-of-order commit
    const row = world.server.table('transactions').get('71000000-0000-4000-8000-000000000001')
    if (row) row.updated_at = new Date(Date.parse(String(row.updated_at)) - 2000).toISOString()
    await b.engine?.syncNow()
    expect((await txOf(b)).map((t) => t.note).sort()).toEqual(['muộn', 'sớm'])
    expect(early.id).toBeTruthy()
  })
})

describe('recurring occurrence conflict', () => {
  it('discards the local duplicate when another phone generated the same (rule, date) first', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const rule = await a.repo.createRecurringRule(makeRule(cat))
    await syncBoth(a, b)
    const input = { recurringRuleId: rule.id, recurringDate: '2026-12-01', note: 'Tiền nhà' }
    const fromA = await a.repo.createRecurringOccurrence(makeTransaction(cat, input))
    const fromB = await b.repo.createRecurringOccurrence(
      makeTransaction(await firstExpenseCategory(b), input),
    )
    expect(fromA?.id).not.toBe(fromB?.id)
    await a.engine?.syncNow() // A wins the race
    await b.engine?.syncNow() // B's push hits the unique pair
    const onB = await txOf(b)
    expect(onB).toHaveLength(1)
    expect(onB[0]?.id).toBe(fromA?.id)
    expect(await b.repo.pendingChanges()).toEqual([])
    expect(b.engine?.getState().status).toBe('idle')
    expect(world.server.rows('transactions', a.scope?.householdId ?? '')).toHaveLength(1)
    await a.engine?.syncNow()
    expect(await txOf(a)).toHaveLength(1)
  })

  it('an occurrence that was already pushed and then edited is updated, not discarded', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const rule = await a.repo.createRecurringRule(makeRule(cat))
    const occ = await a.repo.createRecurringOccurrence(
      makeTransaction(cat, { recurringRuleId: rule.id, recurringDate: '2026-12-01' }),
    )
    await a.engine?.syncNow()
    await a.repo.updateTransaction(occ?.id ?? '', { note: 'sửa' })
    // Simulate a restart: the engine forgets what it pushed.
    createEngine(a)
    await a.engine?.syncNow()
    expect((await txOf(a))[0]?.note).toBe('sửa')
    await b.engine?.syncNow()
    expect((await txOf(b))[0]?.note).toBe('sửa')
  })
})

describe('budgets', () => {
  it('keeps the server budget when both phones set a limit for the same category', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    await a.repo.createBudget(makeBudget(cat, { limitVnd: 1_000_000 }))
    await b.repo.createBudget(makeBudget(await firstExpenseCategory(b), { limitVnd: 2_000_000 }))
    await a.engine?.syncNow()
    await b.engine?.syncNow()
    expect(b.engine?.getState().status).toBe('idle')
    expect((await b.repo.listBudgets()).map((x) => x.limitVnd)).toEqual([1_000_000])
    expect(await b.repo.pendingChanges()).toEqual([])
  })
})

describe('failures', () => {
  it('a failed push keeps the row dirty and retries with exponential backoff, then recovers', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a } = await createCouple(world)
    await a.engine?.syncNow()
    const engine = createEngine(a, {
      backoff: { baseMs: 1000, maxMs: 60_000 },
      random: () => 1,
    })
    const cat = await firstExpenseCategory(a)
    await a.repo.createTransaction(makeTransaction(cat, { note: 'x' }))
    a.remote.failNext('pushNew', new RemoteError('retryable', 'server_error'), 3)

    expect(await engine.syncNow()).toBe('failed')
    expect(engine.getState().status).toBe('error')
    expect(engine.getState().issue?.kind).toBe('retryable')
    expect((await a.repo.pendingChanges()).length).toBe(1)
    const t0 = Date.now()
    expect(engine.getState().nextRetryAt).toBe(t0 + 1000) // 1st failure: 1 s ceiling

    await vi.advanceTimersByTimeAsync(1000) // retry fires, fails again
    expect(engine.getState().nextRetryAt).toBe(Date.now() + 2000)
    await vi.advanceTimersByTimeAsync(2000)
    expect(engine.getState().nextRetryAt).toBe(Date.now() + 4000)
    await vi.advanceTimersByTimeAsync(4000) // 4th attempt succeeds
    expect(engine.getState().status).toBe('idle')
    expect(await a.repo.pendingChanges()).toEqual([])
    expect(engine.getState().nextRetryAt).toBeNull()
    await engine.stop()
  })

  it('backoff is capped and jittered', async () => {
    const { backoffDelay } = await import('./backoff')
    const options = { baseMs: 1000, maxMs: 8000 }
    expect(backoffDelay(1, options, () => 0)).toBe(500)
    expect(backoffDelay(1, options, () => 1)).toBe(1000)
    expect(backoffDelay(4, options, () => 1)).toBe(8000)
    expect(backoffDelay(50, options, () => 1)).toBe(8000)
    expect(backoffDelay(50, options, () => 0)).toBe(4000)
  })

  it('a row the server refuses for good is skipped, the others still sync, and the data is kept', async () => {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    const cat = await firstExpenseCategory(a)
    const bad = await a.repo.createTransaction(makeTransaction(cat, { note: 'bad' }))
    await a.repo.createTransaction(makeTransaction(cat, { note: 'good' }))
    a.remote.failNext('pushNew', new RemoteError('fatal', 'foreign_key'), 1, (d) => d.id === bad.id)
    await a.engine?.syncNow()
    expect(a.engine?.getState().status).toBe('error')
    expect(a.engine?.getState().issue?.rejectedRows).toBe(1)
    expect((await a.repo.pendingChanges()).map((p) => p.row.id)).toEqual([bad.id])
    await b.engine?.syncNow()
    expect((await txOf(b)).map((t) => t.note)).toEqual(['good'])
  })

  it('an auth error stops the retry loop and reports it', async () => {
    const world = createWorld()
    const { a } = await createCouple(world)
    const onAuthLost = vi.fn()
    const engine = createEngine(a, { onAuthLost })
    await a.repo.createTransaction(makeTransaction(await firstExpenseCategory(a)))
    a.remote.failNext('pushNew', new RemoteError('auth', 'jwt_expired'))
    expect(await engine.syncNow()).toBe('failed')
    expect(onAuthLost).toHaveBeenCalledTimes(1)
    expect(engine.getState().nextRetryAt).toBeNull()
  })

  it('goes offline without calling the server when the browser says so, and syncs when back', async () => {
    const world = createWorld()
    const { a } = await createCouple(world)
    a.env.setOnline(false)
    const before = a.remote.calls.length
    expect(await a.engine?.syncNow()).toBe('offline')
    expect(a.remote.calls.length).toBe(before)
    expect(a.engine?.getState().status).toBe('offline')
    a.env.setOnline(true)
    expect(await a.engine?.syncNow()).toBe('ok')
  })
})

describe('scheduling', () => {
  it('is single flight: overlapping requests share one cycle plus at most one rerun', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a } = await createCouple(world)
    a.remote.latencyMs = 50
    let active = 0
    let maxActive = 0
    const original = a.remote.pullChanges.bind(a.remote)
    a.remote.pullChanges = (async (...args: Parameters<typeof original>) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      try {
        return await original(...args)
      } finally {
        active -= 1
      }
    }) as typeof original
    const engine = a.engine
    if (!engine) throw new Error('no engine')
    const baseline = a.remote.callsOf('pullChanges').filter((c) => c.table === 'categories').length
    const first = engine.syncNow()
    const second = engine.syncNow()
    const third = engine.syncNow()
    await vi.advanceTimersByTimeAsync(5000)
    await Promise.all([first, second, third])
    expect(maxActive).toBe(1)
    const all = a.remote.callsOf('pullChanges').filter((c) => c.table === 'categories').length
    expect(all - baseline).toBeLessThanOrEqual(2)
    expect(all - baseline).toBeGreaterThanOrEqual(1)
  })

  it('debounces local writes into one push', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await b.engine?.syncNow()
    const engine = a.engine
    if (!engine) throw new Error('no engine')
    engine.start()
    await vi.advanceTimersByTimeAsync(10) // initial cycle
    const cat = await firstExpenseCategory(a)
    const pushesBefore = a.remote.callsOf('pushNew').length
    for (const note of ['1', '2', '3'])
      await a.repo.createTransaction(makeTransaction(cat, { note }))
    await vi.advanceTimersByTimeAsync(500)
    expect(a.remote.callsOf('pushNew').length).toBe(pushesBefore) // still waiting
    await vi.advanceTimersByTimeAsync(2000)
    expect(a.remote.callsOf('pushNew').length - pushesBefore).toBe(3)
    expect(await a.repo.pendingChanges()).toEqual([])
    await engine.stop()
  })

  it('a realtime hint from the other phone triggers a pull', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a, b } = await createCouple(world)
    a.engine?.start()
    b.engine?.start()
    await vi.advanceTimersByTimeAsync(100)
    await b.repo.createTransaction(makeTransaction(await firstExpenseCategory(b), { note: 'live' }))
    await vi.advanceTimersByTimeAsync(2000) // b pushes; the server notifies a; a pulls
    expect((await txOf(a)).map((t) => t.note)).toEqual(['live'])
    await a.engine?.stop()
    await b.engine?.stop()
  })

  it('pulls again when the tab becomes visible and when the network returns', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a, b } = await createCouple(world)
    a.engine?.start()
    await vi.advanceTimersByTimeAsync(100)
    await b.engine?.syncNow()
    await b.repo.createTransaction(makeTransaction(await firstExpenseCategory(b), { note: 'v' }))
    await b.engine?.syncNow()
    a.env.setVisible(false)
    a.env.setVisible(true)
    await vi.advanceTimersByTimeAsync(100)
    expect((await txOf(a)).map((t) => t.note)).toContain('v')
    await b.repo.createTransaction(makeTransaction(await firstExpenseCategory(b), { note: 'w' }))
    await b.engine?.syncNow()
    a.env.setOnline(false)
    a.env.setOnline(true)
    await vi.advanceTimersByTimeAsync(100)
    expect((await txOf(a)).map((t) => t.note)).toContain('w')
    await a.engine?.stop()
  })

  it('polls periodically only while the page is visible', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a } = await createCouple(world)
    a.engine?.start()
    await vi.advanceTimersByTimeAsync(100)
    const base = a.remote.callsOf('pullChanges').length
    a.env.setVisible(false)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(a.remote.callsOf('pullChanges').length).toBe(base)
    a.env.setVisible(true)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(a.remote.callsOf('pullChanges').length).toBeGreaterThan(base)
    await a.engine?.stop()
  })

  it('stop() cancels: nothing more is sent, timers are gone, state stops changing', async () => {
    vi.useFakeTimers()
    const world = createWorld()
    const { a } = await createCouple(world)
    const engine = a.engine
    if (!engine) throw new Error('no engine')
    engine.start()
    await vi.advanceTimersByTimeAsync(100)
    a.remote.latencyMs = 100
    await a.repo.createTransaction(makeTransaction(await firstExpenseCategory(a), { note: 'late' }))
    const running = engine.syncNow()
    await vi.advanceTimersByTimeAsync(10)
    const stopping = engine.stop()
    await vi.advanceTimersByTimeAsync(5000)
    await stopping
    expect(await running).toBe('stopped')
    const calls = a.remote.calls.length
    const stateCount = a.states.length
    a.repo.createTransaction(makeTransaction(await firstExpenseCategory(a), { note: 'after' }))
    a.env.setOnline(true)
    a.env.setVisible(true)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(a.remote.calls.length).toBe(calls)
    expect(a.states.length).toBe(stateCount)
    expect(await engine.syncNow()).toBe('stopped')
  })
})
