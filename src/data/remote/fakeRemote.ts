/**
 * An in-memory server that mimics the Postgres schema closely enough for sync tests to mean
 * something (supabase/migrations, docs/DATABASE.md):
 *
 * - rows are stored in the server's snake_case shape and go through the same `mapping.ts` as the
 *   real adapter, so a mapping bug shows up here too;
 * - household isolation (a user only sees and writes their own household), `created_by` must be the
 *   caller on insert, `id`/`household_id`/`created_by`/category `kind`/recurring columns never change;
 * - soft deletes only, a category must exist in the same household with the same kind,
 *   `unique (recurring_rule_id, recurring_date)`, one live budget per category and one live total;
 * - `updated_at` is stamped by the server, strictly increasing unless `strictlyIncreasing: false`
 *   (then equal stamps happen, which is how the pagination tests get ties);
 * - the RPCs: one household per user, at most two members, invites of 7 days, single use.
 *
 * `FakeServer` is the shared state. Each `FakeRemote` is one phone's connection to it, with its own
 * session, offline switch, latency and failure injection.
 */
import type { ThemeSettings } from '../../theme/types'
import { buildDefaultCategories } from '../defaultCategories'
import { type IdGenerator, newUuid } from '../ids'
import { compareTimestamps } from '../timestamps'
import type { IsoTimestamp, RowOf, TableName, Uuid } from '../types'
import { fromRemote, toInsert, toUpdate } from './mapping'
import {
  type AuthEvent,
  type ChangeSignal,
  type ChannelState,
  type HouseholdInfo,
  type InviteInfo,
  type PullQuery,
  RemoteError,
  type RemotePort,
  type RemoteProfile,
  type RemoteScope,
  type RemoteUser,
  type RowUpdate,
  type SignUpInput,
  type SignUpResult,
} from './types'

type ServerRow = Record<string, unknown>

interface UserRecord {
  id: Uuid
  email: string
  password: string
  displayName: string
  theme: Record<string, unknown>
}

interface HouseholdRecord {
  id: Uuid
  name: string
  createdBy: Uuid
  createdAt: IsoTimestamp
}

interface InviteRecord {
  id: Uuid
  householdId: Uuid
  code: string
  createdBy: Uuid
  expiresAt: number
  usedBy: Uuid | null
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
const MAX_MEMBERS = 2
export interface FakeServerOptions {
  /** Server clock in ms. Default `Date.now`. */
  now?: () => number
  /** Default true. `false` lets two writes get the same `updated_at` (ties). */
  strictlyIncreasing?: boolean
  newId?: IdGenerator
  /** Default true. `false` = "Allow new users to sign up" is off in the dashboard. */
  isSignupOpen?: boolean
  /** Default false. `true` = e-mail confirmation is required. */
  isConfirmationRequired?: boolean
}

type Listener = {
  userId: Uuid
  deliver: (signal: ChangeSignal) => void
}

/** The `keep_newer_edit` trigger: an older edit changes nothing, except that it can still delete. */
function keepNewerEdit(stored: ServerRow, incoming: ServerRow): ServerRow {
  const isStale =
    typeof stored.edited_at === 'string' &&
    typeof incoming.edited_at === 'string' &&
    compareTimestamps(incoming.edited_at, stored.edited_at) < 0
  if (!isStale) return incoming
  return { ...stored, deleted_at: stored.deleted_at ?? incoming.deleted_at }
}

function toIso(ms: number): IsoTimestamp {
  return new Date(ms).toISOString()
}

function timeOf(value: unknown): number {
  return Date.parse(String(value))
}

export class FakeServer {
  readonly users = new Map<Uuid, UserRecord>()
  readonly households = new Map<Uuid, HouseholdRecord>()
  readonly members = new Map<Uuid, Uuid>() // userId -> householdId
  readonly invites: InviteRecord[] = []
  private readonly data: Record<TableName, Map<Uuid, ServerRow>> = {
    categories: new Map(),
    transactions: new Map(),
    budgets: new Map(),
    recurring_rules: new Map(),
    savings_goals: new Map(),
    savings_entries: new Map(),
  }
  private readonly listeners = new Set<Listener>()
  private lastStamp = 0
  private readonly clock: () => number
  private readonly isStrict: boolean
  readonly newId: IdGenerator
  isSignupOpen: boolean
  isConfirmationRequired: boolean

