import { describe, expect, it } from 'vitest'
import {
  contrast,
  DARK_INK,
  deriveAccent,
  hexToRgb,
  hslToRgb,
  isHexColor,
  luminance,
  mix,
  rgbToHex,
  rgbToHsl,
  WHITE,
} from './color'
import { CUSTOM_SURFACES } from './presets'
import type { Scheme } from './types'

// Same stress colours as design/tools/contrast.mjs
const STRESS_COLOURS = [
  '#ffd60a',
  '#ffffff',
  '#000000',
  '#00ff00',
  '#ff00ff',
  '#1a237e',
  '#8bc34a',
  '#e91e63',
  '#795548',
  '#ff5722',
  '#9e9e9e',
  '#00bcd4',
]
const SCHEMES: readonly Scheme[] = ['light', 'dark']

describe('colour maths', () => {
  it('parses and formats hex', () => {
    expect(hexToRgb('#0b6b86')).toEqual([11, 107, 134])
    expect(hexToRgb('#fff')).toEqual([255, 255, 255])
    expect(hexToRgb('nope')).toBeNull()
    expect(rgbToHex([11, 107, 134])).toBe('#0b6b86')
    expect(rgbToHex([300, -5, 0.4])).toBe('#ff0000')
  })

  it('validates 6-digit hex colours only', () => {
    expect(isHexColor('#0B6B86')).toBe(true)
    expect(isHexColor('#fff')).toBe(false)
    expect(isHexColor('red')).toBe(false)
    expect(isHexColor(42)).toBe(false)
  })

  it('matches WCAG reference values', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5)
    expect(luminance('#000000')).toBeCloseTo(0, 5)
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
  })

  it('round-trips through HSL', () => {
    const rgb = hexToRgb('#6a43c6')
    if (!rgb) throw new Error('bad fixture')
    expect(rgbToHex(hslToRgb(rgbToHsl(rgb)))).toBe('#6a43c6')
  })

  it('mixes by share of the first colour', () => {
    expect(mix('#000000', '#ffffff', 1)).toBe('#000000')
    expect(mix('#000000', '#ffffff', 0)).toBe('#ffffff')
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})

describe('deriveAccent: AA holds for awkward colours', () => {
  for (const hex of STRESS_COLOURS) {
    for (const scheme of SCHEMES) {
      it(`${hex} in ${scheme}`, () => {
        const surfaces = CUSTOM_SURFACES[scheme]
        const roles = deriveAccent(hex, scheme, surfaces)
        expect(contrast(roles.onAccent, roles.accent)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(roles.accent, surfaces.bg)).toBeGreaterThanOrEqual(3)
        expect(contrast(roles.accentText, surfaces.bg)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(roles.accentText, surfaces.surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(roles.accentText, roles.accentSoft)).toBeGreaterThanOrEqual(4.5)
        expect([WHITE, DARK_INK]).toContain(roles.onAccent)
      })
    }
  }

  it('applies the lightness nudge for #e91e63 (white text alone is only 4.35:1)', () => {
    expect(contrast('#e91e63', WHITE)).toBeLessThan(4.5)
    const roles = deriveAccent('#e91e63', 'light', CUSTOM_SURFACES.light)
    expect(roles.accent).not.toBe('#e91e63')
    expect(contrast(roles.onAccent, roles.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('moves toward darker on light and lighter on dark', () => {
    const light = deriveAccent('#ffd60a', 'light', CUSTOM_SURFACES.light)
    const dark = deriveAccent('#1a237e', 'dark', CUSTOM_SURFACES.dark)
    expect(luminance(light.accent)).toBeLessThan(luminance('#ffd60a'))
    expect(luminance(dark.accent)).toBeGreaterThan(luminance('#1a237e'))
  })
})
