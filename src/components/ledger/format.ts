import type { Category, IsoDate, IsoTimestamp, Uuid } from '@/data/types'
import { parseIsoDate } from '@/domain/dates'

/** A category as the screens show it, including the deleted and unknown cases. */
export interface CategoryView {
  id: Uuid | null
  name: string
  icon: string
  color: number
  hidden: boolean
  /** Soft-deleted: old transactions keep the name and show "Đã xoá". */
  isDeleted: boolean
}

const UNKNOWN: CategoryView = {
  id: null,
  name: 'Đã xoá',
  icon: 'dots',
  color: 10,
  hidden: false,
  isDeleted: true,
}

export function categoryView(category: Category | null): CategoryView {
  if (!category) return UNKNOWN
  return {
    id: category.id,
    name: category.name,
    icon: category.icon,
    color: category.color,
    hidden: category.hidden,
    isDeleted: category.deletedAt !== null,
  }
}

/** `9 tháng 12`. */
export function formatShortDate(date: IsoDate): string {
  const parts = parseIsoDate(date)
  return parts ? `${parts.day} tháng ${parts.month}` : date
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** `9 tháng 12, 08:41` in the device's local time (createdAt is stored as UTC). */
export function formatCreatedAt(iso: IsoTimestamp): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getDate()} tháng ${date.getMonth() + 1}, ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * "Đã chi X% thu nhập": whole percent capped at 100. `null` when there is spending but no income
 * at all (a percentage of nothing), so the screen can say so instead of showing a made-up 100%.
 */
export function percentSpent(incomeVnd: number, expenseVnd: number): number | null {
  if (incomeVnd <= 0) return expenseVnd > 0 ? null : 0
  return Math.min(100, Math.round((expenseVnd / incomeVnd) * 100))
}
