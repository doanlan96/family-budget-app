import { nextTick, onUnmounted, type Ref, watch } from 'vue'

/**
 * Android back (or the back gesture) closes an open sheet or dialog first, and only then leaves
 * the screen. While `isOpen` is true one extra history entry is pushed; popping it closes the
 * overlay. When the overlay is closed by other means (button, tap outside) the entry is popped
 * again so the history stays clean. Ported from the prototype (openOverlay/closeOverlay).
 *
 * Focus: the element focused when the overlay opened (the opener) gets focus back on close.
 *
 * Known limitation: history.back() is asynchronous. A router navigation started in the few
 * milliseconds between closing the overlay and that popstate arriving could be popped instead.
 * In practice closing and navigating are separate taps, so this is not guarded.
 */
export function useBackClosable(isOpen: Ref<boolean>): void {
  let hasEntry = false
  let opener: HTMLElement | null = null
  let isSkippingPop = false

  function restoreFocus(): void {
    const target = opener
    opener = null
    if (target?.isConnected) nextTick().then(() => target.focus({ preventScroll: true }))
  }

  function onPopState(): void {
    if (isSkippingPop) {
      isSkippingPop = false
      return
    }
    if (!hasEntry) return
    hasEntry = false
    isOpen.value = false
    restoreFocus()
  }

  function dropEntry(): void {
    if (!hasEntry) return
    hasEntry = false
    isSkippingPop = true
    window.history.back()
  }

  window.addEventListener('popstate', onPopState)

  const stop = watch(isOpen, (open) => {
    if (open && !hasEntry) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      // keep vue-router's own state fields so its popstate handler still understands the entry
      window.history.pushState({ ...window.history.state, overlay: true }, '')
      hasEntry = true
      return
    }
    if (!open) {
      dropEntry()
      restoreFocus()
    }
  })

  onUnmounted(() => {
    stop()
    window.removeEventListener('popstate', onPopState)
    dropEntry()
  })
}
