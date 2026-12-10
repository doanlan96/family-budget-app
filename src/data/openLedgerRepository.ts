import type { Clock } from '../domain/dates'
import { type IdGenerator, newUuid } from './ids'
import { IndexedDbRepository } from './indexedDbRepository'
import { MemoryRepository } from './memoryRepository'
import type { FallbackReason, OpenedLedger } from './storage'

export interface OpenLedgerOptions {
  dbName?: string
  clock?: Clock
  newId?: IdGenerator
  /** IndexedDB can hang instead of failing in some private modes. Default 4000 ms. */
  timeoutMs?: number
}

const OPEN_TIMEOUT_MS = 4000

function memoryFallback(options: OpenLedgerOptions, reason: FallbackReason): OpenedLedger {
  const repository = new MemoryRepository({
    clock: options.clock,
    newId: options.newId ?? newUuid,
  })
  return { repository, persistent: false, fallbackReason: reason }
}

/** Best effort: asks the browser not to evict our data under storage pressure. */
function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.().catch(() => undefined)
  } catch {
    // Not supported or blocked: nothing to do.
  }
}

/**
 * Opens the production store. IndexedDB when it works, otherwise memory with `persistent: false`
 * so the UI can warn that data will not survive a reload. Never throws.
 */
export async function openLedgerRepository(options: OpenLedgerOptions = {}): Promise<OpenedLedger> {
  if (typeof indexedDB === 'undefined') return memoryFallback(options, 'unavailable')
  const timeoutMs = options.timeoutMs ?? OPEN_TIMEOUT_MS
  try {
    const opening = IndexedDbRepository.open(options)
    const timeout = new Promise<'timeout'>((resolve) =>
      setTimeout(() => resolve('timeout'), timeoutMs),
    )
    const outcome = await Promise.race([opening, timeout])
    if (outcome === 'timeout') {
      // If it opens later, release the connection instead of leaking it.
      opening.then(
        (late) => late.close(),
        () => undefined,
      )
      return memoryFallback(options, 'timeout')
    }
    requestPersistentStorage()
    return { repository: outcome, persistent: true, fallbackReason: null }
  } catch {
    return memoryFallback(options, 'open_failed')
  }
}
