import { nextTick, onUnmounted } from 'vue'
import { type Router, START_LOCATION } from 'vue-router'

/** DESIGN section 7: after a route change, focus moves to the new screen's <h1>. */
export function useRouteFocus(router: Router): void {
  const stop = router.afterEach(async (to, from) => {
    if (from === START_LOCATION) return
    // history.back() that only removes an overlay's entry keeps the same location: leave focus alone
    if (to.fullPath === from.fullPath) return
    await nextTick()
    const heading = document.querySelector<HTMLElement>('main h1')
    heading?.focus({ preventScroll: true })
  })
  onUnmounted(stop)
}
