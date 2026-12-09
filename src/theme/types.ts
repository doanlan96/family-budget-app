import type { AccentRoles } from './color'

export const PRESET_IDS = [
  'ocean',
  'forest',
  'violet',
  'orange',
  'rose',
  'slate',
  'custom',
] as const
export type PresetId = (typeof PRESET_IDS)[number]

export const SCHEME_MODES = ['auto', 'light', 'dark'] as const
export type SchemeMode = (typeof SCHEME_MODES)[number]

export type Scheme = 'light' | 'dark'

/** The part of the theme that is saved and (in phase 2) synced to the user's profile. */
export type ThemeSettings = {
  preset: PresetId
  scheme: SchemeMode
  customAccent: string
}

/** What is written to localStorage: the settings plus the derived custom accent per scheme,
 *  so the pre-paint script can apply a custom theme without the colour maths. */
export type StoredTheme = ThemeSettings & {
  derived: Record<Scheme, AccentRoles> | null
}

export const THEME_STORAGE_KEY = 'sonha.theme'
export const DEFAULT_THEME: ThemeSettings = {
  preset: 'ocean',
  scheme: 'auto',
  customAccent: '#0b6b86',
}
