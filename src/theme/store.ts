import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { type AccentRoles, isHexColor } from './color'
import { deriveCustomAccents, presetBg } from './presets'
import { loadStoredTheme, parseThemeSettings, saveStoredTheme } from './storage'
import type { ThemeSyncAdapter } from './sync'
import {
  DEFAULT_THEME,
  type PresetId,
  type Scheme,
  type SchemeMode,
  type ThemeSettings,
} from './types'

const DARK_QUERY = '(prefers-color-scheme: dark)'
const ACCENT_VARS = ['--accent', '--on-accent', '--accent-text', '--accent-soft'] as const

export const useThemeStore = defineStore('theme', () => {
  const initial = loadStoredTheme()
  const preset = ref<PresetId>(initial.preset)
  const scheme = ref<SchemeMode>(initial.scheme)
  const customAccent = ref(initial.customAccent)

  // Follow the OS live. The listener lives as long as the store's effect scope.
  const mediaQuery = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null
  const prefersDark = ref(mediaQuery?.matches ?? false)
  function onOsChange(event: MediaQueryListEvent): void {
    prefersDark.value = event.matches
  }
  mediaQuery?.addEventListener('change', onOsChange)
  onScopeDispose(() => mediaQuery?.removeEventListener('change', onOsChange))

  const resolvedScheme = computed<Scheme>(() => {
    if (scheme.value !== 'auto') return scheme.value
    return prefersDark.value ? 'dark' : 'light'
  })
  const derived = computed<Record<Scheme, AccentRoles> | null>(() =>
    preset.value === 'custom' ? deriveCustomAccents(customAccent.value) : null,
  )
  const activeAccent = computed<AccentRoles | null>(
    () => derived.value?.[resolvedScheme.value] ?? null,
  )

  function applyToDocument(): void {
    const root = document.documentElement
    root.setAttribute('data-scheme', resolvedScheme.value)
    root.setAttribute('data-preset', preset.value)
    for (const name of ACCENT_VARS) root.style.removeProperty(name)
    const roles = activeAccent.value
    if (roles) {
      root.style.setProperty('--accent', roles.accent)
      root.style.setProperty('--on-accent', roles.onAccent)
      root.style.setProperty('--accent-text', roles.accentText)
      root.style.setProperty('--accent-soft', roles.accentSoft)
    }
    // Both metas (light and dark media variants) get the same colour: the chosen theme wins
    // over the OS preference the media attribute would otherwise follow.
    const bg = presetBg(preset.value, resolvedScheme.value)
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.setAttribute('content', bg)
    }
  }
  const stopApply = watch([preset, scheme, customAccent, prefersDark], applyToDocument, {
    flush: 'sync',
    immediate: true,
  })
  onScopeDispose(stopApply)

  let syncAdapter: ThemeSyncAdapter | null = null

  function snapshot(): ThemeSettings {
    return { preset: preset.value, scheme: scheme.value, customAccent: customAccent.value }
  }
  function persistLocal(): void {
    saveStoredTheme({ ...snapshot(), derived: derived.value })
  }
  function commit(): void {
    persistLocal()
    syncAdapter?.save(snapshot()).catch(() => {
      // sync is best effort; the local cache already holds the change
    })
  }

  function setPreset(value: PresetId): void {
    preset.value = value
    commit()
  }
  function setScheme(value: SchemeMode): void {
    scheme.value = value
    commit()
  }
  /** Picking a custom colour also switches to the custom preset. Ignores invalid colours. */
  function setCustomAccent(hex: string): void {
    if (!isHexColor(hex)) return
    customAccent.value = hex.toLowerCase()
    preset.value = 'custom'
    commit()
  }
  function reset(): void {
    preset.value = DEFAULT_THEME.preset
    scheme.value = DEFAULT_THEME.scheme
    customAccent.value = DEFAULT_THEME.customAccent
    commit()
  }

  /** Phase 2 seam, see ./sync.ts. */
  function setSyncAdapter(adapter: ThemeSyncAdapter | null): void {
    syncAdapter = adapter
  }
  /** Apply a theme that came from outside (profile row). Returns false for invalid data. */
  function applyRemote(value: unknown): boolean {
    const parsed = parseThemeSettings(value)
    if (!parsed) return false
    preset.value = parsed.preset
    scheme.value = parsed.scheme
    customAccent.value = parsed.customAccent
    persistLocal()
    return true
  }

  return {
    preset,
    scheme,
    customAccent,
    resolvedScheme,
    activeAccent,
    setPreset,
    setScheme,
    setCustomAccent,
    reset,
    setSyncAdapter,
    applyRemote,
  }
})
