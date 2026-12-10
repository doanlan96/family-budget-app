/** Thin reactive mirror of the sync state held by `AccountService`. */
import { defineStore } from 'pinia'
import { computed, onScopeDispose, shallowRef } from 'vue'
import type { AccountService } from '../data/sync/account'
import { DISABLED_SYNC_STATE, type SyncState } from '../data/sync/types'

export const useSyncStore = defineStore('sync', () => {
  const state = shallowRef<SyncState>(DISABLED_SYNC_STATE)
  let service: AccountService | null = null
  let unsubscribe: (() => void) | null = null

  const status = computed(() => state.value.status)
  const pending = computed(() => state.value.pending)
  const lastSyncedAt = computed(() => state.value.lastSyncedAt)
  const issue = computed(() => state.value.issue)

  /** Called by the auth store once the service exists. */
  function attach(next: AccountService): void {
    unsubscribe?.()
    service = next
    state.value = next.getSyncState()
    unsubscribe = next.subscribeSync((value) => {
      state.value = value
    })
  }

  onScopeDispose(() => unsubscribe?.())

  /** "Đồng bộ ngay". Does nothing without an account. */
  async function syncNow(): Promise<void> {
    await service?.syncNow()
  }

  return { status, pending, lastSyncedAt, issue, attach, syncNow }
})
