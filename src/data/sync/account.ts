/**
 * The account lifecycle, free of Vue so it can be tested end to end with `FakeRemote`:
 * restore session -> load household -> (create / join) -> onboard local data -> run the engine.
 * `useAuthStore` and `useSyncStore` are thin reactive mirrors of this object.
 *
 * With no remote (Supabase unconfigured) the phase is `unconfigured` and nothing else happens: the
 * app is local-only. Signed out is also fully usable; only the sync is off.
 */
import {
  type AuthEvent,
  type HouseholdInfo,
  type InviteInfo,
  isRemoteError,
  RemoteError,
  type RemotePort,
  type RemoteUser,
  type SignUpInput,
} from '../remote/types'
import type { LedgerStorage } from '../storage'
import type { Uuid } from '../types'
import { SyncEngine, type SyncEngineOptions } from './engine'
import { type BindingStore, onboardLocalData } from './onboarding'
import { type ThemeBinding, ThemeSync } from './themeSync'
import { browserEnv, DISABLED_SYNC_STATE, type EngineEnv, type SyncState } from './types'

export type AccountPhase =
  | 'unconfigured'
  | 'restoring'
  | 'signed-out'
  | 'no-household'
  | 'onboarding'
  | 'ready'

export interface AccountState {
  phase: AccountPhase
  user: RemoteUser | null
  household: HouseholdInfo | null
  /** Why `restoring` / `onboarding` is stuck, or why the session ended. Cleared on the next success. */
  error: RemoteError | null
  /** Whose data this device holds; `null` before the first login. */
  boundUserId: Uuid | null
}

export interface AccountServiceOptions {
  /** `null` = Supabase not configured. */
  remote: RemotePort | null
  store: LedgerStorage
  theme: ThemeBinding
  binding: BindingStore
  env?: EngineEnv
  /** Overrides for the engine (timers, page size...). Tests only. */
  engine?: Partial<Omit<SyncEngineOptions, 'store' | 'remote' | 'scope'>>
}

type Listener<T> = (value: T) => void

const INITIAL: AccountState = {
  phase: 'unconfigured',
  user: null,
  household: null,
  error: null,
  boundUserId: null,
}

export class AccountService {
  private state: AccountState
  private syncState: SyncState = DISABLED_SYNC_STATE
  private readonly stateListeners = new Set<Listener<AccountState>>()
  private readonly syncListeners = new Set<Listener<SyncState>>()
  private engine: SyncEngine | null = null
  private themeSync: ThemeSync | null = null
  private chain: Promise<void> = Promise.resolve()
  private readonly env: EngineEnv
  private readonly cleanups: (() => void)[] = []
  private isDisposed = false

  constructor(private readonly opts: AccountServiceOptions) {
    this.env = opts.env ?? browserEnv()
    this.state = { ...INITIAL, phase: opts.remote ? 'restoring' : 'unconfigured' }
  }

  // ----------------------------------------------------------- observation

  getState(): AccountState {
    return this.state
  }

  getSyncState(): SyncState {
    return this.syncState
  }

  subscribe(listener: Listener<AccountState>): () => void {
    this.stateListeners.add(listener)
    return () => {
      this.stateListeners.delete(listener)
    }
  }

  subscribeSync(listener: Listener<SyncState>): () => void {
    this.syncListeners.add(listener)
    return () => {
      this.syncListeners.delete(listener)
    }
  }

