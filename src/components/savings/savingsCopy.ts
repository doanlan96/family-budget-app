import { formatShortDate } from '@/components/ledger/format'
import type { IsoDate } from '@/data/types'
import { formatVnd, parseAmountInput } from '@/domain/money'

/** `1 tháng 12, 2026`. */
export function formatDateWithYear(date: IsoDate): string {
  return `${formatShortDate(date)}, ${date.slice(0, 4)}`
}

/** Whole percent, rounded down: a goal reads 100% only when it is really reached. */
export function progressPercent(progress: number): number {
  return Math.floor(progress * 100)
}

/** "Còn thiếu 2.000.000 ₫", or that the target is reached. */
export function remainingText(balanceVnd: number, targetVnd: number): string {
  return balanceVnd >= targetVnd ? 'Đã đủ' : `Còn thiếu ${formatVnd(targetVnd - balanceVnd)}`
}

/** Like `parseAmountInput`, but zero is a real answer (nothing in hand on the opening date). */
export function parseOpeningInput(text: string): number | null {
  return text === '0' ? 0 : parseAmountInput(text)
}
