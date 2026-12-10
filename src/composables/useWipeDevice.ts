import { type Ref, ref } from 'vue'
import { showToast } from '@/components/ledger/useToast'
import { wipeDevice } from '@/data/wipeDevice'
import { useAuthStore } from '@/stores/auth'
import { useLedgerStore } from '@/stores/ledger'

/** What would be lost for good. `count` is `null` when the local data could not be read. */
export interface UnsyncedSummary {
  /** The data on this device belongs to an account, so the synced part is on the server. */
  isBound: boolean
  count: number | null
}

export interface WipeDevice {
  isWiping: Ref<boolean>
  readUnsynced: () => Promise<UnsyncedSummary>
  wipe: () => Promise<void>
}

export function useWipeDevice(): WipeDevice {
  const auth = useAuthStore()
  const ledger = useLedgerStore()
  const isWiping = ref(false)

  async function readUnsynced(): Promise<UnsyncedSummary> {
    // The in-memory fallback cannot see what is in the real database, so claim nothing.
    if (!ledger.persistent) return { isBound: false, count: null }
    try {
      const repository = ledger.getRepository()
      const isBound = (await repository.getBinding()) !== null
      const pending = await repository.pendingChanges()
      if (isBound) return { isBound, count: pending.length }
      // Never synced: every row is "pending", including the default categories. Count only what
      // the person entered.
      const entered = pending.filter(
        (change) => change.table !== 'categories' && change.row.deletedAt === null,
      )
      return { isBound, count: entered.length }
    } catch {
      return { isBound: false, count: null }
    }
  }

  async function endSession(): Promise<void> {
    if (auth.user) await auth.signOut()
    await auth.dispose()
  }

  async function wipe(): Promise<void> {
    if (isWiping.value) return
    isWiping.value = true
    try {
      await wipeDevice({
        endSession,
        reload: () => window.location.replace(import.meta.env.BASE_URL),
      })
    } catch {
      isWiping.value = false
      showToast('Chưa xoá được. Đóng các tab Sổ Nhà khác, mở lại ứng dụng rồi thử lại.', {
        kind: 'error',
      })
    }
  }

  return { isWiping, readUnsynced, wipe }
}
