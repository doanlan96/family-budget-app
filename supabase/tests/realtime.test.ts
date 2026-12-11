import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, isolated } from './harness'

let db: PGlite

beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

describe('realtime publication', () => {
  it('publishes every table the app listens to, and nothing sensitive', async () => {
    await isolated(db, async (c) => {
      const rows = await c.admin(
        "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by tablename",
      )
      expect(rows.map((r) => r.tablename)).toEqual([
        'budgets',
        'categories',
        'household_members',
        'profiles',
        'recurring_rules',
        'savings_entries',
        'savings_goals',
        'transactions',
      ])
    })
  })
})
