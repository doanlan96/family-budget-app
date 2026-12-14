/** Shared setup for the savings screen tests: a real savings store on a MemoryRepository. */
import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { dismissToast } from '@/components/ledger/useToast'
import { MemoryRepository } from '@/data/memoryRepository'
import { routes } from '@/router'
import { useLedgerStore } from '@/stores/ledger'
import { useSavingsStore } from '@/stores/savings'
import { createFakeClock, createIdSequence } from '@/test/ledgerFixtures'

export interface SavingsWorld {
  repo: MemoryRepository
  ledger: ReturnType<typeof useLedgerStore>
  savings: ReturnType<typeof useSavingsStore>
  pinia: ReturnType<typeof createPinia>
  router: Router
  spend: (amountVnd: number) => Promise<void>
}

/** `init: false` leaves the store closed, to test the loading and failed states. */
export async function createSavingsWorld(options: { init?: boolean } = {}): Promise<SavingsWorld> {
  dismissToast()
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  const repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('11111111-0000-4000-8000-'),
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const ledger = useLedgerStore()
  const savings = useSavingsStore()
  if (options.init !== false) {
    await savings.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  }
  const router = createRouter({ history: createMemoryHistory(), routes })
  const spend = async (amountVnd: number): Promise<void> => {
    await ledger.addTransaction({
      kind: 'expense',
      categoryId: ledger.categories.find((c) => c.kind === 'expense')?.id ?? '',
      amountVnd,
      occurredOn: '2026-12-09',
      note: '',
    })
    // The savings store reloads from the repository's change event.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { repo, ledger, savings, pinia, router, spend }
}
