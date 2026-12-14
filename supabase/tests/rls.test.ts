import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createDb,
  insertTx,
  isolated,
  newId,
  rejects,
  signUp,
  twoHouseholds,
  USER_A,
  USER_B,
  USER_C,
} from './harness'

let db: PGlite
beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

const TABLES = [
  'profiles',
  'households',
  'household_members',
  'invites',
  'categories',
  'transactions',
  'budgets',
  'recurring_rules',
  'savings_goals',
  'savings_entries',
]

describe('structure (catalog checks)', () => {
  it('RLS is enabled on every table in public', () =>
    isolated(db, async (c) => {
      const rows = await c.admin(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
      )
      expect(rows).toEqual([])
      const all = await c.admin(
        `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r' order by 1`,
      )
      expect(all.map((r) => r.relname)).toEqual([...TABLES].sort())
    }))

  it('every security definer function pins search_path', () =>
    isolated(db, async (c) => {
      const rows = await c.admin(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.prosecdef
           and not coalesce(p.proconfig::text, '') like '%search_path=%'`,
      )
      expect(rows).toEqual([])
    }))

  it('no views and no function is executable by anon', () =>
    isolated(db, async (c) => {
      expect(
        await c.admin(
          `select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('v', 'm')`,
        ),
      ).toEqual([])
      const fns = await c.admin(
        `select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
      )
      expect(fns).toEqual([])
    }))

  it('anon has no privilege on any table; authenticated has no DELETE/TRUNCATE', () =>
    isolated(db, async (c) => {
      for (const t of TABLES) {
        for (const priv of [
          'select',
          'insert',
          'update',
          'delete',
          'truncate',
          'references',
          'trigger',
        ]) {
          const r = await c.admin('select has_table_privilege($1, $2, $3) as ok', [
            'anon',
            `public.${t}`,
            priv,
          ])
          expect(r[0].ok, `anon ${priv} on ${t}`).toBe(false)
        }
        for (const priv of ['delete', 'truncate']) {
          const r = await c.admin('select has_table_privilege($1, $2, $3) as ok', [
            'authenticated',
            `public.${t}`,
            priv,
          ])
          expect(r[0].ok, `authenticated ${priv} on ${t}`).toBe(false)
        }
      }
    }))
})

describe('anon', () => {
  it('cannot read or write any table', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      for (const t of TABLES) {
        await rejects(
          c.asAnon((q) => q(`select * from public.${t}`)),
          /permission denied/,
        )
      }
      await rejects(
        c.asAnon((q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA['expense:Cà phê'],
            by: USER_A,
          }),
        ),
        /permission denied/,
      )
    }))

  it('cannot call the RPCs', () =>
    isolated(db, async (c) => {
      await rejects(
        c.asAnon((q) => q("select * from public.create_household('x')")),
        /permission denied/,
      )
      await rejects(
        c.asAnon((q) => q('select * from public.create_invite()')),
        /permission denied/,
      )
      await rejects(
        c.asAnon((q) => q("select public.accept_invite('abc')")),
        /permission denied/,
      )
    }))
})

