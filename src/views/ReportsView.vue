<script setup lang="ts">
import { computed, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import BudgetMonthSwitcher from '@/components/budget/BudgetMonthSwitcher.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { useToday } from '@/components/ledger/useToday'
import ReportBarsCard from '@/components/reports/ReportBarsCard.vue'
import ReportCategoryCard from '@/components/reports/ReportCategoryCard.vue'
import ReportSkeleton from '@/components/reports/ReportSkeleton.vue'
import ReportTrendCard from '@/components/reports/ReportTrendCard.vue'
import ScreenLayout from '@/components/ScreenLayout.vue'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import { formatMonthLabel, monthOf } from '@/domain/dates'
import { useLedgerStore } from '@/stores/ledger'
import { type ReportSpan, useReportsStore } from '@/stores/reports'

const ledger = useLedgerStore()
const reports = useReportsStore()
const today = useToday()

const SPAN_OPTIONS: readonly SegmentOption<ReportSpan>[] = [
  { value: '1', label: 'Tháng' },
  { value: '3', label: '3 tháng' },
  { value: '6', label: '6 tháng' },
]

// The ledger replaces `transactions` after every committed change, local or from sync.
watch([() => ledger.ready, () => ledger.month, () => ledger.transactions], () => reports.load(), {
  immediate: true,
})

const monthLabel = computed(() => formatMonthLabel(reports.month))
const periodLabel = computed(() =>
  reports.span === '1'
    ? monthLabel.value
    : `${reports.span} tháng, đến ${monthLabel.value.toLowerCase()}`,
)
const isLatestMonth = computed(() => ledger.month >= monthOf(today.value))

const failure = computed(() => (ledger.ready ? reports.error : ledger.error))
const isFailed = computed(() => failure.value !== null && (!ledger.ready || !reports.snapshot))
const isLoading = computed(() => !isFailed.value && (!ledger.ready || !reports.snapshot))

async function shiftMonth(delta: number): Promise<void> {
  // The ledger keeps the message in `ledger.error`, shown above the charts.
  await ledger.shiftMonth(delta).catch(() => undefined)
}

function retry(): void {
  if (ledger.ready) reports.load()
  else ledger.init().catch(() => undefined)
}
</script>

<template>
  <ScreenLayout title="Báo cáo">
    <div class="report-controls">
      <BudgetMonthSwitcher
        :label="monthLabel"
        :is-busy="reports.isBusy"
        :is-next-disabled="isLatestMonth"
        @shift="shiftMonth"
      />
      <SegmentedControl v-model="reports.span" :options="SPAN_OPTIONS" label="Khoảng thời gian" />
    </div>

    <ReportSkeleton v-if="isLoading" />

    <EmptyState v-else-if="isFailed" title="Chưa xem được báo cáo" :text="failure ?? ''">
      <button type="button" class="btn btn--primary" @click="retry">
        <AppIcon name="sync" />
        Thử lại
      </button>
    </EmptyState>

    <template v-else>
      <div v-if="ledger.error || reports.error" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ reports.error ?? ledger.error }}</span>
        <button type="button" class="ledger-alert__btn" @click="retry">Thử lại</button>
      </div>

      <EmptyState
        v-if="reports.isEmpty"
        title="Chưa có gì để báo cáo"
        text="Sáu tháng tính đến tháng này chưa có giao dịch nào. Ghi một khoản để thấy biểu đồ."
      >
        <RouterLink to="/add" class="btn btn--primary">
          <AppIcon name="plus" />
          Thêm giao dịch
        </RouterLink>
      </EmptyState>

      <template v-else>
        <ReportCategoryCard
          v-model:kind="reports.kind"
          :totals="reports.donut"
          :period-label="periodLabel"
        />
        <ReportBarsCard :months="reports.monthly" />
        <ReportTrendCard :months="reports.monthly" :saving="reports.saving" />
      </template>
    </template>
  </ScreenLayout>
</template>
