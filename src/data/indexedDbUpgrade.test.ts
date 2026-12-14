/** Phones already hold a version 1 database: it must survive the upgrade untouched. */
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import { createFakeClock, createIdSequence, makeGoal } from '../test/ledgerFixtures'
import { DB_VERSION, IndexedDbRepository } from './indexedDbRepository'

const STAMP = '2026-12-01T00:00:00.000Z'
const META = { cursor: STAMP, seeded: '1' }

const CATEGORY = {
  id: 'cat-1',
  kind: 'expense',
  name: 'Ăn uống',
  icon: 'utensils',
  color: 1,
  sortOrder: 1,
  hidden: false,
  updatedAt: STAMP,
  deletedAt: null,
}

const TRANSACTION = {
  id: 'tx-1',
  kind: 'expense',
  amountVnd: 45_000,
  categoryId: 'cat-1',
  occurredOn: '2026-12-01',
  note: 'Phở',
  createdBy: null,
  createdAt: STAMP,
  recurringRuleId: 'rule-1',
  recurringDate: '2026-12-01',
  updatedAt: STAMP,
  deletedAt: null,
}

/** The schema exactly as version 1 of the app created it. */
async function createV1(name: string): Promise<void> {
  const db = await openDB(name, 1, {
    upgrade(next, _oldVersion, _newVersion, tx) {
      for (const table of ['categories', 'transactions', 'budgets', 'recurring_rules']) {
        const store = next.createObjectStore(table, { keyPath: 'id' })
        store.createIndex('updatedAt', 'updatedAt')
        store.createIndex('_dirty', '_dirty')
      }
      tx.objectStore('transactions').createIndex('occurredOn', 'occurredOn')
      tx.objectStore('transactions').createIndex('rule_date', ['recurringRuleId', 'recurringDate'])
      next.createObjectStore('meta')
    },
  })
  await db.put('categories', { ...CATEGORY, _dirty: 0 })
  await db.put('transactions', { ...TRANSACTION, _dirty: 1 })
  await db.put('meta', META.cursor, 'cursor:transactions')
  await db.put('meta', META.seeded, 'seeded')
  db.close()
}

describe('IndexedDB upgrade from version 1', () => {
  it('keeps every v1 row, flag and cursor and adds the savings stores', async () => {
    await createV1('upgrade-v1')
    const repo = await IndexedDbRepository.open({
      dbName: 'upgrade-v1',
      clock: createFakeClock().clock,
      newId: createIdSequence(),
      isBroadcastEnabled: false,
    })

    expect(await repo.listCategories()).toEqual([CATEGORY])
    expect(await repo.listTransactions({ from: '2026-12-01', to: '2026-12-31' })).toEqual([
      TRANSACTION,
    ])
    expect((await repo.pendingChanges()).map((c) => c.row.id)).toEqual(['tx-1'])
    expect(await repo.getCursor('transactions')).toBe(META.cursor)
    expect(await repo.getCursor('savings_goals')).toBeNull()
    expect(await repo.seedDefaultCategories([])).toBe(false)
    await repo.createSavingsGoal(makeGoal())
    expect(await repo.listSavingsGoals()).toHaveLength(1)
    expect(await repo.listSavingsEntries()).toEqual([])
    repo.close()

    const raw = await openDB('upgrade-v1')
    expect(raw.version).toBe(DB_VERSION)
    for (const name of ['savings_goals', 'savings_entries']) {
      const store = raw.transaction(name).objectStore(name)
      expect([...store.indexNames].sort()).toEqual(['_dirty', 'updatedAt'])
    }
    raw.close()
  })
})
