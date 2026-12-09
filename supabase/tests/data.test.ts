import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createDb,
  insertTx,
  isolated,
  newId,
  rejects,
  twoHouseholds,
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

const cafe = 'expense:Cà phê'

describe('transactions', () => {
  it('amount must be > 0 and fit bigint; note is limited to 200 chars', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const ins = (o: {
        amount?: number | string
        note?: string
        kind?: string
        category?: string
      }) =>
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: o.category ?? w.catsA[cafe],
            by: USER_A,
            ...o,
          }),
        )
      await rejects(ins({ amount: 0 }), /check constraint/)
      await rejects(ins({ amount: -5 }), /check constraint/)
      await rejects(ins({ note: 'x'.repeat(201) }), /check constraint/)
      await ins({ amount: 1, note: 'x'.repeat(200) })
      await ins({ amount: '9000000000000' }) // 9 nghìn tỷ, beyond int32
      const [r] = await c.admin('select max(amount_vnd)::text as m from public.transactions')
      expect(r.m).toBe('9000000000000')
      // no decimals: the column is bigint
      await rejects(ins({ amount: '1000.5' }), /invalid input syntax|integer/)
    }))

  it('kind must match the category kind', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA['income:Lương'],
            by: USER_A,
            kind: 'expense',
          }),
        ),
        /foreign key/,
      )
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id: crypto.randomUUID(),
          household: w.hhA,
          category: w.catsA['income:Lương'],
          by: USER_A,
          kind: 'income',
        }),
      )
    }))

  it('rejects an unknown kind and a duplicate client id', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA[cafe],
            by: USER_A,
            kind: 'transfer',
          }),
        ),
        /check constraint/,
      )
      const id = await newId(c)
      await c.asUser(USER_A, (q) =>
        insertTx(q, {
          id,
          household: w.hhA,
          category: w.catsA[cafe],
          by: USER_A,
        }),
      )
      await rejects(
        c.asUser(USER_A, (q) =>
          insertTx(q, {
            id,
            household: w.hhA,
            category: w.catsA[cafe],
            by: USER_A,
          }),
        ),
        /duplicate key/,
      )
    }))
})

describe('recurring', () => {
  const rule = async (
    c: Parameters<Parameters<typeof isolated>[1]>[0],
    hh: string,
    cat: string,
    uid: string,
    id: string,
  ) =>
    c.asUser(uid, (q) =>
      q(
        `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, note, frequency, start_on, created_by)
         values ($1, $2, 'expense', 8500000, $3, 'Tiền nhà', 'monthly', '2026-01-01', $4)`,
        [id, hh, cat, uid],
      ),
    )

  it('(rule, date) is unique and insert ... on conflict do nothing is idempotent', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const ruleId = await newId(c)
      await rule(c, w.hhA, w.catsA['expense:Nhà cửa'], USER_A, ruleId)
      const gen = (id: string, date = '2026-12-01') =>
        c.asUser(USER_A, (q) =>
          q(
            `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id, recurring_date)
             values ($1, $2, 'expense', 8500000, $3, $4, $5, $6, $4)
             on conflict (recurring_rule_id, recurring_date) do nothing
             returning id`,
            [id, w.hhA, w.catsA['expense:Nhà cửa'], date, USER_A, ruleId],
          ),
        )
      expect(await gen(await newId(c))).toHaveLength(1)
      // the second phone generates the same occurrence with a different client id: silently skipped
      expect(await gen(await newId(c))).toHaveLength(0)
      expect(await c.admin('select count(*)::int as n from public.transactions')).toEqual([
        { n: 1 },
      ])
      // a different date is a different occurrence
      expect(await gen(await newId(c), '2026-11-01')).toHaveLength(1)
      // without ON CONFLICT the duplicate is an error
      await rejects(
        c.asUser(USER_A, (q) =>
          q(
            `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id, recurring_date)
             values (gen_random_uuid(), $1, 'expense', 1, $2, '2026-12-01', $3, $4, '2026-12-01')`,
            [w.hhA, w.catsA['expense:Nhà cửa'], USER_A, ruleId],
          ),
        ),
        /duplicate key/,
      )
      // a soft-deleted occurrence still blocks regeneration (the deletion sticks)
      await c.admin(
        "update public.transactions set deleted_at = now() where recurring_date = '2026-12-01'",
      )
      expect(await gen(await newId(c))).toHaveLength(0)
    }))

  it('plain transactions (both columns null) are not constrained by the unique index', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      for (let i = 0; i < 3; i++) {
        await c.asUser(USER_A, (q) =>
          insertTx(q, {
            id: crypto.randomUUID(),
            household: w.hhA,
            category: w.catsA[cafe],
            by: USER_A,
          }),
        )
      }
      expect(await c.admin('select count(*)::int as n from public.transactions')).toEqual([
        { n: 3 },
      ])
    }))

  it('rule id and date must be set together; the rule must be in the same household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const ruleA = await newId(c)
      await rule(c, w.hhA, w.catsA['expense:Nhà cửa'], USER_A, ruleA)
      await rejects(
        c.asUser(USER_A, (q) =>
          q(
            `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id)
             values (gen_random_uuid(), $1, 'expense', 1, $2, '2026-12-01', $3, $4)`,
            [w.hhA, w.catsA['expense:Nhà cửa'], USER_A, ruleA],
          ),
        ),
        /check constraint/,
      )
      // B points a transaction of their household at A's rule
      await rejects(
        c.asUser(USER_B, (q) =>
          q(
            `insert into public.transactions (id, household_id, kind, amount_vnd, category_id, occurred_on, created_by, recurring_rule_id, recurring_date)
             values (gen_random_uuid(), $1, 'expense', 1, $2, '2026-12-01', $3, $4, '2026-12-01')`,
            [w.hhB, w.catsB['expense:Nhà cửa'], USER_B, ruleA],
          ),
        ),
        /foreign key/,
      )
    }))

  it('rule constraints: amount > 0, frequency, end_on, category household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const base = (over: Record<string, string | number>) => {
        const v = {
          amount: 1000,
          freq: 'monthly',
          start: '2026-01-01',
          end: null as string | null,
          cat: w.catsA[cafe],
          ...over,
        }
        return c.asUser(USER_A, (q) =>
          q(
            `insert into public.recurring_rules (id, household_id, kind, amount_vnd, category_id, frequency, start_on, end_on, created_by)
             values (gen_random_uuid(), $1, 'expense', $2, $3, $4, $5, $6, $7)`,
            [w.hhA, v.amount, v.cat, v.freq, v.start, v.end, USER_A],
          ),
        )
      }
      await base({})
      await base({ freq: 'weekly', end: '2026-12-31' })
      await rejects(base({ amount: 0 }), /check constraint/)
      await rejects(base({ freq: 'daily' }), /check constraint/)
      await rejects(base({ end: '2025-12-31' }), /check constraint/)
      await rejects(base({ cat: w.catsB[cafe] }), /foreign key/)
    }))
})

