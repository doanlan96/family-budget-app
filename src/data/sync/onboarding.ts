/**
 * First login with local data (docs/DATA-LAYER.md "First login"): runs once per (user, household)
 * on a device, before the engine pushes anything.
 *
 * 1. Read the household's categories from the server (the `create_household` RPC seeds 19).
 * 2. A local category matching a live server one by (kind, name) is replaced by it; its local
 *    transactions / budgets / rules are rewritten to the server id. Changes the user made to a
 *    default before logging in are carried over where the household has not made its own
 *    (`carryLocalChanges`).
 * 3. An unmatched local category is discarded only when the household already has categories and
 *    it is an untouched, unused default (the household renamed or deleted that one). Everything
 *    else is pushed as new.
 * 4. `createdBy: null` rows get the user's id.
 *
 * Idempotent and resumable: each step is safe to repeat, and the "done" marker is written last.
 * A crash anywhere just reruns the whole thing.
 */

import { buildDefaultCategories } from '../defaultCategories'
import { RemoteError, type RemotePort, type RemoteScope } from '../remote/types'
import type { LedgerStorage } from '../storage'
import type { Category, NewRow, RowOf, SyncBinding, TableName, Uuid } from '../types'

/** Which (user, household) this device's local data is bound to, and whether onboarding finished. */
export type Binding = SyncBinding

export interface BindingStore {
  read(): Binding | null | Promise<Binding | null>
  write(binding: Binding): void | Promise<void>
}

/** The production binding: kept with the data it describes, so both survive or vanish together. */
export function createStoreBinding(
  store: Pick<LedgerStorage, 'getBinding' | 'setBinding'>,
): BindingStore {
  return {
    read: () => store.getBinding(),
    write: (binding) => store.setBinding(binding),
  }
}

export function createMemoryBinding(initial: Binding | null = null): BindingStore {
  let current = initial
  return {
    read: () => current,
    write: (binding) => {
      current = binding
    },
  }
}

export interface OnboardingInput {
  store: LedgerStorage
  remote: RemotePort
  scope: RemoteScope
  binding: BindingStore
  pageSize?: number
}

const WIDE_RANGE = { from: '0000-01-01', to: '9999-12-31' }
const APPEARANCE_KEYS = ['icon', 'color', 'sortOrder', 'hidden'] as const

function nameKey(category: Pick<Category, 'kind' | 'name'>): string {
  return `${category.kind}|${category.name.trim().toLocaleLowerCase('vi')}`
}

async function fetchServerCategories({
  remote,
  scope,
  pageSize,
}: Pick<OnboardingInput, 'remote' | 'scope' | 'pageSize'>): Promise<Category[]> {
  const limit = pageSize ?? 500
  const all: Category[] = []
  let after: { updatedAt: string; id: Uuid } | null = null
  for (;;) {
    const page: RowOf['categories'][] = await remote.pullChanges(scope, 'categories', {
      since: null,
      after,
      limit,
    })
    const last = page[page.length - 1]
    if (!last) return all
    all.push(...page)
    after = { updatedAt: last.updatedAt, id: last.id }
    if (page.length < limit) return all
  }
}

/** Ids of categories some local row (even a deleted or unsynced one) still points at. */
async function referencedCategoryIds({
  store,
}: Pick<OnboardingInput, 'store'>): Promise<Set<Uuid>> {
  const ids = new Set<Uuid>()
  for (const tx of await store.listTransactions(WIDE_RANGE, { includeDeleted: true })) {
    ids.add(tx.categoryId)
  }
  for (const rule of await store.listRecurringRules({ includeDeleted: true })) {
    ids.add(rule.categoryId)
  }
  for (const budget of await store.listBudgets()) if (budget.categoryId) ids.add(budget.categoryId)
  // Deleted budgets are hidden from reads but still pushed while dirty.
  for (const change of await store.pendingChanges()) {
    if (change.table === 'budgets') {
      const { categoryId } = change.row as RowOf['budgets']
      if (categoryId) ids.add(categoryId)
    }
  }
  return ids
}

/** A default category nobody changed on this phone. */
function isUntouched(local: Category, seed: NewRow<Category> | undefined): boolean {
  if (!seed || local.deletedAt !== null || local.name !== seed.name) return false
  return APPEARANCE_KEYS.every((key) => local[key] === seed[key])
}

