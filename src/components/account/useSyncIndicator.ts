import { type ComputedRef, computed } from 'vue'
import type { RemoteErrorCode } from '@/data/remote/types'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'

export type SyncIndicator = 'synced' | 'syncing' | 'offline' | 'error'

export interface SyncView {
  /** `null` without an account: the app is local-only and says nothing. */
  indicator: ComputedRef<SyncIndicator | null>
  errorCode: ComputedRef<RemoteErrorCode | null>
  /** Runs whatever can fix the current error. */
  retry: () => Promise<void>
}

/** One reading of "how is sync doing", from both stores: the engine may not even be running yet. */
export function useSyncIndicator(): SyncView {
  const auth = useAuthStore()
  const sync = useSyncStore()

  const indicator = computed<SyncIndicator | null>(() => {
    if (auth.status === 'stuck') return auth.error?.kind === 'offline' ? 'offline' : 'error'
    if (sync.status === 'disabled') return null
    return sync.status === 'idle' ? 'synced' : sync.status
  })
  const errorCode = computed(() => {
    if (indicator.value !== 'error') return null
    return auth.status === 'stuck' ? (auth.error?.code ?? null) : (sync.issue?.code ?? null)
  })

  function retry(): Promise<void> {
    return auth.status === 'stuck' ? auth.retry() : sync.syncNow()
  }

  return { indicator, errorCode, retry }
}
