<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import HouseholdAvatars from '@/components/account/HouseholdAvatars.vue'
import SyncBanner from '@/components/account/SyncBanner.vue'
import SyncStatusIcon from '@/components/account/SyncStatusIcon.vue'
import BudgetAlertBanner from '@/components/budget/BudgetAlertBanner.vue'
import InstallBanner from '@/components/InstallBanner.vue'
import DayGroup from '@/components/ledger/DayGroup.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import MonthSkeleton from '@/components/ledger/MonthSkeleton.vue'
import MonthSwitcher from '@/components/ledger/MonthSwitcher.vue'
import StorageWarning from '@/components/ledger/StorageWarning.vue'
import SummaryCard from '@/components/ledger/SummaryCard.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import { useToday } from '@/components/ledger/useToday'
import type { YearMonth } from '@/data/types'
import { formatMonthLabel } from '@/domain/dates'
import { useLedgerStore } from '@/stores/ledger'

const ledger = useLedgerStore()
const today = useToday()

/**
 * The month whose rows are on screen. `ledger.month` flips the moment a month is requested, but
 * `ledger.transactions` still holds the previous month until the load lands. Showing the new
 * label over old rows (or a skeleton) would flash, so the screen keeps the old month on screen
 * and swaps label and rows together once the load has finished.
 */
const frozenMonth = ref<YearMonth | null>(null)
let pendingChanges = 0
const displayMonth = computed(() => frozenMonth.value ?? ledger.month)
const monthLabel = computed(() => formatMonthLabel(displayMonth.value))

const scrollEl = ref<HTMLElement | null>(null)

async function changeMonth(next: YearMonth): Promise<void> {
  if (next === ledger.month) return
  if (frozenMonth.value === null) frozenMonth.value = ledger.month
  pendingChanges += 1
  try {
    await ledger.setMonth(next)
  } catch (cause) {
    showToast(describeError(cause).message, { kind: 'error' })
  } finally {
    pendingChanges -= 1
    if (pendingChanges === 0) frozenMonth.value = null
  }
}

// A new month starts at the top of the list.
watch(displayMonth, async () => {
  await nextTick()
  if (scrollEl.value) scrollEl.value.scrollTop = 0
})

const summary = computed(() => ledger.monthSummary)
const isEmpty = computed(() => summary.value.days.length === 0)
const isFailedToOpen = computed(() => !ledger.ready && ledger.error !== null)
const isLoading = computed(() => !ledger.ready && ledger.error === null)

function retry(): void {
  ledger.init().catch(() => undefined)
}
</script>

<template>
  <main class="screen screen--tab screen--month" :aria-busy="isLoading">
    <SyncBanner />
    <div ref="scrollEl" class="scroll">
      <header class="home-head">
        <span class="home-head__who"><HouseholdAvatars /></span>
        <MonthSwitcher :month="displayMonth" :today="today" @change="changeMonth" />
        <div class="home-head__side">
          <SyncStatusIcon />
        </div>
      </header>

      <StorageWarning />
      <InstallBanner />

      <div v-if="ledger.ready && ledger.error" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ ledger.error }}</span>
        <button type="button" class="ledger-alert__btn" @click="ledger.clearError()">Đã hiểu</button>
      </div>

      <MonthSkeleton v-if="isLoading" />

      <EmptyState
        v-else-if="isFailedToOpen"
        title="Chưa mở được sổ"
        :text="ledger.error ?? ''"
      >
        <button type="button" class="btn btn--primary" @click="retry">
          <AppIcon name="sync" />
          Thử lại
        </button>
      </EmptyState>

      <EmptyState
        v-else-if="isEmpty"
        title="Chưa có giao dịch tháng này"
        text="Chạm nút + để ghi khoản đầu tiên. Chỉ mất vài giây."
      >
        <RouterLink to="/add" class="btn btn--primary">
          <AppIcon name="plus" />
          Thêm giao dịch
        </RouterLink>
      </EmptyState>

      <template v-else>
        <SummaryCard
          :month-label="monthLabel"
          :income-vnd="summary.incomeVnd"
          :expense-vnd="summary.expenseVnd"
          :balance-vnd="summary.balanceVnd"
        />
        <BudgetAlertBanner />
        <DayGroup
          v-for="day in summary.days"
          :key="day.date"
          :day="day"
          :today="today"
          :month="displayMonth"
          :category-of="ledger.categoryById"
        />
      </template>
    </div>
    <ToastHost />
  </main>
</template>
