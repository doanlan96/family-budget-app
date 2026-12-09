import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS } from './presets'
import { THEME_STORAGE_KEY } from './types'

// public/theme-init.js is plain JS that runs before the app: load it as the browser would.
const source = readFileSync(resolve(process.cwd(), 'public/theme-init.js'), 'utf8')
const html = document.documentElement

function runInit(isDarkOs: boolean): void {
  vi.stubGlobal('matchMedia', () => ({ matches: isDarkOs }))
  new Function(source)()
}

const store = (value: unknown): void =>
  localStorage.setItem(THEME_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value))

const metas = (): string[] =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map(
    (m) => m.getAttribute('content') ?? '',
  )

beforeEach(() => {
  localStorage.clear()
  html.removeAttribute('style')
  html.setAttribute('data-preset', 'ocean')
  html.setAttribute('data-scheme', 'light')
  document.head.innerHTML =
    '<meta name="theme-color" content="#f1f6f8" media="(prefers-color-scheme: light)">' +
    '<meta name="theme-color" content="#0c1519" media="(prefers-color-scheme: dark)">'
})
afterEach(() => vi.unstubAllGlobals())

describe('public/theme-init.js (pre-paint)', () => {
  it('nothing stored + dark OS => dark default theme, metas follow', () => {
    runInit(true)
    expect(html.getAttribute('data-scheme')).toBe('dark')
    expect(html.getAttribute('data-preset')).toBe('ocean')
    expect(metas()).toEqual(['#0c1519', '#0c1519'])
  })

  it('nothing stored + light OS => light', () => {
    runInit(false)
    expect(html.getAttribute('data-scheme')).toBe('light')
    expect(metas()).toEqual(['#f1f6f8', '#f1f6f8'])
  })

  it('a forced scheme ignores the OS', () => {
    store({ preset: 'forest', scheme: 'light', customAccent: '#112233' })
    runInit(true)
    expect(html.getAttribute('data-scheme')).toBe('light')
    expect(html.getAttribute('data-preset')).toBe('forest')
    expect(metas()).toEqual(['#f2f7f3', '#f2f7f3'])
  })

  it.each([
    ['not json', '{oops'],
    ['array', '[1]'],
    ['unknown preset', { preset: 'neon', scheme: 'auto', customAccent: '#112233' }],
    ['unknown scheme', { preset: 'forest', scheme: 'sepia', customAccent: '#112233' }],
    [
      'garbage accent (as storage.ts rejects)',
      { preset: 'forest', scheme: 'auto', customAccent: 'garbage' },
    ],
  ])('tampered storage (%s) => defaults, never a half-applied theme', (_n, value) => {
    store(value)
    runInit(true)
    expect(html.getAttribute('data-preset')).toBe('ocean')
    expect(html.getAttribute('data-scheme')).toBe('dark')
  })

  it('valid custom theme => preset and derived colours applied for the resolved scheme', () => {
    const roles = (accent: string) => ({
      accent,
      onAccent: '#ffffff',
      accentText: accent,
      accentSoft: '#eeeeee',
    })
    store({
      preset: 'custom',
      scheme: 'auto',
      customAccent: '#ffd60a',
      derived: { light: roles('#7a6700'), dark: roles('#ffd60a') },
    })
    runInit(true)
    expect(html.getAttribute('data-preset')).toBe('custom')
    expect(html.style.getPropertyValue('--accent')).toBe('#ffd60a')
    expect(metas()).toEqual(['#0f1114', '#0f1114'])
  })

  it('ignores a derived colour that is not a hex value', () => {
    store({
      preset: 'custom',
      scheme: 'light',
      customAccent: '#ffd60a',
      derived: {
        light: {
          accent: 'red;x:y',
          onAccent: '#ffffff',
          accentText: '#000000',
          accentSoft: '#eeeeee',
        },
      },
    })
    runInit(false)
    expect(html.style.getPropertyValue('--accent')).toBe('')
    expect(html.style.getPropertyValue('--on-accent')).toBe('#ffffff')
  })

  it('its background table matches the presets', () => {
    for (const preset of PRESETS) {
      expect(source).toContain(
        `${preset.id}: { light: '${preset.bg.light}', dark: '${preset.bg.dark}' }`,
      )
    }
  })
})
