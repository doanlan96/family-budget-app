/**
 * Colour maths for the theme engine. Pure functions, no DOM.
 * TypeScript port of design/prototype/js/color.js; the behaviour must stay identical,
 * contrast.test.ts checks the AA guarantees on the same stress colours as
 * design/tools/contrast.mjs.
 */

export type Rgb = readonly [number, number, number]
export type Hsl = readonly [number, number, number]

export type Surfaces = {
  bg: string
  surface: string
}

export type AccentRoles = {
  accent: string
  onAccent: string
  accentText: string
  accentSoft: string
}

export const DARK_INK = '#10151c'
export const WHITE = '#ffffff'

const HEX_6 = /^#[0-9a-fA-F]{6}$/
const MAX_SHIFT_STEPS = 100
const LIGHTNESS_STEP = 0.01

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_6.test(value)
}

export function hexToRgb(hex: string): Rgb | null {
  let digits = hex.replace('#', '').trim()
  if (digits.length === 3) {
    digits = digits
      .split('')
      .map((c) => c + c)
      .join('')
  }
  if (!/^[0-9a-fA-F]{6}$/.test(digits)) return null
  return [
    Number.parseInt(digits.slice(0, 2), 16),
    Number.parseInt(digits.slice(2, 4), 16),
    Number.parseInt(digits.slice(4, 6), 16),
  ]
}

function mustRgb(hex: string): Rgb {
  const rgb = hexToRgb(hex)
  if (!rgb) throw new Error(`Invalid hex colour: ${hex}`)
  return rgb
}

export function rgbToHex(rgb: Rgb): string {
  const channels = rgb.map((v) => {
    const part = Math.max(0, Math.min(255, Math.round(v))).toString(16)
    return part.length === 1 ? `0${part}` : part
  })
  return `#${channels.join('')}`
}

/** WCAG 2.x relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = mustRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export function rgbToHsl(rgb: Rgb): Hsl {
  const r = rgb[0] / 255
  const g = rgb[1] / 255
  const b = rgb[2] / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

function hueToChannel(p: number, q: number, t: number): number {
  let x = t
  if (x < 0) x += 1
  if (x > 1) x -= 1
  if (x < 1 / 6) return p + (q - p) * 6 * x
  if (x < 1 / 2) return q
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
  return p
}

export function hslToRgb(hsl: Hsl): Rgb {
  const [h, s, l] = hsl
  if (s === 0) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    hueToChannel(p, q, h + 1 / 3) * 255,
    hueToChannel(p, q, h) * 255,
    hueToChannel(p, q, h - 1 / 3) * 255,
  ]
}

/** Mix two colours; `t` is the share of `a`. */
export function mix(a: string, b: string, t: number): string {
  const x = mustRgb(a)
  const y = mustRgb(b)
  return rgbToHex([x[0] * t + y[0] * (1 - t), x[1] * t + y[1] * (1 - t), x[2] * t + y[2] * (1 - t)])
}

/**
 * Move lightness one step at a time (dir -1 darker, +1 lighter) until `isOk(hex)` holds.
 * Returns the first passing colour, or the last one tried.
 */
function shiftUntil(hex: string, dir: -1 | 1, isOk: (hex: string) => boolean): string {
  const hsl = [...rgbToHsl(mustRgb(hex))] as [number, number, number]
  let current = hex
  for (let i = 0; i < MAX_SHIFT_STEPS && !isOk(current); i += 1) {
    hsl[2] = Math.max(0, Math.min(1, hsl[2] + dir * LIGHTNESS_STEP))
    current = rgbToHex(hslToRgb(hsl))
  }
  return current
}

/** Derive the four accent roles for a user-picked colour so that WCAG AA holds. */
export function deriveAccent(
  hex: string,
  scheme: 'light' | 'dark',
  surfaces: Surfaces,
): AccentRoles {
  const dir = scheme === 'dark' ? 1 : -1
  // 1. fill must separate from the page by >= 3:1 (WCAG 1.4.11)
  let accent = shiftUntil(hex, dir, (c) => contrast(c, surfaces.bg) >= 3)
  // 2. text on the fill: white or ink, whichever is stronger. Mid-tones can leave both just
  //    under 4.5:1, so nudge the fill further in the same direction until one reaches AA.
  accent = shiftUntil(
    accent,
    dir,
    (c) => Math.max(contrast(c, WHITE), contrast(c, DARK_INK)) >= 4.5,
  )
  const onAccent = contrast(accent, WHITE) >= contrast(accent, DARK_INK) ? WHITE : DARK_INK
  // 3. tinted background for selected items
  const accentSoft = mix(accent, surfaces.surface, scheme === 'dark' ? 0.22 : 0.14)
  // 4. accent as text/icon: 4.5:1 on bg, surface and soft
  const accentText = shiftUntil(
    accent,
    dir,
    (c) =>
      contrast(c, surfaces.bg) >= 4.5 &&
      contrast(c, surfaces.surface) >= 4.5 &&
      contrast(c, accentSoft) >= 4.5,
  )
  return { accent, onAccent, accentText, accentSoft }
}
