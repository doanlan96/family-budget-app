import type { IconName } from '@/components/icons'

export type TabId = 'month' | 'reports' | 'budget' | 'settings'

export type TabItem = {
  id: TabId
  to: string
  label: string
  icon: IconName
}

/** Left and right of the centre Thêm button, in display order. */
export const TABS_LEFT: readonly TabItem[] = [
  { id: 'month', to: '/', label: 'Tháng', icon: 'calendar' },
  { id: 'reports', to: '/reports', label: 'Báo cáo', icon: 'chart' },
]
export const TABS_RIGHT: readonly TabItem[] = [
  { id: 'budget', to: '/budget', label: 'Ngân sách', icon: 'target' },
  { id: 'settings', to: '/settings', label: 'Cài đặt', icon: 'sliders' },
]

export const ADD_ROUTE = '/add'
