/** Shared setup for the budget screen and banner tests: a real ledger store on a MemoryRepository. */
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { MemoryRepository } from '@/data/memoryRepository'
import { useBudgetStore } from '@/stores/budgets'
import { useLedgerStore } from '@/stores/ledger'
import { createFakeClock, createIdSequence } from '@/test/ledgerFixtures'

export interface BudgetWorld {
  repo: MemoryRepository
  ledger: ReturnType<typeof useLedgerStore>
  budgets: ReturnType<typeof useBudgetStore>
  pinia: ReturnType<typeof createPinia>
  router: Router
  idOf: (name: string) => string
  spend: (name: string, amountVnd: number, occurredOn?: string) => Promise<void>
}

/** `init: false` leaves the ledger closed, to test the loading state. */
export async function createBudgetWorld(options: { init?: boolean } = {}): Promise<BudgetWorld> {
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  const repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const ledger = useLedgerStore()
  if (options.init !== false) {
    await ledger.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  }
  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: stub },
      { path: '/budget', component: stub },
      { path: '/recurring', component: stub },
    ],
  })
  const idOf = (name: string): string => {
    const found = ledger.categories.find((c) => c.name === name)
    if (!found) throw new Error(`no category ${name}`)
    return found.id
  }
  const spend = async (
    name: string,
    amountVnd: number,
    occurredOn = '2026-12-09',
  ): Promise<void> => {
    await ledger.addTransaction({
      kind: 'expense',
      amountVnd,
      categoryId: idOf(name),
      occurredOn,
      note: '',
    })
  }
  return { repo, ledger, budgets: useBudgetStore(), pinia, router, idOf, spend }
}
