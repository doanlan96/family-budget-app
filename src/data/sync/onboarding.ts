/**
 * First login with local data (docs/DATA-LAYER.md): runs once per (user, household) on a device,
 * before the engine pushes anything.
 *
 * 1. Read the household's categories from the server (the `create_household` RPC seeds 19).
 * 2. Every local category that matches a server one by (kind, name) is replaced by it: the server
 *    row is applied locally, every local transaction / budget / rule pointing at the local id is
 *    rewritten to the server id, then the local category is discarded.
 * 3. Local categories with no match stay and are pushed as new, unless this user JOINED someone
 *    else's household and the category is an unused leftover seed: that one is discarded, so the
 *    household does not end up with two "Ăn uống".
 * 4. `createdBy: null` rows get the user's id.
 *
 * Idempotent and resumable: each step is safe to repeat, and the "done" marker is written last.
 * A crash anywhere just reruns the whole thing.
 */
import { RemoteError, type RemotePort, type RemoteScope } from '../remote/types'
import type { LedgerStorage } from '../storage'
import type { Category, RowOf, Uuid } from '../types'

/** Which (user, household) this device's local data is bound to, and whether onboarding finished. */
export interface Binding {
  userId: Uuid
  householdId: Uuid
  isDone: boolean
}

export interface BindingStore {
  read(): Binding | null
  write(binding: Binding): void
}

const BINDING_KEY = 'sonha.sync.binding'

/** Not a secret: two ids. The session itself is left to supabase-js. */
export function createLocalStorageBinding(storage: Storage = window.localStorage): BindingStore {
  return {
    read() {
      try {
        const raw = storage.getItem(BINDING_KEY)
        if (!raw) return null
        const parsed: unknown = JSON.parse(raw)
        if (typeof parsed !== 'object' || parsed === null) return null
        const { userId, householdId, isDone } = parsed as Partial<Binding>
        const isValid =
          typeof userId === 'string' &&
          typeof householdId === 'string' &&
          typeof isDone === 'boolean'
        return isValid ? { userId, householdId, isDone } : null
      } catch {
        return null
      }
    },
    write(binding) {
      try {
        storage.setItem(BINDING_KEY, JSON.stringify(binding))
      } catch {
        // Storage blocked: onboarding simply reruns next time, which is safe.
      }
    },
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
  /** `household.createdBy`: tells whether this user joined someone else's household. */
  householdCreatedBy: Uuid
  binding: BindingStore
  pageSize?: number
}

const WIDE_RANGE = { from: '0000-01-01', to: '9999-12-31' }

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

export async function onboardLocalData(input: OnboardingInput): Promise<void> {
  const { store, scope, binding, householdCreatedBy } = input
  const bound = binding.read()
  if (bound && (bound.userId !== scope.userId || bound.householdId !== scope.householdId)) {
    // This device's data belongs to another account: never push it into this household.
    throw new RemoteError('fatal', 'account_mismatch')
  }
  if (bound?.isDone) return
  binding.write({ userId: scope.userId, householdId: scope.householdId, isDone: false })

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
  const isJoiner = householdCreatedBy !== scope.userId
  const hasServerCategories = liveByName.size > 0
  const referenced = isJoiner && hasServerCategories ? await referencedCategoryIds(input) : null

  for (const local of await store.listCategories({ includeDeleted: true })) {
    if (serverIds.has(local.id)) continue
    const match = liveByName.get(nameKey(local))
    if (match) {
      await store.applyRemote('categories', [match])
      await store.remapCategory(local.id, match.id)
      await store.discardLocal('categories', local.id)
      continue
    }
    const isUnusedSeed = referenced !== null && !referenced.has(local.id)
    if (isUnusedSeed) await store.discardLocal('categories', local.id)
  }

  await store.adoptLocalAuthor(scope.userId)
  binding.write({ userId: scope.userId, householdId: scope.householdId, isDone: true })
}
