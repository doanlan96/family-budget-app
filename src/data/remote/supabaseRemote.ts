/**
 * The real `RemotePort` on supabase-js. Query shapes follow docs/DATABASE.md "Notes for the sync
 * client": explicit column lists, `update` without immutable columns for existing rows, insert with
 * `ignoreDuplicates` for new ones (never an upsert that could touch another author's row), the
 * occurrence insert named on its unique pair, and invites are never read here.
 *
 * Every failure leaves this file as a `RemoteError` (see `errors.ts`).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ThemeSettings } from '../../theme/types'
import type { HouseholdRow } from '../../types/database'
import type { RowOf, TableName, Uuid } from '../types'
import { mapRemoteError } from './errors'
import { fromRemote, TABLE_COLUMNS, toInsert, toUpdate } from './mapping'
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

/** What supabase-js returns, loosely typed: the client is untyped, rows are validated in `mapping.ts`. */
interface Response {
  data: unknown
  error: unknown
  status?: number
}

interface MemberRow {
  household_id: string
  user_id: string
  joined_at: string
}
interface HouseholdQueryRow {
  id: string
  name: string
  created_by: string
  created_at: string
}
interface ProfileQueryRow {
  id: string
  display_name: string
  theme?: unknown
}

const DATA_TABLES: readonly TableName[] = [
  'categories',
  'recurring_rules',
  'budgets',
  'transactions',
  'savings_goals',
  'savings_entries',
]

function unwrap<T>(response: Response): T | null {
  if (response.error) throw mapRemoteError(response.error, response.status)
  return (response.data ?? null) as T | null
}

/** Runs a supabase-js call and turns both `{ error }` results and thrown network errors into RemoteError. */
async function call<T>(work: () => PromiseLike<Response>): Promise<T | null> {
  try {
    return unwrap<T>(await work())
  } catch (error) {
    throw mapRemoteError(error)
  }
}

function toRemoteUser(user: { id: string; email?: string | null }): RemoteUser {
  return { id: user.id, email: user.email ?? '' }
}

export class SupabaseRemote implements RemotePort {
  constructor(private readonly client: SupabaseClient) {}

  // -------------------------------------------------------------------- auth

  async getSession(): Promise<RemoteUser | null> {
    try {
      const { data, error } = await this.client.auth.getSession()
      if (error) throw mapRemoteError(error)
      return data.session ? toRemoteUser(data.session.user) : null
    } catch (error) {
      throw mapRemoteError(error)
    }
  }

