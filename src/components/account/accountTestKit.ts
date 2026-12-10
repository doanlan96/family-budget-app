/** Shared setup for the account tests: the whole app on a MemoryRepository and a FakeRemote. */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { createMemoryHistory, type Router } from 'vue-router'
import App from '@/App.vue'
import { setAuthorDirectory } from '@/components/ledger/author'
import { MemoryRepository } from '@/data/memoryRepository'
import { FakeRemote, type FakeServerOptions } from '@/data/remote/fakeRemote'
import { type BindingStore, createMemoryBinding } from '@/data/sync/onboarding'
import { createAppRouter } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useLedgerStore } from '@/stores/ledger'
import { useSyncStore } from '@/stores/sync'
import { createIdSequence } from '@/test/ledgerFixtures'
import {
  createFakeEnv,
  createPhone,
  createWorld,
  type FakeEnv,
  type Phone,
  signUpAndCreateHousehold,
  type World,
} from '@/test/syncKit'

export const PASSWORD = 'secret-pass'

export interface AccountWorld {
  world: World
  remote: FakeRemote
  env: FakeEnv
  binding: BindingStore
  repo: MemoryRepository
  pinia: ReturnType<typeof createPinia>
  auth: ReturnType<typeof useAuthStore>
  sync: ReturnType<typeof useSyncStore>
  ledger: ReturnType<typeof useLedgerStore>
}

export interface AccountWorldOptions {
  server?: FakeServerOptions
  binding?: BindingStore
  /** `false` = Supabase not configured. */
  isConfigured?: boolean
  /** Runs before the app restores its session (seed users, preset a session). */
  before?: (world: World, remote: FakeRemote) => Promise<void>
}

export async function createAccountWorld(options: AccountWorldOptions = {}): Promise<AccountWorld> {
  localStorage.clear()
  setAuthorDirectory({ selfId: null, members: [] })
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined)

  const world = createWorld(options.server)
  const remote = new FakeRemote(world.server)
  await options.before?.(world, remote)
  const env = createFakeEnv()
  const binding = options.binding ?? createMemoryBinding()
  const repo = new MemoryRepository({
    clock: world.clock.clock,
    newId: createIdSequence('aaaaaaaa-0000-4000-8000-'),
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const ledger = useLedgerStore()
  await ledger.init({ repository: repo, clock: world.clock.clock, newId: createIdSequence() })
  const auth = useAuthStore()
  await auth.init({
    remote: options.isConfigured === false ? null : remote,
    binding,
    env,
    engine: { debounceMs: 0 },
  })
  return { world, remote, env, binding, repo, pinia, auth, sync: useSyncStore(), ledger }
}

export async function disposeAccountWorld(account: AccountWorld): Promise<void> {
  await account.auth.dispose()
  account.ledger.dispose()
  account.repo.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
}

export async function mountApp(
  account: AccountWorld,
  path: string,
): Promise<{ view: VueWrapper; router: Router }> {
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const view = mount(App, { global: { plugins: [account.pinia, router] } })
  await flushPromises()
  return { view, router }
}

/** The other person's phone, already owning a household. */
export async function createOwner(
  world: World,
  email = 'minh@example.com',
): Promise<{ phone: Phone; code: string }> {
  const phone = await createPhone(world, 'owner')
  const code = await signUpAndCreateHousehold(phone, email)
  return { phone, code }
}

export function waitFor(check: () => void): Promise<void> {
  return vi.waitFor(async () => {
    await flushPromises()
    check()
  })
}
