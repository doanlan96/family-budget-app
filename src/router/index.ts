import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router'
import AddView from '@/views/AddView.vue'
import BudgetView from '@/views/BudgetView.vue'
import CategoriesView from '@/views/CategoriesView.vue'
import MonthView from '@/views/MonthView.vue'
import RecurringView from '@/views/RecurringView.vue'
import ReportsView from '@/views/ReportsView.vue'
import SettingsView from '@/views/SettingsView.vue'
import ThemeView from '@/views/ThemeView.vue'
import type { TabId } from './tabs'

declare module 'vue-router' {
  interface RouteMeta {
    /** Document title (without the app name). */
    title: string
    /** Which bottom tab is highlighted. Absent = no tab bar on this screen. */
    tab?: TabId
  }
}

export const APP_NAME = 'Sổ Nhà'

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'month', component: MonthView, meta: { title: 'Tháng', tab: 'month' } },
  {
    path: '/reports',
    name: 'reports',
    component: ReportsView,
    meta: { title: 'Báo cáo', tab: 'reports' },
  },
  { path: '/add', name: 'add', component: AddView, meta: { title: 'Thêm giao dịch' } },
  {
    path: '/budget',
    name: 'budget',
    component: BudgetView,
    meta: { title: 'Ngân sách', tab: 'budget' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: SettingsView,
    meta: { title: 'Cài đặt', tab: 'settings' },
  },
  {
    path: '/settings/theme',
    name: 'theme',
    component: ThemeView,
    meta: { title: 'Màu và chế độ', tab: 'settings' },
  },
  {
    path: '/categories',
    name: 'categories',
    component: CategoriesView,
    meta: { title: 'Danh mục', tab: 'settings' },
  },
  {
    path: '/recurring',
    name: 'recurring',
    component: RecurringView,
    meta: { title: 'Giao dịch định kỳ', tab: 'settings' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  const router = createRouter({ history, routes })
  router.afterEach((to) => {
    document.title = to.path === '/' ? APP_NAME : `${to.meta.title} · ${APP_NAME}`
  })
  return router
}
