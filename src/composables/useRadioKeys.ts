import { nextTick } from 'vue'

const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp']
const NEXT_KEYS = ['ArrowRight', 'ArrowDown']

/** The value a radio group should select for a key press, or null when the key is not ours. */
export function nextRadioValue<T>(key: string, values: readonly T[], current: T): T | null {
  const last = values.length - 1
  if (last < 0) return null
  const index = Math.max(0, values.indexOf(current))
  if (key === 'Home') return values[0] ?? null
  if (key === 'End') return values[last] ?? null
  if (PREVIOUS_KEYS.includes(key)) return values[index === 0 ? last : index - 1] ?? null
  if (NEXT_KEYS.includes(key)) return values[index === last ? 0 : index + 1] ?? null
  return null
}

/**
 * Keyboard support for `role="radiogroup"` (WAI-ARIA): arrows, Home and End move the selection
 * and focus; only the checked radio is a tab stop (`tabindex` 0, others -1).
 * Bind the result to `@keydown` on the group element.
 */
export function useRadioKeys<T>(options: {
  values: () => readonly T[]
  current: () => T
  select: (value: T) => void
}): (event: KeyboardEvent) => void {
  return (event) => {
    const next = nextRadioValue(event.key, options.values(), options.current())
    if (next === null) return
    event.preventDefault()
    const group = event.currentTarget as HTMLElement
    options.select(next)
    nextTick().then(() =>
      group.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus(),
    )
  }
}
