<script setup lang="ts">
import { computed } from 'vue'
import type { Category, Uuid } from '@/data/types'
import { addDays, formatDayLabel, formatFullDate } from '@/domain/dates'
import type { DayGroup } from '@/domain/summary'
import { balanceAmountTexts } from './amountFit'
import TransactionRow from './TransactionRow.vue'

const props = defineProps<{
  day: DayGroup
  today: string
  month: string
  categoryOf: (id: Uuid) => Category | null
}>()

const label = computed(() => formatDayLabel(props.day.date, props.today))
const isRelative = computed(
  () => props.day.date === props.today || props.day.date === addDays(props.today, -1),
)
/** `Hôm nay` / `Hôm qua` also show the date; other labels already are the date. */
const dateText = computed(() => (isRelative.value ? formatFullDate(props.day.date) : ''))
const expense = computed(() => balanceAmountTexts(props.day.expenseVnd).full)
const net = computed(() => balanceAmountTexts(props.day.netVnd, { plus: true }).full)
</script>

<template>
  <div class="day">
    <h2 class="day__head">
      <span class="day__label">{{ label }}</span>
      <span v-if="dateText" class="day__date">{{ dateText }}</span>
      <span class="day__figures">
        <span class="day__fig money">Chi {{ expense }}</span>
        <span class="day__sep">·</span>
        <span class="day__fig money">Ròng {{ net }}</span>
      </span>
    </h2>
    <ul class="card rows">
      <TransactionRow
        v-for="row in day.transactions"
        :key="row.id"
        :transaction="row"
        :category="categoryOf(row.categoryId)"
        :month="month"
      />
    </ul>
  </div>
</template>
