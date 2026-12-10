/**
 * Thin reactive mirror of `AccountService`: it builds the service once the ledger is open, copies
 * its state into refs and forwards the actions. No account rules live here.
 */
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { setAuthorDirectory } from '../components/ledger/author'
import { SupabaseRemote } from '../data/remote/supabaseRemote'
import type {
  HouseholdInfo,
  InviteInfo,
  RemoteError,
  RemotePort,
  RemoteUser,
  SignUpInput,
} from '../data/remote/types'
import { type AccountPhase, AccountService, type AccountState } from '../data/sync/account'
import type { SyncEngineOptions } from '../data/sync/engine'
import {
  type BindingStore,
  createLocalStorageBinding,
  createMemoryBinding,
} from '../data/sync/onboarding'
import type { EngineEnv } from '../data/sync/types'
import type { Uuid } from '../data/types'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useThemeStore } from '../theme/store'
import { useLedgerStore } from './ledger'
import { useSyncStore } from './sync'

/** Overrides for tests. The app passes nothing. */
export interface AuthInitOptions {
  remote?: RemotePort | null
  binding?: BindingStore
  env?: EngineEnv
  engine?: Partial<Pick<SyncEngineOptions, 'debounceMs' | 'pollMs' | 'fastPollMs'>>
}

/** What a screen needs to decide what to show. `stuck` = signed in but the book is not reachable. */
export type AccountStatus =
  | 'unconfigured'
  | 'signed-out'
  | 'loading'
  | 'stuck'
  | 'no-household'
  | 'ready'

export const useAuthStore = defineStore('auth', () => {
  const phase = ref<AccountPhase>(isSupabaseConfigured ? 'restoring' : 'unconfigured')
  const user = shallowRef<RemoteUser | null>(null)
  const household = shallowRef<HouseholdInfo | null>(null)
  const error = shallowRef<RemoteError | null>(null)
  const boundUserId = ref<Uuid | null>(null)

  let connecting: Promise<AccountService> | null = null

  const status = computed<AccountStatus>(() => {
    const current = phase.value
    if (current !== 'restoring' && current !== 'onboarding') return current
    return error.value ? 'stuck' : 'loading'
  })
  /** The sign-in and sign-up forms make sense (also while the stored session is still being read). */
  const canSignIn = computed(
    () => status.value === 'signed-out' || (status.value === 'loading' && !user.value),
  )
  /** The local data belongs to another account: it must never go into this one's household. */
  const isForeignDevice = computed(
    () => !!user.value && !!boundUserId.value && boundUserId.value !== user.value.id,
  )

  function apply(state: AccountState, binding: BindingStore): void {
    phase.value = state.phase
    user.value = state.user
    household.value = state.household
    error.value = state.error
    boundUserId.value = binding.read()?.userId ?? null
    const selfId = boundUserId.value ?? state.user?.id ?? null
    const isOwnHousehold = state.household && selfId === state.user?.id
    setAuthorDirectory(
      isOwnHousehold ? { selfId, members: state.household?.members ?? [] } : { selfId },
    )
  }

  async function createService(options: AuthInitOptions): Promise<AccountService> {
    const ledger = useLedgerStore()
    const theme = useThemeStore()
    await ledger.init()
    const fallbackRemote = supabase ? new SupabaseRemote(supabase) : null
    // A memory-only ledger is re-seeded on every load, so its onboarding must rerun every time.
    const binding =
      options.binding ?? (ledger.persistent ? createLocalStorageBinding() : createMemoryBinding())
    const service = new AccountService({
      remote: options.remote === undefined ? fallbackRemote : options.remote,
      store: ledger.getRepository(),
      theme: {
        snapshot: () => ({
          preset: theme.preset,
          scheme: theme.scheme,
          customAccent: theme.customAccent,
        }),
        applyRemote: theme.applyRemote,
        setSyncAdapter: theme.setSyncAdapter,
      },
      binding,
      env: options.env,
      engine: options.engine,
    })
    service.subscribe((state) => apply(state, binding))
    apply(service.getState(), binding)
    useSyncStore().attach(service)
    return service
  }

  function connect(options: AuthInitOptions = {}): Promise<AccountService> {
    if (!connecting) {
      connecting = createService(options).catch((cause: unknown) => {
        connecting = null
        throw cause
      })
    }
    return connecting
  }

  /** Opens the ledger if needed, then restores the stored session. Safe to call twice. */
  async function init(options: AuthInitOptions = {}): Promise<void> {
    const service = await connect(options)
    await service.restore()
  }

  async function signIn(email: string, password: string): Promise<void> {
    const service = await connect()
    await service.signIn(email, password)
  }

  /** Resolves `true` when the e-mail still has to be confirmed. */
  async function signUp(input: SignUpInput): Promise<boolean> {
    const service = await connect()
    return service.signUp(input)
  }

  async function signOut(): Promise<void> {
    const service = await connect()
    await service.signOut()
  }

  async function createHousehold(name: string): Promise<void> {
    const service = await connect()
    await service.createHousehold(name)
  }

  async function acceptInvite(code: string): Promise<void> {
    const service = await connect()
    await service.acceptInvite(code)
  }

  async function createInvite(): Promise<InviteInfo> {
    const service = await connect()
    return service.createInvite()
  }

  async function refreshHousehold(): Promise<void> {
    const service = await connect()
    await service.refreshHousehold()
  }

  /** "Thử lại" on a stuck account. A failure stays in `error`. */
  async function retry(): Promise<void> {
    const service = await connect()
    await service.retryOnboarding().catch(() => undefined)
  }

  async function dispose(): Promise<void> {
    const service = await connecting
    connecting = null
    await service?.dispose()
  }

  return {
    phase,
    user,
    household,
    error,
    status,
    canSignIn,
    isForeignDevice,
    init,
    signIn,
    signUp,
    signOut,
    createHousehold,
    acceptInvite,
    createInvite,
    refreshHousehold,
    retry,
    dispose,
  }
})