  constructor(options: FakeServerOptions = {}) {
    this.clock = options.now ?? Date.now
    this.isStrict = options.strictlyIncreasing ?? true
    this.newId = options.newId ?? newUuid
    this.isSignupOpen = options.isSignupOpen ?? true
    this.isConfirmationRequired = options.isConfirmationRequired ?? false
  }

  now(): number {
    return this.clock()
  }

  stamp(): IsoTimestamp {
    const now = this.clock()
    this.lastStamp = this.isStrict
      ? Math.max(now, this.lastStamp + 1)
      : Math.max(now, this.lastStamp)
    return toIso(this.lastStamp)
  }

  householdOf(userId: Uuid): Uuid | null {
    return this.members.get(userId) ?? null
  }

  membersOf(householdId: Uuid): Uuid[] {
    return [...this.members.entries()].filter(([, h]) => h === householdId).map(([u]) => u)
  }

  // ------------------------------------------------------------ test helpers

  /** All rows of a table in a household, as the app would see them (live and deleted). */
  rows<T extends TableName>(table: T, householdId: Uuid): RowOf[T][] {
    return [...this.data[table].values()]
      .filter((row) => row.household_id === householdId)
      .sort(
        (a, b) =>
          timeOf(a.updated_at) - timeOf(b.updated_at) || String(a.id).localeCompare(String(b.id)),
      )
      .map((row) => fromRemote(table, row))
  }

  /** Write rows straight into the server, bypassing every check (simulates "the other phone"). */
  seed<T extends TableName>(table: T, householdId: Uuid, rows: RowOf[T][], userId?: Uuid): void {
    const author = userId ?? this.members.keys().next().value ?? ''
    const scope: RemoteScope = { householdId, userId: author }
    for (const row of rows) {
      const stored: ServerRow = { ...toInsert(table, row, scope), updated_at: this.stamp() }
      if (table === 'categories') stored.created_at = toIso(this.clock())
      this.data[table].set(row.id, stored)
    }
    this.notifyData(table, householdId)
  }

  // ---------------------------------------------------------------- internals

  table(table: TableName): Map<Uuid, ServerRow> {
    return this.data[table]
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  notifyData(table: TableName, householdId: Uuid): void {
    const members = new Set(this.membersOf(householdId))
    this.broadcast(members, { kind: 'data', table })
  }

  notifyProfile(userId: Uuid): void {
    const householdId = this.householdOf(userId)
    const audience = new Set<Uuid>([userId])
    if (householdId) for (const id of this.membersOf(householdId)) audience.add(id)
    this.broadcast(audience, { kind: 'profile' })
  }

  notifyMembers(householdId: Uuid): void {
    this.broadcast(new Set(this.membersOf(householdId)), { kind: 'members' })
  }

  private broadcast(audience: Set<Uuid>, signal: ChangeSignal): void {
    for (const listener of [...this.listeners]) {
      if (!audience.has(listener.userId)) continue
      queueMicrotask(() => listener.deliver(signal))
    }
  }
}

export type FakeOperation =
  | 'getSession'
  | 'signIn'
  | 'signUp'
  | 'signOut'
  | 'loadHousehold'
  | 'createHousehold'
  | 'createInvite'
  | 'acceptInvite'
  | 'loadProfile'
  | 'saveTheme'
  | 'pullChanges'
  | 'pushNew'
  | 'pushUpdate'
  | 'pushOccurrence'
  | 'fetchOccurrence'

interface Injection {
  op: FakeOperation | '*'
  error: RemoteError
  remaining: number
  /** Optional filter, e.g. fail only pushes of one row. */
  when?: (detail: { table?: TableName; id?: Uuid }) => boolean
}

export interface FakeCall {
  op: FakeOperation
  table?: TableName
  id?: Uuid
}

export class FakeRemote implements RemotePort {
  /** While true every call fails with `offline`. */
  isOffline = false
  latencyMs = 0
  readonly calls: FakeCall[] = []
  private user: UserRecord | null = null
  private readonly injections: Injection[] = []
  private readonly authListeners = new Set<(event: AuthEvent, user: RemoteUser | null) => void>()

