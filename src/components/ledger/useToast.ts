import { shallowRef } from 'vue'

export type ToastKind = 'success' | 'error'

export interface ToastAction {
  label: string
  run: () => void | Promise<void>
}

export interface ToastMessage {
  id: number
  message: string
  kind: ToastKind
  action: ToastAction | null
}

const SHORT_MS = 4000
/** A toast that offers "Hoàn tác" stays long enough to read it and reach it. */
const ACTION_MS = 7000

const current = shallowRef<ToastMessage | null>(null)
let counter = 0
let timer: ReturnType<typeof setTimeout> | null = null

function clearTimer(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
}

export function dismissToast(): void {
  clearTimer()
  current.value = null
}

/**
 * One toast at a time, shared by all screens (it must survive the route change that follows a
 * save or a delete). A new toast replaces the old one.
 */
export function showToast(
  message: string,
  options: { kind?: ToastKind; action?: ToastAction } = {},
): void {
  clearTimer()
  counter += 1
  const action = options.action ?? null
  current.value = { id: counter, message, kind: options.kind ?? 'success', action }
  const id = counter
  timer = setTimeout(
    () => {
      if (current.value?.id === id) current.value = null
    },
    action ? ACTION_MS : SHORT_MS,
  )
}

export function useToast() {
  return { toast: current, showToast, dismissToast }
}
