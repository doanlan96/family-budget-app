import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast } from './color'
import { CUSTOM_SURFACES, PRESETS } from './presets'
import type { Scheme } from './types'

// Guards the hand-copied colour values: _tokens.scss is the source of truth.
const scss = readFileSync(resolve(process.cwd(), 'src/styles/_tokens.scss'), 'utf8')
const SCHEMES: readonly Scheme[] = ['light', 'dark']

function block(preset: string, scheme: Scheme): Record<string, string> {
  const re = new RegExp(
    String.raw`\[data-preset="${preset}"\]\[data-scheme="${scheme}"\][^{]*\{([^}]*)\}`,
  )
  const body = scss.match(re)?.[1]
  if (!body) throw new Error(`token block not found: ${preset}/${scheme}`)
  const vars: Record<string, string> = {}
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = m
    if (name && value) vars[name] = value.trim()
  }
  return vars
}

describe('theme constants match styles/_tokens.scss', () => {
  for (const preset of PRESETS) {
    for (const scheme of SCHEMES) {
      it(`${preset.id}/${scheme} page background`, () => {
        expect(block(preset.id, scheme)['--bg']).toBe(preset.bg[scheme])
      })
    }
  }

  for (const scheme of SCHEMES) {
    it(`custom neutrals (${scheme}) equal the slate neutrals`, () => {
      const vars = block('custom', scheme)
      expect(vars['--bg']).toBe(CUSTOM_SURFACES[scheme].bg)
      expect(vars['--surface']).toBe(CUSTOM_SURFACES[scheme].surface)
    })
  }
})

describe('preset tokens keep WCAG AA (subset of design/tools/contrast.mjs)', () => {
  for (const preset of PRESETS) {
    for (const scheme of SCHEMES) {
      it(`${preset.id}/${scheme}`, () => {
        const t = block(preset.id, scheme)
        const c = (a: string, b: string): number => contrast(t[a] ?? '', t[b] ?? '')
        for (const surface of ['--bg', '--surface', '--surface-2']) {
          for (const text of ['--text', '--text-2', '--text-3']) {
            expect(c(text, surface)).toBeGreaterThanOrEqual(4.5)
          }
        }
        expect(c('--on-accent', '--accent')).toBeGreaterThanOrEqual(4.5)
        for (const surface of ['--bg', '--surface', '--accent-soft']) {
          expect(c('--accent-text', surface)).toBeGreaterThanOrEqual(4.5)
        }
        expect(c('--accent', '--bg')).toBeGreaterThanOrEqual(3)
        expect(c('--border-strong', '--surface')).toBeGreaterThanOrEqual(3)
      })
    }
  }
})