  constructor(readonly server: FakeServer = new FakeServer()) {}

  // ----------------------------------------------------------- test controls

  /** Make the next `times` matching calls throw `error`. */
  failNext(op: FakeOperation | '*', error: RemoteError, times = 1, when?: Injection['when']): void {
    this.injections.push({ op, error, remaining: times, when })
  }

  clearFailures(): void {
    this.injections.length = 0
  }

  callsOf(op: FakeOperation): FakeCall[] {
    return this.calls.filter((call) => call.op === op)
  }

  /** The signed-in user, or throws. For tests that act as that phone. */
  get currentUserId(): Uuid {
    if (!this.user) throw new Error('not signed in')
    return this.user.id
  }

  /** Signs in without a password check (session restore after a "reload"). */
  restoreSessionFor(userId: Uuid): void {
    this.user = this.server.users.get(userId) ?? null
  }

  private async enter(
    op: FakeOperation,
    detail: { table?: TableName; id?: Uuid } = {},
  ): Promise<void> {
    this.calls.push({ op, ...detail })
    if (this.latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, this.latencyMs))
    else await Promise.resolve()
    if (this.isOffline) throw new RemoteError('offline', 'offline')
    const hit = this.injections.find(
      (inj) =>
        inj.remaining > 0 && (inj.op === '*' || inj.op === op) && (inj.when?.(detail) ?? true),
    )
    if (hit) {
      hit.remaining -= 1
      throw hit.error
    }
  }

  private requireUser(): UserRecord {
    if (!this.user) throw new RemoteError('auth', 'not_authenticated')
    return this.user
  }

  private toUser(record: UserRecord): RemoteUser {
    return { id: record.id, email: record.email }
  }

  private emitAuth(event: AuthEvent, user: RemoteUser | null): void {
    for (const listener of [...this.authListeners]) listener(event, user)
  }

  // -------------------------------------------------------------------- auth

  async getSession(): Promise<RemoteUser | null> {
    await this.enter('getSession')
    return this.user ? this.toUser(this.user) : null
  }

  async signIn(email: string, password: string): Promise<RemoteUser> {
    await this.enter('signIn')
    const found = [...this.server.users.values()].find(
      (u) => u.email === email.trim().toLowerCase(),
    )
    if (!found || found.password !== password) throw new RemoteError('auth', 'invalid_credentials')
    this.user = found
    this.emitAuth('signed-in', this.toUser(found))
    return this.toUser(found)
  }

  async signUp(input: SignUpInput): Promise<SignUpResult> {
    await this.enter('signUp')
    const email = input.email.trim().toLowerCase()
    if (!this.server.isSignupOpen) throw new RemoteError('fatal', 'signup_disabled')
    if (!email.includes('@')) throw new RemoteError('fatal', 'invalid_email')
    if (input.password.length < 6) throw new RemoteError('fatal', 'weak_password')
    if ([...this.server.users.values()].some((u) => u.email === email)) {
      throw new RemoteError('fatal', 'user_exists')
    }
    const record: UserRecord = {
      id: this.server.newId(),
      email,
      password: input.password,
      displayName: input.displayName.trim() || email.split('@')[0] || '',
      theme: {},
    }
    this.server.users.set(record.id, record)
    if (this.server.isConfirmationRequired) {
      return { user: this.toUser(record), needsConfirmation: true }
    }
    this.user = record
    this.emitAuth('signed-in', this.toUser(record))
    return { user: this.toUser(record), needsConfirmation: false }
  }

  async signOut(): Promise<void> {
    this.calls.push({ op: 'signOut' })
    // Signing out is local in supabase-js: it must work offline too.
    this.user = null
    this.emitAuth('signed-out', null)
  }

  onAuthChange(listener: (event: AuthEvent, user: RemoteUser | null) => void): () => void {
    this.authListeners.add(listener)
    return () => {
      this.authListeners.delete(listener)
    }
  }

  // --------------------------------------------------------------- household

  private buildHousehold(householdId: Uuid): HouseholdInfo {
    const household = this.server.households.get(householdId)
    if (!household) throw new RemoteError('fatal', 'not_in_household')
    return {
      id: household.id,
      name: household.name,
      createdBy: household.createdBy,
      createdAt: household.createdAt,
      members: this.server.membersOf(householdId).map((userId) => ({
        userId,
        displayName: this.server.users.get(userId)?.displayName ?? '',
        joinedAt: household.createdAt,
      })),
    }
  }

