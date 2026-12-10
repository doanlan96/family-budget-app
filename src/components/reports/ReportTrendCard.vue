<script setup lang="ts">
import { computed, useId } from 'vue'
import { monthLong, type TrendSeries } from '@/components/charts/chartKit'
import TrendLine from '@/components/charts/TrendLine.vue'
import { formatCompactVnd, formatVnd } from '@/domain/money'
import type { MonthTotals } from '@/domain/reports'

const props = defineProps<{
  months: readonly MonthTotals[]
  /** Average monthly income minus expense over `months` months, starting at `since`. */
  saving: { averageVnd: number; months: number; since: string | null }
}>()

const titleId = useId()
const keys = computed(() => props.months.map((m) => m.month))
const series = computed<TrendSeries[]>(() => [
  { id: 'income', kind: 'income', values: props.months.map((m) => m.incomeVnd) },
  { id: 'expense', kind: 'expense', values: props.months.map((m) => m.expenseVnd) },
])
const isShortHistory = computed(() => props.saving.months < props.months.length)
</script>

<template>
  <section class="card report-card report-card--trend" :aria-labelledby="titleId">
    <h2 :id="titleId" class="report-card__title">Xu hướng {{ months.length }} tháng</h2>
    <TrendLine
      :months="keys"
      :series="series"
      :format-value="formatVnd"
      :format-axis="formatCompactVnd"
    />
    <div v-if="saving.since" class="report-saving">
      <p v-if="saving.averageVnd > 0" class="report-saving__line">
        Mỗi tháng để dành trung bình
        <strong class="money">{{ formatVnd(saving.averageVnd) }}</strong>.
      </p>
      <p v-else-if="saving.averageVnd < 0" class="report-saving__line">
        Mỗi tháng chi nhiều hơn thu trung bình
        <strong class="money">{{ formatVnd(-saving.averageVnd) }}</strong>.
      </p>
      <p v-else class="report-saving__line">Trung bình mỗi tháng thu và chi bằng nhau.</p>
      <p v-if="isShortHistory" class="report-saving__basis">
        Tính từ {{ monthLong(saving.since).toLowerCase() }}.
      </p>
    </div>
  </section>
</template>
