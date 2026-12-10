<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { BudgetStatus } from '@/domain/budget'
import { formatVnd } from '@/domain/money'
import { useBudgetStore } from '@/stores/budgets'
import {
  type AlertState,
  isAlertDismissed,
  readDismissed,
  withDismissal,
  writeDismissed,
} from './alertDismissal'
import BudgetStatusIcon from './BudgetStatusIcon.vue'
import { nameOf } from './budgetCopy'

/** How many alerts the one-line card names before "và N mục khác". */
const SHOWN = 2

const budgets = useBudgetStore()
const dismissed = ref(readDismissed())

const list = computed(() => (budgets.isReady ? budgets.alertList : []))
const top = computed<BudgetStatus | null>(() => list.value[0] ?? null)
const state = computed<AlertState | null>(() => {
  const worst = top.value?.state
  return worst === 'warning' || worst === 'over' ? worst : null
})
const isVisible = computed(
  () => state.value !== null && !isAlertDismissed(dismissed.value, budgets.month, state.value),
)

const title = computed(() => (state.value === 'over' ? 'Vượt ngân sách' : 'Sắp hết ngân sách'))
const bits = computed(() => {
  const shown = list.value.slice(0, SHOWN).map((status) => describe(status))
  const more = list.value.length - SHOWN
  return more > 0 ? [...shown, `và ${more} mục khác`] : shown
})
const summary = computed(() => `${title.value} ${bits.value.join(' · ')}`)

function describe(status: BudgetStatus): string {
  const name = nameOf(status)
  if (status.state === 'over') return `${name} vượt ${formatVnd(-status.remainingVnd)}`
  return `${name} đã dùng ${status.percent}%`
}

function dismiss(): void {
  if (state.value === null) return
  dismissed.value = withDismissal(dismissed.value, budgets.month, state.value)
  writeDismissed(dismissed.value)
}
</script>

<template>
  <div v-if="isVisible && state" class="budget-banner" :class="`budget-banner--${state}`">
    <RouterLink to="/budget" class="budget-banner__link" :aria-label="`${summary}. Mở Ngân sách`">
      <BudgetStatusIcon :state="state" />
      <span class="budget-banner__text">
        <strong>{{ title }}</strong> {{ bits.join(' · ') }}
      </span>
      <AppIcon name="chevR" class="budget-banner__chev" />
    </RouterLink>
    <button type="button" class="icon-btn budget-banner__close" aria-label="Ẩn cảnh báo ngân sách tháng này" @click="dismiss">
      <AppIcon name="close" />
    </button>
  </div>
</template>