  async loadHousehold(): Promise<HouseholdInfo | null> {
    await this.enter('loadHousehold')
    const user = this.requireUser()
    const householdId = this.server.householdOf(user.id)
    return householdId ? this.buildHousehold(householdId) : null
  }

  async createHousehold(name: string): Promise<HouseholdInfo> {
    await this.enter('createHousehold')
    const user = this.requireUser()
    if (this.server.householdOf(user.id)) throw new RemoteError('fatal', 'already_in_household')
    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > 60) throw new RemoteError('fatal', 'invalid_name')
    const id = this.server.newId()
    this.server.households.set(id, {
      id,
      name: trimmed,
      createdBy: user.id,
      createdAt: toIso(this.server.now()),
    })
    this.server.members.set(user.id, id)
    const scope: RemoteScope = { householdId: id, userId: user.id }
    for (const category of buildDefaultCategories(this.server.newId)) {
      const row = {
        id: category.id ?? this.server.newId(),
        kind: category.kind,
        name: category.name,
        icon: category.icon,
        color: category.color,
        sortOrder: category.sortOrder,
        hidden: category.hidden,
        updatedAt: '',
        deletedAt: null,
      }
      this.server.table('categories').set(row.id, {
        ...toInsert('categories', row, scope),
        edited_at: toIso(this.server.now()),
        created_at: toIso(this.server.now()),
        updated_at: this.server.stamp(),
      })
    }
    this.server.notifyMembers(id)
    return this.buildHousehold(id)
  }

  async createInvite(): Promise<InviteInfo> {
    await this.enter('createInvite')
    const user = this.requireUser()
    const householdId = this.server.householdOf(user.id)
    if (!householdId) throw new RemoteError('fatal', 'not_in_household')
    if (this.server.membersOf(householdId).length >= MAX_MEMBERS) {
      throw new RemoteError('fatal', 'household_full')
    }
    const kept = this.server.invites.filter(
      (inv) => inv.householdId !== householdId || inv.usedBy !== null,
    )
    this.server.invites.length = 0
    this.server.invites.push(...kept)
    const code = (
      this.server.newId().replace(/-/g, '') + this.server.newId().replace(/-/g, '')
    ).slice(0, 20)
    const expiresAt = this.server.now() + SEVEN_DAYS_MS
    this.server.invites.push({
      id: this.server.newId(),
      householdId,
      code,
      createdBy: user.id,
      expiresAt,
      usedBy: null,
    })
    return { code, expiresAt: toIso(expiresAt) }
  }

  async acceptInvite(code: string): Promise<Uuid> {
    await this.enter('acceptInvite')
    const user = this.requireUser()
    if (this.server.householdOf(user.id)) throw new RemoteError('fatal', 'already_in_household')
    const wanted = code.trim().toLowerCase()
    const invite = this.server.invites.find((inv) => inv.code === wanted)
    if (!invite) throw new RemoteError('fatal', 'invalid_invite')
    if (invite.usedBy !== null) throw new RemoteError('fatal', 'invite_used')
    if (invite.expiresAt <= this.server.now()) throw new RemoteError('fatal', 'invite_expired')
    if (this.server.membersOf(invite.householdId).length >= MAX_MEMBERS) {
      throw new RemoteError('fatal', 'household_full')
    }
    this.server.members.set(user.id, invite.householdId)
    invite.usedBy = user.id
    this.server.notifyMembers(invite.householdId)
    return invite.householdId
  }

  // ----------------------------------------------------------------- profile

  async loadProfile(userId: Uuid): Promise<RemoteProfile | null> {
    await this.enter('loadProfile')
    const me = this.requireUser()
    const target = this.server.users.get(userId)
    const mine = this.server.householdOf(me.id)
    const canRead = userId === me.id || (mine !== null && this.server.householdOf(userId) === mine)
    if (!target || !canRead) return null
    return { displayName: target.displayName, theme: structuredClone(target.theme) }
  }