describe('two households are fully isolated', () => {
  it('B sees none of A rows in any table', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const txId = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id: txId,
          household: w.hhA,
          category: w.catsA['expense:Cà phê'],
          by: USER_A,
        }),
      )
      await c.asUser(USER_A, (q) => q('select * from public.create_invite()'))
      await c.asUser(USER_A, (q) =>
        q(
          'insert into public.budgets (household_id, category_id, limit_vnd) values ($1, null, 1000)',
          [w.hhA],
        ),
      )
      await c.asUser(USER_A, (q) =>
        q(
          `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, frequency, start_on, created_by)
           values (gen_random_uuid(), $1, 'expense', 1000, $2, 'monthly', '2026-01-01', $3)`,
          [w.hhA, w.catsA['expense:Cà phê'], USER_A],
        ),
      )

      await c.asUser(USER_B, async (q) => {
        for (const t of ['transactions', 'budgets', 'recurring_rules', 'invites']) {
          expect(await q(`select 1 from public.${t} where household_id = $1`, [w.hhA]), t).toEqual(
            [],
          )
        }
        expect(await q('select 1 from public.categories where household_id = $1', [w.hhA])).toEqual(
          [],
        )
        expect(await q('select 1 from public.households where id = $1', [w.hhA])).toEqual([])
        expect(
          await q('select 1 from public.household_members where household_id = $1', [w.hhA]),
        ).toEqual([])
        expect(await q('select 1 from public.transactions where id = $1', [txId])).toEqual([])
        // and B does see their own household
        expect(await q('select 1 from public.households where id = $1', [w.hhB])).toHaveLength(1)
        expect(
          await q('select 1 from public.categories where household_id = $1', [w.hhB]),
        ).toHaveLength(19)
      })
    }))

  it('B cannot insert into A household, nor forge created_by', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      // A household id with B's own created_by
      await rejects(
        c.asUser(USER_B, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA['expense:Cà phê'],
            by: USER_B,
          }),
        ),
        /row-level security/,
      )
      // B's household but created_by = A
      await rejects(
        c.asUser(USER_B, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhB,
            category: w.catsB['expense:Cà phê'],
            by: USER_A,
          }),
        ),
        /row-level security/,
      )
      // other data tables
      await rejects(
        c.asUser(USER_B, (q) =>
          q(
            `insert into public.categories (household_id, kind, name, icon, color) values ($1, 'expense', 'x', 'dots', 1)`,
            [w.hhA],
          ),
        ),
        /row-level security/,
      )
      await rejects(
        c.asUser(USER_B, (q) =>
          q(
            'insert into public.budgets (household_id, category_id, limit_vnd) values ($1, null, 5)',
            [w.hhA],
          ),
        ),
        /row-level security/,
      )
      await rejects(
        c.asUser(USER_B, (q) =>
          q(
            `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, frequency, start_on, created_by)
             values (gen_random_uuid(), $1, 'expense', 1, $2, 'weekly', '2026-01-01', $3)`,
            [w.hhA, w.catsA['expense:Cà phê'], USER_B],
          ),
        ),
        /row-level security/,
      )
      expect(await c.admin('select 1 from public.transactions')).toEqual([])
    }))

  it('A cannot forge created_by = B inside their own household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA['expense:Cà phê'],
            by: USER_B,
          }),
        ),
        /row-level security/,
      )
    }))

  it('B cannot update or soft-delete A rows (0 rows affected, data unchanged)', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: w.hhA,
          category: w.catsA['expense:Cà phê'],
          by: USER_A,
          note: 'orig',
        }),
      )
      await c.asUser(USER_B, async (q) => {
        expect(
          await q("update public.transactions set note = 'hacked' where id = $1 returning id", [
            id,
          ]),
        ).toEqual([])
        expect(
          await q('update public.transactions set deleted_at = now() where id = $1 returning id', [
            id,
          ]),
        ).toEqual([])
        expect(
          await q("update public.categories set name = 'x' where household_id = $1 returning id", [
            w.hhA,
          ]),
        ).toEqual([])
      })
      const [row] = await c.admin(
        'select note, deleted_at from public.transactions where id = $1',
        [id],
      )
      expect(row).toEqual({ note: 'orig', deleted_at: null })
    }))

  it('nobody can move a row into another household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: w.hhA,
          category: w.catsA['expense:Cà phê'],
          by: USER_A,
        }),
      )
      // A tries to push their row into B's household; B tries to pull it into B's household
      await rejects(
        c.asUser(USER_A, (q) =>
          q('update public.transactions set household_id = $2 where id = $1', [id, w.hhB]),
        ),
        /row-level security|immutable/,
      )
      expect(
        await c.asUser(USER_B, (q) =>
          q('update public.transactions set household_id = $2 where id = $1 returning id', [
            id,
            w.hhB,
          ]),
        ),
      ).toEqual([])
      // the trigger holds even when a policy would let it through (superuser/service path)
      await rejects(
        c.admin('update public.transactions set household_id = $2 where id = $1', [id, w.hhB]),
        /immutable/,
      )
      await rejects(
        c.admin('update public.categories set household_id = $2 where household_id = $1', [
          w.hhA,
          w.hhB,
        ]),
        /immutable|foreign key/,
      )
      await c.admin('insert into public.budgets (household_id, limit_vnd) values ($1, 10)', [w.hhA])
      await rejects(c.admin('update public.budgets set household_id = $1', [w.hhB]), /immutable/)
      const [row] = await c.admin('select household_id from public.transactions where id = $1', [
        id,
      ])
      expect(row.household_id).toBe(w.hhA)
    }))

  it('created_by cannot be changed after insert', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: w.hhA,
          category: w.catsA['expense:Cà phê'],
          by: USER_A,
        }),
      )
      await rejects(
        c.asUser(USER_A, (q) =>
          q('update public.transactions set created_by = $2 where id = $1', [id, USER_B]),
        ),
        /immutable/,
      )
    }))

  it('a transaction cannot use a category from another household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsB['expense:Cà phê'],
            by: USER_A,
          }),
        ),
        /foreign key/,
      )
    }))

  it('hard DELETE and TRUNCATE are denied to authenticated users', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: w.hhA,
          category: w.catsA['expense:Cà phê'],
          by: USER_A,
        }),
      )
      await rejects(
        c.asUser(USER_A, (q) => q('delete from public.transactions where id = $1', [id])),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('truncate public.transactions')),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('delete from public.categories')),
        /permission denied/,
      )
      expect(await c.admin('select 1 from public.transactions where id = $1', [id])).toHaveLength(1)
    }))

  it('households, members and invites cannot be written directly', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(
        c.asUser(USER_A, (q) =>
          q("insert into public.households (name, created_by) values ('x', $1)", [USER_A]),
        ),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_C, (q) =>
          q('insert into public.household_members (household_id, user_id) values ($1, $2)', [
            w.hhA,
            USER_C,
          ]),
        ),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) =>
          q(
            "insert into public.invites (household_id, code_hash, created_by, expires_at) values ($1, 'x', $2, now())",
            [w.hhA, USER_A],
          ),
        ),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q("update public.households set name = 'x'")),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('delete from public.household_members')),
        /permission denied/,
      )
    }))

  it('invite code hashes are not readable by members', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await c.asUser(USER_A, (q) => q('select * from public.create_invite()'))
      await rejects(
        c.asUser(USER_A, (q) => q('select code_hash from public.invites')),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('select * from public.invites')),
        /permission denied/,
      )
      const rows = await c.asUser(USER_A, (q) =>
        q('select id, household_id, expires_at, used_at from public.invites'),
      )
      expect(rows).toHaveLength(1)
      expect(rows[0].household_id).toBe(w.hhA)
    }))
})

