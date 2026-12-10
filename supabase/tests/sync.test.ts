import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Ctx,
  createDb,
  insertTx,
  isolated,
  newId,
  rejects,
  signUp,
  USER_A,
  USER_B,
} from './harness'

let db: PGlite
beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

/** A and B share one household. */
async function couple(c: Ctx) {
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
  return { hh, cat }
}

// Pins what docs/DATABASE.md says in "Notes for the sync client > Push".
describe('push semantics (documented in DATABASE.md)', () => {
  const upsertSql = `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, note, created_by)
     values ($1, $2, 'expense', 1000, $3, '2026-12-09', 'edited', $4)
     on conflict (id) do update set household_id = excluded.household_id, kind = excluded.kind,
       amount_vnd = excluded.amount_vnd, category_id = excluded.category_id, occurred_on = excluded.occurred_on,
       note = excluded.note, created_by = excluded.created_by`

  it('an existing row of the spouse must be pushed with UPDATE; a PostgREST-style upsert fails', () =>
    isolated(db, async (c) => {
      const { hh, cat } = await couple(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) => insertTx(q, { id, household: hh, category: cat, by: USER_A }))
      // B upserts A's row keeping created_by = A: the INSERT WITH CHECK fails first
      await rejects(
        c.asUser(USER_B, (q) => q(upsertSql, [id, hh, cat, USER_A])),
        /row-level security/,
      )
      // B upserts with created_by = B: passes the insert check, then created_by would change
      await rejects(
        c.asUser(USER_B, (q) => q(upsertSql, [id, hh, cat, USER_B])),
        /immutable/,
      )
      // the right way: a plain UPDATE without created_by
      await c.asUser(USER_B, (q) =>
        q("update public.transactions set note = 'edited' where id = $1", [id]),
      )
      expect(
        await c.admin('select note, created_by from public.transactions where id = $1', [id]),
      ).toEqual([{ note: 'edited', created_by: USER_A }])
    }))

  it('the author can upsert their own row, and insert ... on conflict do nothing is safe', () =>
    isolated(db, async (c) => {
      const { hh, cat } = await couple(c)
      const id = await newId(c)
      await c.asUser(USER_A, (q) => insertTx(q, { id, household: hh, category: cat, by: USER_A }))
      await c.asUser(USER_A, (q) => q(upsertSql, [id, hh, cat, USER_A]))
      expect(await c.admin('select note from public.transactions where id = $1', [id])).toEqual([
        { note: 'edited' },
      ])
      const again = await c.asUser(USER_A, (q) =>
        q(
          `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by)
           values ($1, $2, 'expense', 5, $3, '2026-12-09', $4) on conflict (id) do nothing returning id`,
          [id, hh, cat, USER_A],
        ),
      )
      expect(again).toEqual([])
    }))

  // Both phones derive the same id for one occurrence, so the second insert clashes on the primary
  // key as well as on (rule, date). Naming (rule, date) as the arbiter must still do nothing.
  it('the spouse inserting the same occurrence, same id, does nothing', () =>
    isolated(db, async (c) => {
      const { hh, cat } = await couple(c)
      const rule = await newId(c)
      await c.asUser(USER_A, (q) =>
        q(
          `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, frequency, start_on, created_by)
           values ($1, $2, 'expense', 1000, $3, 'monthly', '2026-01-01', $4)`,
          [rule, hh, cat, USER_A],
        ),
      )
      const id = await newId(c)
      const sql = `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id, recurring_date)
         values ($1, $2, 'expense', 1000, $3, '2026-12-01', $4, $5, '2026-12-01')
         on conflict (recurring_rule_id, recurring_date) do nothing returning id`
      expect(await c.asUser(USER_A, (q) => q(sql, [id, hh, cat, USER_A, rule]))).toHaveLength(1)
      expect(await c.asUser(USER_B, (q) => q(sql, [id, hh, cat, USER_B, rule]))).toEqual([])
    }))

  it('recurring_rule_id and recurring_date cannot change after insert', () =>
    isolated(db, async (c) => {
      const { hh, cat } = await couple(c)
      const rule = await newId(c)
      await c.asUser(USER_A, (q) =>
        q(
          `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, frequency, start_on, created_by)
           values ($1, $2, 'expense', 1000, $3, 'monthly', '2026-01-01', $4)`,
          [rule, hh, cat, USER_A],
        ),
      )
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        q(
          `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id, recurring_date)
           values ($1, $2, 'expense', 1000, $3, '2026-12-01', $4, $5, '2026-12-01')`,
          [id, hh, cat, USER_A, rule],
        ),
      )
      await rejects(
        c.asUser(USER_A, (q) =>
          q("update public.transactions set recurring_date = '2026-12-02' where id = $1", [id]),
        ),
        /immutable/,
      )
      await rejects(
        c.asUser(USER_A, (q) =>
          q(
            'update public.transactions set recurring_rule_id = null, recurring_date = null where id = $1',
            [id],
          ),
        ),
        /immutable/,
      )
    }))
})

describe('invite lock order', () => {
  it('accept_invite locks the household before the invite (same order as create_invite)', () =>
    isolated(db, async (c) => {
      const [{ def }] = await c.admin(
        "select pg_get_functiondef('public.accept_invite(text)'::regprocedure) as def",
      )
      const src = String(def)
      const household = src.indexOf('from public.households where id = inv.household_id for update')
      const invite = src.indexOf('from public.invites i where i.id = inv.id for update')
      expect(household).toBeGreaterThan(-1)
      expect(invite).toBeGreaterThan(household)
      // the first invite read (by hash) takes no lock
      const firstRead = src.slice(src.indexOf('code_hash'), household)
      expect(firstRead).not.toMatch(/for update/)
    }))
  // Real concurrency (two sessions racing, deadlocks, double accept) cannot be exercised: PGlite is a
  // single connection. The lock order is pinned by the source check above, nothing more.
})

describe('manual smoke test from DATABASE.md', () => {
  it('the exact SQL block in the doc runs end to end', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      const doc = readFileSync(new URL('../../docs/DATABASE.md', import.meta.url), 'utf8')
        .split(String.fromCharCode(13))
        .join('')
      const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1])
      const block = blocks.find((b) => /^\s*do \$\$/m.test(b))
      expect(block, 'smoke test block not found in docs/DATABASE.md').toBeDefined()
      const sql = String(block).replace('<USER-A-UUID>', USER_A).replace('<USER-B-UUID>', USER_B)
      // success is signalled by the deliberate final error, which also rolls everything back
      await rejects(c.admin(sql), /SMOKE TEST PASSED/)
      expect(await c.admin('select 1 from public.households')).toEqual([])
    }))
})
