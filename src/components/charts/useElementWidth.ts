import { onBeforeUnmount, onMounted, type Ref, ref } from 'vue'

/**
 * Tracks the content width of an element (ResizeObserver) so a chart can draw its SVG at 1:1
 * user units: text keeps its real size instead of shrinking with a scaled viewBox.
 * `fallback` is used until the first measurement (and where ResizeObserver does not exist).
 */
export function useElementWidth(el: Ref<HTMLElement | null>, fallback = 320, min = 240) {
  const width = ref(fallback)
  let observer: ResizeObserver | null = null

  function apply(w: number): void {
    if (Number.isFinite(w) && w > 0) width.value = Math.max(min, Math.round(w))
  }

  onMounted(() => {
    const node = el.value
    if (!node) return
    apply(node.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) apply(entry.contentRect.width)
    })
    observer.observe(node)
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
  })

  return width
}
