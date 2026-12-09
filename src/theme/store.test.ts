import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contrast } from './color'
import { parseThemeSettings } from './storage'
import { useThemeStore } from './store'
import { THEME_STORAGE_KEY } from './types'

type FakeQuery = {
  matches: boolean
  addEventListener: (type: string, fn: (e: MediaQueryListEvent) => void) => void
  removeEventListener: (type: string, fn: (e: MediaQueryListEvent) => void) => void
}

function stubOs(isDark: boolean): {
  setDark: (value: boolean) => void
  listenerCount: () => number
} {
  const listeners = new Set<(e: MediaQueryListEvent) => void>()
  const query: FakeQuery = {
    matches: isDark,
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn),
  }
  vi.stubGlobal('matchMedia', () => query)
  return {
    setDark(value) {
      query.matches = value
      for (const fn of listeners) fn({ matches: value } as MediaQueryListEvent)
    },
    listenerCount: () => listeners.size,
  }
}

function addMetas(): HTMLMetaElement[] {
  return ['light', 'dark'].map((scheme) => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = '#000000'
    meta.media = `(prefers-color-scheme: ${scheme})`
    document.head.append(meta)
    return meta
  })
}

const html = document.documentElement
const stored = (): Record<string, unknown> =>
  JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) ?? 'null')

