/** Shared setup for the recurring view tests: pinia + router + a MemoryRepository ledger. */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import App from '@/App.vue'
import { MemoryRepository } from '@/data/memoryRepository'
import type { Category } from '@/data/types'
import { createAppRouter } from '@/router'
import { useLedgerStore } from '@/stores/ledger'
import { useRecurringStore } from '@/stores/recurring'
import { createFakeClock, createIdSequence, type FakeClock } from '@/test/ledgerFixtures'

export interface Harness {
  wrapper: VueWrapper
  repo: MemoryRepository
  fake: FakeClock
  ledger: ReturnType<typeof useLedgerStore>
  recurring: ReturnType<typeof useRecurringStore>
  router: ReturnType<typeof createAppRouter>
}

export function stubMatchMedia(): void {
  const query = {
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }
  globalThis.matchMedia = (() => query) as unknown as typeof globalThis.matchMedia
}

export async function mountApp(path: string, options: { init?: boolean } = {}): Promise<Harness> {
  localStorage.clear()
  stubMatchMedia()
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  const repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('22222222-0000-4000-8000-'),
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const ledger = useLedgerStore()
  if (options.init !== false) {
    await ledger.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  }
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, repo, fake, ledger, recurring: useRecurringStore(), router }
}

export function categoryNamed(ledger: Harness['ledger'], name: string): Category {
  const found = ledger.categories.find((category) => category.name === name)
  if (!found) throw new Error(`category ${name} not found`)
  return found
}
