/**
 * Test harness: a minimal stand-in for Supabase on top of PGlite (Postgres in WASM).
 *
 * What it reproduces faithfully (so the migrations run unchanged):
 *  - roles anon / authenticated / service_role, with Supabase's default privileges on `public`
 *    (everything granted to all three: the migrations must revoke what they do not want)
 *  - an `auth` schema with auth.users and auth.uid()/auth.role()/auth.jwt() reading the JWT claim
 *    settings the way PostgREST + Supabase do (`request.jwt.claims`, `request.jwt.claim.sub`)
 *  - requests run as `SET LOCAL ROLE anon|authenticated` + claim settings inside a transaction,
 *    which is exactly what PostgREST does
 *
 * What it does NOT reproduce: GoTrue, PostgREST itself (URL/filters, schema exposure), the
 * Supabase-specific roles (supabase_admin, supabase_auth_admin), extensions, the Realtime service
 * (only its publication exists, so migrations can add tables to it).
 * Migrations run as PGlite's superuser (`postgres`), like the Supabase SQL editor.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const here = dirname(fileURLToPath(import.meta.url))
export const MIGRATIONS_DIR = join(here, '..', 'migrations')
export const OPTIONAL_DIR = join(here, '..', 'optional')

const BOOTSTRAP = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- same definitions as Supabase's auth schema
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- Supabase ships this publication empty; Realtime streams the tables added to it
create publication supabase_realtime;

-- Supabase's defaults: new objects in public go to all API roles
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => join(MIGRATIONS_DIR, f))
}

export async function createDb(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(BOOTSTRAP)
  for (const file of migrationFiles()) {
    await db.exec(readFileSync(file, 'utf8'))
  }
  return db
}

export function optionalSql(name: string): string {
  return readFileSync(join(OPTIONAL_DIR, name), 'utf8')
}

export type Row = Record<string, unknown>
export type Query = (sql: string, params?: unknown[]) => Promise<Row[]>

export interface Ctx {
  /** run as the superuser (like the SQL editor): fixtures and inspection */
  admin: Query
  /** run a multi-statement script as the superuser (migrations, optional files) */
  script: (sql: string) => Promise<void>
  /** run `fn` as an authenticated user (role + JWT claims set like PostgREST does) */
  asUser: <T>(uid: string, fn: (q: Query) => Promise<T>) => Promise<T>
  /** authenticated role but a JWT without a `sub` claim */
  asUserWithoutSub: <T>(fn: (q: Query) => Promise<T>) => Promise<T>
  asAnon: <T>(fn: (q: Query) => Promise<T>) => Promise<T>
}

/**
 * Runs `fn` inside a transaction that is always rolled back, so each test starts from the
 * freshly migrated database and cannot affect any other test.
 */
