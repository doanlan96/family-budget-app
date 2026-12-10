/**
 * `useBackClosable` gives every sheet and dialog one extra history entry and drops it with an
 * asynchronous `history.back()` when the overlay closes. A route change started in the same
 * tick as the close can then be popped instead of the overlay entry. Anything that closes an
 * overlay and navigates right after (confirm delete, confirm discard) waits for that pop first.
 */
export function nextPopState(timeoutMs = 400): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      window.clearTimeout(timer)
      window.removeEventListener('popstate', finish)
      resolve()
    }
    const timer = window.setTimeout(finish, timeoutMs)
    window.addEventListener('popstate', finish, { once: true })
  })
}