  private setState(patch: Partial<AccountState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of [...this.stateListeners]) listener(this.state)
  }

  private setSync(next: SyncState): void {
    this.syncState = next
    for (const listener of [...this.syncListeners]) listener(next)
  }

  // ------------------------------------------------------------- lifecycle

  /** Reads the stored session and, if there is one, brings the account up. Safe to call again. */
  restore(): Promise<void> {
    const { remote } = this.opts
    if (!remote) return Promise.resolve()
    this.listenOnce(remote)
    return this.enqueue(async () => {
      await this.refreshBinding()
      try {
        const user = await remote.getSession()
        if (!user) return this.setState({ phase: 'signed-out', user: null, error: null })
        await this.enterSession(user)
      } catch (error) {
        // Offline at start: stay in `restoring` and retry when the network is back.
        this.setState({ phase: 'restoring', error: this.asRemoteError(error) })
      }
    })
  }

  async dispose(): Promise<void> {
    this.isDisposed = true
    for (const cleanup of this.cleanups.splice(0)) cleanup()
    await this.stopSession()
  }

  private listenOnce(remote: RemotePort): void {
    if (this.cleanups.length > 0) return
    this.cleanups.push(
      remote.onAuthChange((event, user) => this.onAuthChange(event, user)),
      this.env.listen('online', () => this.retry()),
      this.env.listen('visibilitychange', () => {
        if (this.env.isVisible()) this.retry()
      }),
    )
  }

  /** Re-attempts a stuck restore or onboarding (offline at start, a transient server error). */
  private retry(): void {
    const { phase, error } = this.state
    const isStuck = phase === 'restoring' || (phase === 'onboarding' && error !== null)
    if (!isStuck || error?.kind === 'fatal') return
    // A failure is already recorded in `state.error`.
    this.retryOnboarding().catch(() => undefined)
  }

  retryOnboarding(): Promise<void> {
    return this.enqueue(async () => {
      const { phase, user } = this.state
      if (phase === 'restoring') {
        const session = await this.opts.remote?.getSession().catch((e: unknown) => {
          this.setState({ error: this.asRemoteError(e) })
          return undefined
        })
        if (session === undefined) return
        if (!session) return this.setState({ phase: 'signed-out', user: null, error: null })
        return this.enterSession(session)
      }
      if (phase === 'onboarding' && user) await this.enterSession(user)
    })
  }

  private onAuthChange(event: AuthEvent, user: RemoteUser | null): void {
    if (this.isDisposed) return
    if (event === 'signed-out') {
      if (this.state.user) void this.enqueue(() => this.endSession('session_ended'))
      return
    }
    if (event !== 'signed-in' || !user) return
    // supabase-js re-emits SIGNED_IN on tab focus: only a different user is news.
    if (this.state.user?.id === user.id) return
    // Checked again when it runs: a queued `signIn` / `signUp` may have entered this session.
    this.enqueue(async () => {
      if (this.state.user?.id !== user.id) await this.enterSession(user)
    }).catch(() => undefined)
  }

  // ----------------------------------------------------------------- auth

  signIn(email: string, password: string): Promise<void> {
    const remote = this.requireRemote()
    return this.enqueue(async () => {
      const user = await remote.signIn(email, password)
      await this.enterSession(user)
    })
  }

  /** Resolves `true` when an e-mail confirmation is still needed (no session yet). */
  signUp(input: SignUpInput): Promise<boolean> {
    const remote = this.requireRemote()
    return this.enqueue(async () => {
      const result = await remote.signUp(input)
      if (result.needsConfirmation) return true
      await this.enterSession(result.user)
      return false
    })
  }

  signOut(): Promise<void> {
    const remote = this.requireRemote()
    return this.enqueue(async () => {
      await this.stopSession()
      await remote.signOut().catch(() => undefined)
      this.setState({ phase: 'signed-out', user: null, household: null, error: null })
    })
  }

  // ------------------------------------------------------------ household

  createHousehold(name: string): Promise<void> {
    const remote = this.requireRemote()
    return this.enqueue(async () => {
      const user = this.requireUser()
      let household: HouseholdInfo
      try {
        household = await remote.createHousehold(name)
      } catch (error) {
        // A double tap or a deadlock retry: if the household exists now, we are done.
        household = await this.recoverHousehold(error)
      }
      await this.activate(user, household)
    })
  }

  /** Joins the household behind an invite code. */
  acceptInvite(code: string): Promise<void> {
    const remote = this.requireRemote()
    return this.enqueue(async () => {
      const user = this.requireUser()
      let household: HouseholdInfo | null
      try {
        await remote.acceptInvite(code)
        household = await remote.loadHousehold()
      } catch (error) {
        household = await this.recoverHousehold(error)
      }
      if (!household) throw new RemoteError('fatal', 'unknown')
      await this.activate(user, household)
    })
  }

  createInvite(): Promise<InviteInfo> {
    const remote = this.requireRemote()
    return remote.createInvite()
  }

  /** Re-reads members (after the spouse joined). */
  async refreshHousehold(): Promise<void> {
    const remote = this.opts.remote
    if (!remote || this.state.phase !== 'ready') return
    const household = await remote.loadHousehold().catch(() => null)
    if (household) this.setState({ household })
  }

  /** `retryable` / `conflict` from an RPC may mean it actually worked: re-read membership first. */
  private async recoverHousehold(error: unknown): Promise<HouseholdInfo> {
    const failure = this.asRemoteError(error)
    const isMaybeDone = failure.kind === 'retryable' || failure.kind === 'conflict'
    if (!isMaybeDone) throw failure
    const household = await this.opts.remote?.loadHousehold().catch(() => null)
    if (household) return household
    throw failure
  }

  // --------------------------------------------------------------- syncing

  /** "Đồng bộ ngay". */
  async syncNow(): Promise<void> {
    await this.engine?.syncNow()
  }

  // ----------------------------------------------------------- internals

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work, work)
    this.chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private requireRemote(): RemotePort {
    if (!this.opts.remote) throw new RemoteError('fatal', 'unknown')
    return this.opts.remote
  }

  private requireUser(): RemoteUser {
    if (!this.state.user) throw new RemoteError('auth', 'not_authenticated')
    return this.state.user
  }

  private asRemoteError(error: unknown): RemoteError {
    return isRemoteError(error) ? error : new RemoteError('fatal', 'unknown', { cause: error })
  }

  /** A session exists: find the household and either wait for the user to create one or go live. */
  private async enterSession(user: RemoteUser): Promise<void> {
    const remote = this.requireRemote()
    // Another user: the previous engine must not run another cycle with the new session.
    const previous = this.state.user
    if (previous && previous.id !== user.id) await this.stopEngine()
    await this.refreshBinding()
    this.setState({ user, phase: 'onboarding', error: null })
    try {
      const household = await remote.loadHousehold()
      if (!household) {
        await this.stopEngine()
        return this.setState({ phase: 'no-household', household: null })
      }
      await this.activate(user, household)
    } catch (error) {
      this.setState({ phase: 'onboarding', error: this.asRemoteError(error) })
      throw error
    }
  }

  private async activate(user: RemoteUser, household: HouseholdInfo): Promise<void> {
    const { remote, store, binding, theme } = this.opts
    if (!remote) return
    this.setState({ user, household, phase: 'onboarding', error: null })
    const scope = { householdId: household.id, userId: user.id }
    try {
      await this.stopEngine()
      await onboardLocalData({ store, remote, scope, binding })
      await this.refreshBinding()
    } catch (error) {
      await this.refreshBinding()
      this.setState({ error: this.asRemoteError(error) })
      throw error
    }
    const themeSync = new ThemeSync(remote, user.id, theme)
    themeSync.attach()
    this.themeSync = themeSync
    this.engine = new SyncEngine({
      ...this.opts.engine,
      store,
      remote,
      scope,
      env: this.env,
      onState: (next) => this.setSync(next),
      afterPull: () => themeSync.cycle(),
      onSignal: (signal) => {
        if (signal.kind === 'members') void this.refreshHousehold()
        if (signal.kind === 'profile') themeSync.markStale()
      },
      onAuthLost: () => void this.enqueue(() => this.verifySession()),
    })
    this.setState({ phase: 'ready' })
    this.engine.start()
  }

  private async refreshBinding(): Promise<void> {
    try {
      const bound = await this.opts.binding.read()
      this.setState({ boundUserId: bound?.userId ?? null })
    } catch {
      // Unreadable storage: onboarding reads it again and reports the failure there.
    }
  }

  /** The engine got an auth error: is the session really gone (expired for good) or just refused? */
  private async verifySession(): Promise<void> {
    const remote = this.opts.remote
    if (!remote) return
    try {
      const user = await remote.getSession()
      if (!user) await this.endSession('jwt_expired')
    } catch {
      // Offline: the engine's own retry will find out later.
    }
  }

  private async endSession(code: 'session_ended' | 'jwt_expired'): Promise<void> {
    // Queued behind a deliberate `signOut()`: that is not an expired session.
    if (!this.state.user) return
    await this.stopSession()
    const error = new RemoteError(
      'auth',
      code === 'jwt_expired' ? 'jwt_expired' : 'not_authenticated',
    )
    this.setState({ phase: 'signed-out', user: null, household: null, error })
  }

  private async stopEngine(): Promise<void> {
    const engine = this.engine
    this.engine = null
    this.themeSync?.detach()
    this.themeSync = null
    if (engine) await engine.stop()
    this.setSync(DISABLED_SYNC_STATE)
  }

  /** Cancels sync (in-flight cycle included) and detaches the theme. Local data is untouched. */
  private stopSession(): Promise<void> {
    return this.stopEngine()
  }
}