  async saveTheme(userId: Uuid, theme: ThemeSettings): Promise<void> {
    await this.enter('saveTheme')
    const me = this.requireUser()
    if (userId !== me.id) throw new RemoteError('auth', 'rls_violation')
    me.theme = { ...theme }
    this.server.notifyProfile(me.id)
  }

  // -------------------------------------------------------------------- data

  /** RLS: a user only touches their own household. Reads outside it see nothing. */
  private canUse(scope: RemoteScope): boolean {
    const user = this.requireUser()
    return user.id === scope.userId && this.server.householdOf(user.id) === scope.householdId
  }

  async pullChanges<T extends TableName>(
    scope: RemoteScope,
    table: T,
    query: PullQuery,
  ): Promise<RowOf[T][]> {
    await this.enter('pullChanges', { table })
    if (!this.canUse(scope)) return []
    const since = query.since === null ? Number.NEGATIVE_INFINITY : Date.parse(query.since)
    const after = query.after
    const matches = [...this.server.table(table).values()].filter((row) => {
      if (row.household_id !== scope.householdId) return false
      const at = timeOf(row.updated_at)
      if (at < since) return false
      if (!after) return true
      const afterAt = Date.parse(after.updatedAt)
      return at > afterAt || (at === afterAt && String(row.id) > after.id)
    })
    matches.sort(
      (a, b) =>
        timeOf(a.updated_at) - timeOf(b.updated_at) || String(a.id).localeCompare(String(b.id)),
    )
    return matches.slice(0, query.limit).map((row) => fromRemote(table, row))
  }

  private assertValid(table: TableName, row: ServerRow, scope: RemoteScope): void {
    const checks = (ok: boolean): void => {
      if (!ok) throw new RemoteError('fatal', 'unknown')
    }
    if (table === 'transactions' || table === 'recurring_rules') {
      checks(Number(row.amount_vnd) > 0)
      checks(String(row.note ?? '').length <= 200)
      this.assertCategory(row, scope)
    }
    if (table === 'categories') {
      const name = String(row.name ?? '').trim()
      checks(name.length >= 1 && name.length <= 40)
      checks(Number(row.color) >= 1 && Number(row.color) <= 10)
    }
    if (table === 'budgets') {
      checks(Number(row.limit_vnd) > 0)
      if (row.category_id !== null) this.assertCategory({ ...row, kind: undefined }, scope)
    }
    if (table === 'savings_goals') {
      const name = String(row.name ?? '').trim()
      checks(name.length >= 1 && name.length <= 40)
      checks(Number(row.color) >= 1 && Number(row.color) <= 10)
      checks(Number(row.target_vnd) > 0)
    }
    if (table === 'savings_entries') this.assertSavingsEntry(row, scope)
  }

  /** The check constraint of `savings_entries` and its composite foreign key to the goal. */
  private assertSavingsEntry(row: ServerRow, scope: RemoteScope): void {
    const amount = Number(row.amount_vnd)
    const isOpening = row.kind === 'opening' && row.goal_id === null && amount >= 0
    const isMove = row.kind === 'move' && row.goal_id !== null && amount !== 0
    if ((!isOpening && !isMove) || String(row.note ?? '').length > 200) {
      throw new RemoteError('fatal', 'unknown')
    }
    if (!isMove) return
    const goal = this.server.table('savings_goals').get(String(row.goal_id))
    if (!goal || goal.household_id !== scope.householdId) {
      throw new RemoteError('fatal', 'foreign_key')
    }
  }

  /** The composite foreign keys: same household, same kind. */
  private assertCategory(row: ServerRow, scope: RemoteScope): void {
    const category = this.server.table('categories').get(String(row.category_id))
    const isMissing = !category || category.household_id !== scope.householdId
    if (isMissing) throw new RemoteError('fatal', 'foreign_key')
    if (row.kind !== undefined && category.kind !== row.kind) {
      throw new RemoteError('fatal', 'foreign_key')
    }
  }

  private assertUnique(table: TableName, row: ServerRow, scope: RemoteScope): void {
    const others = [...this.server.table(table).values()].filter(
      (other) => other.household_id === scope.householdId && other.id !== row.id,
    )
    if (table === 'transactions' && row.recurring_rule_id !== null) {
      const taken = others.some(
        (o) =>
          o.recurring_rule_id === row.recurring_rule_id && o.recurring_date === row.recurring_date,
      )
      if (taken) throw new RemoteError('conflict', 'unique_violation')
    }
    if (table === 'budgets' && row.deleted_at === null) {
      const taken = others.some((o) => o.deleted_at === null && o.category_id === row.category_id)
      if (taken) throw new RemoteError('conflict', 'unique_violation')
    }
  }

