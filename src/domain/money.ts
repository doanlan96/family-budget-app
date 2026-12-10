/**
 * Money helpers. Money is a whole number of dong everywhere; these functions only format and
 * parse. Strings produced here (U+00A0 = no-break space, U+2212 = true minus):
 *
 *   formatVnd(45000)              "45.000 ₫"
 *   formatVnd(-45000)             "−45.000 ₫"
 *   formatSignedVnd('expense', n) "−45.000 ₫"   (always minus)
 *   formatSignedVnd('income', n)  "+45.000 ₫"        (always plus)
 *   formatCompactVnd(1_500_000)   "1,5tr"
 */
import type { Kind } from '../data/types'

/** Largest amount a person can type: 999.999.999.999 (about 1000 billion dong). */
export const MAX_AMOUNT_VND = 999_999_999_999

/** No-break space between the number and the symbol. */
export const NBSP = ' '
const MINUS = '−'
const SYMBOL = '₫'

/** Groups with dots, no Intl dependency: the output never changes with the engine's locale data. */
function groupThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function toWhole(value: number): number {
  return Number.isFinite(value) ? Math.round(value) : 0
}

/** `45.000 ₫`. Negative values get a true minus; fractions are rounded; non-finite becomes 0. */
export function formatVnd(amount: number): string {
  const whole = toWhole(amount)
  const sign = whole < 0 ? MINUS : ''
  return `${sign}${groupThousands(Math.abs(whole))}${NBSP}${SYMBOL}`
}

/** Expense `−45.000 ₫`, income `+45.000 ₫`; the sign comes from the kind, never from the number. Zero has no sign. */
export function formatSignedVnd(kind: Kind, amount: number): string {
  const whole = Math.abs(toWhole(amount))
  if (whole === 0) return formatVnd(0)
  return `${kind === 'income' ? '+' : MINUS}${groupThousands(whole)}${NBSP}${SYMBOL}`
}

const COMPACT_UNITS = [
  { size: 1_000_000_000, suffix: 'tỷ' },
  { size: 1_000_000, suffix: 'tr' },
  { size: 1_000, suffix: 'k' },
] as const

/** One decimal, half away from zero, comma as the decimal mark, `,0` dropped. */
function formatScaled(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',')
}

/**
 * Short form for tight spaces: `1,5tr`, `450k`, `2,3tỷ`, and the plain number below 1.000.
 * The value is divided by the largest unit it reaches, rounded to ONE decimal (half away from
 * zero) and a trailing `,0` is dropped. A value that rounds up to the next unit moves there:
 * 999.950 is `1tr`, not `1000k`. Negative values keep a true minus.
 */
export function formatCompactVnd(amount: number): string {
  const whole = Math.abs(toWhole(amount))
  const sign = toWhole(amount) < 0 ? MINUS : ''
  for (const [index, unit] of COMPACT_UNITS.entries()) {
    const scaled = whole / unit.size
    if (scaled < 1) continue
    const text = formatScaled(scaled)
    const bigger = COMPACT_UNITS[index - 1]
    if (bigger && Number(text.replace(',', '.')) >= 1000) return `${sign}1${bigger.suffix}`
    return `${sign}${text}${unit.suffix}`
  }
  return `${sign}${whole}`
}

/** Digits in groups of exactly three after the first group, e.g. `1.500.000` or `1 500 000`. */
const GROUPED_AMOUNT = /^\d{1,3}(?:[.,\s ]\d{3})+$/
const PLAIN_AMOUNT = /^\d+$/

/**
 * Reads what a person typed or pasted: `45000`, `45.000`, `1,500,000`, `1 500 000`, with an
 * optional trailing `₫` or `đ`. A separator counts only as a thousands separator (followed by
 * exactly three digits), so `1,5` and `1.5` are decimals and rejected. Returns `null` for empty
 * input, zero, negatives, decimals, letters, and anything above `MAX_AMOUNT_VND`.
 */
export function parseAmountInput(input: string): number | null {
  const text = input.trim().replace(/\s*[₫đĐ]$/u, '')
  if (!PLAIN_AMOUNT.test(text) && !GROUPED_AMOUNT.test(text)) return null
  const value = Number(text.replace(/[.,\s ]/g, ''))
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_AMOUNT_VND) return null
  return value
}

export type AmountKey = `${number}` | '000' | 'backspace' | 'clear'

/**
 * Keypad reducer for the add screen: appends a digit key (`0`-`9` or `000`), removes the last
 * digit (`backspace`) or empties the field (`clear`). Returns the new digit string without
 * separators. A key that would start with zero or exceed `MAX_AMOUNT_VND` is ignored.
 */
export function applyAmountKey(current: string, key: AmountKey): string {
  if (key === 'clear') return ''
  if (key === 'backspace') return current.slice(0, -1)
  const next = current + key
  if (/^0/.test(next)) return current
  return Number(next) > MAX_AMOUNT_VND ? current : next
}
