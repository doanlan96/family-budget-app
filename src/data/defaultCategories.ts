/**
 * The categories a new ledger starts with: exactly design/prototype/js/data.js and the server seed
 * in supabase/migrations/*_functions.sql (name, icon key, colour slot, order). 13 visible expense
 * categories, the hidden "Du lịch" example, and 5 income categories.
 */
import { type IdGenerator, newUuid } from './ids'
import type { Category, Kind, NewRow } from './types'

interface CategorySeed {
  kind: Kind
  name: string
  icon: string
  color: number
  hidden: boolean
}

/** In display order: `sortOrder` is the 1-based position within the kind. */
export const DEFAULT_CATEGORY_SEEDS: readonly CategorySeed[] = [
  { kind: 'expense', name: 'Ăn uống', icon: 'utensils', color: 1, hidden: false },
  { kind: 'expense', name: 'Đi chợ', icon: 'cart', color: 4, hidden: false },
  { kind: 'expense', name: 'Cà phê', icon: 'coffee', color: 2, hidden: false },
  { kind: 'expense', name: 'Đi lại', icon: 'car', color: 6, hidden: false },
  { kind: 'expense', name: 'Nhà cửa', icon: 'home', color: 7, hidden: false },
  { kind: 'expense', name: 'Điện nước', icon: 'bolt', color: 3, hidden: false },
  { kind: 'expense', name: 'Con cái', icon: 'baby', color: 9, hidden: false },
  { kind: 'expense', name: 'Mua sắm', icon: 'bag', color: 8, hidden: false },
  { kind: 'expense', name: 'Sức khoẻ', icon: 'heart', color: 5, hidden: false },
  { kind: 'expense', name: 'Giải trí', icon: 'film', color: 7, hidden: false },
  { kind: 'expense', name: 'Quà tặng', icon: 'gift', color: 9, hidden: false },
  { kind: 'expense', name: 'Học tập', icon: 'book', color: 6, hidden: false },
  { kind: 'expense', name: 'Du lịch', icon: 'plane', color: 5, hidden: true },
  { kind: 'expense', name: 'Khác', icon: 'dots', color: 10, hidden: false },
  { kind: 'income', name: 'Lương', icon: 'wallet', color: 6, hidden: false },
  { kind: 'income', name: 'Thưởng', icon: 'sparkle', color: 2, hidden: false },
  { kind: 'income', name: 'Bán hàng', icon: 'tag', color: 5, hidden: false },
  { kind: 'income', name: 'Lãi tiết kiệm', icon: 'trend', color: 4, hidden: false },
  { kind: 'income', name: 'Thu khác', icon: 'dots', color: 10, hidden: false },
]

/** The default categories with fresh ids, ready for `createCategory` or `seedDefaultCategories`. */
export function buildDefaultCategories(newId: IdGenerator = newUuid): NewRow<Category>[] {
  const position: Record<Kind, number> = { expense: 0, income: 0 }
  return DEFAULT_CATEGORY_SEEDS.map((seed) => {
    position[seed.kind] += 1
    return { ...seed, id: newId(), sortOrder: position[seed.kind] }
  })
}
