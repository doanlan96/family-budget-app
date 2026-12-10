import { type ComputedRef, computed, type Ref, ref, type ShallowRef, shallowRef } from 'vue'
import type { RemoteError } from '@/data/remote/types'
import { remoteMessage, toRemoteError } from './accountCopy'

export interface AccountAction {
  isBusy: Ref<boolean>
  /** The last failure, cleared when the next run starts. */
  failure: ShallowRef<RemoteError | null>
  /** `failure` in Vietnamese. */
  problem: ComputedRef<string | null>
  /** Resolves `true` on success. Ignored (`false`) while a run is in flight. */
  run: (work: () => Promise<void>) => Promise<boolean>
}

/** Busy and error state of one account button. */
export function useAccountAction(): AccountAction {
  const isBusy = ref(false)
  const failure = shallowRef<RemoteError | null>(null)
  const problem = computed(() => (failure.value ? remoteMessage(failure.value.code) : null))

  async function run(work: () => Promise<void>): Promise<boolean> {
    if (isBusy.value) return false
    isBusy.value = true
    failure.value = null
    try {
      await work()
      return true
    } catch (cause) {
      failure.value = toRemoteError(cause)
      return false
    } finally {
      isBusy.value = false
    }
  }

  return { isBusy, failure, problem, run }
}
