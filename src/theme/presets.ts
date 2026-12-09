import { type AccentRoles, deriveAccent } from './color'
import type { PresetId, Scheme } from './types'

export type PresetInfo = {
  id: Exclude<PresetId, 'custom'>
  name: string
  /** Page background per scheme: feeds the theme-color metas. Must match styles/_tokens.scss
   *  (presets.test.ts enforces it). */
  bg: Record<Scheme, string>
}

export const PRESETS: readonly PresetInfo[] = [
  { id: 'ocean', name: 'Xanh biển', bg: { light: '#f1f6f8', dark: '#0c1519' } },
  { id: 'forest', name: 'Xanh lá', bg: { light: '#f2f7f3', dark: '#0c1610' } },
  { id: 'violet', name: 'Tím', bg: { light: '#f5f3fa', dark: '#120f1b' } },
  { id: 'orange', name: 'Cam', bg: { light: '#f9f4ef', dark: '#17110c' } },
  { id: 'rose', name: 'Hồng', bg: { light: '#faf3f5', dark: '#170e12' } },
  { id: 'slate', name: 'Xám than', bg: { light: '#f4f5f6', dark: '#0f1114' } },
]

export const CUSTOM_PRESET_NAME = 'Tuỳ chỉnh'

/** The custom preset uses the slate neutrals; deriveAccent measures against these. */
export const CUSTOM_SURFACES: Record<Scheme, { bg: string; surface: string }> = {
  light: { bg: '#f4f5f6', surface: '#ffffff' },
  dark: { bg: '#0f1114', surface: '#181b1f' },
}

export function presetName(id: PresetId): string {
  if (id === 'custom') return CUSTOM_PRESET_NAME
  return PRESETS.find((p) => p.id === id)?.name ?? ''
}

export function presetBg(id: PresetId, scheme: Scheme): string {
  const key = id === 'custom' ? 'slate' : id
  return PRESETS.find((p) => p.id === key)?.bg[scheme] ?? CUSTOM_SURFACES[scheme].bg
}

/** The custom accent derived for both schemes (used by the store, the picker and persistence). */
export function deriveCustomAccents(customAccent: string): Record<Scheme, AccentRoles> {
  return {
    light: deriveAccent(customAccent, 'light', CUSTOM_SURFACES.light),
    dark: deriveAccent(customAccent, 'dark', CUSTOM_SURFACES.dark),
  }
}
