<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import MonthBars from '@/components/charts/MonthBars.vue'
import { formatCompactVnd, formatVnd } from '@/domain/money'
import type { MonthTotals } from '@/domain/reports'

const props = defineProps<{ months: readonly MonthTotals[] }>()

const titleId = useId()
/** `null` highlights the latest month. */
const selected = ref<string | null>(null)

watch(
  () => props.months[props.months.length - 1]?.month,
  () => {
    selected.value = null
  },
)
</script>

<template>
  <section class="card report-card report-card--bars" :aria-labelledby="titleId">
    <h2 :id="titleId" class="report-card__title">Thu và chi theo tháng</h2>
    <MonthBars
      v-model:selected="selected"
      :months="months"
      :format-value="formatVnd"
      :format-axis="formatCompactVnd"
    />
  </section>
</template>
