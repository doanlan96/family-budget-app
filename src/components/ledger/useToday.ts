import { onBeforeUnmount, onMounted, type Ref, ref } from 'vue'
import type { IsoDate } from '@/data/types'
import { today } from '@/domain/dates'

/**
 * "Today" as a reactive value that moves past midnight: a phone app stays open for days, and
 * `Hôm nay` must not turn stale. Refreshed whenever the page becomes visible or regains focus.
 */
export function useToday(): Ref<IsoDate> {
  const value = ref<IsoDate>(today())

  function refresh(): void {
    const now = today()
    if (now !== value.value) value.value = now
  }

  onMounted(() => {
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('focus', refresh)
  })
  return value
}
