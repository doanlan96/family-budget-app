/**
 * Test scaffolding for sync: phones (a local store + a FakeRemote connection), a controllable
 * browser environment, and household setup helpers. Only tests import this file.
 */
import { buildDefaultCategories } from '../data/defaultCategories'
import { MemoryRepository } from '../data/memoryRepository'
import { FakeRemote, FakeServer, type FakeServerOptions } from '../data/remote/fakeRemote'
import type { RemoteScope, RemoteUser } from '../data/remote/types'
import { SyncEngine, type SyncEngineOptions } from '../data/sync/engine'
import { createMemoryBinding, onboardLocalData } from '../data/sync/onboarding'
import type { EngineEnv, SyncState } from '../data/sync/types'
import { createFakeClock, createIdSequence, type FakeClock } from './ledgerFixtures'

export interface FakeEnv extends EngineEnv {
  setOnline: (value: boolean) => void
  setVisible: (value: boolean) => void
}

export function createFakeEnv(): FakeEnv {
  let isOnline = true
  let isVisible = true
  const handlers = new Map<string, Set<() => void>>()
  const emit = (event: string): void => {
    for (const handler of [...(handlers.get(event) ?? [])]) handler()
  }
  return {
    isOnline: () => isOnline,
    isVisible: () => isVisible,
    listen: (event, handler) => {
      const set = handlers.get(event) ?? new Set()
      set.add(handler)
      handlers.set(event, set)
      return () => set.delete(handler)
    },
    setOnline(value) {
      isOnline = value
      emit(value ? 'online' : 'offline')
    },
    setVisible(value) {
      isVisible = value
      emit('visibilitychange')
    },
  }
}

export interface World {
  clock: FakeClock
  server: FakeServer
}

export function createWorld(options: FakeServerOptions = {}): World {
  const clock = createFakeClock()
  const server = new FakeServer({
    now: () => clock.clock().getTime(),
    newId: createIdSequence('5e000000-0000-4000-8000-'),
    ...options,
  })
  return { clock, server }
}

export interface Phone {
  label: string
  repo: MemoryRepository
  remote: FakeRemote
  env: FakeEnv
  states: SyncState[]
  user: RemoteUser | null
  scope: RemoteScope | null
  engine: SyncEngine | null
}

let phoneCounter = 0

/**
 * A phone with its own local store (default categories seeded, like a first run) and connection.
 * `skewMs` is how far this phone's clock is ahead of the server's.
 */
export async function createPhone(
  world: World,
  label: string,
  options: { skewMs?: number } = {},
): Promise<Phone> {
  phoneCounter += 1
  const prefix = `${String(phoneCounter).padStart(8, '0')}-0000-4000-8000-`
  const skewMs = options.skewMs ?? 0
  const clock = (): Date => new Date(world.clock.clock().getTime() + skewMs)
  const repo = new MemoryRepository({ clock, newId: createIdSequence(prefix) })
  await repo.seedDefaultCategories(
    buildDefaultCategories(createIdSequence(`${label.length}ca00000-0000-4000-8000-`)),
  )
  return {
    label,
    repo,
    remote: new FakeRemote(world.server),
    env: createFakeEnv(),
    states: [],
    user: null,
    scope: null,
    engine: null,
  }
}

/** Sign up, create the household (server seeds 19 categories). Returns the invite code. */
export async function signUpAndCreateHousehold(phone: Phone, email: string): Promise<string> {
  const { user } = await phone.remote.signUp({ email, password: 'secret-pass', displayName: email })
  const household = await phone.remote.createHousehold('Nhà test')
  phone.user = user
  phone.scope = { householdId: household.id, userId: user.id }
  return (await phone.remote.createInvite()).code
}

export async function signUpAndJoin(phone: Phone, email: string, code: string): Promise<void> {
  const { user } = await phone.remote.signUp({ email, password: 'secret-pass', displayName: email })
  const householdId = await phone.remote.acceptInvite(code)
  phone.user = user
  phone.scope = { householdId, userId: user.id }
}

export async function onboard(phone: Phone): Promise<void> {
  if (!phone.scope) throw new Error('no scope')
  await onboardLocalData({
    store: phone.repo,
    remote: phone.remote,
    scope: phone.scope,
    binding: createMemoryBinding(),
  })
}

export function createEngine(phone: Phone, overrides: Partial<SyncEngineOptions> = {}): SyncEngine {
  if (!phone.scope) throw new Error('no scope')
  const engine = new SyncEngine({
    store: phone.repo,
    remote: phone.remote,
    scope: phone.scope,
    env: phone.env,
    random: () => 0.5,
    onState: (state) => phone.states.push(state),
    ...overrides,
  })
  phone.engine = engine
  return engine
}

/** Two phones of one household, onboarded, engines created but not started. */
export async function createCouple(
  world: World,
): Promise<{ a: Phone; b: Phone; householdId: string }> {
  const a = await createPhone(world, 'a')
  const b = await createPhone(world, 'b')
  const code = await signUpAndCreateHousehold(a, 'a@example.com')
  await signUpAndJoin(b, 'b@example.com', code)
  await onboard(a)
  await onboard(b)
  createEngine(a)
  createEngine(b)
  return { a, b, householdId: a.scope?.householdId ?? '' }
}

export async function syncBoth(...phones: Phone[]): Promise<void> {
  for (const phone of phones) await phone.engine?.syncNow()
}

export const WIDE = { from: '2000-01-01', to: '2100-12-31' }
