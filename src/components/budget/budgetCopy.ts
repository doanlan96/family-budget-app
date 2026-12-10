/** Vietnamese wording for budget states, shared by the rows, the total card and the banner. */
import type { BudgetState, BudgetStatus } from '@/domain/budget'
import { formatVnd } from '@/domain/money'

export const TOTAL_NAME = 'Tổng ngân sách'

/** Name to show for a status: the category name, or the household total. */
export function nameOf(status: BudgetStatus): string {
  return status.category?.name ?? TOTAL_NAME
}

/** The line under the bar. Words carry the state, colour only repeats it. */
export function statusLine(status: BudgetStatus): string {
  if (status.state === 'over') return `Vượt ${formatVnd(-status.remainingVnd)}`
  if (status.remainingVnd === 0) return 'Đã dùng hết hạn mức'
  if (status.state === 'warning') return `Sắp hết, còn ${formatVnd(status.remainingVnd)}`
  return `Còn ${formatVnd(status.remainingVnd)}`
}

/** One word for the state, used in the progress bar's text alternative. */
export const STATE_WORDS: Record<BudgetState, string> = {
  ok: 'trong hạn mức',
  warning: 'sắp hết',
  over: 'đã vượt',
}

/** `Đã dùng 90% ngân sách Con cái, sắp hết, còn 50.000 ₫`: what a screen reader says for the bar. */
export function progressText(status: BudgetStatus): string {
  const base = `Đã dùng ${status.percent}% ngân sách ${nameOf(status)}`
  return `${base}, ${STATE_WORDS[status.state]}, ${statusLine(status).toLowerCase()}`
}

/** Digits grouped with dots as typed: `1500000` becomes `1.500.000`. Empty for no digits or 0. */
export function groupDigits(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '')
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}