  /** The server never trusts an edit time from the future. */
  private clampEdit<R extends object>(row: R): R {
    const { edited_at: editedAt } = row as { edited_at?: unknown }
    const now = toIso(this.server.now())
    return typeof editedAt === 'string' && compareTimestamps(editedAt, now) > 0
      ? { ...row, edited_at: now }
      : row
  }

  async pushNew<T extends TableName>(
    scope: RemoteScope,
    table: T,
    row: RowOf[T],
  ): Promise<boolean> {
    await this.enter('pushNew', { table, id: row.id })
    if (!this.canUse(scope)) throw new RemoteError('auth', 'rls_violation')
    const store = this.server.table(table)
    const payload = this.clampEdit(toInsert(table, row, scope))
    if (store.has(row.id)) return false
    this.assertValid(table, payload, scope)
    this.assertUnique(table, payload, scope)
    store.set(row.id, {
      created_at: toIso(this.server.now()),
      ...payload,
      updated_at: this.server.stamp(),
    })
    this.server.notifyData(table, scope.householdId)
    return true
  }

  async pushUpdate<T extends TableName>(
    scope: RemoteScope,
    table: T,
    row: RowUpdate<T>,
  ): Promise<boolean> {
    await this.enter('pushUpdate', { table, id: row.id })
    if (!this.canUse(scope)) throw new RemoteError('auth', 'rls_violation')
    const existing = this.server.table(table).get(row.id)
    if (!existing || existing.household_id !== scope.householdId) return false
    const next = keepNewerEdit(existing, this.clampEdit({ ...existing, ...toUpdate(table, row) }))
    this.assertValid(table, next, scope)
    this.assertUnique(table, next, scope)
    this.server.table(table).set(row.id, { ...next, updated_at: this.server.stamp() })
    this.server.notifyData(table, scope.householdId)
    return true
  }

  async pushOccurrence(scope: RemoteScope, row: RowUpdate<'transactions'>): Promise<boolean> {
    await this.enter('pushOccurrence', { table: 'transactions', id: row.id })
    if (!this.canUse(scope)) throw new RemoteError('auth', 'rls_violation')
    const payload = this.clampEdit(toInsert('transactions', row, scope))
    const store = this.server.table('transactions')
    // ON CONFLICT (recurring_rule_id, recurring_date) DO NOTHING: the arbiter is checked first.
    const isTaken = [...store.values()].some(
      (o) =>
        o.household_id === scope.householdId &&
        o.recurring_rule_id === payload.recurring_rule_id &&
        o.recurring_date === payload.recurring_date,
    )
    if (isTaken) return false
    if (store.has(row.id)) throw new RemoteError('conflict', 'unique_violation')
    this.assertValid('transactions', payload, scope)
    store.set(row.id, {
      created_at: toIso(this.server.now()),
      ...payload,
      updated_at: this.server.stamp(),
    })
    this.server.notifyData('transactions', scope.householdId)
    return true
  }

  async fetchOccurrence(
    scope: RemoteScope,
    ruleId: Uuid,
    date: string,
  ): Promise<RowOf['transactions'] | null> {
    await this.enter('fetchOccurrence')
    if (!this.canUse(scope)) return null
    const found = [...this.server.table('transactions').values()].find(
      (o) =>
        o.household_id === scope.householdId &&
        o.recurring_rule_id === ruleId &&
        o.recurring_date === date,
    )
    return found ? fromRemote('transactions', found) : null
  }

  // ---------------------------------------------------------------- realtime

  subscribeChanges(
    scope: RemoteScope,
    listener: (signal: ChangeSignal) => void,
    onState?: (state: ChannelState) => void,
  ): () => void {
    let isActive = true
    const stop = this.server.subscribe({
      userId: scope.userId,
      deliver: (signal) => {
        if (isActive && !this.isOffline) listener(signal)
      },
    })
    onState?.('connected')
    return () => {
      isActive = false
      stop()
    }
  }
}
