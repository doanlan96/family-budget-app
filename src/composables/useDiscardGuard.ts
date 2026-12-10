import { type Ref, ref } from 'vue'
import { onBeforeRouteLeave, type RouteLocationNormalized, useRouter } from 'vue-router'
import { nextPopState } from '@/components/ledger/overlayNav'

export interface DiscardGuard {
  /** The "Bỏ thay đổi?" dialog is wanted. Bind it with `v-model:show`. */
  isDiscardOpen: Ref<boolean>
  /** The dialog's confirm: goes where the person was heading. */
  discardAndLeave: () => Promise<void>
  cancelDiscard: () => void
  /** Call before navigating away on purpose (after a save), so nothing is asked. */
  allowLeave: () => void
}

/** Asks before leaving a form with unsaved input. Use in a routed view. */
export function useDiscardGuard(isDirty: Ref<boolean>): DiscardGuard {
  const router = useRouter()
  const isDiscardOpen = ref(false)
  let pendingTo: RouteLocationNormalized | null = null
  let isLeaveAllowed = false

  function ask(to: RouteLocationNormalized): void {
    pendingTo = to
    // On back / forward the URL has already moved, and the router is about to move it back. The
    // dialog pushes a history entry as it opens, which would cancel that: wait for it to land.
    const isPop = router.options.history.location !== router.currentRoute.value.fullPath
    if (!isPop) {
      isDiscardOpen.value = true
      return
    }
    nextPopState().then(() => {
      if (pendingTo === to) isDiscardOpen.value = true
    })
  }

  onBeforeRouteLeave((to) => {
    if (isLeaveAllowed || !isDirty.value) return true
    ask(to)
    return false
  })

  async function discardAndLeave(): Promise<void> {
    const target = pendingTo
    const overlayClosed = nextPopState()
    isLeaveAllowed = true
    await overlayClosed
    if (!target) return
    // A back gesture asked for the previous entry: go back instead of pushing a duplicate.
    if (window.history.state?.back === target.fullPath) router.back()
    else await router.push(target.fullPath)
  }

  function cancelDiscard(): void {
    pendingTo = null
  }

  function allowLeave(): void {
    isLeaveAllowed = true
  }

  return { isDiscardOpen, discardAndLeave, cancelDiscard, allowLeave }
}