describe('members of one household share its data', () => {
  it('both spouses read and edit each other rows; soft-deleted rows stay visible with deleted_at', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      const hh = String(
        (await c.asUser(USER_A, (q) => q("select id from public.create_household('Nha')")))[0].id,
      )
      const code = String(
        (await c.asUser(USER_A, (q) => q('select code from public.create_invite()')))[0].code,
      )
      await c.asUser(USER_B, (q) => q('select public.accept_invite($1)', [code]))
      const cat = String(
        (await c.admin("select id from public.categories where name = 'Cà phê'"))[0].id,
      )

      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: hh,
          category: cat,
          by: USER_A,
          note: 'sáng',
        }),
      )
      expect(
        await c.asUser(USER_B, (q) =>
          q('select note from public.transactions where id = $1', [id]),
        ),
      ).toEqual([{ note: 'sáng' }])
      // B edits it, then soft-deletes it
      await c.asUser(USER_B, (q) =>
        q("update public.transactions set note = 'đã sửa' where id = $1", [id]),
      )
      await c.asUser(USER_B, (q) =>
        q('update public.transactions set deleted_at = now() where id = $1', [id]),
      )
      const [seen] = await c.asUser(USER_A, (q) =>
        q('select note, deleted_at, created_by from public.transactions where id = $1', [id]),
      )
      expect(seen.note).toBe('đã sửa')
      expect(seen.deleted_at).not.toBeNull()
      expect(seen.created_by).toBe(USER_A)
    }))

  it('updated_at is set by the server, ignores client values and moves forward', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        q(
          `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, updated_at)
           values ($1, $2, 'expense', 1000, $3, '2026-12-09', $4, '2000-01-01')`,
          [id, w.hhA, w.catsA['expense:Cà phê'], USER_A],
        ),
      )
      const [r1] = await c.admin('select updated_at from public.transactions where id = $1', [id])
      expect(new Date(String(r1.updated_at)).getUTCFullYear()).toBeGreaterThan(2020)
      await c.asUser(USER_A, (q) =>
        q("update public.transactions set note = 'x', updated_at = '2000-01-01' where id = $1", [
          id,
        ]),
      )
      const [r2] = await c.admin(
        'select updated_at > $2::timestamptz as later, updated_at > $3::timestamptz as recent from public.transactions where id = $1',
        [id, r1.updated_at, '2020-01-01'],
      )
      expect(r2).toEqual({ later: true, recent: true })
    }))
})

