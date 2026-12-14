<script setup lang="ts">
import { computed } from 'vue'
import type { TrendSeries } from '@/components/charts/chartKit'
import TrendLine from '@/components/charts/TrendLine.vue'
import { formatCompactVnd, formatVnd } from '@/domain/money'
import type { SavingsMonth } from '@/stores/savings'

const props = defineProps<{ months: readonly SavingsMonth[] }>()

const keys = computed(() => props.months.map((m) => m.month))
const series = computed<TrendSeries[]>(() => [
  { id: 'saved', kind: 'net', label: 'Tổng để dành', values: props.months.map((m) => m.totalVnd) },
])
</script>

<template>
  <section class="card report-card" aria-labelledby="savings-trend-title">
    <h2 id="savings-trend-title" class="report-card__title">Cuối mỗi tháng</h2>
    <p class="report-card__period">Tháng này tính đến hôm nay.</p>
    <TrendLine
      :months="keys"
      :series="series"
      :format-value="formatVnd"
      :format-axis="formatCompactVnd"
    />
  </section>
</template>
