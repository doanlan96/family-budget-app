import { compareTimestamps } from '@/data/timestamps'
import type { Category, Kind, Transaction, Uuid } from '@/data/types'

/**
 * Visible categories of `kind`, most recently used first (by the newest transaction that used
 * them), then the rest in their own order. Only the loaded month is known to the store, so
 * "recent" means recent within it; categories never used there keep their `sortOrder`.
 */
export function orderByRecent(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  kind: Kind,
): Category[] {
  const visible = categories.filter((c) => c.kind === kind && !c.hidden && c.deletedAt === null)
  const lastUsed = new Map<Uuid, string>()
  for (const row of transactions) {
    if (row.kind !== kind || row.deletedAt !== null) continue
    const seen = lastUsed.get(row.categoryId)
    if (seen === undefined || compareTimestamps(row.createdAt, seen) > 0) {
      lastUsed.set(row.categoryId, row.createdAt)
    }
  }
  const used = visible
    .filter((c) => lastUsed.has(c.id))
    .sort((a, b) => compareTimestamps(lastUsed.get(b.id) ?? '', lastUsed.get(a.id) ?? ''))
  const unused = visible.filter((c) => !lastUsed.has(c.id))
  return [...used, ...unused]
}
