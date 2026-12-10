<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBackClosable } from '@/composables/useBackClosable'
import type { YearMonth } from '@/data/types'
import { monthOf } from '@/domain/dates'
import AppIcon from '../AppIcon.vue'

const props = defineProps<{ month: YearMonth; today: string }>()
const emit = defineEmits<{ pick: [month: YearMonth] }>()

const MIN_YEAR = 2000
const MAX_YEAR = 2100
const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const year = ref(Number(props.month.slice(0, 4)))
watch(show, (isOpen) => {
  if (isOpen) year.value = Number(props.month.slice(0, 4))
})

const currentMonth = computed(() => monthOf(props.today))

function keyOf(monthNumber: number): YearMonth {
  return `${String(year.value).padStart(4, '0')}-${String(monthNumber).padStart(2, '0')}`
}

function pick(monthNumber: number): void {
  emit('pick', keyOf(monthNumber))
  show.value = false
}
</script>

<template>
  <van-popup v-model:show="show" position="bottom" round safe-area-inset-bottom aria-label="Chọn tháng">
    <div class="month-picker">
      <span class="sheet__grab" aria-hidden="true" />
      <div class="month-picker__year">
        <button
          type="button"
          class="icon-btn"
          aria-label="Năm trước"
          :disabled="year <= MIN_YEAR"
          @click="year -= 1"
        >
          <AppIcon name="chevL" />
        </button>
        <h2 class="month-picker__title">{{ year }}</h2>
        <button
          type="button"
          class="icon-btn"
          aria-label="Năm sau"
          :disabled="year >= MAX_YEAR"
          @click="year += 1"
        >
          <AppIcon name="chevR" />
        </button>
      </div>
      <div class="month-picker__grid" role="group" aria-label="Tháng">
        <button
          v-for="n in MONTH_NUMBERS"
          :key="n"
          type="button"
          class="month-picker__cell"
          :class="{ 'is-on': keyOf(n) === month, 'is-now': keyOf(n) === currentMonth }"
          :aria-pressed="keyOf(n) === month"
          :aria-current="keyOf(n) === currentMonth ? 'date' : undefined"
          @click="pick(n)"
        >
          Tháng {{ n }}
        </button>
      </div>
    </div>
  </van-popup>
</template>
