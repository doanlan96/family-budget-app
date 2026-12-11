import type { IconName } from '@/components/icons'

export type TabId = 'month' | 'reports' | 'budget' | 'savings' | 'settings'

export type TabItem = {
  id: TabId
  to: string
  label: string
  icon: IconName
}

/**
 * Left and right of the Thêm button, in display order. Five tabs of equal width: Thêm sits after
 * the third, a little right of centre, so every label still fits a 320px phone.
 */
export const TABS_LEFT: readonly TabItem[] = [
  { id: 'month', to: '/', label: 'Tháng', icon: 'calendar' },
  { id: 'reports', to: '/reports', label: 'Báo cáo', icon: 'chart' },
  { id: 'budget', to: '/budget', label: 'Ngân sách', icon: 'target' },
]
export const TABS_RIGHT: readonly TabItem[] = [
  { id: 'savings', to: '/savings', label: 'Tiết kiệm', icon: 'piggy' },
  { id: 'settings', to: '/settings', label: 'Cài đặt', icon: 'sliders' },
]

export const ADD_ROUTE = '/add'
