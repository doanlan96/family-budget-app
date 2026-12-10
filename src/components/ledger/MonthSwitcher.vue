<script setup lang="ts">
import { computed, ref } from 'vue'
import type { YearMonth } from '@/data/types'
import { addMonths, formatMonthLabel } from '@/domain/dates'
import AppIcon from '../AppIcon.vue'
import MonthPickerSheet from './MonthPickerSheet.vue'

const props = defineProps<{ month: YearMonth; today: string }>()
const emit = defineEmits<{ change: [month: YearMonth] }>()

const isPickerOpen = ref(false)
const label = computed(() => formatMonthLabel(props.month))
</script>

<template>
  <div class="monthnav">
    <button
      type="button"
      class="icon-btn"
      aria-label="Tháng trước"
      @click="emit('change', addMonths(month, -1))"
    >
      <AppIcon name="chevL" />
    </button>
    <h1 class="monthnav__title" tabindex="-1">
      <button
        type="button"
        class="monthnav__label"
        aria-haspopup="dialog"
        :aria-label="`${label}, chọn tháng khác`"
        @click="isPickerOpen = true"
      >
        {{ label }}
        <AppIcon name="chevD" class="monthnav__caret" />
      </button>
    </h1>
    <button
      type="button"
      class="icon-btn"
      aria-label="Tháng sau"
      @click="emit('change', addMonths(month, 1))"
    >
      <AppIcon name="chevR" />
    </button>
    <MonthPickerSheet
      v-model:show="isPickerOpen"
      :month="month"
      :today="today"
      @pick="(next) => emit('change', next)"
    />
  </div>
</template>