/** No entries, budgets or rules yet: nothing of the household can depend on a category. */
async function isHouseholdEmpty({ remote, scope }: OnboardingInput): Promise<boolean> {
  const tables: readonly TableName[] = ['transactions', 'budgets', 'recurring_rules']
  for (const table of tables) {
    const rows = await remote.pullChanges(scope, table, { since: null, after: null, limit: 1 })
    if (rows.length > 0) return false
  }
  return true
}

/**
 * Applies what the user did to a default before logging in to the household's category of the same
 * name. The household's own choices win: icon, colour and hidden are carried only while the server
 * still has the default value, the order only while no default was reordered there, and a delete
 * only when the server category is untouched and the household has no data at all.
 */
async function carryLocalChanges(
  input: OnboardingInput,
  change: {
    local: Category
    match: Category
    seed: NewRow<Category>
    isOrderDefault: boolean
    isReplaced: boolean
  },
): Promise<void> {
  const { local, match, seed, isOrderDefault, isReplaced } = change
  const { store } = input
  if (local.deletedAt !== null) {
    // `isReplaced`: a live local category carries the same name, so the delete was a swap.
    if (isReplaced || !isUntouched(match, seed) || !(await isHouseholdEmpty(input))) return
    await store.remove('categories', match.id)
    return
  }
  const patch: Partial<Pick<Category, (typeof APPEARANCE_KEYS)[number]>> = {}
  for (const key of APPEARANCE_KEYS) {
    const isHouseholdDefault = key === 'sortOrder' ? isOrderDefault : match[key] === seed[key]
    if (local[key] !== seed[key] && isHouseholdDefault) Object.assign(patch, { [key]: local[key] })
  }
  if (Object.keys(patch).length === 0) return
  const live = await store.listCategories()
  if (live.some((c) => c.id === match.id)) await store.updateCategory(match.id, patch)
}

async function mergeCategories(input: OnboardingInput): Promise<void> {
  const { store } = input
  const server = await fetchServerCategories(input)
  const serverIds = new Set(server.map((c) => c.id))
  const liveByName = new Map<string, Category>()
  for (const category of [...server].sort(
    (a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1),
  )) {
    if (category.deletedAt === null && !liveByName.has(nameKey(category))) {
      liveByName.set(nameKey(category), category)
    }
  }
  const seeds = new Map(buildDefaultCategories(() => '').map((seed) => [nameKey(seed), seed]))
  const isOrderDefault = [...liveByName].every(
    ([key, category]) => category.sortOrder === (seeds.get(key)?.sortOrder ?? category.sortOrder),
  )
  const referenced = await referencedCategoryIds(input)
  const locals = await store.listCategories({ includeDeleted: true })
  const liveNames = new Set(locals.filter((c) => c.deletedAt === null).map(nameKey))

  for (const local of locals) {
    if (serverIds.has(local.id)) continue
    const key = nameKey(local)
    const match = liveByName.get(key)
    const seed = seeds.get(key)
    if (match) {
      await store.applyRemote('categories', [match])
      if (seed) {
        const isReplaced = liveNames.has(key)
        await carryLocalChanges(input, { local, match, seed, isOrderDefault, isReplaced })
      }
      await store.remapCategory(local.id, match.id)
      await store.discardLocal('categories', local.id)
      continue
    }
    const isStaleDefault =
      server.length > 0 && !referenced.has(local.id) && isUntouched(local, seed)
    if (isStaleDefault) await store.discardLocal('categories', local.id)
  }
}

export async function onboardLocalData(input: OnboardingInput): Promise<void> {
  const { store, scope, binding } = input
  const bound = await binding.read()
  if (bound && (bound.userId !== scope.userId || bound.householdId !== scope.householdId)) {
    // This device's data belongs to another account: never push it into this household.
    throw new RemoteError('fatal', 'account_mismatch')
  }
  if (bound?.isDone) return
  await binding.write({ userId: scope.userId, householdId: scope.householdId, isDone: false })

  await mergeCategories(input)

  await store.adoptLocalAuthor(scope.userId)
  await binding.write({ userId: scope.userId, householdId: scope.householdId, isDone: true })
}