  async signIn(email: string, password: string): Promise<RemoteUser> {
    try {
      const { data, error } = await this.client.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) throw mapRemoteError(error)
      if (!data.user) throw new RemoteError('fatal', 'unknown')
      return toRemoteUser(data.user)
    } catch (error) {
      throw mapRemoteError(error)
    }
  }

  async signUp(input: SignUpInput): Promise<SignUpResult> {
    try {
      const { data, error } = await this.client.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: { data: { display_name: input.displayName.trim() } },
      })
      if (error) throw mapRemoteError(error)
      if (!data.user) throw new RemoteError('fatal', 'unknown')
      // With e-mail confirmation on, an existing address comes back as a user with no identities.
      if (data.user.identities?.length === 0) throw new RemoteError('fatal', 'user_exists')
      return { user: toRemoteUser(data.user), needsConfirmation: data.session === null }
    } catch (error) {
      throw mapRemoteError(error)
    }
  }

  async signOut(): Promise<void> {
    try {
      // 'local' clears this device's session without a network round trip, so it works offline.
      const { error } = await this.client.auth.signOut({ scope: 'local' })
      if (error) throw mapRemoteError(error)
    } catch (error) {
      throw mapRemoteError(error)
    }
  }

  onAuthChange(listener: (event: AuthEvent, user: RemoteUser | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((event, session) => {
      const mapped: AuthEvent | null =
        event === 'SIGNED_IN'
          ? 'signed-in'
          : event === 'SIGNED_OUT'
            ? 'signed-out'
            : event === 'TOKEN_REFRESHED'
              ? 'token-refreshed'
              : null
      if (!mapped) return
      const user = session ? toRemoteUser(session.user) : null
      // supabase-js forbids awaiting its own methods inside this callback: hop out of it first.
      setTimeout(() => listener(mapped, user), 0)
    })
    return () => data.subscription.unsubscribe()
  }

  // --------------------------------------------------------------- household

  async loadHousehold(): Promise<HouseholdInfo | null> {
    const members = await call<MemberRow[]>(() =>
      this.client.from('household_members').select('household_id,user_id,joined_at'),
    )
    const first = members?.[0]
    if (!members || !first) return null
    return this.buildHousehold(first.household_id, members)
  }

  private async buildHousehold(householdId: Uuid, members: MemberRow[]): Promise<HouseholdInfo> {
    const [household, profiles] = await Promise.all([
      call<HouseholdQueryRow>(() =>
        this.client
          .from('households')
          .select('id,name,created_by,created_at')
          .eq('id', householdId)
          .maybeSingle(),
      ),
      call<ProfileQueryRow[]>(() =>
        this.client
          .from('profiles')
          .select('id,display_name')
          .in(
            'id',
            members.map((m) => m.user_id),
          ),
      ),
    ])
    if (!household) throw new RemoteError('fatal', 'not_in_household')
    const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name]))
    return {
      id: household.id,
      name: household.name,
      createdBy: household.created_by,
      createdAt: household.created_at,
      members: members.map((m) => ({
        userId: m.user_id,
        displayName: names.get(m.user_id) ?? '',
        joinedAt: m.joined_at,
      })),
    }
  }

  async createHousehold(name: string): Promise<HouseholdInfo> {
    const created = await call<HouseholdRow>(() =>
      this.client.rpc('create_household', { p_name: name.trim() }),
    )
    if (!created) throw new RemoteError('fatal', 'unknown')
    const loaded = await this.loadHousehold()
    if (!loaded) throw new RemoteError('fatal', 'unknown')
    return loaded
  }

  async createInvite(): Promise<InviteInfo> {
    const rows = await call<{ code: string; expires_at: string }[]>(() =>
      this.client.rpc('create_invite'),
    )
    const first = rows?.[0]
    if (!first) throw new RemoteError('fatal', 'unknown')
    return { code: first.code, expiresAt: first.expires_at }
  }

  async acceptInvite(code: string): Promise<Uuid> {
    const householdId = await call<string>(() =>
      this.client.rpc('accept_invite', { p_code: code.trim() }),
    )
    if (!householdId) throw new RemoteError('fatal', 'unknown')
    return householdId
  }

  // ----------------------------------------------------------------- profile

  async loadProfile(userId: Uuid): Promise<RemoteProfile | null> {
    const row = await call<ProfileQueryRow>(() =>
      this.client.from('profiles').select('id,display_name,theme').eq('id', userId).maybeSingle(),
    )
    if (!row) return null
    return { displayName: row.display_name, theme: row.theme }
  }

  async saveTheme(userId: Uuid, theme: ThemeSettings): Promise<void> {
    await call(() => this.client.from('profiles').update({ theme }).eq('id', userId))
  }

  // -------------------------------------------------------------------- data

  async pullChanges<T extends TableName>(
    scope: RemoteScope,
    table: T,
    query: PullQuery,
  ): Promise<RowOf[T][]> {
    const rows = await call<unknown[]>(() => {
      let request = this.client
        .from(table)
        .select(TABLE_COLUMNS[table])
        .eq('household_id', scope.householdId)
      if (query.since) request = request.gte('updated_at', query.since)
      if (query.after) {
        const { updatedAt, id } = query.after
        request = request.or(
          `updated_at.gt.${updatedAt},and(updated_at.eq.${updatedAt},id.gt.${id})`,
        )
      }
      return request
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(query.limit)
    })
    return (rows ?? []).map((row) => fromRemote(table, row))
  }

  async pushNew<T extends TableName>(
    scope: RemoteScope,
    table: T,
    row: RowOf[T],
  ): Promise<boolean> {
    const inserted = await call<unknown[]>(() =>
      this.client
        .from(table)
        .upsert(toInsert(table, row, scope), { onConflict: 'id', ignoreDuplicates: true })
        .select('id'),
    )
    return (inserted?.length ?? 0) > 0
  }

  async pushUpdate<T extends TableName>(
    scope: RemoteScope,
    table: T,
    row: RowUpdate<T>,
  ): Promise<boolean> {
    const updated = await call<unknown[]>(() =>
      this.client
        .from(table)
        .update(toUpdate(table, row))
        .eq('id', row.id)
        .eq('household_id', scope.householdId)
        .select('id'),
    )
    return (updated?.length ?? 0) > 0
  }

  async pushOccurrence(scope: RemoteScope, row: RowOf['transactions']): Promise<boolean> {
    const inserted = await call<unknown[]>(() =>
      this.client
        .from('transactions')
        .upsert(toInsert('transactions', row, scope), {
          onConflict: 'recurring_rule_id,recurring_date',
          ignoreDuplicates: true,
        })
        .select('id'),
    )
    return (inserted?.length ?? 0) > 0
  }

  async fetchOccurrence(
    scope: RemoteScope,
    ruleId: Uuid,
    date: string,
  ): Promise<RowOf['transactions'] | null> {
    const row = await call<unknown>(() =>
      this.client
        .from('transactions')
        .select(TABLE_COLUMNS.transactions)
        .eq('household_id', scope.householdId)
        .eq('recurring_rule_id', ruleId)
        .eq('recurring_date', date)
        .maybeSingle(),
    )
    return row ? fromRemote('transactions', row) : null
  }

  // ---------------------------------------------------------------- realtime

  subscribeChanges(
    scope: RemoteScope,
    listener: (signal: ChangeSignal) => void,
    onState?: (state: ChannelState) => void,
  ): () => void {
    const channel = this.client.channel(`sonha:${scope.householdId}:${scope.userId}`)
    const householdFilter = `household_id=eq.${scope.householdId}`
    for (const table of DATA_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: householdFilter },
        () => listener({ kind: 'data', table }),
      )
    }
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'household_members', filter: householdFilter },
      () => listener({ kind: 'members' }),
    )
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${scope.userId}` },
      () => listener({ kind: 'profile' }),
    )
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') onState?.('connected')
      else if (status === 'CLOSED') onState?.('closed')
      else onState?.('error')
    })
    return () => {
      void this.client.removeChannel(channel)
    }
  }
}