describe('budgets', () => {
  const add = (
    c: Parameters<Parameters<typeof isolated>[1]>[0],
    uid: string,
    hh: string,
    cat: string | null,
    limit = 1000000,
  ) =>
    c.asUser(uid, (q) =>
      q(
        'insert into public.budgets (household_id, category_id, limit_vnd) values ($1, $2, $3) returning id',
        [hh, cat, limit],
      ),
    )

  it('one live budget per category, one live total per household (NULL handled)', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await add(c, USER_A, w.hhA, w.catsA[cafe])
      await rejects(add(c, USER_A, w.hhA, w.catsA[cafe], 5), /duplicate key/)
      await add(c, USER_A, w.hhA, w.catsA['expense:Đi chợ']) // another category is fine
      await add(c, USER_A, w.hhA, null) // the total
      await rejects(add(c, USER_A, w.hhA, null, 5), /duplicate key/)
      // the other household has its own total and its own cafe budget
      await add(c, USER_B, w.hhB, null)
      await add(c, USER_B, w.hhB, w.catsB[cafe])
    }))

  it('after a soft delete the slot is free again; the deleted row stays visible', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const [b] = await add(c, USER_A, w.hhA, null)
      await add(c, USER_A, w.hhA, w.catsA[cafe])
      await c.asUser(USER_A, (q) =>
        q('update public.budgets set deleted_at = now() where id = $1', [b.id]),
      )
      await add(c, USER_A, w.hhA, null, 2000000)
      const rows = await c.asUser(USER_A, (q) =>
        q(
          'select limit_vnd::int as l, deleted_at is not null as gone from public.budgets where category_id is null order by l',
        ),
      )
      expect(rows).toEqual([
        { l: 1000000, gone: true },
        { l: 2000000, gone: false },
      ])
    }))

  it('limit must be > 0 and the category must belong to the household', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      await rejects(add(c, USER_A, w.hhA, null, 0), /check constraint/)
      await rejects(add(c, USER_A, w.hhA, w.catsB[cafe]), /foreign key/)
    }))
})

describe('categories', () => {
  it('validates colour slot, kind and name; kind is immutable; soft delete keeps the row', () =>
    isolated(db, async (c) => {
      const w = await twoHouseholds(c)
      const ins = (kind: string, name: string, color: number) =>
        c.asUser(USER_A, (q) =>
          q(
            'insert into public.categories (household_id, kind, name, icon, color) values ($1, $2, $3, $4, $5)',
            [w.hhA, kind, name, 'dots', color],
          ),
        )
      await ins('expense', 'Thú cưng', 3)
      await rejects(ins('expense', 'x', 0), /check constraint/)
      await rejects(ins('expense', 'x', 11), /check constraint/)
      await rejects(ins('other', 'x', 1), /check constraint/)
      await rejects(ins('expense', '   ', 1), /check constraint/)
      await rejects(ins('expense', 'y'.repeat(41), 1), /check constraint/)
      await rejects(
        c.asUser(USER_A, (q) =>
          q("update public.categories set kind = 'income' where id = $1", [w.catsA[cafe]]),
        ),
        /immutable/,
      )
      await c.asUser(USER_A, (q) =>
        q('update public.categories set deleted_at = now(), hidden = true where id = $1', [
          w.catsA[cafe],
        ]),
      )
      expect(
        await c.asUser(USER_A, (q) =>
          q('select hidden, deleted_at is not null as gone from public.categories where id = $1', [
            w.catsA[cafe],
          ]),
        ),
      ).toEqual([{ hidden: true, gone: true }])
    }))
})
