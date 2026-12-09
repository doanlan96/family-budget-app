import { isHexColor } from './color'
import {
  DEFAULT_THEME,
  PRESET_IDS,
  type PresetId,
  SCHEME_MODES,
  type SchemeMode,
  type StoredTheme,
  THEME_STORAGE_KEY,
  type ThemeSettings,
} from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPresetId(value: unknown): value is PresetId {
  return typeof value === 'string' && (PRESET_IDS as readonly string[]).includes(value)
}

function isSchemeMode(value: unknown): value is SchemeMode {
  return typeof value === 'string' && (SCHEME_MODES as readonly string[]).includes(value)
}

/** Validate untrusted data (localStorage, and later the profile row). Returns null for garbage. */
export function parseThemeSettings(value: unknown): ThemeSettings | null {
  if (!isRecord(value)) return null
  const { preset, scheme, customAccent } = value
  if (!isPresetId(preset) || !isSchemeMode(scheme) || !isHexColor(customAccent)) return null
  return { preset, scheme, customAccent: customAccent.toLowerCase() }
}

export function loadStoredTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): ThemeSettings {
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_THEME }
    return parseThemeSettings(JSON.parse(raw)) ?? { ...DEFAULT_THEME }
  } catch {
    return { ...DEFAULT_THEME }
  }
}

export function saveStoredTheme(
  theme: StoredTheme,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme))
  } catch {
    // private mode or quota: the theme still applies for this session
  }
}
