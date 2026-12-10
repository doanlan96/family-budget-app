import { ICONS, type IconName } from '../icons'

/** The icons a category can use, in picker order (design/prototype/js/icons.js, PICKABLE). */
export const PICKABLE_ICONS = [
  'utensils',
  'cart',
  'home',
  'bolt',
  'car',
  'coffee',
  'heart',
  'baby',
  'bag',
  'film',
  'gift',
  'book',
  'plane',
  'shirt',
  'wallet',
  'sparkle',
  'tag',
  'trend',
  'repeat',
  'dots',
] as const satisfies readonly IconName[]

/** Spoken names for the picker (the icons are drawn, so a screen reader needs a word). */
export const ICON_LABELS: Record<(typeof PICKABLE_ICONS)[number], string> = {
  utensils: 'Ăn uống',
  cart: 'Giỏ hàng',
  home: 'Nhà',
  bolt: 'Điện',
  car: 'Xe',
  coffee: 'Cà phê',
  heart: 'Trái tim',
  baby: 'Em bé',
  bag: 'Túi mua sắm',
  film: 'Phim',
  gift: 'Quà',
  book: 'Sách',
  plane: 'Máy bay',
  shirt: 'Áo',
  wallet: 'Ví',
  sparkle: 'Ngôi sao',
  tag: 'Nhãn',
  trend: 'Đi lên',
  repeat: 'Lặp lại',
  dots: 'Khác',
}

/** Colour slots 1..10 (design tokens --cat-N) and their spoken names. */
export const COLOR_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
export const COLOR_NAMES = [
  'Cam',
  'Vàng',
  'Chanh',
  'Xanh lá',
  'Xanh ngọc',
  'Xanh trời',
  'Chàm',
  'Tím',
  'Hồng',
  'Xám',
] as const

export function colorName(slot: number): string {
  return COLOR_NAMES[slot - 1] ?? 'Xám'
}

/** A stored icon key is free text: anything this build does not draw falls back to the dots. */
export function toIconName(key: string): IconName {
  return key in ICONS ? (key as IconName) : 'dots'
}

/** Colour slot clamped to 1..10 so a bad value never produces a class without a rule. */
export function toColorSlot(slot: number): number {
  return Number.isInteger(slot) && slot >= 1 && slot <= 10 ? slot : 10
}
