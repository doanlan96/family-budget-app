/** First login with local data: what is merged, carried over, pushed or dropped. */
import { describe, expect, it } from 'vitest'
import { makeCategory, makeTransaction } from '../../test/ledgerFixtures'
import {
  createCouple,
  createEngine,
  createPhone,
  createWorld,
  onboard,
  type Phone,
  signUpAndCreateHousehold,
  syncBoth,
  type World,
} from '../../test/syncKit'
import { buildDefaultCategories, DEFAULT_CATEGORY_SEEDS } from '../defaultCategories'
import { MemoryRepository } from '../memoryRepository'
import type { Category } from '../types'
import { createStoreBinding, onboardLocalData } from './onboarding'

const SEED_COUNT = DEFAULT_CATEGORY_SEEDS.length

function serverCategories(world: World, phone: Phone): Category[] {
  return world.server
    .rows('categories', phone.scope?.householdId ?? '')
    .filter((c) => c.deletedAt === null)
}

function named(list: Category[], name: string): Category {
  const found = list.find((c) => c.name === name)
  if (!found) throw new Error(`no category ${name}`)
  return found
}

/** A creator who has synced once. */
async function creator(): Promise<{ world: World; a: Phone }> {
  const world = createWorld()
  const a = await createPhone(world, 'a')
  await signUpAndCreateHousehold(a, 'a@example.com')
  await onboard(a)
  createEngine(a)
  await a.engine?.syncNow()
  return { world, a }
}

/** The same user on a fresh install (second phone, reinstall, eviction): binds through the store. */
async function reinstall(world: World, phone: Phone): Promise<MemoryRepository> {
  const repo = new MemoryRepository({ clock: world.clock.clock })
  await repo.seedDefaultCategories(buildDefaultCategories())
  await login(phone, repo)
  return repo
}

async function login(phone: Phone, repo: MemoryRepository): Promise<void> {
  if (!phone.scope) throw new Error('no scope')
  await onboardLocalData({
    store: repo,
    remote: phone.remote,
    scope: phone.scope,
    binding: createStoreBinding(repo),
  })
  phone.repo = repo
  createEngine(phone)
  await phone.engine?.syncNow()
}

describe('the binding lives with the data', () => {
  it('survives in the store and is gone when the data is', async () => {
    const { world, a } = await creator()
    const repo = await reinstall(world, a)
    expect(await repo.getBinding()).toEqual({
      userId: a.scope?.userId,
      householdId: a.scope?.householdId,
      isDone: true,
    })
    expect(await new MemoryRepository().getBinding()).toBeNull()
  })

  it('refuses to push another account into this household', async () => {
    const { a } = await creator()
    await a.repo.setBinding({ userId: 'someone', householdId: 'other', isDone: true })
    await expect(login(a, a.repo)).rejects.toMatchObject({ code: 'account_mismatch' })
  })

  it('an evicted store does not duplicate the default categories', async () => {
    const { world, a } = await creator()
    await reinstall(world, a)
    expect(serverCategories(world, a)).toHaveLength(SEED_COUNT)
    expect(await a.repo.listCategories()).toHaveLength(SEED_COUNT)
  })
})

describe('a later install does not bring defaults back', () => {
  it('keeps a rename and a delete made by the household', async () => {
    const { world, a } = await creator()
    const cats = await a.repo.listCategories()
    await a.repo.updateCategory(named(cats, 'Ăn uống').id, { name: 'Ăn ngoài' })
    await a.repo.remove('categories', named(cats, 'Đi chợ').id)
    await a.engine?.syncNow()
    await reinstall(world, a)
    const names = serverCategories(world, a).map((c) => c.name)
    expect(names).toHaveLength(SEED_COUNT - 1)
    expect(names).not.toContain('Ăn uống')
    expect(names).not.toContain('Đi chợ')
  })

  it('keeps a renamed-away default that a local transaction uses', async () => {
    const { world, a } = await creator()
    const cats = await a.repo.listCategories()
    await a.repo.updateCategory(named(cats, 'Ăn uống').id, { name: 'Ăn ngoài' })
    await a.engine?.syncNow()
    const repo = new MemoryRepository({ clock: world.clock.clock })
    await repo.seedDefaultCategories(buildDefaultCategories())
    const local = named(await repo.listCategories(), 'Ăn uống')
    await repo.createTransaction(makeTransaction(local.id))
    await login(a, repo)
    expect(serverCategories(world, a).map((c) => c.name)).toContain('Ăn uống')
    expect(a.engine?.getState().status).toBe('idle')
  })
})

