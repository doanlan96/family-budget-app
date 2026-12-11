import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeClock, createIdSequence, makeCategory } from '../test/ledgerFixtures'
import { DB_NAME, DB_VERSION, IndexedDbRepository } from './indexedDbRepository'
import { openLedgerRepository } from './openLedgerRepository'
import type { LedgerStorage } from './storage'
import type { ChangeEvent } from './types'

const open: LedgerStorage[] = []
let counter = 0

function dbName(): string {
  counter += 1
  return `idb-test-${counter}`
}

async function openRepo(
  name: string,
  clock = createFakeClock(),
  newId = createIdSequence(),
): Promise<IndexedDbRepository> {
  const repo = await IndexedDbRepository.open({
    dbName: name,
    clock: clock.clock,
    newId,
    isBroadcastEnabled: false,
  })
  open.push(repo)
  return repo
}

afterEach(() => {
  for (const repo of open.splice(0)) repo.close()
  vi.unstubAllGlobals()
})

describe('IndexedDbRepository', () => {
  it('persists across a reopen, including cursors and the seeded flag', async () => {
    const name = dbName()
    const first = await openRepo(name)
    const cat = await first.createCategory(makeCategory())
    await first.setCursor('categories', '2026-12-09T05:00:00.000Z')
    await first.seedDefaultCategories([makeCategory({ name: 'Khác' })])
    first.close()

    const second = await openRepo(name)
    expect((await second.listCategories()).map((c) => c.id)).toEqual([cat.id])
    expect(await second.getCursor('categories')).toBe('2026-12-09T05:00:00.000Z')
    // The seeded flag survived: no second seeding, even though categories exist already.
    expect(await second.seedDefaultCategories([makeCategory({ name: 'Khác' })])).toBe(false)
    expect(await second.pendingChanges()).toHaveLength(1)
  })

  it('keeps stamps strictly increasing across a reopen with a clock that went backwards', async () => {
    const name = dbName()
    const clock = createFakeClock('2026-12-09T10:00:00.000Z')
    const newId = createIdSequence()
    const first = await openRepo(name, clock, newId)
    const a = await first.createCategory(makeCategory())
    first.close()
    clock.set('2026-12-09T09:00:00.000Z')
    const second = await openRepo(name, clock, newId)
    const b = await second.createCategory(makeCategory({ name: 'B', sortOrder: 2 }))
    expect(b.updatedAt > a.updatedAt).toBe(true)
  })

  it('stores the dirty flag as 0/1 on the record but never returns it', async () => {
    const name = dbName()
    const repo = await openRepo(name)
    const cat = await repo.createCategory(makeCategory())
    const raw = await openDB(name, DB_VERSION)
    expect(await raw.get('categories', cat.id)).toMatchObject({ _dirty: 1 })
    expect([...raw.objectStoreNames].sort()).toEqual([
      'budgets',
      'categories',
      'meta',
      'recurring_rules',
      'savings_entries',
      'savings_goals',
      'transactions',
    ])
    const tx = raw.transaction('transactions')
    expect([...tx.store.indexNames].sort()).toEqual([
      '_dirty',
      'occurredOn',
      'rule_date',
      'updatedAt',
    ])
    raw.close()
    expect(Object.keys((await repo.listCategories())[0] ?? {})).not.toContain('_dirty')
  })

  it('creates the schema on a brand new database', async () => {
    const repo = await openRepo(dbName())
    expect(await repo.listCategories()).toEqual([])
  })

  it('relays writes to another tab as remote events', async () => {
    if (typeof BroadcastChannel === 'undefined') return
    const name = dbName()
    const a = await IndexedDbRepository.open({ dbName: name })
    const b = await IndexedDbRepository.open({ dbName: name })
    open.push(a, b)
    const events: ChangeEvent[] = []
    b.subscribe((event) => events.push(event))
    const cat = await a.createCategory(makeCategory())
    await vi.waitFor(() => expect(events).toHaveLength(1))
    expect(events[0]).toEqual({ table: 'categories', ids: [cat.id], origin: 'remote' })
    expect(await b.listCategories()).toHaveLength(1)
  })

  it('seeds only once when two tabs seed at the same time', async () => {
    const name = dbName()
    const a = await openRepo(name)
    const b = await openRepo(name)
    const seeds = [makeCategory({ name: 'A' }), makeCategory({ name: 'B', sortOrder: 2 })]
    const results = await Promise.all([
      a.seedDefaultCategories(seeds),
      b.seedDefaultCategories(seeds),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await a.listCategories()).toHaveLength(2)
  })
})

describe('openLedgerRepository', () => {
  it('opens IndexedDB and reports persistent', async () => {
    const opened = await openLedgerRepository({ dbName: dbName() })
    open.push(opened.repository)
    expect(opened).toMatchObject({ persistent: true, fallbackReason: null })
  })

  it('uses the default database name', () => {
    expect(DB_NAME).toBe('so-nha-ledger')
  })

  it('falls back to memory when IndexedDB does not exist', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const opened = await openLedgerRepository()
    open.push(opened.repository)
    expect(opened).toMatchObject({ persistent: false, fallbackReason: 'unavailable' })
    await expect(opened.repository.createCategory(makeCategory())).resolves.toBeDefined()
  })

  it('falls back to memory when opening throws, without throwing itself', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('denied', 'SecurityError')
      },
    })
    const opened = await openLedgerRepository()
    open.push(opened.repository)
    expect(opened).toMatchObject({ persistent: false, fallbackReason: 'open_failed' })
  })

  it('falls back to memory when opening hangs', async () => {
    const realOpen = IndexedDbRepository.open.bind(IndexedDbRepository)
    const lateRepo = realOpen({ dbName: dbName(), isBroadcastEnabled: false })
    vi.spyOn(IndexedDbRepository, 'open').mockReturnValue(
      new Promise((resolve) => setTimeout(() => lateRepo.then(resolve), 60)),
    )
    const opened = await openLedgerRepository({ timeoutMs: 20 })
    open.push(opened.repository)
    expect(opened).toMatchObject({ persistent: false, fallbackReason: 'timeout' })
  })

  it('asks for persistent storage, best effort', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('navigator', { storage: { persist } })
    const opened = await openLedgerRepository({ dbName: dbName() })
    open.push(opened.repository)
    expect(persist).toHaveBeenCalledOnce()
  })

  it('survives a rejecting persist()', async () => {
    vi.stubGlobal('navigator', { storage: { persist: () => Promise.reject(new Error('no')) } })
    const opened = await openLedgerRepository({ dbName: dbName() })
    open.push(opened.repository)
    expect(opened.persistent).toBe(true)
  })
})