describe('profiles', () => {
  it('is created on signup, readable by co-members only, updatable only by its owner', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com', 'Minh')
      await signUp(c, USER_B, 'b@example.com', 'Lan')
      await signUp(c, USER_C, 'c@example.com')
      expect(await c.admin('select id, display_name from public.profiles order by id')).toEqual([
        { id: USER_A, display_name: 'Minh' },
        { id: USER_B, display_name: 'Lan' },
        { id: USER_C, display_name: 'c' }, // falls back to the e-mail local part
      ])

      // strangers cannot see each other
      expect(await c.asUser(USER_A, (q) => q('select id from public.profiles'))).toEqual([
        { id: USER_A },
      ])

      // after A and B share a household they see each other, but not C
      await c.asUser(USER_A, (q) => q("select id from public.create_household('Nha')"))
      const code = String(
        (await c.asUser(USER_A, (q) => q('select code from public.create_invite()')))[0].code,
      )
      await c.asUser(USER_B, (q) => q('select public.accept_invite($1)', [code]))
      const seenByB = await c.asUser(USER_B, (q) => q('select id from public.profiles order by id'))
      expect(seenByB).toEqual([{ id: USER_A }, { id: USER_B }])

      // own update works, including the theme
      await c.asUser(USER_A, (q) =>
        q(
          `update public.profiles set display_name = 'Minh Mới', theme = '{"preset":"xanh","scheme":"dark"}' where id = $1`,
          [USER_A],
        ),
      )
      // co-member and stranger updates affect nothing
      expect(
        await c.asUser(USER_B, (q) =>
          q("update public.profiles set display_name = 'hax' where id = $1 returning id", [USER_A]),
        ),
      ).toEqual([])
      expect(
        await c.asUser(USER_C, (q) =>
          q("update public.profiles set display_name = 'hax' where id = $1 returning id", [USER_A]),
        ),
      ).toEqual([])
      const [a] = await c.admin('select display_name, theme from public.profiles where id = $1', [
        USER_A,
      ])
      expect(a.display_name).toBe('Minh Mới')
      expect(a.theme).toEqual({ preset: 'xanh', scheme: 'dark' })

      // cannot rewrite the id, insert or delete profiles from the API
      await rejects(
        c.asUser(USER_A, (q) =>
          q('update public.profiles set id = $1 where id = $2', [USER_C, USER_A]),
        ),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_C, (q) =>
          q("insert into public.profiles (id) values ('00000000-0000-4000-8000-0000000000ff')"),
        ),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('delete from public.profiles')),
        /permission denied/,
      )
      // theme must stay a small JSON object
      await rejects(
        c.asUser(USER_A, (q) =>
          q("update public.profiles set theme = '[1]' where id = $1", [USER_A]),
        ),
        /check constraint/,
      )
    }))
})