export async function isolated(db: PGlite, fn: (c: Ctx) => Promise<void>): Promise<void> {
  await db.exec('begin')
  try {
    const raw: Query = async (sql, params) => (await db.query<Row>(sql, params)).rows

    // Every role switch runs in a savepoint, so an expected error (RLS violation, constraint)
    // does not poison the surrounding transaction.
    const as = async <T>(
      role: string,
      claims: Record<string, unknown> | null,
      fn2: (q: Query) => Promise<T>,
    ) => {
      await db.exec('savepoint sp_role')
      try {
        await db.exec(`set local role ${role}`)
        if (claims) {
          await db.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify(claims),
          ])
          if (typeof claims.sub === 'string') {
            await db.query("select set_config('request.jwt.claim.sub', $1, true)", [claims.sub])
          }
        }
        const out = await fn2(raw)
        await db.exec('release savepoint sp_role')
        return out
      } catch (e) {
        await db.exec('rollback to savepoint sp_role')
        await db.exec('release savepoint sp_role')
        throw e
      } finally {
        await db.exec('reset role')
        await db.query("select set_config('request.jwt.claims', '', true)")
        await db.query("select set_config('request.jwt.claim.sub', '', true)")
      }
    }

    // superuser statements also get a savepoint, so an expected failure does not abort the test transaction
    const admin: Query = async (sql, params) => {
      await db.exec('savepoint sp_admin')
      try {
        const rows = await raw(sql, params)
        await db.exec('release savepoint sp_admin')
        return rows
      } catch (e) {
        await db.exec('rollback to savepoint sp_admin')
        await db.exec('release savepoint sp_admin')
        throw e
      }
    }

    await fn({
      admin,
      script: async (sql) => {
        await db.exec(sql)
      },
      asUser: (uid, fn2) => as('authenticated', { sub: uid, role: 'authenticated' }, fn2),
      asUserWithoutSub: (fn2) => as('authenticated', { role: 'authenticated' }, fn2),
      asAnon: (fn2) => as('anon', { role: 'anon' }, fn2),
    })
  } finally {
    await db.exec('rollback')
  }
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
export const USER_A = '00000000-0000-4000-8000-00000000000a'
export const USER_B = '00000000-0000-4000-8000-00000000000b'
export const USER_C = '00000000-0000-4000-8000-00000000000c'
export const USER_D = '00000000-0000-4000-8000-00000000000d'

export async function signUp(
  c: Ctx,
  id: string,
  email: string,
  displayName?: string,
): Promise<void> {
  const meta = displayName ? { display_name: displayName } : {}
  await c.admin(
    'insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
    [id, email, JSON.stringify(meta)],
  )
}

export async function newId(c: Ctx): Promise<string> {
  return String((await c.admin('select gen_random_uuid()::text as id'))[0].id)
}

export interface World {
  hhA: string
  hhB: string
  /** category ids by household, keyed `${kind}:${name}` */
  catsA: Record<string, string>
  catsB: Record<string, string>
}

export async function categoriesOf(c: Ctx, hh: string): Promise<Record<string, string>> {
  const rows = await c.admin(
    'select id, kind, name from public.categories where household_id = $1',
    [hh],
  )
  return Object.fromEntries(rows.map((r) => [`${r.kind}:${r.name}`, String(r.id)]))
}

/** Users A and B each with their own household (A is NOT B's spouse). */
export async function twoHouseholds(c: Ctx): Promise<World> {
  await signUp(c, USER_A, 'a@example.com', 'Minh')
  await signUp(c, USER_B, 'b@example.com', 'Lan')
  const hhA = String(
    (await c.asUser(USER_A, (q) => q("select id from public.create_household('Nha A')")))[0].id,
  )
  const hhB = String(
    (await c.asUser(USER_B, (q) => q("select id from public.create_household('Nha B')")))[0].id,
  )
  return {
    hhA,
    hhB,
    catsA: await categoriesOf(c, hhA),
    catsB: await categoriesOf(c, hhB),
  }
}

export async function insertTx(
  q: Query,
  o: {
    id: string
    household: string
    category: string
    by: string
    amount?: number | string
    kind?: string
    note?: string
    on?: string
  },
): Promise<Row[]> {
  return q(
    `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, note, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      o.id,
      o.household,
      o.kind ?? 'expense',
      o.amount ?? 45000,
      o.category,
      o.on ?? '2026-12-09',
      o.note ?? '',
      o.by,
    ],
  )
}

/** Assert that `p` rejects with an error whose message matches `re`. */
export async function rejects(p: Promise<unknown>, re: RegExp, hint?: string): Promise<void> {
  let err: unknown
  try {
    await p
  } catch (e) {
    err = e
  }
  if (!err) throw new Error(`expected an error matching ${re}, but the statement succeeded`)
  const msg = err instanceof Error ? err.message : String(err)
  if (!re.test(msg)) throw new Error(`expected error matching ${re}, got: ${msg}`)
  if (hint !== undefined) {
    const got = (err as { hint?: string }).hint
    if (got !== hint) throw new Error(`expected error hint ${hint}, got: ${got}`)
  }
}
