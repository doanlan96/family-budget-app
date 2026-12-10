<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import type { Kind } from '@/data/types'
import { formatVnd } from '@/domain/money'
import type { CategoryTotals } from '@/domain/reports'

const props = defineProps<{
  totals: CategoryTotals
  /** The period in words, e.g. `Tháng 12, 2026`. */
  periodLabel: string
}>()

const kind = defineModel<Kind>('kind', { required: true })

const KIND_OPTIONS: readonly SegmentOption<Kind>[] = [
  { value: 'expense', label: 'Chi' },
  { value: 'income', label: 'Thu' },
]

const titleId = useId()
const selected = ref<string | null>(null)
const keys = computed(() => props.totals.slices.map((slice) => slice.key))

// A highlighted slice that no longer exists would leave every other slice dimmed.
watch(keys, (next) => {
  if (selected.value !== null && !next.includes(selected.value)) selected.value = null
})
</script>

<template>
  <section class="card report-card report-card--category" :aria-labelledby="titleId">
    <div class="report-card__head">
      <h2 :id="titleId" class="report-card__title">Theo danh mục</h2>
      <SegmentedControl v-model="kind" :options="KIND_OPTIONS" label="Loại khoản" />
    </div>
    <p class="report-card__period">{{ periodLabel }}</p>
    <DonutChart
      v-model:selected="selected"
      :slices="totals.slices"
      :total="totals.totalVnd"
      :kind="totals.kind"
      :format-value="formatVnd"
    />
  </section>
</template>
