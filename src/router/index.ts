import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router'
import AddView from '@/views/AddView.vue'
import MonthView from '@/views/MonthView.vue'
import type { TabId } from './tabs'

// The two screens of the main flow (see the month, add a spend) are in the first download. The
// rest load when first opened; the service worker precaches every chunk, so they work offline.
const BudgetView = () => import('@/views/BudgetView.vue')
const CategoriesView = () => import('@/views/CategoriesView.vue')
const CategoryEditView = () => import('@/views/CategoryEditView.vue')
const HouseholdSetupView = () => import('@/views/HouseholdSetupView.vue')
const HouseholdView = () => import('@/views/HouseholdView.vue')
const InviteView = () => import('@/views/InviteView.vue')
const LoginView = () => import('@/views/LoginView.vue')
const RecurringEditView = () => import('@/views/RecurringEditView.vue')
const RecurringView = () => import('@/views/RecurringView.vue')
const ReportsView = () => import('@/views/ReportsView.vue')
const SavingsGoalEditView = () => import('@/views/SavingsGoalEditView.vue')
const SavingsGoalView = () => import('@/views/SavingsGoalView.vue')
const SavingsView = () => import('@/views/SavingsView.vue')
const SettingsView = () => import('@/views/SettingsView.vue')
const SignUpView = () => import('@/views/SignUpView.vue')
const ThemeView = () => import('@/views/ThemeView.vue')
const TransactionView = () => import('@/views/TransactionView.vue')

declare module 'vue-router' {
  interface RouteMeta {
    /** Document title (without the app name). */
    title: string
    /** Which bottom tab is highlighted. Absent = no tab bar on this screen. */
    tab?: TabId
  }
}

export const APP_NAME = 'Sổ Nhà'
const RELOAD_KEY = 'sonha.chunkReload'

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'month', component: MonthView, meta: { title: 'Tháng', tab: 'month' } },
  {
    path: '/reports',
    name: 'reports',
    component: ReportsView,
    meta: { title: 'Báo cáo', tab: 'reports' },
  },
  { path: '/add', name: 'add', component: AddView, meta: { title: 'Thêm giao dịch' } },
  // Detail and edit have no tab bar: the bottom holds Xoá / Sửa / Lưu.
  {
    path: '/transactions/:id',
    name: 'transaction',
    component: TransactionView,
    meta: { title: 'Chi tiết' },
  },
  {
    path: '/transactions/:id/edit',
    name: 'transaction-edit',
    component: AddView,
    meta: { title: 'Sửa giao dịch' },
  },
  {
    path: '/budget',
    name: 'budget',
    component: BudgetView,
    meta: { title: 'Ngân sách', tab: 'budget' },
  },
  {
    path: '/savings',
    name: 'savings',
    component: SavingsView,
    meta: { title: 'Tiết kiệm', tab: 'savings' },
  },
  // `new` must stay above `:id`. No tab bar on a goal: the bottom holds Rút / Gửi or Lưu.
  {
    path: '/savings/goals/new',
    name: 'savings-goal-new',
    component: SavingsGoalEditView,
    meta: { title: 'Mục tiêu mới' },
  },
  {
    path: '/savings/goals/:id',
    name: 'savings-goal',
    component: SavingsGoalView,
    meta: { title: 'Mục tiêu' },
  },
  {
    path: '/savings/goals/:id/edit',
    name: 'savings-goal-edit',
    component: SavingsGoalEditView,
    meta: { title: 'Sửa mục tiêu' },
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
    path: '/settings/household',
    name: 'household',
    component: HouseholdView,
    meta: { title: 'Hộ gia đình', tab: 'settings' },
  },
  // Account screens are optional: nothing ever redirects here by force.
  { path: '/login', name: 'login', component: LoginView, meta: { title: 'Đăng nhập' } },
  { path: '/signup', name: 'signup', component: SignUpView, meta: { title: 'Tạo tài khoản' } },
  // The invite code is the URL fragment: /invite#<code>
  { path: '/invite', name: 'invite', component: InviteView, meta: { title: 'Tham gia sổ chung' } },
  {
    path: '/household/setup',
    name: 'household-setup',
    component: HouseholdSetupView,
    meta: { title: 'Sổ của gia đình' },
  },
  {
    path: '/categories',
    name: 'categories',
    component: CategoriesView,
    meta: { title: 'Danh mục', tab: 'settings' },
  },
  // `new` must stay above `:id`. No tab bar on the editor: the bottom holds Lưu.
  {
    path: '/categories/new',
    name: 'category-new',
    component: CategoryEditView,
    meta: { title: 'Danh mục mới' },
  },
  {
    path: '/categories/:id',
    name: 'category-edit',
    component: CategoryEditView,
    meta: { title: 'Sửa danh mục' },
  },
  {
    path: '/recurring',
    name: 'recurring',
    component: RecurringView,
    meta: { title: 'Giao dịch định kỳ', tab: 'settings' },
  },
  // `new` must stay above `:id`. No tab bar on the editor: the bottom holds Lưu.
  {
    path: '/recurring/new',
    name: 'recurring-new',
    component: RecurringEditView,
    meta: { title: 'Khoản định kỳ mới' },
  },
  {
    path: '/recurring/:id',
    name: 'recurring-edit',
    component: RecurringEditView,
    meta: { title: 'Sửa khoản định kỳ' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  const router = createRouter({ history, routes })
  // A chunk that will not load (a deploy replaced it before this device cached it): load the
  // page afresh, once per address, and only with a network to load it from.
  router.onError((_error, to) => {
    if (!navigator.onLine) return
    if (window.sessionStorage.getItem(RELOAD_KEY) === to.fullPath) return
    window.sessionStorage.setItem(RELOAD_KEY, to.fullPath)
    window.location.assign(to.fullPath)
  })
  router.afterEach((to) => {
    document.title = to.path === '/' ? APP_NAME : `${to.meta.title} · ${APP_NAME}`
  })
  return router
}
