/**
 * The seam between the sync engine and the server. `SupabaseRemote` is the real adapter,
 * `FakeRemote` the in-memory server used by tests. Nothing above this file imports supabase-js.
 */
import type { ThemeSettings } from '../../theme/types'
import type { IsoTimestamp, RowOf, TableName, Uuid } from '../types'

// ---------------------------------------------------------------- errors

/**
 * What the engine needs to decide, not what went wrong in detail:
 * - `offline`: no network; retry when it is back.
 * - `auth`: not signed in, token expired for good, or row-level security refused. Stop and ask the user.
 * - `conflict`: a unique constraint fired (23505). Callers resolve it (pull, discard duplicate).
 * - `retryable`: transient server trouble (deadlock, 5xx, rate limit). Back off and retry.
 * - `fatal`: will not succeed by retrying (validation, domain rule). Keep the data, tell the user.
 */
export const REMOTE_ERROR_KINDS = ['offline', 'auth', 'conflict', 'retryable', 'fatal'] as const
export type RemoteErrorKind = (typeof REMOTE_ERROR_KINDS)[number]

/** Stable machine codes the UI maps to Vietnamese. `unknown` is the safe default. */
export type RemoteErrorCode =
  | 'offline'
  | 'jwt_expired'
  | 'not_authenticated'
  | 'rls_violation'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'signup_disabled'
  | 'user_exists'
  | 'weak_password'
  | 'invalid_email'
  | 'rate_limited'
  | 'unique_violation'
  | 'deadlock'
  | 'foreign_key'
  | 'server_error'
  | 'already_in_household'
  | 'not_in_household'
  | 'invalid_name'
  | 'invalid_invite'
  | 'invite_used'
  | 'invite_expired'
  | 'household_full'
  | 'account_mismatch'
  | 'unknown'

export class RemoteError extends Error {
  readonly kind: RemoteErrorKind
  readonly code: RemoteErrorCode

  constructor(kind: RemoteErrorKind, code: RemoteErrorCode, options: { cause?: unknown } = {}) {
    super(`${kind}:${code}`, { cause: options.cause })
    this.name = 'RemoteError'
    this.kind = kind
    this.code = code
  }
}

export function isRemoteError(value: unknown): value is RemoteError {
  return value instanceof RemoteError
}

// ------------------------------------------------------------------ auth

export interface RemoteUser {
  id: Uuid
  email: string
}

export type AuthEvent = 'signed-in' | 'signed-out' | 'token-refreshed'

export interface SignUpInput {
  email: string
  password: string
  displayName: string
}

/** `needsConfirmation`: the project requires e-mail confirmation, so there is no session yet. */
export type SignUpResult = { user: RemoteUser; needsConfirmation: boolean }

// ------------------------------------------------------------- household

export interface HouseholdMember {
  userId: Uuid
  displayName: string
  joinedAt: IsoTimestamp
}

export interface HouseholdInfo {
  id: Uuid
  name: string
  createdBy: Uuid
  createdAt: IsoTimestamp
  members: HouseholdMember[]
}

export interface InviteInfo {
  /** Plaintext, shown once. */
  code: string
  expiresAt: IsoTimestamp
}

export interface RemoteProfile {
  displayName: string
  /** Free-form on the server: validate before use (`parseThemeSettings`). */
  theme: unknown
}

// ------------------------------------------------------------------ data

/** Who is syncing and into which household. Every data call carries it. */
export interface RemoteScope {
  householdId: Uuid
  userId: Uuid
}

/**
 * A row to push. `isRestore`: the user undid a delete, so `deletedAt: null` may be sent.
 * `isRestoreOnly`: send only that. `isUntouched`: a generated item nobody edited.
 */
export type RowUpdate<T extends TableName> = RowOf[T] & {
  isRestore?: boolean
  isRestoreOnly?: boolean
  isUntouched?: boolean
}

/**
 * One page request. Rows come back ordered by (updatedAt, id). `since` is an INCLUSIVE lower bound
 * on `updatedAt` (the engine passes the stored cursor minus a safety overlap). `after` is the
 * keyset position inside one pull run: rows strictly after (updatedAt, id). Using the pair, not
 * the timestamp alone, is what stops rows that share an `updatedAt` from being skipped at a page
 * boundary.
 */
export interface PullQuery {
  since: IsoTimestamp | null
  after: { updatedAt: IsoTimestamp; id: Uuid } | null
  limit: number
}

export type ChangeSignal =
  | { kind: 'data'; table: TableName }
  | { kind: 'profile' }
  | { kind: 'members' }

export type ChannelState = 'connected' | 'closed' | 'error'

export interface RemotePort {
  // auth
  getSession(): Promise<RemoteUser | null>
  signIn(email: string, password: string): Promise<RemoteUser>
  signUp(input: SignUpInput): Promise<SignUpResult>
  signOut(): Promise<void>
  /** Fires for sign-in, sign-out and silent token refresh (also from another tab). Returns unsubscribe. */
  onAuthChange(listener: (event: AuthEvent, user: RemoteUser | null) => void): () => void

  // household and invites (RPCs and reads)
  /** `null` when the user belongs to no household yet. */
  loadHousehold(): Promise<HouseholdInfo | null>
  createHousehold(name: string): Promise<HouseholdInfo>
  createInvite(): Promise<InviteInfo>
  /** Returns the household id. Throws `invalid_invite`, `invite_used`, `invite_expired`, `household_full`... */
  acceptInvite(code: string): Promise<Uuid>

  // profile (per-person synced theme)
  loadProfile(userId: Uuid): Promise<RemoteProfile | null>
  saveTheme(userId: Uuid, theme: ThemeSettings): Promise<void>

  // data
  pullChanges<T extends TableName>(
    scope: RemoteScope,
    table: T,
    query: PullQuery,
  ): Promise<RowOf[T][]>
  /**
   * Insert a row this client authored, `on conflict (id) do nothing`. Resolves `true` when it was
   * inserted, `false` when a row with that id already exists (then the caller uses `pushUpdate`).
   * `created_by` is always the scope user; never overwrites anything.
   */
  pushNew<T extends TableName>(scope: RemoteScope, table: T, row: RowOf[T]): Promise<boolean>
  /**
   * Update an existing row (never sends `created_by`, `household_id` or recurring columns, and
   * `deleted_at: null` only for a restore). Resolves `false` when no such row is visible.
   */
  pushUpdate<T extends TableName>(scope: RemoteScope, table: T, row: RowUpdate<T>): Promise<boolean>
  /**
   * Insert a rule-generated transaction with `on conflict (recurring_rule_id, recurring_date) do
   * nothing`. Resolves `true` when inserted, `false` when the pair already exists.
   */
  pushOccurrence(scope: RemoteScope, row: RowUpdate<'transactions'>): Promise<boolean>
  /** The transaction occupying (rule, date), deleted or not. */
  fetchOccurrence(
    scope: RemoteScope,
    ruleId: Uuid,
    date: string,
  ): Promise<RowOf['transactions'] | null>

  /**
   * Realtime hints: "something changed, pull now". Never carries data the engine trusts. Returns
   * the unsubscribe. `onState` reports the channel health (a closed channel falls back to polling).
   */
  subscribeChanges(
    scope: RemoteScope,
    listener: (signal: ChangeSignal) => void,
    onState?: (state: ChannelState) => void,
  ): () => void
}
