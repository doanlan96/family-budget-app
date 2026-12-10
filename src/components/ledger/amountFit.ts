/**
 * Decision #13: amounts are shown in full; the compact form (`1,5tr`) is only a fallback for when
 * the full text does not fit. "Fit" is measured on the real element by the caller (FitAmount.vue),
 * never guessed from the number of digits, because the room depends on the font, the text size
 * and the screen.
 */
import type { Kind } from '@/data/types'
import { formatCompactVnd, formatSignedVnd, formatVnd } from '@/domain/money'

export interface AmountTexts {
  full: string
  compact: string
}

/** Full text wins whenever it fits (or when there is nothing shorter to fall back to). */
export function pickAmountText(texts: AmountTexts, fullFits: boolean): string {
  return fullFits || texts.compact === texts.full ? texts.full : texts.compact
}

/** `−45.000 ₫` / `−45k`: the sign comes from the kind, as in `formatSignedVnd`. */
export function signedAmountTexts(kind: Kind, amountVnd: number): AmountTexts {
  const full = formatSignedVnd(kind, amountVnd)
  if (amountVnd === 0) return { full, compact: full }
  return {
    full,
    compact: `${kind === 'income' ? '+' : '−'}${formatCompactVnd(Math.abs(amountVnd))}`,
  }
}

/** A balance or net: negative gets a true minus, positive can ask for an explicit plus. */
export function balanceAmountTexts(value: number, options: { plus?: boolean } = {}): AmountTexts {
  if (value > 0 && options.plus) {
    return signedAmountTexts('income', value)
  }
  return { full: formatVnd(value), compact: formatCompactVnd(value) }
}
