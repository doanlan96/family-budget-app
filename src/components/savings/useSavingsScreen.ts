import { computed } from 'vue'
import type { IsoDate } from '@/data/types'
import { today } from '@/domain/dates'
import { useLedgerStore } from '@/stores/ledger'
import { useSavingsStore } from '@/stores/savings'

/** What every savings screen needs: the store, opened, and how that went. */
export function useSavingsScreen() {
  const savings = useSavingsStore()
  const ledger = useLedgerStore()

  function load(): void {
    // The store keeps the message in `error`; the screen shows it with a retry button.
    savings.init().catch(() => undefined)
  }
  load()

  const isFailed = computed(() => !savings.ready && savings.error !== null)
  /** Today by the ledger's clock, the one the totals are computed with. */
  const todayDate = (): IsoDate => today(ledger.getClock())

  return { savings, isFailed, retry: load, todayDate }
}
