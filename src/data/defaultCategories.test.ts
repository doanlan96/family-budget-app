import { describe, expect, it } from 'vitest'
import { createIdSequence } from '../test/ledgerFixtures'
import { buildDefaultCategories, DEFAULT_CATEGORY_SEEDS } from './defaultCategories'
import { newUuid } from './ids'
import { MemoryRepository } from './memoryRepository'

describe('default categories', () => {
  const rows = buildDefaultCategories(createIdSequence())

  it('has 14 expense (13 visible + hidden Du lịch) and 5 income categories', () => {
    const expense = rows.filter((r) => r.kind === 'expense')
    expect(expense).toHaveLength(14)
    expect(expense.filter((r) => !r.hidden)).toHaveLength(13)
    expect(rows.filter((r) => r.hidden).map((r) => r.name)).toEqual(['Du lịch'])
    expect(rows.filter((r) => r.kind === 'income').map((r) => r.name)).toEqual([
      'Lương',
      'Thưởng',
      'Bán hàng',
      'Lãi tiết kiệm',
      'Thu khác',
    ])
  })

  it('matches the prototype: first rows and 1-based sort order per kind', () => {
    expect(rows[0]).toMatchObject({ name: 'Ăn uống', icon: 'utensils', color: 1, sortOrder: 1 })
    expect(rows[13]).toMatchObject({ name: 'Khác', icon: 'dots', color: 10, sortOrder: 14 })
    expect(rows[14]).toMatchObject({ name: 'Lương', icon: 'wallet', color: 6, sortOrder: 1 })
    expect(rows[18]).toMatchObject({ name: 'Thu khác', sortOrder: 5 })
  })

  it('uses colour slots 1..10 and unique names per kind', () => {
    for (const seed of DEFAULT_CATEGORY_SEEDS) {
      expect(seed.color).toBeGreaterThanOrEqual(1)
      expect(seed.color).toBeLessThanOrEqual(10)
    }
    expect(new Set(rows.map((r) => `${r.kind}:${r.name}`)).size).toBe(rows.length)
  })

  it('gives every call fresh ids and the repository accepts all rows', async () => {
    const again = buildDefaultCategories()
    expect(new Set([...again.map((r) => r.id)]).size).toBe(19)
    const repo = new MemoryRepository()
    expect(await repo.seedDefaultCategories(again)).toBe(true)
    expect(await repo.listCategories()).toHaveLength(19)
  })
})

describe('newUuid', () => {
  it('returns v4 uuids', () => {
    expect(newUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })

  it('falls back without crypto.randomUUID (and without crypto at all)', async () => {
    const { vi } = await import('vitest')
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(255) })
    expect(newUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    vi.stubGlobal('crypto', undefined)
    expect(newUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    vi.unstubAllGlobals()
  })
})
