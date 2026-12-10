/**
 * Per-device preferences that are not part of the theme (the theme has its own store).
 * Stored as JSON in localStorage under `sonha.prefs`, validated on read: anything unknown or
 * malformed falls back to the default, so a hand-edited or older value can never break a screen.
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const PREFS_STORAGE_KEY = 'sonha.prefs'

/** DESIGN decision #8: what the add screen does after a successful save. */
export type AfterSave = 'back' | 'continue'
export const AFTER_SAVE_VALUES: readonly AfterSave[] = ['back', 'continue']

export interface Preferences {
  afterSave: AfterSave
}

export const DEFAULT_PREFERENCES: Preferences = { afterSave: 'back' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isAfterSave(value: unknown): value is AfterSave {
  return typeof value === 'string' && (AFTER_SAVE_VALUES as readonly string[]).includes(value)
}

/** Validates untrusted data: each field is checked on its own, so one bad field keeps the rest. */
export function parsePreferences(value: unknown): Preferences {
  const prefs: Preferences = { ...DEFAULT_PREFERENCES }
  if (!isRecord(value)) return prefs
  if (isAfterSave(value.afterSave)) prefs.afterSave = value.afterSave
  return prefs
}

export function loadPreferences(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): Preferences {
  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY)
    return raw ? parsePreferences(JSON.parse(raw)) : { ...DEFAULT_PREFERENCES }
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function savePreferences(
  prefs: Preferences,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // private mode or quota: the choice still applies until the page closes
  }
}

export const usePreferencesStore = defineStore('preferences', () => {
  const afterSave = ref<AfterSave>(loadPreferences().afterSave)
  /**
   * "Dữ liệu chỉ lưu tạm" card dismissed. Deliberately NOT persisted: when storage is blocked
   * there is nowhere to persist it, and the warning is worth showing again next visit.
   */
  const storageWarningDismissed = ref(false)

  function setAfterSave(value: AfterSave): void {
    if (!isAfterSave(value)) return
    afterSave.value = value
    savePreferences({ afterSave: value })
  }

  function dismissStorageWarning(): void {
    storageWarningDismissed.value = true
  }

  return { afterSave, storageWarningDismissed, setAfterSave, dismissStorageWarning }
})