describe('local changes made before the first login', () => {
  async function joiner(): Promise<{ world: World; a: Phone; b: Phone }> {
    const world = createWorld()
    const { a, b } = await createCouple(world)
    await syncBoth(a, b)
    return { world, a, b }
  }

  function localRepo(world: World): Promise<MemoryRepository> {
    const repo = new MemoryRepository({ clock: world.clock.clock })
    return repo.seedDefaultCategories(buildDefaultCategories()).then(() => repo)
  }

  it('keeps a custom category nothing uses yet', async () => {
    const { world, b } = await joiner()
    const repo = await localRepo(world)
    await repo.createCategory(makeCategory({ name: 'Thú cưng', sortOrder: 20 }))
    await login(b, repo)
    expect(serverCategories(world, b).map((c) => c.name)).toContain('Thú cưng')
    expect(serverCategories(world, b)).toHaveLength(SEED_COUNT + 1)
  })

  it('carries hide, icon and colour to a default the household left alone', async () => {
    const { world, a } = await joiner()
    const repo = await localRepo(world)
    const local = named(await repo.listCategories(), 'Cà phê')
    await repo.updateCategory(local.id, { hidden: true, icon: 'dots', color: 9 })
    await login(a, repo)
    expect(named(serverCategories(world, a), 'Cà phê')).toMatchObject({
      hidden: true,
      icon: 'dots',
      color: 9,
    })
    expect(serverCategories(world, a)).toHaveLength(SEED_COUNT)
  })

  it("lets the household's own change win over the local one", async () => {
    const { world, a, b } = await joiner()
    const shared = named(await b.repo.listCategories(), 'Cà phê')
    await b.repo.updateCategory(shared.id, { color: 3 })
    await b.engine?.syncNow()
    const repo = await localRepo(world)
    await repo.updateCategory(named(await repo.listCategories(), 'Cà phê').id, { color: 9 })
    await login(a, repo)
    expect(named(serverCategories(world, a), 'Cà phê').color).toBe(3)
  })

  it('carries a new order when the household has not reordered', async () => {
    const { world, a } = await joiner()
    const repo = await localRepo(world)
    const list = await repo.listCategories()
    await repo.updateCategory(named(list, 'Ăn uống').id, { sortOrder: 2 })
    await repo.updateCategory(named(list, 'Đi chợ').id, { sortOrder: 1 })
    await login(a, repo)
    expect(named(serverCategories(world, a), 'Ăn uống').sortOrder).toBe(2)
    expect(named(serverCategories(world, a), 'Đi chợ').sortOrder).toBe(1)
  })

  it('carries a delete into a household that has no entries yet', async () => {
    const { world, a } = await joiner()
    const repo = await localRepo(world)
    await repo.remove('categories', named(await repo.listCategories(), 'Giải trí').id)
    await login(a, repo)
    expect(serverCategories(world, a).map((c) => c.name)).not.toContain('Giải trí')
    expect(serverCategories(world, a)).toHaveLength(SEED_COUNT - 1)
  })

  it('does not delete a category of a household that already has entries', async () => {
    const { world, a, b } = await joiner()
    const used = named(await b.repo.listCategories(), 'Giải trí')
    await b.repo.createTransaction(makeTransaction(used.id))
    await b.engine?.syncNow()
    const repo = await localRepo(world)
    await repo.remove('categories', named(await repo.listCategories(), 'Giải trí').id)
    await login(a, repo)
    expect(serverCategories(world, a).map((c) => c.name)).toContain('Giải trí')
    expect(await repo.pendingChanges()).toEqual([])
  })
})
