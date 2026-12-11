import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Ctx, createDb, insertTx, isolated, newId, twoHouseholds, USER_A } from './harness'

let db: PGlite
beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

async function seed(c: Ctx) {
  const { hhA, catsA } = await twoHouseholds(c)
  const id = await newId(c)
  await c.asUser(USER_A, (q) =>
    insertTx(q, { id, household: hhA, category: catsA['expense:Cà phê'], by: USER_A }),
  )
  const edit = (set: string) =>
    c.asUser(USER_A, (q) => q(`update public.transactions set ${set} where id = $1`, [id]))
  const read = async () =>
    (
      await c.admin(
        'select note, deleted_at, updated_at::text as stamp from public.transactions where id = $1',
        [id],
      )
    )[0]
  return { edit, read }
}

describe('keep_newer_edit', () => {
  it('ignores an older edit but still moves updated_at so the stale phone pulls again', () =>
    isolated(db, async (c) => {
      const { edit, read } = await seed(c)
      await edit(`note = 'new', edited_at = clock_timestamp()`)
      const before = await read()
      await edit(`note = 'old', edited_at = clock_timestamp() - interval '1 day'`)
      const after = await read()
      expect(after.note).toBe('new')
      expect(after.stamp).not.toBe(before.stamp)
    }))

  it('always applies a delete, keeping the newer values', () =>
    isolated(db, async (c) => {
      const { edit, read } = await seed(c)
      await edit(`note = 'new', edited_at = clock_timestamp()`)
      await edit(
        `note = 'old', deleted_at = now(), edited_at = clock_timestamp() - interval '1 day'`,
      )
      const row = await read()
      expect(row.note).toBe('new')
      expect(row.deleted_at).not.toBeNull()
    }))

  it('does not let a clock in the future win for ever', () =>
    isolated(db, async (c) => {
      const { edit, read } = await seed(c)
      await edit(`note = 'fast clock', edited_at = clock_timestamp() + interval '1 year'`)
      await edit(`note = 'later', edited_at = clock_timestamp()`)
      expect((await read()).note).toBe('later')
    }))
})
