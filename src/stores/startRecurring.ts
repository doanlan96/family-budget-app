import { useLedgerStore } from './ledger'
import { useRecurringStore } from './recurring'

/**
 * Runs the recurring rules once the ledger is open, and again every time the app comes back to
 * the foreground (an installed PWA stays alive for days; "opening the app" is a visibility
 * change). `init()` is idempotent, so calling it here next to main.ts's own call is safe.
 * Returns a function that removes the listener (tests, HMR).
 */
export function startRecurring(): () => void {
  const recurring = useRecurringStore()

  function onVisibility(): void {
    if (document.visibilityState === 'visible') recurring.runDue().catch(() => undefined)
  }

  useLedgerStore()
    .init()
    .then(() => recurring.runDue())
    .catch(() => undefined)
  document.addEventListener('visibilitychange', onVisibility)
  return () => document.removeEventListener('visibilitychange', onVisibility)
}
