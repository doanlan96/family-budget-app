import { useRouter } from 'vue-router'

/**
 * Back button for pushed screens. An installed iOS PWA has no browser back button, so every
 * pushed screen has a visible one. Uses history when there is something to go back to, and
 * falls back to the parent route when the screen was opened directly (deep link, reload).
 */
export function useBackNavigation(fallback: string): () => void {
  const router = useRouter()
  return () => {
    const hasBack = typeof window.history.state?.back === 'string'
    if (hasBack) router.back()
    else router.replace(fallback)
  }
}