beforeEach(() => {
  localStorage.clear()
  html.removeAttribute('data-preset')
  html.removeAttribute('data-scheme')
  html.removeAttribute('style')
  document.head.innerHTML = ''
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('theme store', () => {
  it('starts on the default theme and applies it to <html>', () => {
    stubOs(false)
    const theme = useThemeStore()
    expect(theme.preset).toBe('ocean')
    expect(theme.scheme).toBe('auto')
    expect(html.getAttribute('data-preset')).toBe('ocean')
    expect(html.getAttribute('data-scheme')).toBe('light')
  })

  it('applies preset and scheme, persists them, and updates both theme-color metas', () => {
    stubOs(false)
    const metas = addMetas()
    const theme = useThemeStore()
    theme.setPreset('forest')
    theme.setScheme('dark')
    expect(html.getAttribute('data-preset')).toBe('forest')
    expect(html.getAttribute('data-scheme')).toBe('dark')
    expect(stored()).toMatchObject({ preset: 'forest', scheme: 'dark' })
    for (const meta of metas) expect(meta.content).toBe('#0c1610')
  })

  it('auto follows the OS live and stops following once a scheme is forced', () => {
    const os = stubOs(false)
    const metas = addMetas()
    const theme = useThemeStore()
    expect(html.getAttribute('data-scheme')).toBe('light')
    os.setDark(true)
    expect(html.getAttribute('data-scheme')).toBe('dark')
    expect(theme.resolvedScheme).toBe('dark')
    expect(metas.map((m) => m.content)).toEqual(['#0c1519', '#0c1519'])
    os.setDark(false)
    expect(html.getAttribute('data-scheme')).toBe('light')

    theme.setScheme('light')
    os.setDark(true)
    expect(html.getAttribute('data-scheme')).toBe('light')
  })

  it('removes the OS listener when the store is disposed', () => {
    const os = stubOs(false)
    const theme = useThemeStore()
    expect(os.listenerCount()).toBe(1)
    theme.$dispose()
    expect(os.listenerCount()).toBe(0)
  })

  it('restores a saved theme on the next load', () => {
    stubOs(false)
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({ preset: 'rose', scheme: 'dark', customAccent: '#112233' }),
    )
    const theme = useThemeStore()
    expect(theme.preset).toBe('rose')
    expect(theme.scheme).toBe('dark')
    expect(html.getAttribute('data-preset')).toBe('rose')
  })

  it.each([
    ['not json', '{oops'],
    ['an array', '[1,2]'],
    ['null', 'null'],
    ['unknown preset', JSON.stringify({ preset: 'neon', scheme: 'auto', customAccent: '#112233' })],
    [
      'unknown scheme',
      JSON.stringify({ preset: 'ocean', scheme: 'sepia', customAccent: '#112233' }),
    ],
    ['bad accent', JSON.stringify({ preset: 'ocean', scheme: 'auto', customAccent: 'url(x)' })],
    ['wrong types', JSON.stringify({ preset: 5, scheme: {}, customAccent: [] })],
  ])('rejects garbage in localStorage (%s) and falls back to defaults', (_name, raw) => {
    stubOs(false)
    localStorage.setItem(THEME_STORAGE_KEY, raw)
    const theme = useThemeStore()
    expect(theme.preset).toBe('ocean')
    expect(theme.scheme).toBe('auto')
    expect(theme.customAccent).toBe('#0b6b86')
  })

  it('derives and applies a custom accent, and stores the derived colours for the pre-paint script', () => {
    stubOs(false)
    const theme = useThemeStore()
    theme.setCustomAccent('#FFD60A')
    expect(theme.preset).toBe('custom')
    expect(theme.customAccent).toBe('#ffd60a')
    const accent = html.style.getPropertyValue('--accent')
    const onAccent = html.style.getPropertyValue('--on-accent')
    expect(contrast(accent, onAccent)).toBeGreaterThanOrEqual(4.5)
    const derived = stored().derived as Record<'light' | 'dark', { accent: string }>
    expect(derived.light.accent).toBe(accent)
    expect(derived.dark.accent).toMatch(/^#[0-9a-f]{6}$/)

    theme.setPreset('ocean')
    expect(html.style.getPropertyValue('--accent')).toBe('')
    expect(stored().derived).toBeNull()
  })

  it('ignores an invalid custom colour', () => {
    stubOs(false)
    const theme = useThemeStore()
    theme.setCustomAccent('javascript:alert(1)')
    expect(theme.preset).toBe('ocean')
    expect(html.style.getPropertyValue('--accent')).toBe('')
  })

  it('reset returns to the defaults', () => {
    stubOs(false)
    const theme = useThemeStore()
    theme.setPreset('violet')
    theme.setScheme('dark')
    theme.reset()
    expect(stored()).toMatchObject({ preset: 'ocean', scheme: 'auto' })
  })

  describe('phase 2 sync seam', () => {
    it('sends every local change to the adapter and survives adapter failures', async () => {
      stubOs(false)
      const save = vi.fn().mockRejectedValue(new Error('offline'))
      const theme = useThemeStore()
      theme.setSyncAdapter({ save })
      theme.setPreset('orange')
      expect(save).toHaveBeenCalledWith({
        preset: 'orange',
        scheme: 'auto',
        customAccent: '#0b6b86',
      })
      await Promise.resolve()
      expect(theme.preset).toBe('orange')
      theme.setSyncAdapter(null)
      theme.setPreset('rose')
      expect(save).toHaveBeenCalledTimes(1)
    })

    it('applies a remote theme without echoing it back, and rejects invalid remote data', () => {
      stubOs(false)
      const save = vi.fn().mockResolvedValue(undefined)
      const theme = useThemeStore()
      theme.setSyncAdapter({ save })
      expect(theme.applyRemote({ preset: 'slate', scheme: 'dark', customAccent: '#abcdef' })).toBe(
        true,
      )
      expect(html.getAttribute('data-preset')).toBe('slate')
      expect(stored()).toMatchObject({ preset: 'slate', scheme: 'dark' })
      expect(save).not.toHaveBeenCalled()
      expect(theme.applyRemote({ preset: 'bogus' })).toBe(false)
      expect(theme.preset).toBe('slate')
    })
  })
})

describe('parseThemeSettings', () => {
  it('normalises the accent to lower case', () => {
    expect(
      parseThemeSettings({ preset: 'custom', scheme: 'light', customAccent: '#ABCDEF' }),
    ).toEqual({
      preset: 'custom',
      scheme: 'light',
      customAccent: '#abcdef',
    })
  })
})
