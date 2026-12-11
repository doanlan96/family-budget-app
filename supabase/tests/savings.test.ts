/** Savings tables (docs/SAVINGS.md): constraints, immutability, isolation, newer edit wins. */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Ctx,
  createDb,
  isolated,
  newId,
  type Query,
  type Row,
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

function insertGoal(
  q: Query,
  o: { id: string; household: string; name?: string; target?: number; color?: number },
): Promise<Row[]> {
  return q(
    `insert into public.savings_goals (id, household_id, name, icon, color, target_vnd)
     values ($1, $2, $3, 'gift', $4, $5) returning id`,
    [o.id, o.household, o.name ?? 'Du lịch', o.color ?? 1, o.target ?? 10_000_000],
  )
}

function insertEntry(
  q: Query,
  o: {
    id: string
    household: string
    by: string
    kind?: string
    goal?: string | null
    amount?: number
    note?: string
  },
): Promise<Row[]> {
  return q(
    `insert into public.savings_entries (id, household_id, kind, goal_id, amount_vnd, occurred_on, note, created_by)
     values ($1, $2, $3, $4, $5, '2026-12-09', $6, $7) returning id`,
    [o.id, o.household, o.kind ?? 'move', o.goal ?? null, o.amount ?? 500_000, o.note ?? '', o.by],
  )
}

/** Household A with one goal and one deposit into it. */
async function seed(c: Ctx) {
  const world = await twoHouseholds(c)
  const goal = await newId(c)
  const entry = await newId(c)
  await c.asUser(USER_A, (q) => insertGoal(q, { id: goal, household: world.hhA }))
  await c.asUser(USER_A, (q) =>
    insertEntry(q, { id: entry, household: world.hhA, by: USER_A, goal }),
  )
  return { ...world, goal, entry }
}

describe('savings constraints', () => {
  it('checks the goal fields', () =>
    isolated(db, async (c) => {
      const { hhA } = await twoHouseholds(c)
      const bad = [{ name: '   ' }, { name: 'x'.repeat(41) }, { target: 0 }, { color: 11 }]
      for (const fields of bad) {
        const id = await newId(c)
        await rejects(
          c.asUser(USER_A, (q) => insertGoal(q, { id, household: hhA, ...fields })),
          /check constraint/,
        )
      }
    }))

  it('accepts an opening of zero or more without a goal', () =>
    isolated(db, async (c) => {
      const { hhA } = await twoHouseholds(c)
      for (const amount of [0, 5_000_000, 5_000_000]) {
        const id = await newId(c)
        await c.asUser(USER_A, (q) =>
          insertEntry(q, { id, household: hhA, by: USER_A, kind: 'opening', amount }),
        )
      }
      expect(await c.admin('select 1 from public.savings_entries')).toHaveLength(3)
    }))

  it('rejects a malformed entry', () =>
    isolated(db, async (c) => {
      const { hhA, goal } = await seed(c)
      const bad = [
        { kind: 'opening', goal, amount: 1 },
        { kind: 'opening', amount: -1 },
        { kind: 'move', goal: null },
        { kind: 'move', goal, amount: 0 },
        { kind: 'other', goal },
        { goal, note: 'x'.repeat(201) },
      ]
      for (const fields of bad) {
        const id = await newId(c)
        await rejects(
          c.asUser(USER_A, (q) => insertEntry(q, { id, household: hhA, by: USER_A, ...fields })),
          /check constraint/,
        )
      }
    }))

  it('refuses a move into the goal of another household', () =>
    isolated(db, async (c) => {
      const { hhB, goal } = await seed(c)
      const id = await newId(c)
      await rejects(
        c.asUser(USER_B, (q) => insertEntry(q, { id, household: hhB, by: USER_B, goal })),
        /foreign key/,
      )
    }))

  it('keeps household, author, kind and goal immutable', () =>
    isolated(db, async (c) => {
      const { hhA, hhB, goal, entry } = await seed(c)
      const other = await newId(c)
      await c.asUser(USER_A, (q) => insertGoal(q, { id: other, household: hhA }))
      const changes: [string, string, string][] = [
        ['savings_entries', `created_by = '${USER_B}'`, entry],
        ['savings_entries', `kind = 'opening'`, entry],
        ['savings_entries', `goal_id = '${other}'`, entry],
        ['savings_entries', `household_id = '${hhB}'`, entry],
        ['savings_goals', `household_id = '${hhB}'`, goal],
      ]
      for (const [table, set, id] of changes) {
        await rejects(
          c.admin(`update public.${table} set ${set} where id = $1`, [id]),
          /is immutable/,
        )
      }
    }))
})

describe('savings row level security', () => {
  it('hides a household from outsiders and from users without one', () =>
    isolated(db, async (c) => {
      await seed(c)
      await signUp(c, USER_C, 'c@example.com')
      for (const user of [USER_B, USER_C]) {
        for (const table of ['savings_goals', 'savings_entries']) {
          expect(await c.asUser(user, (q) => q(`select * from public.${table}`))).toEqual([])
          const updated = await c.asUser(user, (q) =>
            q(`update public.${table} set deleted_at = now() returning id`),
          )
          expect(updated).toEqual([])
        }
      }
    }))

  it('refuses inserts into another household or in the name of someone else', () =>
    isolated(db, async (c) => {
      const { hhA, goal } = await seed(c)
      const id = await newId(c)
      await rejects(
        c.asUser(USER_B, (q) => insertGoal(q, { id, household: hhA })),
        /row-level security/,
      )
      await rejects(
        c.asUser(USER_B, (q) => insertEntry(q, { id, household: hhA, by: USER_B, goal })),
        /row-level security/,
      )
      await rejects(
        c.asUser(USER_A, (q) => insertEntry(q, { id, household: hhA, by: USER_B, goal })),
        /row-level security/,
      )
    }))

  it('allows a soft delete but never a hard delete', () =>
    isolated(db, async (c) => {
      const { goal } = await seed(c)
      for (const table of ['savings_goals', 'savings_entries']) {
        await rejects(
          c.asUser(USER_A, (q) => q(`delete from public.${table}`)),
          /permission denied/,
        )
        await rejects(
          c.asAnon((q) => q(`select * from public.${table}`)),
          /permission denied/,
        )
      }
      const deleted = await c.asUser(USER_A, (q) =>
        q('update public.savings_goals set deleted_at = now() where id = $1 returning id', [goal]),
      )
      expect(deleted).toHaveLength(1)
    }))
})

describe('savings newer edit wins', () => {
  it('ignores an older edit, applies an older delete and moves updated_at', () =>
    isolated(db, async (c) => {
      const { goal, entry } = await seed(c)
      for (const [table, column, id] of [
        ['savings_goals', 'name', goal],
        ['savings_entries', 'note', entry],
      ]) {
        const edit = (set: string) =>
          c.asUser(USER_A, (q) => q(`update public.${table} set ${set} where id = $1`, [id]))
        const read = async () =>
          (
            await c.admin(
              `select ${column} as value, deleted_at, updated_at::text as stamp
               from public.${table} where id = $1`,
              [id],
            )
          )[0]
        await edit(`${column} = 'new', edited_at = clock_timestamp()`)
        const before = await read()
        await edit(`${column} = 'old', edited_at = clock_timestamp() - interval '1 day'`)
        const after = await read()
        expect(after?.value).toBe('new')
        expect(after?.stamp).not.toBe(before?.stamp)
        await edit(`deleted_at = now(), edited_at = clock_timestamp() - interval '1 day'`)
        expect((await read())?.deleted_at).not.toBeNull()
      }
    }))
})
